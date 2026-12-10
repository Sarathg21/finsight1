/**
 * Balance Sheet Report API Service
 * ──────────────────────────────────
 * Mirrors plApi.js patterns exactly:
 *  - JWT Bearer token from localStorage (key: finsight_token)
 *  - Demo-mode mock fallback (no token → rich mock data)
 *  - In-flight deduplication cache (500 ms window)
 *  - cleanNumbers() — converts formatted string numbers to JS Number
 *  - buildBSParams() — camelCase → snake_case param mapping
 *
 * Backend prefix: /api/bs
 * Base URL: VITE_API_BASE_URL env var (defaults to '' for Vite proxy)
 *
 * Endpoints consumed:
 *   GET  /api/bs/filter-options
 *   GET  /api/bs/summary
 *   GET  /api/bs/subdivision
 *   GET  /api/bs/trend
 *   GET  /api/bs/drilldown
 *   GET  /api/bs/reconciliation
 *   GET  /api/bs/summary/export
 *   GET  /api/bs/subdivision/export
 */

// Keep ?? (not ||) — empty string means relative paths (Vite proxy)
import { getApiBaseUrl } from '../utils/apiBase';
import { LEGAL_ENTITIES } from '../data/masterData';
const API_BASE = getApiBaseUrl();

/* ── Auth headers & Allowed Scope tracking ────────────────────────── */

let _cachedAllowedLegalGroups = null;

export function setCachedAllowedLegalGroups(groups) {
  _cachedAllowedLegalGroups = groups;
}

export function getCachedAllowedLegalGroups() {
  return _cachedAllowedLegalGroups;
}

function getUserAllowedLegalGroups() {
  if (_cachedAllowedLegalGroups && _cachedAllowedLegalGroups.length > 0) {
    return _cachedAllowedLegalGroups;
  }
  try {
    const raw = typeof localStorage !== 'undefined'
      ? (localStorage.getItem('finsight_user') || sessionStorage.getItem('finsight_user'))
      : null;
    if (raw) {
      const u = JSON.parse(raw);
      if (Array.isArray(u.access_scopes) && u.access_scopes.length > 0) {
        const scopeGroupIds = Array.from(new Set(
          u.access_scopes
            .map(s => s.legal_group_id)
            .filter(id => id !== undefined && id !== null && !isNaN(Number(id)))
            .map(Number)
        ));
        if (scopeGroupIds.length > 0) return scopeGroupIds;
      }
      const role = String(u.role_code || u.role || '').toUpperCase();
      if (['CFO', 'CEO', 'ADMIN', 'BOARD'].includes(role)) {
        return [4, 3];
      }
      return [4];
    }
  } catch { /* ignore */ }
  return undefined;
}

const apiCache = new Map();

async function apiCall(path, params = {}) {
  const token = localStorage.getItem('finsight_token') || localStorage.getItem('token');

  const urlParams = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === 'All' || v === 'all' || v === '') continue;
    if (Array.isArray(v)) {
      if (v.length === 0 || (v.length === 1 && (v[0] === 'All' || v[0] === 'all'))) continue;
      v.forEach(item => {
        if (item !== 'All' && item !== 'all') urlParams.append(k, item);
      });
    } else {
      urlParams.append(k, v);
    }
  }
  const qs = urlParams.toString();

  const url = `${API_BASE}${path}${qs ? `?${qs}` : ''}`;

  if (apiCache.has(url)) {
    return apiCache.get(url);
  }

  const fetchPromise = (async () => {
    let res;
    try {
      res = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
    } catch (networkErr) {
      const err = { status: 0, message: `Network error: ${networkErr.message}`, isAuthError: false };
      console.error('[bsApi] Network error on', url, networkErr);
      throw err;
    }

    if (!res.ok) {
      apiCache.delete(url);
      if (res.status === 401) {
        throw { status: 401, message: 'Unauthorized', isAuthError: true };
      }

      const rawBody = await res.text().catch(() => '');
      let body = {};
      try { body = JSON.parse(rawBody); } catch { /* ignore */ }

      let message = body?.error?.message || body?.message || body?.detail;
      if (Array.isArray(message)) message = message.map(m => typeof m === 'object' ? m.msg : m).join(', ');
      if (!message) message = rawBody.slice(0, 120) || res.statusText || 'Error occurred';

      // 403 Graceful Recovery: If "Legal Group access denied" and legal_group_id was sent,
      // update cached allowed groups and retry without unauthorized legal_group_id
      if (res.status === 403 && String(message).toLowerCase().includes('legal group access denied') && params.legal_group_id !== undefined) {
        console.warn('[bsApi] 403 Legal Group access denied for legal_group_id:', params.legal_group_id, '- retrying without unauthorized legal group');
        _cachedAllowedLegalGroups = [4];
        const fallbackParams = { ...params };
        delete fallbackParams.legal_group_id;
        return apiCall(path, fallbackParams);
      }

      throw { status: res.status, message: String(message), rawBody: rawBody.slice(0, 300) };
    }

    return await res.json();
  })();

  apiCache.set(url, fetchPromise);
  setTimeout(() => apiCache.delete(url), 500);

  return fetchPromise;
}


function getAuthHeaders() {
  const token = localStorage.getItem('finsight_token') || localStorage.getItem('token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

// buildBSParams
function buildBSParams(filters = {}) {
  const active = (val) => {
    if (Array.isArray(val)) {
      const f = val.filter(v => v !== 'All' && v !== 'all');
      return f.length > 0 ? f : undefined;
    }
    if (typeof val === 'object' && val !== null && val.period) return val.period;
      return val && val !== 'All' && val !== 'all' ? val : undefined;
  };

  const toPeriod = (val) => {
    const act = active(val);
    if (!act) return undefined;
    if (typeof act === 'string') {
      const m = act.match(/^(\d{4}-\d{2})/);
      return m ? m[1] : act;
    }
    return act;
  };

  const periodVal = toPeriod(filters.period);
  const comparePeriodVal = toPeriod(filters.comparePeriod);

  // If legalGroup is 'All' or not specified:
  // - For users with access to both FJ Group and RKME Group (e.g. CFO, CEO, Admin), pass their allowed groups [4, 3]
  //   so Raphael Khlat is included in the backend aggregation.
  // - For scoped users (e.g. BU Accountant Dileep, GM, FM), pass ONLY their authorized group(s) [4] so 403 errors are prevented.
  const toActiveHierarchy = (val) => {
    if (val === null || val === undefined) return undefined;
    const list = Array.isArray(val) ? val : [val];
    const cleaned = list
      .filter(v => v !== null && v !== undefined && v !== 'All' && v !== 'all' && v !== '')
      .map(v => {
        if (typeof v === 'object' && v !== null) {
          const raw = v.id !== undefined ? v.id : (v.value !== undefined ? v.value : null);
          return raw;
        }
        return v;
      })
      .filter(v => v !== null && v !== undefined && v !== 'All' && v !== 'all' && v !== '')
      .map(v => {
        const num = Number(v);
        return (!isNaN(num) && String(v).trim() !== '') ? num : v;
      });
    return cleaned.length > 0 ? cleaned : undefined;
  };

  const activeLegalGroup = toActiveHierarchy(filters.legalGroup ?? filters.legalGroupId ?? filters.legal_group_id);
  let resolvedLegalGroup = activeLegalGroup;
  if (resolvedLegalGroup === undefined) {
    const allowed = filters.allowedLegalGroups || getUserAllowedLegalGroups();
    if (allowed && allowed.length > 0) {
      resolvedLegalGroup = allowed;
    }
  }

  return {
    period:              periodVal,
    period_name:         periodVal,
    compare_period:      comparePeriodVal,
    compare_period_name: comparePeriodVal,
    as_on_date:          active(filters.asOnDate || filters.period),
    currency:            active(filters.currency),
    legal_group_id:      resolvedLegalGroup,
    legal_entity_id:     toActiveHierarchy(filters.legalEntity ?? filters.legalEntityId ?? filters.legal_entity_id),
    parent_division_id:  toActiveHierarchy(filters.parentDivision ?? filters.parentDivisionId ?? filters.parent_division_id),
    subdivision_id:      toActiveHierarchy(filters.subdivision ?? filters.subdivisionId ?? filters.subdivision_id),
    ledger:              active(filters.ledger),
    section:             active(filters.section),
    sub_section:         active(filters.subSection),
    account_code:        active(filters.accountCode),
    drilldown:           active(filters.drilldown),
  };
}



/* ══════════════════════════════════════════════════════════════════════
   EXPORT HELPER
══════════════════════════════════════════════════════════════════════ */

/**
 * Trigger a file download for Balance Sheet export.
 * @param {'excel'|'pdf'} format
 * @param {'summary'|'subdivision'} section  Which export endpoint to call
 * @param {object} filters — current applied filters
 * @returns {Promise}
 */
export function exportBS(format = 'excel', section = 'summary', filters = {}) {
  const token = localStorage.getItem('finsight_token') || localStorage.getItem('token');
  const base  = buildBSParams(filters);
  const params = { ...base, format };

  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== null)
  ).toString();

  const endpoint = section === 'subdivision' ? '/api/bs/subdivision/export' : '/api/bs/summary/export';
  const url = `${API_BASE}${endpoint}${qs ? `?${qs}` : ''}`;
  const ext = format === 'excel' ? 'xlsx' : 'pdf';
  const filename = `bs_${section}_export.${ext}`;

  if (token) {
    return fetch(url, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => {
        if (!res.ok) throw new Error(`Export failed: ${res.status} ${res.statusText}`);
        return res.blob();
      })
      .then((blob) => {
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(objectUrl);
      });
  } else {
    // Demo mode — open URL directly (browser will handle download prompt)
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return Promise.resolve();
  }
}

/* ══════════════════════════════════════════════════════════════════════
   PUBLIC API FUNCTIONS
══════════════════════════════════════════════════════════════════════ */

/**
 * GET /api/bs/filter-options
 * Returns available filter options: periods, currencies, ledgers, legal_entities.
 *
 * @param {object} params  Optional: { analysis_code }
 * @returns {{ periods, currencies, legal_entities, ledgers, sections, sub_sections }}
 */
export async function fetchBSFilters(params = {}) {
  const apiParams = {
    ...buildBSParams(params),
  };
  // When discovering filter options (not cascading on a specific legal group selection),
  // NEVER send legal_group_id so the backend returns all legal groups authorized for the user
  if (!params.isCascade || !params.legalGroup || (Array.isArray(params.legalGroup) && params.legalGroup.includes('All')) || params.legalGroup === 'All') {
    delete apiParams.legal_group_id;
  }
  if (params.analysisCode) apiParams.analysis_code = params.analysisCode;

  let raw;
  try {
    raw = await apiCall('/api/bs/filter-options', apiParams);
  } catch (err) {
    if (err?.status === 404) {
      raw = await apiCall('/api/bs/filters', apiParams);
    } else {
      throw err;
    }
  }
  // DEV-only: log raw filters response for debugging. Fires once per real request
  // (StrictMode double-invoke is deduped at the apiCall cache level).
  if (import.meta.env.DEV) console.log('[bsApi] fetchBSFilters raw:', raw);

  // Unwrap envelope if present
  const unwrap = (r) => {
    if (!r || typeof r !== 'object') return r;
    if (r.periods !== undefined)     return r;      // already unwrapped
    if (r.data && typeof r.data === 'object' && !Array.isArray(r.data)) return r.data;
    if (r.result && typeof r.result === 'object')  return r.result;
    return r;
  };

  const res = unwrap(raw) || {};
  let leList = res.legal_entities || [];
  if (!Array.isArray(leList)) leList = [];
  
  // Normalize to {id, name} — the backend returns {value, label} objects;
  // the static LEGAL_ENTITIES list uses {id, name}. Handle both formats here
  // so that cascade-returned entities are never silently dropped.
  const valid = leList
    .map(e => {
      if (typeof e === 'string') return { name: e };
      return {
        id:   e.id   !== undefined ? e.id   : e.value,
        name: e.name !== undefined ? e.name : e.label,
      };
    })
    .filter(e => e && e.name && e.name.toLowerCase() !== 'all' && e.id !== '' && e.id !== 'All');

  const map = new Map();
  const dbIds = new Set();

  // First, add all active database entities with their real database IDs
  valid.forEach(item => {
    const id = (item.id !== undefined && item.id !== '' && !isNaN(Number(item.id)))
      ? Number(item.id)
      : (item.name.toLowerCase() === 'fj group' ? 1 : 99);
    map.set(item.name.toLowerCase(), { id, name: item.name });
    dbIds.add(id);
  });

  // Second, add master entities that are NOT yet in the database, offset by +100 so their IDs never collide with database IDs (e.g. ID 1)
  // On cascade calls (isCascade=true) the backend already restricts to the selected hierarchy,
  // so skip the static merge to avoid reintroducing entities from other Legal Groups.
  // Only fall back to static masterData LEGAL_ENTITIES if the backend returned no entities at all (e.g. offline dev / mock mode)
  if (valid.length === 0 && !params.isCascade) {
    LEGAL_ENTITIES.forEach(le => {
      if (!map.has(le.name.toLowerCase())) {
        const uniqueId = dbIds.has(le.id) ? (100 + Number(le.id)) : Number(le.id);
        map.set(le.name.toLowerCase(), { id: uniqueId, name: le.name });
        dbIds.add(uniqueId);
      }
    });
  }

  res.legal_entities = Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));

  let lgList = res.legal_groups || [];
  if (Array.isArray(lgList)) {
    const extractedIds = lgList
      .map(g => (typeof g === 'object' && g !== null ? (g.id !== undefined ? g.id : g.value) : g))
      .filter(id => id !== undefined && id !== null && id !== 'All' && !isNaN(Number(id)))
      .map(Number);
    if (extractedIds.length > 0) {
      _cachedAllowedLegalGroups = extractedIds;
    }

    res.legal_groups = lgList.map(g => {
      if (typeof g === 'string') {
        const upper = g.toUpperCase();
        const dName = upper.includes('RKME') ? 'RKME Group (Raphael Khlat)' : (upper.includes('FJ') ? 'FJ Group' : g);
        return { id: g, name: dName };
      }
      const rawId = g.id !== undefined ? g.id : g.value;
      const rawName = g.name !== undefined ? g.name : g.label;
      const upper = String(rawName || '').toUpperCase();
      const displayName = upper.includes('FJ') ? 'FJ Group' : (upper.includes('RKME') ? 'RKME Group (Raphael Khlat)' : rawName);
      return { id: rawId, name: displayName };
    });
  }

  if (Array.isArray(res.parent_divisions)) {
    res.parent_divisions = res.parent_divisions.map(d => {
      if (typeof d === 'string') return { id: d, name: d };
      return {
        id: d.id !== undefined ? d.id : d.value,
        name: d.name !== undefined ? d.name : d.label,
      };
    });
  }

  if (Array.isArray(res.subdivisions)) {
    res.subdivisions = res.subdivisions.map(s => {
      if (typeof s === 'string') return { id: s, name: s };
      return {
        id: s.id !== undefined ? s.id : s.value,
        name: s.name !== undefined ? s.name : s.label,
      };
    });
  }

  return res;
}

/**
 * GET /api/bs/summary
 * Consolidated Balance Sheet for a single accounting period.
 * Hierarchical: section → sub_section → accounts.
 *
 * @param {object} filters  Applied filter state
 * @returns {{ period, period_name, currency, sections, grand_total, balance_status, balance_variance }}
 */
export async function fetchBSSummary(filters) {
  const res = await apiCall('/api/bs/summary', buildBSParams(filters));
  // Backend returns { status: 'ok', data: {...} } — unwrap .data
  return res?.data ?? res;
}

/**
 * GET /api/bs/subdivision
 * Per-subdivision balance sheet rows for a given period and currency.
 * Paginated, sortable, and filterable.
 *
 * @param {object} filters  Applied filter state
 * @param {object} pageOpts  Optional: { page, page_size, sort_by, sort_dir }
 * @returns {{ period, currency, pagination, data: [...] }}
 */
export async function fetchBSSubDivision(filters, pageOpts = {}) {
  const params = {
    ...buildBSParams(filters),
    page:      pageOpts.page      ?? 1,
    page_size: pageOpts.page_size ?? 50,
    sort_by:   pageOpts.sort_by   ?? 'sub_division_name',
    sort_dir:  pageOpts.sort_dir  ?? 'asc',
  };
  const res = await apiCall('/api/bs/subdivision', params);
  return res?.data ?? res;
}

/**
 * GET /api/bs/trend
 * Multi-period time series for a GL account or section.
 * At least one of account_code or section must be provided.
 *
 * @param {object} filters  Applied filter state (must include currency, section or accountCode)
 * @returns {{ currency, series: [...], summary: {...} }}
 */
export async function fetchBSTrend(filters) {
  const base = buildBSParams(filters);

  // Trend requires at least section or account_code — default to APPLICATION OF FUNDS
  if (!base.account_code && !base.section) {
    base.section = 'APPLICATION OF FUNDS';
  }

  const params = {
    currency:     base.currency,
    section:      base.section,
    account_code: base.account_code,
    sub_section:  base.sub_section,
    ledger:       base.ledger,
    from_period:  filters.fromPeriod || undefined,
    to_period:    base.period,         // use selected period as end
    granularity:  filters.granularity || 'monthly',
  };

  const res = await apiCall('/api/bs/trend', params);
  return res?.data ?? res;
}

function formatPeriod(periodStr) {
  if (!periodStr) return '';
  const parts = periodStr.split('-');
  if (parts.length !== 2) return periodStr;
  const year = parts[0].slice(-2);
  const m = parseInt(parts[1], 10);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'June', 'July', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];
  return `${months[m - 1]} ${year}`;
}

/**
 * Fetch 6 consecutive monthly balance sheet summaries ending at filters.period
 * and compute multi-series metrics: Total Assets, Total Liabilities, Total Equity.
 */
export async function fetchBS6MonthTrend(filters = {}, availablePeriods = []) {
  const _now = new Date();
  const _defaultPeriod = `${_now.getFullYear()}-${String(_now.getMonth() + 1).padStart(2, '0')}`;
  const selectedPeriod = filters.period || (availablePeriods[0] && (typeof availablePeriods[0] === 'object' ? availablePeriods[0].period : availablePeriods[0])) || _defaultPeriod;
  const normPeriods = availablePeriods.map(p => typeof p === 'object' ? p.period : p).filter(Boolean);

  let targetPeriods = [];
  const idx = normPeriods.indexOf(selectedPeriod);
  if (idx !== -1) {
    targetPeriods = normPeriods.slice(idx, idx + 6).reverse(); // chronological (oldest to newest)
  } else {
    // Fallback: calculate 6 calendar months backwards from selectedPeriod.
    // This path is only reached when selectedPeriod is not in availablePeriods.
    // Period 13 codes always exist in availablePeriods when data is loaded, so
    // this loop is only exercised for normal month codes (1-12).
    const [yStr, mStr] = selectedPeriod.split('-');
    const nowYear = new Date().getFullYear();
    let curY = parseInt(yStr, 10) || nowYear;
    let curM = parseInt(mStr, 10);
    if (!curM || curM > 12) curM = 12; // clamp; Period 13 never reaches here
    for (let i = 0; i < 6; i++) {
      const pStr = `${curY}-${String(curM).padStart(2, '0')}`;
      targetPeriods.unshift(pStr);
      curM--;
      if (curM === 0) {
        curM = 12;
        curY--;
      }
    }
  }

  // Fetch summaries in parallel
  const summaries = await Promise.all(
    targetPeriods.map(p => fetchBSSummary({ ...filters, period: p }).catch(() => null))
  );

  // Extract metrics & compute MoM changes
  const series = targetPeriods.map((p, i) => {
    const s = summaries[i];
    let totalAssets = 0;
    let nonCurrentLiab = 0;
    let currentLiab = 0;
    let totalEquity = 0;
    let longTermBorrowings = 0;
    let shortTermBorrowings = 0;

    if (s?.sections) {
      s.sections.forEach(sec => {
        const secName = (sec.name || '').toUpperCase();
        if (secName.includes('APPLICATION OF FUNDS')) {
          totalAssets = Math.abs(sec.total ?? 0);
        }
        (sec.sub_sections || []).forEach(sub => {
          const subName = (sub.name || sub.sub_section || '').toUpperCase();
          const subTotal = Math.abs(sub.total ?? sub.sub_total ?? 0);
          if (subName.includes('EQUITY')) {
            totalEquity = subTotal;
          } else if (subName.includes('NON CURRENT LIABILITIES') || subName.includes('NON-CURRENT LIABILITIES')) {
            nonCurrentLiab = subTotal;
          } else if (subName.includes('CURRENT LIABILITIES')) {
            currentLiab = subTotal;
          }
          (sub.accounts || []).forEach(acct => {
            const code = String(acct.account_code || '');
            const name = (acct.account_name || '').toUpperCase();
            const amt = Math.abs(acct.balance_amount ?? 0);
            if (code === '920001' || (name.includes('LONG TERM') && (name.includes('LOAN') || name.includes('BORROW')))) {
              longTermBorrowings += amt;
            } else if (code === '920004' || (name.includes('SHORT TERM') && (name.includes('LOAN') || name.includes('BORROW')))) {
              shortTermBorrowings += amt;
            }
          });
        });
      });
      let totalLiabilities = nonCurrentLiab + currentLiab;
      if (totalLiabilities === 0 && totalEquity > 0) {
        const sourcesSec = s.sections.find(sec => (sec.name || '').toUpperCase().includes('SOURCES OF FUNDS'));
        if (sourcesSec?.total) {
          totalLiabilities = Math.max(0, Math.abs(sourcesSec.total) - totalEquity);
        }
      }
      if (totalAssets === 0 && (totalLiabilities > 0 || totalEquity > 0)) {
        totalAssets = totalLiabilities + totalEquity;
      }
      const totalDebt = longTermBorrowings + shortTermBorrowings;
      const debtToEquity = totalEquity > 0 ? (totalDebt / totalEquity) : null;
      const liabilityToEquity = totalEquity > 0 ? (totalLiabilities / totalEquity) : null;

      return {
        period: formatPeriod(p),
        period_code: p,
        totalAssets,
        totalLiabilities,
        totalEquity,
        nonCurrentLiab,
        currentLiab,
        debtToEquity,
        liabilityToEquity,
        summary: s,
      };
    }

    return {
      period: formatPeriod(p),
      period_code: p,
      totalAssets: 0,
      totalLiabilities: 0,
      totalEquity: 0,
      nonCurrentLiab: 0,
      currentLiab: 0,
      debtToEquity: null,
      liabilityToEquity: null,
      summary: null,
    };
  });

  // Calculate MoM for each period
  series.forEach((curr, i) => {
    if (i === 0) {
      curr.assetsMoM = 0;
      curr.assetsMoMPct = null;
      curr.liabMoM = 0;
      curr.liabMoMPct = null;
      curr.equityMoM = 0;
      curr.equityMoMPct = null;
    } else {
      const prev = series[i - 1];
      curr.assetsMoM = curr.totalAssets - prev.totalAssets;
      curr.assetsMoMPct = prev.totalAssets ? (curr.assetsMoM / prev.totalAssets) * 100 : null;
      curr.liabMoM = curr.totalLiabilities - prev.totalLiabilities;
      curr.liabMoMPct = prev.totalLiabilities ? (curr.liabMoM / prev.totalLiabilities) * 100 : null;
      curr.equityMoM = curr.totalEquity - prev.totalEquity;
      curr.equityMoMPct = prev.totalEquity ? (curr.equityMoM / prev.totalEquity) * 100 : null;
    }
  });

  const latest = series[series.length - 1] || {};
  const earliest = series[0] || {};
  const summary = {
    assetsChange: (latest.totalAssets || 0) - (earliest.totalAssets || 0),
    assetsPct: earliest.totalAssets ? (((latest.totalAssets || 0) - earliest.totalAssets) / earliest.totalAssets) * 100 : null,
    liabChange: (latest.totalLiabilities || 0) - (earliest.totalLiabilities || 0),
    liabPct: earliest.totalLiabilities ? (((latest.totalLiabilities || 0) - earliest.totalLiabilities) / earliest.totalLiabilities) * 100 : null,
    equityChange: (latest.totalEquity || 0) - (earliest.totalEquity || 0),
    equityPct: earliest.totalEquity ? (((latest.totalEquity || 0) - earliest.totalEquity) / earliest.totalEquity) * 100 : null,
  };

  return {
    series,
    summary,
    startPeriod: targetPeriods[0] ? formatPeriod(targetPeriods[0]) : '',
    endPeriod: targetPeriods[targetPeriods.length - 1] ? formatPeriod(targetPeriods[targetPeriods.length - 1]) : '',
  };
}

/**
 * GET /api/bs/drilldown
 * All subdivisions contributing to one GL account for a given period.
 *
 * @param {object} filters  Must include: period, currency, accountCode
 * @returns {{ period, account_code, account_name, consolidated_balance, data: [...] }}
 */
export async function fetchBSDrilldown(filters) {
  const periodVal = filters.period ? (String(filters.period).match(/^(\d{4}-\d{2})/)?.[1] || filters.period) : undefined;

  // Helper: strip 'All' sentinel values the same way buildBSParams does
  const active = (val) => {
    if (Array.isArray(val)) {
      const f = val.filter(v => v !== 'All' && v !== 'all');
      return f.length > 0 ? f : undefined;
    }
    return val && val !== 'All' && val !== 'all' ? val : undefined;
  };

  const activeLG = active(filters.legalGroup);
  const resolvedLG = activeLG !== undefined ? activeLG : (filters.allowedLegalGroups || getUserAllowedLegalGroups());

  const accountCodes = String(filters.accountCode || '')
    .split(',')
    .map(c => c.trim())
    .filter(Boolean);

  const baseParams = {
    period:             periodVal,
    period_name:        periodVal,
    currency:           filters.currency,
    ledger:             filters.ledger || undefined,
    sort_by:            filters.sortBy  || 'balance_amount',
    sort_dir:           filters.sortDir || 'desc',
    // Pass user-selected entity filters so the drilldown is scoped correctly
    legal_group_id:     resolvedLG,
    legal_entity_id:    active(filters.legalEntity),
    parent_division_id: active(filters.parentDivision),
    subdivision_id:     active(filters.subdivision),
  };

  let raw;
  let mergedMultiRows = null;
  let mergedMultiTotal = null;

  if (accountCodes.length > 1) {
    const responses = await Promise.all(
      accountCodes.map(code => apiCall('/api/bs/drilldown', { ...baseParams, account_code: code }))
    );
    const unwrapped = responses.map(r => r?.data ?? r).filter(Boolean);
    raw = unwrapped.find(r => r && typeof r === 'object' && !Array.isArray(r)) || {};
    mergedMultiRows = unwrapped.flatMap(r => (Array.isArray(r) ? r : (r?.data ?? r?.rows ?? [])));
    mergedMultiRows.sort((a, b) => Math.abs(Number(b.balance_amount) || 0) - Math.abs(Number(a.balance_amount) || 0));
    mergedMultiTotal = unwrapped.reduce((s, r) => {
      if (Array.isArray(r)) return s + r.reduce((rs, row) => rs + (Number(row.balance_amount) || 0), 0);
      const t = r.consolidated_balance ?? r.total_amount;
      if (t !== undefined && t !== null) return s + Number(t);
      const rowsArr = r.data ?? r.rows ?? [];
      return s + rowsArr.reduce((rs, row) => rs + (Number(row.balance_amount) || 0), 0);
    }, 0);
  } else {
    const res = await apiCall('/api/bs/drilldown', { ...baseParams, account_code: accountCodes[0] ?? filters.accountCode });
    raw = res?.data ?? res;
    if (import.meta.env.DEV) console.log('[bsApi] fetchBSDrilldown raw response:', JSON.stringify(raw, null, 2)?.slice(0, 2000));
    if (!raw || typeof raw !== 'object') return raw;
  }

  // Normalise live-backend field names → frontend-expected names.
  // Backend (bs_repo.py fetch_bs_drilldown) returns:
  //   { period, currency, account_code, account_name, section, sub_section,
  //     total_amount, subdivision_count, rows: [{sub_division_id, sub_division_code,
  //     sub_division_name, parent_division, business_unit, balance_amount, dr_cr}] }
  // DrilldownModal reads:
  //   data.data (rows), data.consolidated_balance, data.period_name,
  //   row.ledger_code, row.abs_pct_of_total

  const isArr = mergedMultiRows !== null ? false : Array.isArray(raw);
  const sourceRows = mergedMultiRows !== null ? mergedMultiRows : (isArr ? raw : (raw.data ?? raw.rows ?? []));
  const totalAmt = mergedMultiTotal !== null ? mergedMultiTotal : (raw.consolidated_balance ?? raw.total_amount ?? (isArr ? sourceRows.reduce((sum, r) => sum + (Number(r.balance_amount) || 0), 0) : 0));

  const normRows = sourceRows.map((row) => {
    const amt = Number(row.balance_amount) || 0;
    const isOpposing = totalAmt !== 0 ? (totalAmt > 0 ? amt < 0 : amt > 0) : amt < 0;
    const resolvedDrCr = isOpposing
      ? (totalAmt >= 0 ? 'CR' : 'DR')
      : (row.dr_cr || row.debit_credit || row.dc_indicator || (amt < 0 ? 'CR' : 'DR'));

    return {
      ...row,
      balance_amount: amt,
      // Normalise legal entity variations
      legal_entity_name: row.legal_entity_name || row.legal_entity || row.entity_name || row.entity || '',
      // Normalise subdivision name variations
      sub_division_name: row.sub_division_name || row.subdivision_name || row.subdiv_name || row.name || row.subdivision || '',
      sub_division_code: row.sub_division_code || row.subdivision_code || row.subdiv_code || row.code || '',
      sub_division_id:   row.sub_division_id   || row.subdivision_id   || row.subdiv_id   || row.id   || '',
      // DR/CR indicator
      dr_cr: resolvedDrCr,
      is_opposing: isOpposing,
      // Parent division / ledger
      parent_division: row.parent_division || row.parent_div || row.division || '',
      ledger_code: row.ledger_code || row.ledger || row.parent_division || row.parent_div || row.business_unit || '\u2014',
      // Percentage bar
      abs_pct_of_total: totalAmt !== 0
        ? Math.round((Math.abs(amt) / Math.abs(totalAmt)) * 100 * 10) / 10
        : 0,
    };
  });

  return {
    ...(isArr ? {} : raw),
    account_code:         filters.accountCode,
    account_name:         raw.account_name || filters.accountName || 'Unknown Account',
    consolidated_balance: totalAmt,
    data:                 normRows,
    period_name:          raw.period_name || raw.period || filters.period,
  };
}

/**
 * GET /api/bs/reconciliation
 * Period-wise Balance Sheet reconciliation.
 * Returns BALANCED / VARIANCE status per period and currency.
 *
 * @param {object} filters  Optional: { currency, fromPeriod, toPeriod }
 * @returns {Array<{ period, period_name, currency, sources_total, applications_total, net_variance, balance_status }>}
 */
export async function fetchBSReconciliation(filters = {}) {
  const params = {
    currency:    filters.currency || undefined,
    from_period: filters.fromPeriod  || undefined,
    to_period:   filters.toPeriod    || undefined,
  };
  const res = await apiCall('/api/bs/reconciliation', params);
  // May be { status: 'ok', data: [...] } or a plain array
  const raw = res?.data ?? res;
  if (!Array.isArray(raw)) return [];

  // Normalise live-backend field names → frontend-expected names.
  // Backend schema (bs_schema.py BSReconciliationRow):
  //   period_code, period_name, currency_code, status,
  //   sources_total, applications_total, combined_total, absolute_variance
  // Frontend (BalanceSheet.jsx) reads:
  //   period, period_name, currency, balance_status, net_variance,
  //   sources_total, applications_total
  return raw.map((row) => ({
    // Pass through all original fields first
    ...row,
    // Map backend names → frontend names (no-op if already correct / mock data)
    period:         row.period         ?? row.period_code,
    currency:       row.currency       ?? row.currency_code,
    balance_status: row.balance_status ?? (row.status === 'BALANCED' ? 'BALANCED' : 'UNBALANCED'),
    net_variance:   row.net_variance   ?? row.absolute_variance,
  }));
}


/**
 * Balance Sheet Month-on-Month: fetches /api/bs/summary for every period
 * that belongs to the requested year in parallel and merges the results into
 * a single MoM-ready structure.  NO backend change required.
 *
 * @param {object} filters
 *   filters.year       - e.g. '2026'
 *   filters.allPeriods - full period list from filterOptions (discovers months)
 *   (all standard BS filters are forwarded to each per-month request)
 *
 * @returns {{
 *   months:   string[],   // display labels e.g. ['Jan-26','Feb-26',...]
 *   periods:  string[],   // period codes   e.g. ['2026-01','2026-02',...]
 *   sections: Array<{
 *     name:        string,
 *     subSections: Array<{
 *       name:     string,
 *       accounts: Array<{ account_code, account_name, monthly: number[], momPct: (number|null)[] }>,
 *       monthly:  number[],
 *       momPct:   (number|null)[],
 *     }>,
 *     monthly: number[],
 *     momPct:  (number|null)[],
 *   }>,
 * }}
 */
export async function fetchBSSummaryMoM(filters = {}) {
  const year = String(filters.year || new Date().getFullYear());
  const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const formatMoMPeriodLabel = (periodCode, existingName) => {
    const m = String(periodCode || '').match(/^(\d{4})-(\d{2})$/);
    if (m) {
      const idx = parseInt(m[2], 10) - 1;
      if (idx >= 0 && idx < 12) return `${shortMonths[idx]} ${m[1].slice(-2)}`;
    }
    if (existingName && !/^\d{4}-\d{2}$/.test(String(existingName))) {
      return String(existingName).replace(/-/g, ' ');
    }
    return String(periodCode || existingName || '');
  };

  // 1. Determine which period codes belong to the requested year (months 01-12 only)
  const allPeriods = (filters.allPeriods || []).map(p =>
    typeof p === 'object'
      ? { period: String(p.period || ''), period_name: formatMoMPeriodLabel(p.period, p.period_name) }
      : { period: String(p), period_name: formatMoMPeriodLabel(p) }
  );

  const yearPeriods = allPeriods
    .filter(p => {
      if (!p.period) return false;
      const [y, m] = p.period.split('-');
      return y === year && m && Number(m) >= 1 && Number(m) <= 12;
    })
    .sort((a, b) => a.period.localeCompare(b.period));

  if (yearPeriods.length === 0) {
    return { months: [], periods: [], sections: [] };
  }

  // 2. Fetch all months in parallel (each is independently cached by apiCall)
  const baseFilters = { ...filters };
  delete baseFilters.year;
  delete baseFilters.allPeriods;
  delete baseFilters.period;
  delete baseFilters.comparePeriod;

  const results = await Promise.all(
    yearPeriods.map(p =>
      fetchBSSummary({ ...baseFilters, period: p.period })
        .then(data => ({ period: p.period, period_name: p.period_name, data }))
        .catch(() => ({ period: p.period, period_name: p.period_name, data: null }))
    )
  );

  const months  = results.map(r => formatMoMPeriodLabel(r.period, r.period_name));
  const periods = results.map(r => r.period);
  const n       = results.length;

  // 3. Collect union of all account entries seen across all months (preserve order)
  // Match buildStatementData sign & grouping rules:
  //   - SOURCES OF FUNDS (Liabilities & Equity) are credit-normal (stored negative in DB) -> negate to display positive
  //   - Group by (section, sub_section, account_name) and merge multiple account_codes with ','
  const accountOrder   = [];
  const accountMeta    = new Map(); // key → { account_code, account_name, section, sub_section }
  const accountByMonth = new Map(); // key → number[n]

  for (let mi = 0; mi < n; mi++) {
    const secs = results[mi].data?.sections ?? results[mi].data ?? [];
    for (const sec of secs) {
      const secName  = sec.name || 'UNCLASSIFIED';
      const secUpper = String(secName).toUpperCase();
      for (const subsec of (sec.sub_sections ?? [])) {
        const subName  = subsec.name || subsec.sub_section || 'OTHER';
        const subUpper = String(subName).toUpperCase();
        const isCreditNormal =
          secUpper.includes('SOURCES') ||
          subUpper.includes('LIABILIT') ||
          subUpper.includes('EQUITY');
        const sign = isCreditNormal ? -1 : 1;

        for (const acc of (subsec.accounts ?? [])) {
          const accName = String(acc.account_name || acc.account_code || 'Unknown').trim();
          const accCode = String(acc.account_code || '').trim();
          const key = `${secName}::${subName}::${accName}`;

          if (!accountMeta.has(key)) {
            accountOrder.push(key);
            accountMeta.set(key, {
              account_code: accCode,
              account_name: accName,
              section:      secName,
              sub_section:  subName,
            });
            accountByMonth.set(key, Array(n).fill(0));
          } else if (accCode) {
            const meta = accountMeta.get(key);
            const existingCodes = meta.account_code ? meta.account_code.split(',') : [];
            if (!existingCodes.includes(accCode)) {
              meta.account_code = [...existingCodes, accCode].filter(Boolean).join(',');
            }
          }
          accountByMonth.get(key)[mi] += sign * (Number(acc.balance_amount) || 0);
        }
      }
    }
  }

  // Helper: MoM % array (null for first month or when prev === 0)
  const momPctArr = vals =>
    vals.map((v, i) => {
      if (i === 0) return null;
      const prev = vals[i - 1];
      if (prev === 0) return null;
      return Math.round(((v - prev) / Math.abs(prev)) * 1000) / 10;
    });

  // Helper: sum monthly values across a list of account keys
  const sumMonthly = keys => {
    const t = Array(n).fill(0);
    for (const key of keys) {
      const v = accountByMonth.get(key) || [];
      for (let i = 0; i < n; i++) t[i] += v[i] || 0;
    }
    return t;
  };

  // 4. Re-group into section → sub_section → accounts (preserving first-seen order)
  const sectionOrder = [];
  const sectionMap   = new Map(); // name → { subOrder, subSections: Map<name, key[]> }

  for (const key of accountOrder) {
    const { section, sub_section } = accountMeta.get(key);
    if (!sectionMap.has(section)) {
      sectionOrder.push(section);
      sectionMap.set(section, { subOrder: [], subSections: new Map() });
    }
    const se = sectionMap.get(section);
    if (!se.subSections.has(sub_section)) {
      se.subOrder.push(sub_section);
      se.subSections.set(sub_section, []);
    }
    se.subSections.get(sub_section).push(key);
  }

  const sections = sectionOrder.map(sName => {
    const { subOrder, subSections } = sectionMap.get(sName);
    const allKeys    = subOrder.flatMap(ss => subSections.get(ss));
    const secMonthly = sumMonthly(allKeys);

    const subSectionsList = subOrder.map(ssName => {
      const keys    = subSections.get(ssName);
      const monthly = sumMonthly(keys);
      return {
        name: ssName,
        accounts: keys.map(key => ({
          ...accountMeta.get(key),
          monthly:      accountByMonth.get(key),
          momPct:       momPctArr(accountByMonth.get(key)),
        })),
        monthly,
        momPct: momPctArr(monthly),
      };
    });

    return {
      name:        sName,
      subSections: subSectionsList,
      monthly:     secMonthly,
      momPct:      momPctArr(secMonthly),
    };
  });

  return { months, periods, sections };
}
