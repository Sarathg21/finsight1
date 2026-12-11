import { useState, useEffect, useCallback, useMemo, useRef, Fragment } from 'react';
import { createPortal } from 'react-dom';
import {
  LineChart, Line, XAxis, YAxis,
  CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell,
} from 'recharts';
import {
  fetchBSFilters,
  fetchBSSummary,
  fetchBSSubDivision,
  fetchBSTrend,
  fetchBSDrilldown,
  fetchBSReconciliation,
  exportBS,
  fetchBS6MonthTrend,
  fetchBSSummaryMoM,
} from '../services/bsApi';
import {
  exportTrendToExcel,
  exportTrendToPDF,
  exportCompositionToExcel,
  exportCompositionToPDF,
  exportStatementToExcel,
  exportStatementToPDF,
  exportSubDivisionToExcel,
  exportSubDivisionToPDF,
  exportDrilldownToExcel,
  exportDrilldownToPDF,
  exportMoMToExcel,
  exportMoMToPDF,
} from '../utils/bsExport';
import { C } from '../utils/theme';
import { useAuth } from '../context/AuthContext';
import useFullscreen from '../hooks/useFullscreen';
import FullscreenToggleButton from '../components/Common/FullscreenToggleButton';
import DataEntryBanner from '../components/Common/DataEntryBanner';
// Calendar and ChevronDown removed -- PeriodDropdown uses native <select>
// MultiSelectDropdown replaced by inline MultiSelect (matches Sales Revenue style)

/* ══════════════════════════════════════════════════════════════════════
   CONSTANTS & DEFAULTS
══════════════════════════════════════════════════════════════════════ */

const DEFAULT_FILTERS = {
  period:        '',
  asOnDate:      '',
  comparePeriod: '',
  compareDate:   '',
  currency:      'AED',
  legalGroup:    ['All'],
  legalEntity:   ['All'],
  parentDivision:['All'],
  subdivision:   ['All'],
  ledger:        '',
};

/* ======================================================================
   PERIOD DROPDOWN  (replaces CalendarFilter -- no new Date(), no calendar)
   Renders available accounting periods (incl. Period 13) as a <select>.
     value    = period code  e.g. '2026-06' | '2026-13' | ''
     onChange = (periodCode: string) => void
     periods  = [{period, period_name}, ...] or plain strings from API
====================================================================== */

function PeriodDropdown({
  id,
  value,
  onChange,
  allowNone = false,
  periods = [],
  disabled = false,
  placeholder = 'Select month',
  width = 140,
}) {
  // Derive display label for the currently selected period
  const displayLabel = (() => {
    if (!value) return allowNone ? 'None' : placeholder;
    const found = periods.find(p => (typeof p === 'object' ? p.period : p) === value);
    if (found && typeof found === 'object' && found.period_name) return found.period_name;
    return formatPeriodCode(value);
  })();

  return (
    <div style={{ position: 'relative', display: 'inline-block', minWidth: width }}>
      <select
        id={id}
        disabled={disabled}
        value={value || ''}
        onChange={e => onChange(e.target.value)}
        style={{
          appearance: 'none',
          padding: '0 28px 0 9px',
          fontSize: '0.76rem',
          fontWeight: 600,
          color: value ? '#1e293b' : '#64748b',
          background: '#fff',
          border: `1px solid ${disabled ? '#e2e8f0' : '#cbd5e1'}`,
          borderRadius: 7,
          cursor: disabled ? 'not-allowed' : 'pointer',
          outline: 'none',
          height: 32,
          minWidth: width,
          width: '100%',
          backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%2394a3b8' d='M6 8L1 3h10z'/%3E%3C/svg%3E\")",
          backgroundRepeat: 'no-repeat',
          backgroundPosition: 'right 8px center',
          boxSizing: 'border-box',
          opacity: disabled ? 0.6 : 1,
        }}
        title={`Selected: ${displayLabel}`}
      >
        {allowNone && <option value="">None</option>}
        {!value && !allowNone && (
          <option value="" disabled>{placeholder}</option>
        )}
        {periods.map(p => {
          const code = typeof p === 'object' ? p.period : p;
          const name = typeof p === 'object'
            ? (p.period_name || formatPeriodCode(code))
            : formatPeriodCode(code);
          return <option key={code} value={code}>{name}</option>;
        })}
      </select>
    </div>
  );
}


/* ══════════════════════════════════════════════════════════════════════
   SHARED STYLES  (mirror PLAnalytics.jsx)
══════════════════════════════════════════════════════════════════════ */

const selStyle = {
  appearance: 'none', padding: '6px 28px 6px 10px',
  fontSize: '0.78rem', fontWeight: 500, color: '#334155',
  background: '#fff', border: `1px solid ${C.border}`,
  borderRadius: 7, cursor: 'pointer', outline: 'none', width: '100%',
  backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%2394a3b8' d='M6 8L1 3h10z'/%3E%3C/svg%3E")`,
  backgroundRepeat: 'no-repeat', backgroundPosition: 'right 8px center',
};

const TH = {
  padding: '10px 12px', textAlign: 'right', fontSize: '0.72rem',
  fontWeight: 700, color: '#1e3a8a', background: '#f8fafc',
  borderBottom: '2px solid #e2e8f0', whiteSpace: 'nowrap',
};
const TH_L = { ...TH, textAlign: 'left' };
const TD   = { padding: '8px 12px', textAlign: 'right', fontSize: '0.74rem', color: '#334155', borderBottom: '1px solid #f1f5f9' };
const TD_L = { ...TD, textAlign: 'left', color: C.navy };

/* ══════════════════════════════════════════════════════════════════════
   NUMBER FORMATTERS
══════════════════════════════════════════════════════════════════════ */

const fmtNum = (v, currency = 'AED') => {
  if (v === null || v === undefined) return '—';
  const n = Number(v);
  if (isNaN(n)) return v;
  return n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
};

const fmtKPI = (v, currency = 'AED') => {
  if (v === null || v === undefined) return '—';
  const n = Math.abs(Number(v));
  if (isNaN(n)) return v;
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000)     return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000)         return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString('en-US', { maximumFractionDigits: 0 });
};

const fmtAxisNum = (v) => {
  if (v === 0) return '0';
  const n = Math.abs(v);
  if (n >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000)     return `${(v / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000)         return `${(v / 1_000).toFixed(0)}K`;
  return String(v);
};

const fmtPct = (v) =>
  v !== null && v !== undefined ? `${Number(v).toFixed(2)}%` : '—';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Returns true for accounting periods beyond month 12 (e.g. '2026-13')
const isExtendedPeriod = (str) => {
  const m = String(str || '').match(/^(\d{4})-(\d{2,})$/);
  return m ? parseInt(m[2], 10) > 12 : false;
};

const formatPeriodCode = (periodCode, periodName) => {
  // Always prefer the backend-supplied period_name (e.g. "Jan-26", "Period 13-26")
  if (periodName) return periodName;
  if (!periodCode) return '\u2014';
  const m = String(periodCode).match(/^(\d{4})-(\d{2})$/);
  if (!m) return String(periodCode);
  const num = parseInt(m[2], 10);
  const yr  = m[1].slice(-2);               // 2-digit year, e.g. "26"
  if (num >= 1 && num <= 12) return `${MONTH_NAMES[num - 1]}-${yr}`;
  return `Period ${num}-${yr}`;             // e.g. "Period 13-26"
};

// Converts period code to month-end date string for API compat.
// Period 13+ returns the period code as-is (no calendar math possible).
const periodToDate = (period) => {
  if (!period) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(period))) return String(period);
  if (isExtendedPeriod(period)) return String(period);
  const m = String(period).match(/^(\d{4})-(\d{2})$/);
  if (m) {
    const y   = parseInt(m[1], 10);
    const mon = parseInt(m[2], 10);
    const lastDay = new Date(y, mon, 0).getDate();
    return `${m[1]}-${m[2]}-${String(lastDay).padStart(2, '0')}`;
  }
  return String(period);
};

// Formats a period value for display -- uses period_name from API if available
const formatPeriod = (val) => {
  if (!val) return '\u2014';
  if (typeof val === 'object') return val.period_name || formatPeriodCode(val.period) || '\u2014';
  const mDate = String(val).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (mDate) {
    const num = parseInt(mDate[2], 10);
    if (num >= 1 && num <= 12) {
      return `${mDate[3]}-${MONTH_NAMES[num - 1]}-${mDate[1].slice(-2)}`;
    }
    return String(val);
  }
  return formatPeriodCode(val);
};

const calcMovement = (cur, cmp) => {
  if (cur === null || cur === undefined || cmp === null || cmp === undefined) return null;
  const c = Number(cur);
  const p = Number(cmp);
  if (isNaN(c) || isNaN(p) || p === 0) return null;
  return ((c - p) / Math.abs(p)) * 100;
};

const extractBSMetrics = (summary) => {
  if (!summary?.sections || summary.sections.length === 0) {
    return {
      noData: true,
      totalAssets: null,
      totalLiabilities: null,
      totalEquity: null,
      currentAssets: null,
      nonCurrentAssets: null,
      nonCurrentLiab: null,
      currentLiab: null,
      longTermBorrowings: null,
      shortTermBorrowings: null,
      totalDebt: null,
      currentRatio: null,
      debtToEquity: null,
      liabilityToEquity: null,
      balanceStatus: summary?.status || null,
      balanceVariance: summary?.grand_total ?? null,
    };
  }

  let totalAssets = 0;
  let currentAssets = 0;
  let nonCurrentAssets = 0;
  let nonCurrentLiab = 0;
  let currentLiab = 0;
  let totalEquity = 0;
  let longTermBorrowings = 0;
  let shortTermBorrowings = 0;

  summary.sections.forEach(sec => {
    const secName = (sec.name || '').toUpperCase();
    if (secName.includes('APPLICATION OF FUNDS')) {
      totalAssets = Math.abs(sec.total ?? 0);
    }

    (sec.sub_sections || []).forEach(sub => {
      const subName = (sub.name || sub.sub_section || '').toUpperCase();
      const subTotal = Math.abs(sub.total ?? sub.sub_total ?? 0);

      if (subName.includes('CURRENT ASSETS') && !subName.includes('NON')) {
        currentAssets = subTotal;
      } else if (subName.includes('NON CURRENT ASSETS') || subName.includes('NON-CURRENT ASSETS')) {
        nonCurrentAssets = subTotal;
      } else if (subName.includes('EQUITY')) {
        totalEquity = subTotal;
      } else if (subName.includes('NON CURRENT LIABILITIES') || subName.includes('NON-CURRENT LIABILITIES')) {
        nonCurrentLiab = subTotal;
      } else if (subName.includes('CURRENT LIABILITIES')) {
        currentLiab = subTotal;
      }

      // Check accounts for bank borrowings:
      // Code 920001 = Long Term Loans / Long-term Bank Borrowings
      // Code 920004 = Short Term Loans / Short-term Bank Borrowings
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

  // Total Liabilities = Non-current Liabilities + Current Liabilities
  let totalLiabilities = nonCurrentLiab + currentLiab;

  // Fallbacks if sub-sections were not split
  if (totalLiabilities === 0 && totalEquity > 0) {
    const sourcesSec = summary.sections.find(s => (s.name || '').toUpperCase().includes('SOURCES OF FUNDS'));
    if (sourcesSec?.total) {
      totalLiabilities = Math.max(0, Math.abs(sourcesSec.total) - totalEquity);
    }
  }

  if (totalAssets === 0 && (totalLiabilities > 0 || totalEquity > 0)) {
    totalAssets = totalLiabilities + totalEquity;
  }

  const totalDebt = longTermBorrowings + shortTermBorrowings;

  // Current Ratio = Current Assets / Current Liabilities
  const currentRatio = currentLiab > 0 ? (currentAssets / currentLiab) : null;

  // Debt-to-Equity Ratio = (Long-term Bank Borrowings + Short-term Bank Borrowings) / Total Equity
  const debtToEquity = totalEquity > 0 ? (totalDebt / totalEquity) : null;

  // Liability-to-Equity Ratio = Total Liabilities / Total Equity
  const liabilityToEquity = totalEquity > 0 ? (totalLiabilities / totalEquity) : null;

  return {
    totalAssets,
    totalLiabilities,
    totalEquity,
    currentAssets,
    nonCurrentAssets,
    nonCurrentLiab,
    currentLiab,
    longTermBorrowings,
    shortTermBorrowings,
    totalDebt,
    currentRatio,
    debtToEquity,
    liabilityToEquity,
    balanceStatus: summary.status,
    balanceVariance: summary.grand_total,
  };
};

/* ══════════════════════════════════════════════════════════════════════
   HELPER COMPONENTS  (mirror PLAnalytics.jsx)
══════════════════════════════════════════════════════════════════════ */

function Skeleton({ h = 20, w = '100%', radius = 6 }) {
  return (
    <div style={{
      height: h, width: w, borderRadius: radius,
      background: 'linear-gradient(90deg,#e2e8f0 25%,#f1f5f9 50%,#e2e8f0 75%)',
      backgroundSize: '200% 100%', animation: 'bs-shimmer 1.4s linear infinite',
    }} />
  );
}

/* ── Demo / Fallback Mode Banner (FIX C4) ────────────────────────────────
   Listens for 'bsFallbackActive' CustomEvent dispatched by bsApi.js when
   a 5xx / network error / missing token causes a mock-data fallback.
   Shows an amber strip so users know they are seeing demo data.
──────────────────────────────────────────────────────────────────────── */
function DemoModeBanner() {
  const [visible, setVisible] = useState(false);
  const [reason, setReason]   = useState('');
  const timerRef = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      const r = e.detail?.reason || 'backend-unavailable';
      setReason(r);
      setVisible(true);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setVisible(false), 12000);
    };
    window.addEventListener('bsFallbackActive', handler);
    return () => {
      window.removeEventListener('bsFallbackActive', handler);
      clearTimeout(timerRef.current);
    };
  }, []);

  if (!visible) return null;

  const reasonText =
    reason === 'no-token'       ? 'No authentication token \u2014 demo mode active' :
    reason === 'network-error'  ? 'Backend server unreachable \u2014 showing demo data' :
    reason.startsWith('server') ? `Backend returned ${reason.replace('server-', '')} error \u2014 showing demo data` :
                                  'Backend unavailable \u2014 showing demo data';

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, zIndex: 10000,
      background: 'linear-gradient(90deg,#fef3c7,#fde68a)',
      borderBottom: '2px solid #f59e0b',
      padding: '7px 20px',
      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
      fontSize: '0.76rem', fontWeight: 700, color: '#78350f',
      animation: 'bs-fadeIn 0.3s ease',
      boxShadow: '0 2px 8px rgba(245,158,11,0.25)',
    }}>
      <span>&#9888;&#65039;&nbsp;&nbsp;{reasonText}. Values shown are sample figures only.</span>
      <button
        onClick={() => setVisible(false)}
        style={{
          background: 'rgba(0,0,0,0.08)', border: 'none', borderRadius: 6,
          padding: '2px 10px', cursor: 'pointer', fontSize: '0.72rem',
          fontWeight: 800, color: '#78350f',
        }}
      >
        Dismiss
      </button>
    </div>
  );
}

function ErrorBanner({ message, onRetry }) {
  const text = typeof message === 'string'
    ? message
    : typeof message === 'object' && message !== null
    ? (message.message || message.msg || JSON.stringify(message))
    : String(message || 'An error occurred');

  return (
    <div style={{
      background: '#fff1f2', border: '1px solid #fecdd3', borderRadius: 10,
      padding: '10px 16px', display: 'flex', alignItems: 'center',
      justifyContent: 'space-between', gap: 12, fontSize: '0.78rem', color: '#be123c', marginTop: 8,
    }}>
      <span>⚠ {text}</span>
      {onRetry && (
        <button onClick={onRetry} style={{
          background: '#be123c', color: '#fff', border: 'none',
          borderRadius: 6, padding: '4px 12px', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer',
        }}>Retry</button>
      )}
    </div>
  );
}

/* ── MultiSelect (identical to Sales Revenue) ─────────────────────── */
function MultiSelect({ options = [], value, onChange, placeholder = 'All', style }) {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const ref = useRef(null);
  const searchRef = useRef(null);

  // Close dropdown on outside click; clear search when closing
  useEffect(() => {
    const h = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
        setSearchQuery('');
      }
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  // Auto-focus the search input when dropdown opens
  useEffect(() => {
    if (open && searchRef.current) {
      setTimeout(() => searchRef.current && searchRef.current.focus(), 0);
    }
    if (!open) setSearchQuery('');
  }, [open]);

  const normOptions = useMemo(() => {
    const seenNames = new Set();
    const result = [];
    (options || []).forEach(o => {
      if (o == null) return;
      if (typeof o === 'object') {
        if (o.active === false || o.is_active === false) return;
        if (o.status && String(o.status).toLowerCase() === 'inactive') return;
      }
      if (typeof o === 'string' || typeof o === 'number') {
        const str = String(o);
        const lower = str.trim().toLowerCase();
        if (lower !== '' && lower !== 'all' && !seenNames.has(lower)) {
          seenNames.add(lower);
          result.push({ id: str, name: str });
        }
        return;
      }
      const id = o.value !== undefined ? o.value : (o.id !== undefined ? o.id : '');
      const rawName = o.label !== undefined ? o.label : (o.name !== undefined ? o.name : String(id));
      const cleanName = typeof rawName === 'object' ? String(rawName?.label || rawName?.name || id) : String(rawName);
      const lower = cleanName.trim().toLowerCase();
      if (String(id) !== '' && String(id) !== 'null' && lower !== '' && lower !== 'all' && lower !== 'null' && lower !== 'undefined' && !seenNames.has(lower)) {
        seenNames.add(lower);
        result.push({ id: String(id), name: cleanName });
      }
    });
    return result;
  }, [options]);

  // Filter visible options by search query — selected values are NEVER removed
  const q = searchQuery.trim().toLowerCase();
  const visibleOptions = q
    ? normOptions.filter(o => String(o.id).toLowerCase() !== 'all' && o.name.toLowerCase().includes(q))
    : normOptions;

  const isAll = Boolean(!value || (Array.isArray(value) && value.length === 1 && String(value[0]).toLowerCase() === 'all'));
  const isNone = Array.isArray(value) && value.length === 0;
  const allRealIds = normOptions.filter(o => String(o.id).toLowerCase() !== 'all').map(o => String(o.id));

  const toggle = (optId) => {
    if (String(optId).toLowerCase() === 'all') { onChange(['All']); return; }
    if (isAll) {
      onChange([String(optId)]);
      return;
    }
    const cur = isNone
      ? []
      : (value || []).map(String).filter(v => v.toLowerCase() !== 'all');
    const targetId = String(optId);

    const next = cur.includes(targetId)
      ? cur.filter(v => v !== targetId)
      : [...cur, targetId];

    if (allRealIds.length > 0 && next.length === allRealIds.length) {
      onChange(['All']);
    } else {
      onChange(next);
    }
  };

  const handleSelectAll = (e) => {
    e.stopPropagation();
    if (q) {
      const visibleIds = visibleOptions.filter(o => String(o.id).toLowerCase() !== 'all').map(o => String(o.id));
      const cur = isAll ? allRealIds : (isNone ? [] : (value || []).map(String).filter(v => v.toLowerCase() !== 'all'));
      const combined = Array.from(new Set([...cur, ...visibleIds]));
      if (allRealIds.length > 0 && combined.length === allRealIds.length) {
        onChange(['All']);
      } else {
        onChange(combined);
      }
    } else {
      onChange(['All']);
    }
  };

  const handleClear = (e) => {
    e.stopPropagation();
    onChange([]);
    setSearchQuery('');
  };

  const selectedVals = normOptions.filter(o => !isNone && value && value.some(v => String(v) === String(o.id)));
  const label = isAll
    ? placeholder
    : isNone || selectedVals.length === 0
      ? '0 selected'
      : selectedVals.length === 1
        ? selectedVals[0].name
        : `${selectedVals.length} selected`;

  return (
    <div ref={ref} style={{ position: 'relative', ...style }}>
      <div onClick={() => setOpen(o => !o)} style={{ ...selStyle, backgroundImage: 'none', appearance: 'none', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', userSelect: 'none' }}>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '85%' }}>{label}</span>
        <span style={{ fontSize: '0.65rem', color: '#94a3b8', flexShrink: 0 }}>{open ? '▲' : '▼'}</span>
      </div>
      {open && (
        <div style={{ position: 'absolute', top: '100%', left: 0, minWidth: '220px', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, boxShadow: '0 8px 24px rgba(0,0,0,0.12)', zIndex: 1000, marginTop: 2, display: 'flex', flexDirection: 'column' }}>

          {/* ── Search input ── */}
          <div style={{ padding: '6px 8px', borderBottom: '1px solid #e2e8f0', position: 'sticky', top: 0, background: '#fff', zIndex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 6, padding: '4px 8px' }}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#16a34a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                <circle cx="11" cy="11" r="8"/>
                <path d="m21 21-4.3-4.3"/>
              </svg>
              <input
                ref={searchRef}
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                onClick={e => e.stopPropagation()}
                placeholder="Search…"
                style={{ border: 'none', outline: 'none', background: 'transparent', fontSize: '0.75rem', color: '#334155', width: '100%', minWidth: 0 }}
              />
              {searchQuery && (
                <span
                  onClick={e => { e.stopPropagation(); setSearchQuery(''); }}
                  style={{ fontSize: '0.65rem', color: '#94a3b8', cursor: 'pointer', flexShrink: 0 }}
                >✕</span>
              )}
            </div>
          </div>

          {/* ── Select All / Clear action bar ── */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 12px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc' }}>
            <span
              onClick={handleSelectAll}
              style={{ fontSize: '0.74rem', fontWeight: 600, color: '#2563eb', cursor: 'pointer', userSelect: 'none' }}
            >Select All</span>
            <span
              onClick={handleClear}
              style={{ fontSize: '0.74rem', fontWeight: 600, color: '#ef4444', cursor: 'pointer', userSelect: 'none' }}
            >Clear</span>
          </div>

          {/* ── Scrollable options list ── */}
          <div style={{ maxHeight: 200, overflowY: 'auto' }}>
            {/* Filtered option rows */}
            {visibleOptions.map(opt => {
              if (String(opt.id).toLowerCase() === 'all') return null;
              const selected = !isNone && (isAll || (value && value.some(v => String(v) === String(opt.id))));
              return (
                <div key={opt.id} onClick={() => toggle(opt.id)} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 12px', cursor: 'pointer', fontSize: '0.78rem', background: selected ? '#eff6ff' : '#fff', color: selected ? '#2563eb' : '#334155', fontWeight: selected ? 600 : 400, borderBottom: '1px solid #f8fafc' }} onMouseEnter={e => { if (!selected) e.currentTarget.style.background = '#f8fafc'; }} onMouseLeave={e => { if (!selected) e.currentTarget.style.background = '#fff'; }}>
                  <span style={{ width: 14, height: 14, border: '1.5px solid ' + (selected ? '#2563eb' : '#cbd5e1'), borderRadius: 3, background: selected ? '#2563eb' : '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    {selected && <span style={{ color: '#fff', fontSize: '0.6rem', lineHeight: 1 }}>✓</span>}
                  </span>
                  {opt.name}
                </div>
              );
            })}

            {/* Empty state when no options or search yields no results */}
            {visibleOptions.length === 0 && (
              <div style={{ padding: '10px 12px', fontSize: '0.75rem', color: '#94a3b8', textAlign: 'center' }}>
                {q ? `No results for "${searchQuery}"` : 'No options available'}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function FilterField({ label, children }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 85, flex: '0 0 auto' }}>
      <span style={{
        fontSize: '0.66rem', color: '#1e3a8a', fontWeight: 700,
        letterSpacing: '-0.02em', whiteSpace: 'nowrap',
      }}>
        {label}
      </span>
      {children}
    </div>
  );
}


function ExportToast({ message, type }) {
  if (!message) return null;
  const isErr  = type === 'error';
  const isInfo = type === 'info';
  const bg     = isErr ? '#fff1f2' : isInfo ? '#eff6ff' : '#f0fdf4';
  const border = isErr ? '#fecdd3' : isInfo ? '#bfdbfe' : '#bbf7d0';
  const color  = isErr ? '#be123c' : isInfo ? '#1d4ed8' : '#15803d';
  const icon   = isErr ? '⚠ '      : isInfo ? 'ℹ '      : '✓ ';
  return (
    <div style={{
      position: 'fixed', bottom: 24, right: 24, zIndex: 9999,
      background: bg, border: `1px solid ${border}`, color,
      borderRadius: 10, padding: '10px 18px',
      fontSize: '0.78rem', fontWeight: 700,
      boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
      display: 'flex', alignItems: 'center', gap: 8,
      animation: 'bs-fadeIn 0.2s ease', maxWidth: 380,
    }}>
      {icon}{message}
    </div>
  );
}

/* ── Three-dot Kebab Menu ──────────────────────────────────────────── */
function KebabMenu({ id, items }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        id={id}
        onClick={() => setOpen(v => !v)}
        title="Options"
        style={{
          background: open ? '#f1f5f9' : 'none',
          border: 'none', cursor: 'pointer',
          padding: '4px 7px', borderRadius: 6,
          fontSize: '1.15rem', color: '#94a3b8', lineHeight: 1,
          display: 'flex', alignItems: 'center', outline: 'none',
          transition: 'background 0.15s',
        }}
      >
        ⋮
      </button>

      {open && (
        <div style={{
          position: 'absolute', right: 0, top: 'calc(100% + 4px)',
          background: '#fff', borderRadius: 10,
          boxShadow: '0 8px 28px rgba(0,0,0,0.13)',
          border: '1px solid #e2e8f0',
          minWidth: 170, zIndex: 200, overflow: 'hidden',
          animation: 'bs-menuPop 0.14s cubic-bezier(0.34,1.56,0.64,1) forwards',
        }}>
          {items.map((item, i) => (
            <button
              key={i}
              onClick={() => { item.action(); setOpen(false); }}
              disabled={item.disabled}
              style={{
                display: 'flex', alignItems: 'center', gap: 8,
                width: '100%', textAlign: 'left',
                padding: '9px 14px', background: 'none', border: 'none',
                fontSize: '0.74rem', fontWeight: 600, color: item.danger ? '#be123c' : '#334155',
                cursor: item.disabled ? 'not-allowed' : 'pointer',
                borderTop: i > 0 ? '1px solid #f1f5f9' : 'none',
                opacity: item.disabled ? 0.5 : 1,
                transition: 'background 0.1s',
              }}
              onMouseEnter={e => { if (!item.disabled) e.currentTarget.style.background = '#f8fafc'; }}
              onMouseLeave={e => { e.currentTarget.style.background = 'none'; }}
            >
              <span style={{ fontSize: '0.9rem' }}>{item.icon}</span>
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── View All Modal ────────────────────────────────────────────────── */
function ViewAllModal({ isOpen, onClose, title, subtitle, children }) {
  const bodyRef = useRef(null);
  const overlayRef = useRef(null);
  const { isMaximized, toggleFullscreen } = useFullscreen({ isOpen, onClose });

  useEffect(() => {
    if (!isOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    if (overlayRef.current) overlayRef.current.scrollTop = 0;
    if (bodyRef.current) bodyRef.current.scrollTop = 0;

    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const modalContent = (
    <div
      ref={overlayRef}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{
        position: 'fixed', inset: 0,
        background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
        display: 'flex', alignItems: isMaximized ? 'stretch' : 'flex-start', justifyContent: 'center',
        padding: isMaximized ? 0 : '20px 16px 28px',
        overflowY: isMaximized ? 'hidden' : 'auto',
        zIndex: 99999, animation: 'bs-fadeIn 0.18s ease',
      }}
    >
      <div
        className="finsight-view-all-modal"
        style={{
        background: '#fff',
        borderRadius: isMaximized ? 0 : 16,
        width: isMaximized ? '100vw' : '98vw',
        maxWidth: isMaximized ? '100vw' : 1520,
        height: isMaximized ? '100vh' : undefined,
        maxHeight: isMaximized ? '100vh' : 'calc(100vh - 40px)',
        display: 'flex', flexDirection: 'column',
        boxShadow: isMaximized ? 'none' : '0 24px 48px rgba(0,0,0,0.18)',
        animation: 'bs-modalPop 0.2s cubic-bezier(0.34,1.56,0.64,1) forwards',
        overflow: 'hidden',
        border: isMaximized ? 'none' : '1px solid #e2e8f0',
        marginTop: 0, flexShrink: 0,
        transition: 'all 0.18s cubic-bezier(0.4, 0, 0.2, 1)',
      }}>
        {/* Header */}
        <div style={{
          padding: '14px 20px', borderBottom: '1px solid #f1f5f9',
          background: 'linear-gradient(90deg,#f8fafc,#fff)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          flexShrink: 0,
        }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: C.navy }}>{title}</h3>
            {subtitle && <div style={{ fontSize: '0.7rem', color: C.muted, marginTop: 2 }}>{subtitle}</div>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FullscreenToggleButton
              isMaximized={isMaximized}
              onToggle={toggleFullscreen}
              titleMaximize="Maximize to full screen"
              titleMinimize="Restore window size"
            />
            <button
              onClick={onClose}
              style={{
                background: 'none', border: 'none', cursor: 'pointer',
                width: 30, height: 30, borderRadius: '50%',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '0.85rem', color: C.slate, transition: 'background 0.15s',
              }}
              onMouseEnter={e => e.currentTarget.style.background = '#f1f5f9'}
              onMouseLeave={e => e.currentTarget.style.background = 'none'}
              title="Close (Esc)"
            >✕</button>
          </div>
        </div>
        {/* Body */}
        <div ref={bodyRef} style={{ flex: 1, overflowY: 'auto', overflowX: 'auto' }}>
          {children}
        </div>
        {/* Footer */}
        <div style={{
          padding: '8px 20px', borderTop: '1px solid #f1f5f9',
          background: '#f8fafc', display: 'flex', justifyContent: 'flex-end',
          fontSize: '0.65rem', color: C.muted, fontWeight: 500, flexShrink: 0
        }}>
          <span>Source: Oracle Fusion Cloud</span>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}

/* ── Variance Cell ─────────────────────────────────────────────────── */
function VarCell({ v, isPct = false }) {
  if (v === null || v === undefined) return <td style={TD}>—</td>;
  const pos = v >= 0;
  return (
    <td style={{ ...TD, color: pos ? C.green : C.rose, fontWeight: 700 }}>
      {pos ? '▲' : '▼'} {Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: isPct ? 2 : 0 })}{isPct ? '%' : ''}
    </td>
  );
}

function VarBadge({ v, isPct = false }) {
  if (v === null || v === undefined) return <span style={{ color: C.muted }}>—</span>;
  const pos = v >= 0;
  return (
    <span style={{ color: pos ? C.green : C.rose, fontWeight: 700 }}>
      {pos ? '▲' : '▼'} {Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: isPct ? 2 : 0 })}{isPct ? '%' : ''}
    </span>
  );
}

/* ── KPI Card ──────────────────────────────────────────────────────── */
function KPICard({ id, label, value, subValue, changePct, changeDiff, isRatio = false, lowerIsBetter = false, compareLabel, color, iconBg, icon, loading, error, valueColor, cardBg }) {
  const [hover, setHover] = useState(false);
  const accent = color || C.primary;
  const up = isRatio ? ((changeDiff ?? 0) >= 0) : ((changePct ?? 0) >= 0);
  const showChange = isRatio
    ? (changeDiff !== null && changeDiff !== undefined && compareLabel)
    : (changePct !== null && changePct !== undefined && compareLabel);

  return (
    <div
      id={`kpi-bs-${id}`}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        background: cardBg || '#fff',
        borderRadius: 12,
        padding: '10px 10px',
        boxShadow: hover ? `0 8px 24px ${accent}20` : 'none',
        transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
        transform: hover ? 'translateY(-2px)' : 'none',
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        overflow: 'visible',
        position: 'relative',
        minHeight: 74,
      }}
    >
      {/* Left: Icon */}
      <div style={{
        width: 32, height: 32, borderRadius: '50%', background: iconBg,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        flexShrink: 0, color: accent,
      }}>
        {icon}
      </div>

      {/* Right: Text Stack */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, flex: 1, justifyContent: 'center' }}>
        <span style={{
          fontSize: '0.68rem', fontWeight: 700, color: accent,
          lineHeight: 1.2,
          display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', wordBreak: 'break-word'
        }}>
          {label}
        </span>

        {loading ? (
          <Skeleton h={18} w={80} />
        ) : error ? (
          <span style={{ fontSize: '0.72rem', color: '#f43f5e' }}>Error</span>
        ) : (
          <div style={{
            fontSize: '1.02rem',
            fontWeight: 800, color: valueColor || '#0f172a', lineHeight: 1.1,
            letterSpacing: '-0.02em',
            display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', wordBreak: 'break-word'
          }}>
            {value}
          </div>
        )}

        {/* Existing Change Info */}
        {showChange && !loading && !error && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap',
            fontSize: '0.62rem', fontWeight: 600, color: '#64748b',
            lineHeight: 1.1
          }}>
            <div style={{
              display: 'inline-flex', alignItems: 'center', gap: 2,
              padding: '2px 6px', borderRadius: 4,
              background: up ? (lowerIsBetter ? '#fef2f2' : '#f0fdf4') : (lowerIsBetter ? '#f0fdf4' : '#fef2f2'),
              color: up ? (lowerIsBetter ? '#ef4444' : '#16a34a') : (lowerIsBetter ? '#16a34a' : '#ef4444'),
              fontWeight: 700, fontSize: '0.6rem'
            }}>
              {up ? '▲' : '▼'} {isRatio ? Math.abs(changeDiff).toFixed(2) : `${Math.abs(changePct).toFixed(2)}%`}
            </div>
            {compareLabel && <span>{compareLabel}</span>}
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Balance Status Badge ──────────────────────────────────────────── */
function BalanceBadge({ status, variance, currency }) {
  const isBalanced = status === 'BALANCED';
  return (
    <div style={{
      display: 'inline-flex', alignItems: 'center', gap: 8,
      padding: '6px 14px', borderRadius: 20,
      background: isBalanced ? '#f0fdf4' : '#fff7ed',
      border: `1px solid ${isBalanced ? '#bbf7d0' : '#fed7aa'}`,
    }}>
      <span style={{ fontSize: '0.8rem' }}>{isBalanced ? '✅' : '⚠️'}</span>
      <span style={{ fontSize: '0.72rem', fontWeight: 700, color: isBalanced ? '#15803d' : '#c2410c' }}>
        {isBalanced ? 'Balanced' : 'Oracle-source reconciliation difference'}
      </span>
      {!isBalanced && variance != null && (
        <span style={{ fontSize: '0.68rem', color: '#9a3412', fontWeight: 600 }}>
          ({fmtKPI(variance, currency)})
        </span>
      )}
    </div>
  );
}

/* ── Section Header (collapsible) ─────────────────────────────────── */
function SectionHeader({ label, expanded, onToggle, colSpan = 5 }) {
  return (
    <tr onClick={onToggle} style={{ background: 'linear-gradient(90deg, #f0f4ff, #f8fafc)', cursor: 'pointer', borderBottom: `1px solid ${C.border}` }}>
      <td colSpan={colSpan} style={{ padding: '8px 12px', fontSize: '0.72rem', fontWeight: 800, color: C.navy, letterSpacing: '0.04em' }}>
        <span style={{ marginRight: 7, fontSize: '0.62rem', display: 'inline-block', transition: 'transform 0.2s', transform: expanded ? 'rotate(90deg)' : 'none' }}>▶</span>
        {label}
      </td>
    </tr>
  );
}

/* ── Sub-Section Header ────────────────────────────────────────────── */
function SubSectionHeader({ label, colSpan = 5 }) {
  return (
    <tr style={{ background: '#f8fafc' }}>
      <td colSpan={colSpan} style={{
        padding: '6px 12px 6px 22px', fontSize: '0.69rem', fontWeight: 700,
        color: '#3730a3', borderBottom: `1px solid #e2e8f0`,
      }}>
        {label}
      </td>
    </tr>
  );
}

/* ── BS Statement Row ──────────────────────────────────────────────── */
function BSRow({ account, currency, onDrilldown }) {
  const [hover, setHover] = useState(false);
  const hasVariance = account.variance !== null && account.variance !== undefined;

  return (
    <tr
      style={{ background: hover ? '#f0f6ff' : 'transparent', transition: 'background 0.1s', cursor: onDrilldown ? 'pointer' : 'default' }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onClick={onDrilldown ? () => onDrilldown(account) : undefined}
      title={onDrilldown ? `Click to drill down into ${account.account_name}` : undefined}
    >
      <td style={{ ...TD_L, paddingLeft: 32, fontSize: '0.73rem' }}>
        {/* <span style={{ color: '#64748b', fontSize: '0.66rem', marginRight: 6, fontFamily: 'monospace' }}>
          {account.account_code}
        </span> */}
        {account.account_name}
        {onDrilldown && hover && (
          <span style={{ marginLeft: 6, fontSize: '0.64rem', color: C.primary, fontWeight: 600 }}>→ drilldown</span>
        )}
      </td>
      <td style={{ ...TD, fontWeight: 600 }}>{fmtNum(Math.abs(account.balance_amount), currency)}</td>
      <td style={{ ...TD, fontSize: '0.66rem', color: account.dr_cr === 'CR' ? C.rose : C.green, fontWeight: 700 }}>
        {account.dr_cr}
      </td>
      {hasVariance ? (
        <>
          <td style={{ ...TD, color: C.slate }}>{account.compare_amount != null ? fmtNum(Math.abs(account.compare_amount), currency) : '—'}</td>
          <VarCell v={account.variance} />
        </>
      ) : (
        <>
          <td style={TD}>—</td>
          <td style={TD}>—</td>
        </>
      )}
    </tr>
  );
}

/* ── Custom Chart Tooltip ──────────────────────────────────────────── */
const ChartTooltip = ({ active, payload, label, currency = 'AED' }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{
      background: 'rgba(255,255,255,0.97)', border: '1px solid #e2e8f0',
      backdropFilter: 'blur(6px)', borderRadius: 8, padding: '8px 12px',
      fontSize: '0.7rem', boxShadow: '0 4px 16px rgba(0,0,0,0.08)', minWidth: 160,
    }}>
      <div style={{ fontWeight: 700, color: C.navy, marginBottom: 5, borderBottom: '1px solid #f1f5f9', paddingBottom: 4 }}>
        {label}
      </div>
      {payload.map((p, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 3 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, background: p.color, display: 'inline-block' }} />
            <span style={{ color: C.slate }}>{p.name}</span>
          </div>
          <span style={{ fontWeight: 700, color: C.navy }}>
            {currency} {Number(p.value).toLocaleString('en-US', { maximumFractionDigits: 0 })}
          </span>
        </div>
      ))}
    </div>
  );
};

/* ══════════════════════════════════════════════════════════════════════
   VIEW ALL MODAL CONTENTS
══════════════════════════════════════════════════════════════════════ */

const MTH = {
  padding: '10px 14px', textAlign: 'right', fontSize: '0.74rem',
  fontWeight: 700, color: '#1e3a8a', background: '#f8fafc',
  borderBottom: '2px solid #e2e8f0', whiteSpace: 'nowrap', position: 'sticky', top: 0, zIndex: 1,
  textTransform: 'uppercase',
};
const MTH_L = { ...MTH, textAlign: 'left', whiteSpace: 'normal', minWidth: '130px' };
const MTD   = { padding: '9px 14px', textAlign: 'right', fontSize: '0.74rem', color: '#334155', borderBottom: '1px solid #f1f5f9' };
const MTD_L = { ...MTD, textAlign: 'left', color: C.navy, whiteSpace: 'normal', minWidth: '130px', wordBreak: 'break-word' };

/* ── Helpers for 3-Column Balance Sheet Statement (matching sample layout) ── */
const fmtTableCell = (val, unit = 'aed') => {
  if (val === null || val === undefined || val === '') return '—';
  const n = Number(val);
  if (isNaN(n)) return String(val);
  if (unit === 'millions') {
    if (n === 0) return '0.00M';
    const millions = n / 1000000;
    if (Math.abs(millions) < 0.01 && millions !== 0) {
      return millions < 0 ? '-<0.01M' : '<0.01M';
    }
    return `${millions.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}M`;
  }
  return Math.round(n).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
};

/* Reusable AED / AED Millions Toggle Button (matches OPEX Report style) */
function UnitToggle({ unit, onToggle, currency = 'AED' }) {
  const isAED = unit === 'aed';
  const isMillions = unit === 'millions';
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <button
        type="button"
        onClick={() => onToggle('aed')}
        style={{
          height: 28,
          minWidth: 42,
          padding: '0 10px',
          borderRadius: 6,
          border: isAED ? '1px solid #5B3FE4' : '1px solid #E2E8F0',
          background: isAED ? '#5B3FE4' : '#FFFFFF',
          color: isAED ? '#FFFFFF' : '#334155',
          fontSize: 10,
          fontWeight: 600,
          cursor: 'pointer',
          transition: 'all 0.15s ease',
          outline: 'none',
        }}
        title={`Display in ${currency}`}
      >
        {currency}
      </button>
      <button
        type="button"
        onClick={() => onToggle('millions')}
        style={{
          height: 28,
          minWidth: 78,
          padding: '0 10px',
          borderRadius: 6,
          border: isMillions ? '1px solid #5B3FE4' : '1px solid #E2E8F0',
          background: isMillions ? '#5B3FE4' : '#FFFFFF',
          color: isMillions ? '#FFFFFF' : '#334155',
          fontSize: 10,
          fontWeight: 600,
          cursor: 'pointer',
          transition: 'all 0.15s ease',
          outline: 'none',
        }}
        title={`Display in ${currency} Millions`}
      >
        {currency} Millions
      </button>
    </div>
  );
}

const fmtTablePct = (val) => {
  if (val === null || val === undefined) return '—';
  const n = Number(val);
  if (isNaN(n)) return '—';
  return `${n.toFixed(2)}%`;
};

const getVarColor = (val) => (val != null && Number(val) < 0) ? '#dc2626' : '#334155';

function buildStatementData(summaryData, compareSummaryData) {
  if (!summaryData?.sections) return null;

  const getSub = (summary, predicate) => {
    for (const s of (summary?.sections || [])) {
      for (const sub of (s.sub_sections || [])) {
        const name = (sub.name || sub.sub_section || '').toUpperCase();
        if (predicate(name)) return sub;
      }
    }
    return null;
  };

  const processSub = (curSub, cmpSub, isCreditNormal = false) => {
    const sign = isCreditNormal ? -1 : 1;
    const curMap = new Map();
    const cmpMap = new Map();

    (curSub?.accounts || []).forEach(a => {
      const name = a.account_name || a.account_code || 'Unknown';
      const key = String(name).trim();
      if (!curMap.has(key)) {
        curMap.set(key, { code: String(a.account_code || ''), name, current: 0 });
      } else {
        const item = curMap.get(key);
        if (a.account_code && !item.code.split(',').includes(String(a.account_code))) {
          item.code += ',' + a.account_code;
        }
      }
      curMap.get(key).current += sign * Number(a.balance_amount || 0);
    });

    (cmpSub?.accounts || []).forEach(a => {
      const name = a.account_name || a.account_code || 'Unknown';
      const key = String(name).trim();
      if (!cmpMap.has(key)) {
        cmpMap.set(key, { code: String(a.account_code || ''), name, compare: 0 });
      } else {
        const item = cmpMap.get(key);
        if (a.account_code && !item.code.split(',').includes(String(a.account_code))) {
          item.code += ',' + a.account_code;
        }
      }
      cmpMap.get(key).compare += sign * Number(a.balance_amount || 0);
    });

    const allNames = Array.from(new Set([...curMap.keys(), ...cmpMap.keys()]));
    const rows = allNames.map(key => {
      const curItem = curMap.get(key);
      const cmpItem = cmpMap.get(key);
      
      // Merge codes if present in both
      let mergedCode = curItem?.code || cmpItem?.code || key;
      if (curItem?.code && cmpItem?.code && curItem.code !== cmpItem.code) {
         const codeSet = new Set([...curItem.code.split(','), ...cmpItem.code.split(',')]);
         mergedCode = Array.from(codeSet).filter(Boolean).join(',');
      }

      const name = curItem?.name || cmpItem?.name || key;
      const current = curItem?.current ?? 0;
      const compare = cmpItem?.compare ?? 0;
      const variance = current - compare;
      const variancePct = compare !== 0 ? (variance / Math.abs(compare)) * 100 : null;
      return { code: mergedCode, name, current, compare, variance, variancePct };
    });

    const totalCurrent = rows.reduce((s, r) => s + r.current, 0);
    const totalCompare = rows.reduce((s, r) => s + r.compare, 0);
    const totalVariance = totalCurrent - totalCompare;
    const totalVariancePct = totalCompare !== 0 ? (totalVariance / Math.abs(totalCompare)) * 100 : null;

    return { rows, totalCurrent, totalCompare, totalVariance, totalVariancePct };
  };

  const currentAssets = processSub(
    getSub(summaryData, n => !n.includes('NON') && n.includes('ASSET')),
    getSub(compareSummaryData, n => !n.includes('NON') && n.includes('ASSET')),
    false
  );
  const nonCurrentAssets = processSub(
    getSub(summaryData, n => n.includes('NON') && n.includes('ASSET')),
    getSub(compareSummaryData, n => n.includes('NON') && n.includes('ASSET')),
    false
  );
  const currentLiab = processSub(
    getSub(summaryData, n => !n.includes('NON') && n.includes('LIABILIT')),
    getSub(compareSummaryData, n => !n.includes('NON') && n.includes('LIABILIT')),
    true
  );
  const nonCurrentLiab = processSub(
    getSub(summaryData, n => n.includes('NON') && n.includes('LIABILIT')),
    getSub(compareSummaryData, n => n.includes('NON') && n.includes('LIABILIT')),
    true
  );
  const equity = processSub(
    getSub(summaryData, n => n.includes('EQUITY')),
    getSub(compareSummaryData, n => n.includes('EQUITY')),
    true
  );

  // Totals
  const totalAssetsCurrent = currentAssets.totalCurrent + nonCurrentAssets.totalCurrent;
  const totalAssetsCompare = currentAssets.totalCompare + nonCurrentAssets.totalCompare;
  const totalAssetsVar = totalAssetsCurrent - totalAssetsCompare;
  const totalAssetsVarPct = totalAssetsCompare !== 0 ? (totalAssetsVar / Math.abs(totalAssetsCompare)) * 100 : null;

  const totalLiabCurrent = currentLiab.totalCurrent + nonCurrentLiab.totalCurrent;
  const totalLiabCompare = currentLiab.totalCompare + nonCurrentLiab.totalCompare;
  const totalLiabVar = totalLiabCurrent - totalLiabCompare;
  const totalLiabVarPct = totalLiabCompare !== 0 ? (totalLiabVar / Math.abs(totalLiabCompare)) * 100 : null;

  const totalEqLiabCurrent = totalLiabCurrent + equity.totalCurrent;
  const totalEqLiabCompare = totalLiabCompare + equity.totalCompare;
  const totalEqLiabVar = totalEqLiabCurrent - totalEqLiabCompare;
  const totalEqLiabVarPct = totalEqLiabCompare !== 0 ? (totalEqLiabVar / Math.abs(totalEqLiabCompare)) * 100 : null;

  // Equity % of Total Assets
  const equitySharePct = totalAssetsCurrent > 0 ? ((equity.totalCurrent / totalAssetsCurrent) * 100).toFixed(2) : '0.00';
  const compareEquitySharePct = totalAssetsCompare > 0 ? ((equity.totalCompare / totalAssetsCompare) * 100).toFixed(2) : '0.00';

  // Balance check: Assets should equal Equity + Liabilities.
  // Tolerance of 1 AED absorbs floating-point rounding artefacts from
  // multi-row accumulation (e.g. 0.29 AED diff on a 2.3 bn balance sheet).
  const diff = totalAssetsCurrent - totalEqLiabCurrent;
  const isBalanced = Math.abs(diff) < 1;

  return {
    currentAssets,
    nonCurrentAssets,
    currentLiab,
    nonCurrentLiab,
    equity,
    totalAssets: {
      current: totalAssetsCurrent,
      compare: totalAssetsCompare,
      variance: totalAssetsVar,
      variancePct: totalAssetsVarPct,
    },
    totalLiab: {
      current: totalLiabCurrent,
      compare: totalLiabCompare,
      variance: totalLiabVar,
      variancePct: totalLiabVarPct,
    },
    totalEqLiab: {
      current: totalEqLiabCurrent,
      compare: totalEqLiabCompare,
      variance: totalEqLiabVar,
      variancePct: totalEqLiabVarPct,
    },
    equitySharePct,
    compareEquitySharePct,
    isBalanced,
    diff,
  };
}

/* StatementCards — 3-column Balance Sheet Statement layout matching sample */
function StatementCards({
  statementData,
  currency,
  periodLabel,
  comparePeriodLabel,
  hasCompare,
  onDrilldown,
  loading,
  expanded = { currentAssets: true, nonCurrentAssets: true, currentLiab: true, nonCurrentLiab: true, equity: true },
  onToggle,
}) {
  const [assetsUnit, setAssetsUnit] = useState('aed');
  const [liabUnit, setLiabUnit] = useState('aed');
  const [equityUnit, setEquityUnit] = useState('aed');
  if (loading) {
    return (
      <div className="bs-statement-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
        {[1, 2, 3].map(i => (
          <div key={i} className="card" style={{ padding: 18 }}>
            <Skeleton h={22} w="60%" />
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {[...Array(6)].map((_, j) => <Skeleton key={j} h={20} />)}
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (!statementData) return null;

  const STH = {
    padding: '10px 16px',
    textAlign: 'right',
    fontSize: '0.74rem',
    fontWeight: 700,
    color: '#1e3a8a',
    background: '#f8fafc',
    borderBottom: '2px solid #e2e8f0',
    whiteSpace: 'nowrap',
  };
  const STH_L = { ...STH, textAlign: 'left', paddingLeft: 12, whiteSpace: 'nowrap', minWidth: 120, maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', position: 'sticky', left: 0, zIndex: 2, background: '#f8fafc' };

  const SSH = {
    padding: '7px 8px',
    textAlign: 'right',
    fontSize: '0.71rem',
    fontWeight: 800,
    color: '#1e1b4b',
    background: '#f8fafc',
    borderTop: '1px solid #e2e8f0',
    borderBottom: '1px solid #e2e8f0',
    whiteSpace: 'nowrap',
  };
  const SSH_L = { ...SSH, textAlign: 'left', paddingLeft: 12, whiteSpace: 'nowrap', minWidth: 120, maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', position: 'sticky', left: 0, zIndex: 2, background: '#f8fafc' };

  const STD = {
    padding: '6px 8px',
    textAlign: 'right',
    fontSize: '0.71rem',
    color: '#334155',
    borderBottom: '1px solid #f8fafc',
    whiteSpace: 'nowrap',
  };
  const STD_L = {
    ...STD,
    textAlign: 'left',
    color: '#1e293b',
    fontWeight: 500,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    paddingLeft: 12,
    minWidth: 120,
    maxWidth: 180,
    position: 'sticky',
    left: 0,
    background: '#fff',
    zIndex: 1,
  };

  const STOT = {
    padding: '10px 8px',
    textAlign: 'right',
    fontSize: '0.74rem',
    fontWeight: 900,
    color: '#1e3a8a',
    background: '#eff6ff',
    borderTop: '2px solid #bfdbfe',
    whiteSpace: 'nowrap',
  };
  const STOT_L = { ...STOT, textAlign: 'left', paddingLeft: 12, whiteSpace: 'nowrap', minWidth: 120, maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', position: 'sticky', left: 0, zIndex: 2, background: '#eff6ff' };

  const SGREEN_TOT = {
    padding: '10px 8px',
    textAlign: 'right',
    fontSize: '0.74rem',
    fontWeight: 900,
    color: '#15803d',
    background: '#f0fdf4',
    borderTop: '2px solid #86efac',
    whiteSpace: 'nowrap',
  };
  const SGREEN_TOT_L = { ...SGREEN_TOT, textAlign: 'left', paddingLeft: 12, whiteSpace: 'nowrap', minWidth: 120, maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', position: 'sticky', left: 0, zIndex: 2, background: '#f0fdf4' };

  const renderHeaders = (unit = 'aed') => (
    <thead>
      <tr>
        <th style={{ ...STH_L, minWidth: 175 }}>PARTICULARS / ACCOUNT</th>
        <th style={{ ...STH, minWidth: 92 }}>AS ON {periodLabel}</th>
        {hasCompare && (
          <>
            <th style={{ ...STH, minWidth: 92 }}>AS ON {comparePeriodLabel}</th>
            <th style={{ ...STH, minWidth: 90 }}>VAR ({unit === 'millions' ? `${currency} M` : currency})</th>
            <th style={{ ...STH, minWidth: 72 }}>VAR (%)</th>
          </>
        )}
      </tr>
    </thead>
  );

  const renderSubSection = (title, subData, sectionKey, unit = 'aed') => {
    const isExpanded = expanded[sectionKey] !== false;
    return (
      <Fragment key={sectionKey}>
        <tr
          onClick={() => onToggle && onToggle(sectionKey)}
          style={{ background: '#f8fafc', cursor: 'pointer', userSelect: 'none' }}
          title={`Click to ${isExpanded ? 'collapse' : 'expand'} ${title}`}
        >
          <td style={SSH_L}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{
                fontSize: '0.62rem',
                color: '#64748b',
                transition: 'transform 0.2s',
                transform: isExpanded ? 'rotate(90deg)' : 'rotate(0deg)',
                display: 'inline-block',
                width: 12,
                textAlign: 'center',
                flexShrink: 0,
              }}>
                ▶
              </span>
              <span style={{ whiteSpace: 'nowrap' }}>{title}</span>
              <span style={{ fontSize: '0.58rem', fontWeight: 600, color: '#64748b', background: '#e2e8f0', borderRadius: 8, padding: '1px 5px', marginLeft: 2, flexShrink: 0 }}>
                {subData?.rows?.length || 0}
              </span>
            </div>
          </td>
          <td style={{ ...SSH, color: '#1e3a8a' }}>{fmtTableCell(subData.totalCurrent, unit)}</td>
          {hasCompare && (
            <>
              <td style={{ ...SSH, color: '#64748b' }}>{fmtTableCell(subData.totalCompare, unit)}</td>
              <td style={{ ...SSH, color: getVarColor(subData.totalVariance) }}>{fmtTableCell(subData.totalVariance, unit)}</td>
              <td style={{ ...SSH, color: getVarColor(subData.totalVariancePct) }}>{fmtTablePct(subData.totalVariancePct)}</td>
            </>
          )}
        </tr>
        {isExpanded && (subData?.rows || []).map(row => (
          <tr
            key={row.code}
            onClick={onDrilldown ? () => onDrilldown({ account_code: row.code, account_name: row.name, balance_amount: row.current }) : undefined}
            style={{ cursor: onDrilldown ? 'pointer' : 'default' }}
            onMouseEnter={e => e.currentTarget.style.background = '#f8faff'}
            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
            title={onDrilldown ? `Click to view drilldown for ${row.name}` : undefined}
          >
            <td style={{ ...STD_L, paddingLeft: 24 }}>
              {row.name}
            </td>
            <td style={{ ...STD, fontWeight: 600 }}>{fmtTableCell(row.current, unit)}</td>
            {hasCompare && (
              <>
                <td style={{ ...STD, color: '#64748b' }}>{fmtTableCell(row.compare, unit)}</td>
                <td style={{ ...STD, color: getVarColor(row.variance), fontWeight: 600 }}>
                  {fmtTableCell(row.variance, unit)}
                </td>
                <td style={{ ...STD, color: getVarColor(row.variancePct), fontWeight: 600 }}>
                  {fmtTablePct(row.variancePct)}
                </td>
              </>
            )}
          </tr>
        ))}
      </Fragment>
    );
  };

  const isEquityExpanded = expanded['equity'] !== false;

  return (
    <div className="bs-statement-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14, alignItems: 'stretch' }}>
      {/* ── CARD 1: ASSETS ── */}
      <div className="card" style={{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, height: '100%' }}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid #e2e8f0', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, boxSizing: 'border-box' }}>
          <span style={{ fontWeight: 800, fontSize: '0.86rem', color: C.navy }}>
            Assets ({assetsUnit === 'millions' ? `${currency} Millions` : currency})
          </span>
          <UnitToggle unit={assetsUnit} onToggle={setAssetsUnit} currency={currency} />
        </div>
        <div className="bs-statement-table-scroll" style={{ flex: 1, overflowX: 'auto', display: 'flex', flexDirection: 'column' }}>
          <table style={{ width: '100%', minWidth: 400, borderCollapse: 'collapse', fontSize: '0.72rem', height: '100%' }}>
            {renderHeaders(assetsUnit)}
            <tbody>
              {renderSubSection('I. CURRENT ASSETS', statementData.currentAssets, 'currentAssets', assetsUnit)}
              {renderSubSection('II. NON CURRENT ASSETS', statementData.nonCurrentAssets, 'nonCurrentAssets', assetsUnit)}
              <tr style={{ height: '100%' }}>
                <td colSpan={hasCompare ? 5 : 2} style={{ border: 'none', padding: 0, background: 'transparent' }} />
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td style={STOT_L}>TOTAL ASSETS</td>
                <td style={STOT}>{fmtTableCell(statementData.totalAssets.current, assetsUnit)}</td>
                {hasCompare && (
                  <>
                    <td style={STOT}>{fmtTableCell(statementData.totalAssets.compare, assetsUnit)}</td>
                    <td style={{ ...STOT, color: getVarColor(statementData.totalAssets.variance) }}>{fmtTableCell(statementData.totalAssets.variance, assetsUnit)}</td>
                    <td style={{ ...STOT, color: getVarColor(statementData.totalAssets.variancePct) }}>{fmtTablePct(statementData.totalAssets.variancePct)}</td>
                  </>
                )}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* ── CARD 2: EQUITY & LIABILITIES ── */}
      <div className="card" style={{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, height: '100%' }}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid #e2e8f0', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, boxSizing: 'border-box' }}>
          <span style={{ fontWeight: 800, fontSize: '0.86rem', color: C.navy }}>
            Equity & Liabilities ({liabUnit === 'millions' ? `${currency} Millions` : currency})
          </span>
          <UnitToggle unit={liabUnit} onToggle={setLiabUnit} currency={currency} />
        </div>
        <div className="bs-statement-table-scroll" style={{ flex: 1, overflowX: 'auto', display: 'flex', flexDirection: 'column' }}>
          <table style={{ width: '100%', minWidth: 400, borderCollapse: 'collapse', fontSize: '0.72rem', height: '100%' }}>
            {renderHeaders(liabUnit)}
            <tbody>
              {renderSubSection('I. CURRENT LIABILITIES', statementData.currentLiab, 'currentLiab', liabUnit)}
              {renderSubSection('II. NON CURRENT LIABILITIES', statementData.nonCurrentLiab, 'nonCurrentLiab', liabUnit)}
              <tr style={{ height: '100%' }}>
                <td colSpan={hasCompare ? 5 : 2} style={{ border: 'none', padding: 0, background: 'transparent' }} />
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td style={STOT_L}>TOTAL LIABILITIES</td>
                <td style={STOT}>{fmtTableCell(statementData.totalLiab.current, liabUnit)}</td>
                {hasCompare && (
                  <>
                    <td style={STOT}>{fmtTableCell(statementData.totalLiab.compare, liabUnit)}</td>
                    <td style={{ ...STOT, color: getVarColor(statementData.totalLiab.variance) }}>{fmtTableCell(statementData.totalLiab.variance, liabUnit)}</td>
                    <td style={{ ...STOT, color: getVarColor(statementData.totalLiab.variancePct) }}>{fmtTablePct(statementData.totalLiab.variancePct)}</td>
                  </>
                )}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* ── CARD 3: EQUITY ── */}
      <div className="card" style={{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, height: '100%' }}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid #e2e8f0', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, boxSizing: 'border-box' }}>
          <span style={{ fontWeight: 800, fontSize: '0.86rem', color: '#15803d' }}>
            Equity ({equityUnit === 'millions' ? `${currency} Millions` : currency})
          </span>
          <UnitToggle unit={equityUnit} onToggle={setEquityUnit} currency={currency} />
        </div>
        <div className="bs-statement-table-scroll" style={{ flex: 1, overflowX: 'auto', display: 'flex', flexDirection: 'column' }}>
          <table style={{ width: '100%', minWidth: 400, borderCollapse: 'collapse', fontSize: '0.72rem', height: '100%' }}>
            {renderHeaders(equityUnit)}
            <tbody>
              <tr
                onClick={() => onToggle && onToggle('equity')}
                style={{ background: '#f8fafc', cursor: 'pointer', userSelect: 'none' }}
                title={`Click to ${isEquityExpanded ? 'collapse' : 'expand'} Equity accounts`}
              >
                <td style={SSH_L}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{
                      fontSize: '0.62rem',
                      color: '#64748b',
                      transition: 'transform 0.2s',
                      transform: isEquityExpanded ? 'rotate(90deg)' : 'rotate(0deg)',
                      display: 'inline-block',
                      width: 12,
                      textAlign: 'center',
                      flexShrink: 0,
                    }}>
                      ▶
                    </span>
                    <span style={{ whiteSpace: 'nowrap' }}>III. EQUITY</span>
                    <span style={{ fontSize: '0.58rem', fontWeight: 600, color: '#64748b', background: '#e2e8f0', borderRadius: 8, padding: '1px 5px', marginLeft: 2, flexShrink: 0 }}>
                      {statementData.equity?.rows?.length || 0}
                    </span>
                  </div>
                </td>
                <td style={{ ...SSH, color: '#15803d' }}>{fmtTableCell(statementData.equity.totalCurrent, equityUnit)}</td>
                {hasCompare && (
                  <>
                    <td style={{ ...SSH, color: '#64748b' }}>{fmtTableCell(statementData.equity.totalCompare, equityUnit)}</td>
                    <td style={{ ...SSH, color: getVarColor(statementData.equity.totalVariance) }}>{fmtTableCell(statementData.equity.totalVariance, equityUnit)}</td>
                    <td style={{ ...SSH, color: getVarColor(statementData.equity.totalVariancePct) }}>{fmtTablePct(statementData.equity.totalVariancePct)}</td>
                  </>
                )}
              </tr>
              {isEquityExpanded && (statementData.equity?.rows || []).map(row => (
                <tr
                  key={row.code}
                  onClick={onDrilldown ? () => onDrilldown({ account_code: row.code, account_name: row.name, balance_amount: row.current }) : undefined}
                  style={{ cursor: onDrilldown ? 'pointer' : 'default' }}
                  onMouseEnter={e => e.currentTarget.style.background = '#f8faff'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                  title={onDrilldown ? `Click to view drilldown for ${row.name}` : undefined}
                >
                  <td style={{ ...STD_L, paddingLeft: 24 }}>{row.name}</td>
                  <td style={{ ...STD, fontWeight: 600 }}>{fmtTableCell(row.current, equityUnit)}</td>
                  {hasCompare && (
                    <>
                      <td style={{ ...STD, color: '#64748b' }}>{fmtTableCell(row.compare, equityUnit)}</td>
                      <td style={{ ...STD, color: getVarColor(row.variance), fontWeight: 600 }}>
                        {fmtTableCell(row.variance, equityUnit)}
                      </td>
                      <td style={{ ...STD, color: getVarColor(row.variancePct), fontWeight: 600 }}>
                        {fmtTablePct(row.variancePct)}
                      </td>
                    </>
                  )}
                </tr>
              ))}
              <tr style={{ background: '#f8fafc', borderTop: '1px solid #e2e8f0' }}>
                <td style={{ ...STD_L, fontWeight: 800, color: C.navy }}>Total Equity</td>
                <td style={{ ...STD, fontWeight: 800, color: C.navy }}>{fmtTableCell(statementData.equity.totalCurrent, equityUnit)}</td>
                {hasCompare && (
                  <>
                    <td style={{ ...STD, fontWeight: 800, color: '#64748b' }}>{fmtTableCell(statementData.equity.totalCompare, equityUnit)}</td>
                    <td style={{ ...STD, fontWeight: 800, color: getVarColor(statementData.equity.totalVariance) }}>{fmtTableCell(statementData.equity.totalVariance, equityUnit)}</td>
                    <td style={{ ...STD, fontWeight: 800, color: getVarColor(statementData.equity.totalVariancePct) }}>{fmtTablePct(statementData.equity.totalVariancePct)}</td>
                  </>
                )}
              </tr>
              {/* Equity Insight Widget embedded inside table as spanning row */}
              <tr>
                <td colSpan={hasCompare ? 5 : 2} style={{ padding: '10px 12px', border: 'none', background: '#fff' }}>
                  <div style={{
                    background: 'linear-gradient(90deg, #f0fdf4, #ecfdf5)',
                    border: '1px solid #bbf7d0',
                    borderRadius: 12,
                    padding: '10px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{
                        width: 36, height: 36, borderRadius: '50%',
                        background: '#dcfce7', display: 'flex',
                        alignItems: 'center', justifyContent: 'center',
                        fontSize: '1.1rem', flexShrink: 0,
                      }}>
                        🏢
                      </div>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.78rem', color: '#15803d' }}>
                          Total Equity represents {statementData.equitySharePct}% of Total Assets
                        </div>
                        {hasCompare && (
                          <div style={{ fontSize: '0.68rem', color: '#16a34a', marginTop: 2 }}>
                            vs {statementData.compareEquitySharePct}% as on {comparePeriodLabel}
                          </div>
                        )}
                      </div>
                    </div>
                    <div style={{ color: '#16a34a', fontSize: '1.4rem', fontWeight: 800 }}>
                      ↗
                    </div>
                  </div>
                </td>
              </tr>
              <tr style={{ height: '100%' }}>
                <td colSpan={hasCompare ? 5 : 2} style={{ border: 'none', padding: 0, background: 'transparent' }} />
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td style={SGREEN_TOT_L}>TOTAL EQUITY & LIABILITIES</td>
                <td style={SGREEN_TOT}>{fmtTableCell(statementData.totalEqLiab.current, equityUnit)}</td>
                {hasCompare && (
                  <>
                    <td style={SGREEN_TOT}>{fmtTableCell(statementData.totalEqLiab.compare, equityUnit)}</td>
                    <td style={{ ...SGREEN_TOT, color: getVarColor(statementData.totalEqLiab.variance) }}>{fmtTableCell(statementData.totalEqLiab.variance, equityUnit)}</td>
                    <td style={{ ...SGREEN_TOT, color: getVarColor(statementData.totalEqLiab.variancePct) }}>{fmtTablePct(statementData.totalEqLiab.variancePct)}</td>
                  </>
                )}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ── Hook for modal-local cascading filter options ────────────────── */
function useModalCascadingFilters(modalFilters, baseFilterOptions) {
  const [modalOptions, setModalOptions] = useState(baseFilterOptions || {});

  useEffect(() => {
    setModalOptions(baseFilterOptions || {});
  }, [baseFilterOptions]);

  const modalHierarchyKey = useMemo(
    () => JSON.stringify({
      lg: modalFilters?.legalGroup,
      le: modalFilters?.legalEntity,
      pd: modalFilters?.parentDivision,
    }),
    [modalFilters?.legalGroup, modalFilters?.legalEntity, modalFilters?.parentDivision]
  );

  const isFirstMount = useRef(true);
  useEffect(() => {
    if (isFirstMount.current) {
      isFirstMount.current = false;
      return;
    }

    const hasActivePD = modalFilters?.parentDivision && !modalFilters.parentDivision.includes('All') && modalFilters.parentDivision.length > 0;
    const hasActiveLE = modalFilters?.legalEntity && !modalFilters.legalEntity.includes('All') && modalFilters.legalEntity.length > 0;
    const hasActiveLG = modalFilters?.legalGroup && !modalFilters.legalGroup.includes('All') && modalFilters.legalGroup.length > 0;

    if (!hasActivePD && !hasActiveLE && !hasActiveLG) {
      setModalOptions(baseFilterOptions || {});
      return;
    }

    fetchBSFilters({
      legalGroup:     modalFilters?.legalGroup,
      legalEntity:    modalFilters?.legalEntity,
      parentDivision: modalFilters?.parentDivision,
      isCascade: true,
    }).then(data => {
      if (!data) return;
      setModalOptions(prev => ({
        ...prev,
        legalEntities:  (hasActivePD || hasActiveLE) && prev.legalEntities?.length ? prev.legalEntities : (data?.legal_entities || prev.legalEntities || []),
        parentDivisions:hasActivePD && prev.parentDivisions?.length ? prev.parentDivisions : (data?.parent_divisions || prev.parentDivisions || []),
        subdivisions:   data?.subdivisions || [],
      }));
    }).catch(err => {
      console.warn('[useModalCascadingFilters] cascade error:', err);
    });
  }, [modalHierarchyKey, baseFilterOptions]);

  return modalOptions;
}
/* ============================================================
   BS MONTH-ON-MONTH VIEW ALL
   Full Balance Sheet hierarchy across monthly columns for a year.
   Fetches /api/bs/summary for each month in parallel via
   fetchBSSummaryMoM() and reuses existing global filters.
============================================================ */
function BSMoMViewAll({ currency = 'AED', filterOptions = {}, appliedFilters = {}, onDrilldown }) {
  const periods = filterOptions.periods || [];
  const yearOptions = useMemo(() => {
    const yrs = [...new Set(
      periods
        .map(p => (typeof p === 'object' ? p.period : String(p)))
        .filter(p => p && /^\d{4}-\d{2}$/.test(p))
        .map(p => p.split('-')[0])
    )].sort((a, b) => b.localeCompare(a));
    return yrs.length ? yrs : [String(new Date().getFullYear())];
  }, [periods]);

  const syncedYear = useMemo(() => {
    const p = appliedFilters?.period;
    if (p && /^\d{4}-/.test(String(p))) {
      const y = String(p).split('-')[0];
      if (yearOptions.includes(y)) return y;
    }
    return yearOptions[0] || String(new Date().getFullYear());
  }, [appliedFilters?.period, yearOptions]);

  const [draftYear, setDraftYear] = useState(syncedYear);
  const [appliedYear, setAppliedYear] = useState(syncedYear);
  const [unit, setUnit] = useState('millions');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    setDraftYear(syncedYear);
    setAppliedYear(syncedYear);
  }, [syncedYear]);

  const [momData, setMomData] = useState({ months: [], periods: [], sections: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState({});
  const [subExpanded, setSubExpanded] = useState({});

  const allowedGroupIds = useMemo(() => (
    (filterOptions.legalGroups || [])
      .map(g => (typeof g === 'object' && g !== null ? (g.id !== undefined ? g.id : g.value) : g))
      .filter(id => id !== undefined && id !== null && id !== 'All' && !isNaN(Number(id)))
      .map(Number)
  ), [filterOptions.legalGroups]);

  const filterKey = useMemo(() => JSON.stringify({
    year: appliedYear,
    currency,
    lg: appliedFilters?.legalGroup,
    le: appliedFilters?.legalEntity,
    pd: appliedFilters?.parentDivision,
    sd: appliedFilters?.subdivision,
    ledger: appliedFilters?.ledger,
    periodCount: periods.length,
  }), [appliedYear, currency, appliedFilters, periods.length]);

  useEffect(() => {
    if (!appliedYear || !periods.length) return;
    let cancelled = false;
    setLoading(true);
    setError('');

    fetchBSSummaryMoM({
      ...appliedFilters,
      allowedLegalGroups: allowedGroupIds.length > 0 ? allowedGroupIds : undefined,
      year: appliedYear,
      allPeriods: periods,
      currency,
    })
      .then(result => {
        if (cancelled) return;
        setMomData(result);
        const exp = {};
        const subExp = {};
        (result.sections || []).forEach(s => {
          exp[s.name] = true;
          (s.subSections || []).forEach(ss => {
            subExp[`${s.name}:${ss.name}`] = true;
          });
        });
        setExpanded(exp);
        setSubExpanded(subExp);
      })
      .catch(err => {
        if (cancelled) return;
        setError(err?.message || 'Failed to load Month-on-Month data.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey]);

  const handleApply = () => setAppliedYear(draftYear);
  const handleReset = () => {
    setDraftYear(syncedYear);
    setAppliedYear(syncedYear);
    setSearchQuery('');
  };

  const expandAll = () => {
    const exp = {};
    const subExp = {};
    (momData.sections || []).forEach(s => {
      exp[s.name] = true;
      (s.subSections || []).forEach(ss => {
        subExp[`${s.name}:${ss.name}`] = true;
      });
    });
    setExpanded(exp);
    setSubExpanded(subExp);
  };

  const collapseAll = () => {
    const exp = {};
    const subExp = {};
    (momData.sections || []).forEach(s => {
      exp[s.name] = true;
      (s.subSections || []).forEach(ss => {
        subExp[`${s.name}:${ss.name}`] = false;
      });
    });
    setExpanded(exp);
    setSubExpanded(subExp);
  };

  const { months, periods: periodCodes = [], sections } = momData;
  const n = months.length;
  const q = searchQuery.trim().toLowerCase();

  const filteredSections = useMemo(() => {
    if (!q) return sections;
    return sections
      .map(sec => {
        const subSections = (sec.subSections || [])
          .map(sub => {
            const accounts = (sub.accounts || []).filter(acc =>
              (acc.account_name || '').toLowerCase().includes(q) ||
              (acc.account_code || '').toLowerCase().includes(q)
            );
            return accounts.length > 0 ? { ...sub, accounts } : null;
          })
          .filter(Boolean);
        return subSections.length > 0 ? { ...sec, subSections } : null;
      })
      .filter(Boolean);
  }, [sections, q]);

  const SH = {
    padding: '9px 10px', textAlign: 'right', fontSize: '0.70rem', fontWeight: 700,
    color: '#1e3a8a', background: '#f0f4ff', borderBottom: '2px solid #c7d7ff',
    whiteSpace: 'nowrap', position: 'sticky', top: 0, zIndex: 2,
  };
  const SH_L = {
    ...SH, textAlign: 'left', position: 'sticky', left: 0, top: 0, zIndex: 3,
    minWidth: 230, maxWidth: 270,
  };
  const SEC = {
    padding: '8px 12px', fontWeight: 800, fontSize: '0.74rem', color: '#1e3a8a',
    background: '#e8eeff', borderBottom: '1px solid #c7d7ff', cursor: 'pointer',
    whiteSpace: 'nowrap',
  };
  const SUB = {
    padding: '7px 12px 7px 22px', fontWeight: 700, fontSize: '0.71rem',
    color: '#1e293b', background: '#f8fafc', borderBottom: '1px solid #e2e8f0',
    cursor: 'pointer', whiteSpace: 'nowrap',
  };
  const ACC = {
    padding: '6px 12px 6px 36px', fontSize: '0.70rem', color: '#334155',
    borderBottom: '1px solid #f1f5f9', background: '#fff',
  };
  const NUM = {
    padding: '6px 10px', textAlign: 'right', fontSize: '0.70rem',
    color: '#334155', borderBottom: '1px solid #f1f5f9', whiteSpace: 'nowrap',
  };

  const pctLabel = v => (v === null || v === undefined ? null : `${v > 0 ? '+' : ''}${v}%`);

  return (
    <div style={{ width: '100%' }}>
      {/* Toolbar */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        gap: 10, padding: '10px 16px', borderBottom: '1px solid #e2e8f0',
        background: '#f8fafc', flexWrap: 'wrap',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#1e3a8a' }}>Year:</span>
          <select
            id="select-bs-mom-year"
            value={draftYear}
            onChange={e => setDraftYear(e.target.value)}
            style={{
              fontSize: '0.76rem', fontWeight: 600, padding: '4px 10px', borderRadius: 6,
              border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', outline: 'none',
            }}
          >
            {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
          <button
            type="button"
            onClick={handleApply}
            style={{
              padding: '5px 14px', background: C.primary, color: '#fff', border: 'none',
              borderRadius: 7, fontSize: '0.73rem', fontWeight: 700, cursor: 'pointer',
            }}
          >
            Apply
          </button>
          <button
            type="button"
            onClick={handleReset}
            style={{
              padding: '5px 10px', background: '#f1f5f9', color: C.slate, border: '1px solid #e2e8f0',
              borderRadius: 7, fontSize: '0.73rem', fontWeight: 600, cursor: 'pointer',
            }}
          >
            Reset
          </button>

          <input
            type="text"
            placeholder="Search account..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            style={{
              padding: '5px 10px', fontSize: '0.72rem', borderRadius: 6,
              border: '1px solid #cbd5e1', outline: 'none', width: 170, background: '#fff',
            }}
          />

          <div style={{ display: 'flex', alignItems: 'center', background: '#e2e8f0', borderRadius: 6, padding: 2 }}>
            <button
              type="button"
              onClick={expandAll}
              style={{
                fontSize: '0.67rem', fontWeight: 600, color: '#334155', background: 'transparent',
                border: 'none', borderRadius: 4, padding: '3px 8px', cursor: 'pointer',
              }}
            >
              + Expand All
            </button>
            <button
              type="button"
              onClick={collapseAll}
              style={{
                fontSize: '0.67rem', fontWeight: 600, color: '#334155', background: 'transparent',
                border: 'none', borderRadius: 4, padding: '3px 8px', cursor: 'pointer',
              }}
            >
              - Collapse All
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <UnitToggle currency={currency} unit={unit} onToggle={setUnit} />
          <button
            type="button"
            disabled={loading || n === 0}
            onClick={() => exportMoMToExcel(momData, currency, { year: appliedYear, unit })}
            style={{
              fontSize: '0.70rem', fontWeight: 700, color: '#15803d', background: '#f0fdf4',
              border: '1px solid #bbf7d0', borderRadius: 6, padding: '5px 10px',
              cursor: loading || n === 0 ? 'not-allowed' : 'pointer', opacity: loading || n === 0 ? 0.6 : 1,
            }}
          >
            📊 Excel
          </button>
          <button
            type="button"
            disabled={loading || n === 0}
            onClick={() => exportMoMToPDF(momData, currency, { year: appliedYear, unit })}
            style={{
              fontSize: '0.70rem', fontWeight: 700, color: '#be123c', background: '#fff1f2',
              border: '1px solid #fecdd3', borderRadius: 6, padding: '5px 10px',
              cursor: loading || n === 0 ? 'not-allowed' : 'pointer', opacity: loading || n === 0 ? 0.6 : 1,
            }}
          >
            📄 PDF
          </button>
          {loading && <span style={{ fontSize: '0.72rem', color: C.muted }}>⏳ Loading {appliedYear}…</span>}
        </div>
      </div>

      {/* Error */}
      {error && (
        <div style={{
          padding: '12px 16px', background: '#fff1f2', color: '#be123c',
          fontSize: '0.76rem', borderBottom: '1px solid #fecdd3',
        }}>
          ⚠️ {error}
        </div>
      )}

      {/* Loading skeleton */}
      {loading && !error && (
        <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {[...Array(8)].map((_, i) => (
            <div key={i} style={{
              height: 20, background: '#f1f5f9', borderRadius: 4,
              width: `${50 + (i % 4) * 12}%`, animation: 'bs-shimmer 1.5s infinite',
            }} />
          ))}
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && n === 0 && (
        <div style={{ padding: 40, textAlign: 'center', color: C.muted, fontSize: '0.8rem' }}>
          No monthly data available for {appliedYear}. Please select a different year or adjust filters.
        </div>
      )}

      {/* No search results */}
      {!loading && !error && n > 0 && filteredSections.length === 0 && (
        <div style={{ padding: 32, textAlign: 'center', color: C.muted, fontSize: '0.8rem' }}>
          No accounts match "{searchQuery}".
        </div>
      )}

      {/* Table */}
      {!loading && !error && n > 0 && filteredSections.length > 0 && (
        <div className="bs-statement-table-scroll" style={{ overflowX: 'auto', maxHeight: '70vh' }}>
          <table style={{ width: '100%', minWidth: 250 + n * 120, borderCollapse: 'collapse', fontSize: '0.70rem' }}>
            <thead>
              <tr>
                <th style={SH_L}>
                  Account / Section
                  <div style={{ fontWeight: 400, fontSize: '0.60rem', color: '#64748b' }}>
                    {unit === 'millions' ? `${currency} Millions` : currency} · Click value to drill down
                  </div>
                </th>
                {months.map((m, i) => (
                  <th key={i} style={SH}>
                    {m}
                    <div style={{ fontWeight: 400, fontSize: '0.60rem', opacity: 0.75 }}>Balance / MoM %</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredSections.map(sec => {
                const secOpen = q ? true : expanded[sec.name] !== false;
                return (
                  <Fragment key={sec.name}>
                    <tr onClick={() => setExpanded(p => ({ ...p, [sec.name]: !secOpen }))}>
                      <td style={{ ...SEC, position: 'sticky', left: 0, zIndex: 1 }}>
                        {secOpen ? '▾' : '▸'} {sec.name}
                      </td>
                      {sec.monthly.map((v, i) => {
                        const pct = pctLabel(sec.momPct?.[i]);
                        return (
                          <td key={i} style={{ ...NUM, background: '#e8eeff', fontWeight: 800, color: '#1e3a8a' }}>
                            <div>{fmtTableCell(v, unit)}</div>
                            {pct && (
                              <div style={{ fontSize: '0.60rem', fontWeight: 600, color: sec.momPct[i] >= 0 ? '#15803d' : '#be123c' }}>
                                {pct}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>

                    {secOpen && sec.subSections.map(sub => {
                      const subKey = `${sec.name}:${sub.name}`;
                      const subOpen = q ? true : subExpanded[subKey] !== false;
                      return (
                        <Fragment key={subKey}>
                          <tr onClick={() => setSubExpanded(p => ({ ...p, [subKey]: !subOpen }))}>
                            <td style={{ ...SUB, position: 'sticky', left: 0, zIndex: 1 }}>
                              {subOpen ? '▾' : '▸'} {sub.name}
                              <span style={{
                                fontSize: '0.60rem', fontWeight: 600, color: '#64748b',
                                background: '#e2e8f0', borderRadius: 8, padding: '1px 6px', marginLeft: 6,
                              }}>
                                {sub.accounts.length}
                              </span>
                            </td>
                            {sub.monthly.map((v, i) => {
                              const pct = pctLabel(sub.momPct?.[i]);
                              return (
                                <td key={i} style={{ ...NUM, background: '#f8fafc', fontWeight: 700, color: '#1e293b' }}>
                                  <div>{fmtTableCell(v, unit)}</div>
                                  {pct && (
                                    <div style={{ fontSize: '0.60rem', fontWeight: 600, color: sub.momPct[i] >= 0 ? '#15803d' : '#be123c' }}>
                                      {pct}
                                    </div>
                                  )}
                                </td>
                              );
                            })}
                          </tr>

                          {subOpen && sub.accounts.map(acc => (
                            <tr
                              key={`${subKey}:${acc.account_name}`}
                              onMouseEnter={e => { e.currentTarget.style.background = '#f8faff'; }}
                              onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
                            >
                              <td style={{ ...ACC, position: 'sticky', left: 0, zIndex: 1 }}>
                                {acc.account_name}
                              </td>
                              {acc.monthly.map((v, i) => {
                                const pct = v !== 0 ? pctLabel(acc.momPct?.[i]) : null;
                                const canDrill = Boolean(onDrilldown && v !== 0 && periodCodes[i]);
                                return (
                                  <td
                                    key={i}
                                    onClick={canDrill ? () => onDrilldown({
                                      account_code: acc.account_code,
                                      account_name: acc.account_name,
                                      balance_amount: v,
                                      period: periodCodes[i],
                                    }) : undefined}
                                    title={canDrill ? `Click to drill down ${acc.account_name} (${months[i]})` : undefined}
                                    style={{
                                      ...NUM,
                                      color: v === 0 ? '#cbd5e1' : '#334155',
                                      cursor: canDrill ? 'pointer' : 'default',
                                    }}
                                  >
                                    <div>{v === 0 ? '—' : fmtTableCell(v, unit)}</div>
                                    {pct && (
                                      <div style={{ fontSize: '0.59rem', fontWeight: 600, color: acc.momPct[i] >= 0 ? '#15803d' : '#be123c' }}>
                                        {pct}
                                      </div>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </Fragment>
                      );
                    })}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Footer */}
      {!loading && n > 0 && (
        <div style={{
          padding: '8px 16px', fontSize: '0.64rem', color: C.muted,
          display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #f1f5f9',
        }}>
          <span>All values in {unit === 'millions' ? `${currency} Millions` : currency} · Year: {appliedYear} · {n} month(s) loaded</span>
          <span>Source: Oracle Fusion Cloud</span>
        </div>
      )}
    </div>
  );
}

/* ── Statement View All Modal Content (Filters, Split Panels, Hierarchy, Expand/Collapse & Exports) ── */
function StatementViewAll({
  statementData: initialStatementData,
  summaryData,
  compareSummaryData,
  currency,
  periodLabel,
  comparePeriodLabel,
  hasCompare,
  filterOptions,
  appliedFilters,
  onApplyFilters,
  onDrilldown,
  loading,
}) {
  const [modalFilters, setModalFilters] = useState({
    legalGroup: appliedFilters?.legalGroup || ['All'],
    legalEntity: appliedFilters?.legalEntity || ['All'],
    parentDivision: appliedFilters?.parentDivision || ['All'],
    subdivision: appliedFilters?.subdivision || ['All'],
    period: appliedFilters?.period || '',
    comparePeriod: appliedFilters?.comparePeriod || '',
    currency: currency || 'AED',
  });

  const modalOptions = useModalCascadingFilters(modalFilters, filterOptions);

  // Re-sync whenever the parent page's appliedFilters or currency changes
  // (e.g. user changes period/currency on main page then opens View All)
  useEffect(() => {
    setModalFilters({
      legalGroup:     appliedFilters?.legalGroup     || ['All'],
      legalEntity:    appliedFilters?.legalEntity    || ['All'],
      parentDivision: appliedFilters?.parentDivision || ['All'],
      subdivision:    appliedFilters?.subdivision    || ['All'],
      period:         appliedFilters?.period         || '',
      comparePeriod:  appliedFilters?.comparePeriod  || '',
      currency:       currency || 'AED',
    });
  }, [appliedFilters, currency]);

  const [activeTab, setActiveTab] = useState('statement');
  const [modalUnit, setModalUnit] = useState('aed');
  const [searchQuery, setSearchQuery] = useState('');
  const [expanded, setExpanded] = useState({
    currentAssets: true,
    nonCurrentAssets: true,
    currentLiab: true,
    nonCurrentLiab: true,
    equity: true,
  });

  const toggle = (key) => setExpanded(prev => ({ ...prev, [key]: !prev[key] }));
  const expandAll = () => setExpanded({ currentAssets: true, nonCurrentAssets: true, currentLiab: true, nonCurrentLiab: true, equity: true });
  const collapseAll = () => setExpanded({ currentAssets: false, nonCurrentAssets: false, currentLiab: false, nonCurrentLiab: false, equity: false });

  const handleApply = () => {
    if (onApplyFilters) {
      onApplyFilters(modalFilters);
    }
  };

  const handleReset = () => {
    const p1 = filterOptions?.periods?.[0];
    const p2 = filterOptions?.periods?.[1];
    const first  = (p1 && typeof p1 === 'object' ? p1.period : p1) || '';
    const second = (p2 && typeof p2 === 'object' ? p2.period : p2) || '';
    const reset = {
      legalGroup:     ['All'],
      legalEntity:    ['All'],
      parentDivision: ['All'],
      subdivision:    ['All'],
      period:         first,
      comparePeriod:  second,
      currency:       'AED',
    };
    setModalFilters(reset);
    if (onApplyFilters) {
      onApplyFilters(reset);
    }
  };

  const handleExcel = () => {
    exportStatementToExcel(initialStatementData, modalFilters.currency, {
      period: modalFilters.period || periodLabel,
      comparePeriod: modalFilters.comparePeriod || comparePeriodLabel,
      unit: modalUnit,
      ...modalFilters
    });
  };

  const handlePDF = () => {
    exportStatementToPDF(initialStatementData, modalFilters.currency, {
      period: modalFilters.period || periodLabel,
      comparePeriod: modalFilters.comparePeriod || comparePeriodLabel,
      unit: modalUnit,
      ...modalFilters
    });
  };

  if (!initialStatementData) {
    return <div style={{ padding: 32, textAlign: 'center', color: C.muted, fontSize: '0.8rem' }}>No data available</div>;
  }

  const query = searchQuery.trim().toLowerCase();
  const filterRows = (rows = []) => {
    if (!query) return rows;
    return rows.filter(r => (r.name || '').toLowerCase().includes(query) || (r.code || '').toLowerCase().includes(query));
  };

  const cAssetsRows = filterRows(initialStatementData.currentAssets?.rows);
  const ncAssetsRows = filterRows(initialStatementData.nonCurrentAssets?.rows);
  const cLiabRows = filterRows(initialStatementData.currentLiab?.rows);
  const ncLiabRows = filterRows(initialStatementData.nonCurrentLiab?.rows);
  const equityRows = filterRows(initialStatementData.equity?.rows);

  const isQueryActive = Boolean(query);

  const VTH = {
    padding: '8px 12px',
    textAlign: 'right',
    fontSize: '0.74rem',
    fontWeight: 700,
    color: '#1e3a8a',
    background: '#f8fafc',
    borderBottom: '2px solid #e2e8f0',
    whiteSpace: 'nowrap',
    textTransform: 'uppercase',
    boxSizing: 'border-box',
  };
  const VTH_L = { ...VTH, textAlign: 'left', whiteSpace: 'normal', minWidth: '120px' };

  const VSH = {
    padding: '8px 12px',
    textAlign: 'right',
    fontSize: '0.73rem',
    fontWeight: 800,
    color: '#1e1b4b',
    background: '#f8fafc',
    borderTop: '1px solid #e2e8f0',
    borderBottom: '1px solid #e2e8f0',
    whiteSpace: 'nowrap',
  };
  const VSH_L = { ...VSH, textAlign: 'left', whiteSpace: 'normal', minWidth: '120px' };

  const VTD = {
    padding: '7px 12px',
    textAlign: 'right',
    fontSize: '0.73rem',
    color: '#334155',
    borderBottom: '1px solid #f1f5f9',
    whiteSpace: 'nowrap',
  };
  const VTD_L = { ...VTD, textAlign: 'left', whiteSpace: 'normal', wordBreak: 'break-word', minWidth: '120px' };

  const VTOT = {
    padding: '10px 12px',
    textAlign: 'right',
    fontSize: '0.78rem',
    fontWeight: 900,
    color: '#1e3a8a',
    background: '#f8faff',
    borderTop: '2px solid #bfdbfe',
    whiteSpace: 'nowrap',
  };
  const VTOT_L = { ...VTOT, textAlign: 'left', whiteSpace: 'normal', minWidth: '120px' };

  const renderSectionTable = (subTitle, subData, rows, sectionKey) => {
    const isExp = isQueryActive || expanded[sectionKey] !== false;
    return (
      <Fragment key={sectionKey}>
        <tr
          onClick={() => toggle(sectionKey)}
          style={{ background: '#f8fafc', cursor: 'pointer', userSelect: 'none' }}
          title={`Click to ${isExp ? 'collapse' : 'expand'} ${subTitle}`}
        >
          <td style={{ ...VSH_L, display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{
              fontSize: '0.62rem',
              color: '#64748b',
              transition: 'transform 0.2s',
              transform: isExp ? 'rotate(90deg)' : 'rotate(0deg)',
              display: 'inline-block',
              width: 12,
              textAlign: 'center',
            }}>
              ▶
            </span>
            <span>{subTitle}</span>
            <span style={{ fontSize: '0.6rem', fontWeight: 600, color: '#64748b', background: '#e2e8f0', borderRadius: 8, padding: '1px 6px', marginLeft: 2 }}>
              {rows.length} {isQueryActive ? `of ${subData?.rows?.length}` : 'accounts'}
            </span>
          </td>
          <td style={{ ...VSH, color: '#1e3a8a' }}>{fmtTableCell(subData.totalCurrent, modalUnit)}</td>
          {hasCompare && (
            <>
              <td style={{ ...VSH, color: '#64748b' }}>{fmtTableCell(subData.totalCompare, modalUnit)}</td>
              <td style={{ ...VSH, color: getVarColor(subData.totalVariance) }}>{fmtTableCell(subData.totalVariance, modalUnit)}</td>
              <td style={{ ...VSH, color: getVarColor(subData.totalVariancePct) }}>{fmtTablePct(subData.totalVariancePct)}</td>
            </>
          )}
        </tr>
        {isExp && rows.map(r => (
          <tr
            key={r.code}
            onClick={onDrilldown ? () => onDrilldown({ account_code: r.code, account_name: r.name, balance_amount: r.current }) : undefined}
            style={{ cursor: onDrilldown ? 'pointer' : 'default' }}
            onMouseEnter={e => e.currentTarget.style.background = '#f8faff'}
            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
            title={onDrilldown ? `Click to view drilldown for ${r.name}` : undefined}
          >
            <td style={{ ...VTD_L, paddingLeft: 24 }}>
              {/* <span style={{ fontFamily: 'monospace', fontSize: '0.68rem', color: '#64748b', marginRight: 8 }}>{r.code}</span> */}
              <span style={{ fontWeight: 500, color: '#1e293b' }}>{r.name}</span>
            </td>
            <td style={{ ...VTD, fontWeight: 600 }}>{fmtTableCell(r.current, modalUnit)}</td>
            {hasCompare && (
              <>
                <td style={{ ...VTD, color: '#64748b' }}>{fmtTableCell(r.compare, modalUnit)}</td>
                <td style={{ ...VTD, color: getVarColor(r.variance), fontWeight: 600 }}>{fmtTableCell(r.variance, modalUnit)}</td>
                <td style={{ ...VTD, color: getVarColor(r.variancePct), fontWeight: 600 }}>{fmtTablePct(r.variancePct)}</td>
              </>
            )}
          </tr>
        ))}
      </Fragment>
    );
  };

  const BANNER_HEIGHT = 40;

  const renderTableHeaders = (title, total, isAssets = true) => (
    <thead style={{ background: '#f8fafc' }}>
      <tr>
        <th
          colSpan={hasCompare ? 5 : 2}
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 30,
            height: BANNER_HEIGHT,
            minHeight: BANNER_HEIGHT,
            maxHeight: BANNER_HEIGHT,
            lineHeight: `${BANNER_HEIGHT}px`,
            boxSizing: 'border-box',
            padding: '0 14px',
            background: isAssets ? 'linear-gradient(90deg, #eff6ff, #fff)' : 'linear-gradient(90deg, #f0fdf4, #fff)',
            borderBottom: isAssets ? '1px solid #bfdbfe' : '1px solid #bbf7d0',
            textAlign: 'left',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: '100%', width: '100%' }}>
            <span style={{ fontWeight: 800, fontSize: '0.84rem', color: isAssets ? '#1e3a8a' : '#14532d' }}>
              {title}
            </span>
            <span style={{ fontWeight: 800, fontSize: '0.80rem', color: isAssets ? '#2563eb' : '#15803d' }}>
              {total}
            </span>
          </div>
        </th>
      </tr>
      <tr>
        <th style={{ ...VTH_L, width: hasCompare ? '38%' : '65%', position: 'sticky', top: BANNER_HEIGHT - 1, zIndex: 25, background: '#f8fafc' }}>Account</th>
        <th style={{ ...VTH, position: 'sticky', top: BANNER_HEIGHT - 1, zIndex: 25, background: '#f8fafc' }}>As on {periodLabel}</th>
        {hasCompare && (
          <>
            <th style={{ ...VTH, position: 'sticky', top: BANNER_HEIGHT - 1, zIndex: 25, background: '#f8fafc' }}>As on {comparePeriodLabel}</th>
            <th style={{ ...VTH, position: 'sticky', top: BANNER_HEIGHT - 1, zIndex: 25, background: '#f8fafc' }}>VAR ({modalUnit === 'millions' ? `${modalFilters.currency} M` : modalFilters.currency})</th>
            <th style={{ ...VTH, position: 'sticky', top: BANNER_HEIGHT - 1, zIndex: 25, background: '#f8fafc' }}>VAR (%)</th>
          </>
        )}
      </tr>
    </thead>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {/* -- Tab switcher -- */}
      <div style={{ display: 'flex', gap: 4, padding: '10px 16px 0', borderBottom: '1px solid #e2e8f0', background: '#fff', overflowX: 'auto', flexShrink: 0 }}>
        {[
          ['statement', 'Balance Sheet Statement'],
          ['mom', 'Month on Month'],
        ].map(([key, label]) => (
          <button key={key} type="button" onClick={() => setActiveTab(key)} style={{
            padding: '8px 14px', border: 'none', borderBottom: activeTab === key ? `3px solid ${C.primary}` : '3px solid transparent',
            background: activeTab === key ? '#eff6ff' : 'transparent', color: activeTab === key ? C.primary : C.slate,
            fontSize: '0.74rem', fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap', borderRadius: '7px 7px 0 0',
          }}>{label}</button>
        ))}
      </div>

      {/* -- Month on Month tab -- */}
      {activeTab === 'mom' && (
        <BSMoMViewAll currency={currency} filterOptions={filterOptions} appliedFilters={appliedFilters} onDrilldown={onDrilldown} />
      )}

      {/* -- Statement tab -- */}
      {activeTab === 'statement' && (
    <div style={{ padding: '12px 18px', display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* ── Filter Bar inside Modal ── */}
      <div style={{
        padding: '12px 14px',
        background: '#f8fafc',
        borderRadius: 10,
        border: '1px solid #e2e8f0',
        display: 'flex',
        flexWrap: 'wrap',
        gap: 10,
        alignItems: 'center',
        justifyContent: 'space-between',
      }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', flex: 1 }}>
          {/* Legal Group */}
          <div style={{ minWidth: 140, maxWidth: 190, flex: 1 }}>
            <label style={{ fontSize: '0.66rem', fontWeight: 700, color: C.slate, display: 'block', marginBottom: 3 }}>
              Legal Group
            </label>
            <MultiSelect
              options={modalOptions?.legalGroups || []}
              value={modalFilters.legalGroup}
              onChange={v => setModalFilters(f => ({ ...f, legalGroup: v, legalEntity: ['All'], parentDivision: ['All'], subdivision: ['All'] }))}
              placeholder="All Groups"
            />
          </div>

          {/* Legal Entity */}
          <div style={{ minWidth: 140, maxWidth: 190, flex: 1 }}>
            <label style={{ fontSize: '0.66rem', fontWeight: 700, color: C.slate, display: 'block', marginBottom: 3 }}>
              Legal Entity
            </label>
            <MultiSelect
              options={modalOptions?.legalEntities || []}
              value={modalFilters.legalEntity}
              onChange={v => setModalFilters(f => ({ ...f, legalEntity: v, parentDivision: ['All'], subdivision: ['All'] }))}
              placeholder="All Entities"
            />
          </div>

          {/* Parent Division */}
          <div style={{ minWidth: 140, maxWidth: 190, flex: 1 }}>
            <label style={{ fontSize: '0.66rem', fontWeight: 700, color: C.slate, display: 'block', marginBottom: 3 }}>
              Parent Division
            </label>
            <MultiSelect
              options={modalOptions?.parentDivisions || []}
              value={modalFilters.parentDivision}
              onChange={v => setModalFilters(f => ({ ...f, parentDivision: v, subdivision: ['All'] }))}
              placeholder="All Divisions"
            />
          </div>

          {/* Sub-Division */}
          <div style={{ minWidth: 140, maxWidth: 190, flex: 1 }}>
            <label style={{ fontSize: '0.66rem', fontWeight: 700, color: C.slate, display: 'block', marginBottom: 3 }}>
              Sub-Division
            </label>
            <MultiSelect
              options={modalOptions?.subdivisions || []}
              value={modalFilters.subdivision}
              onChange={v => setModalFilters(f => ({ ...f, subdivision: v }))}
              placeholder="All Sub-Divisions"
            />
          </div>

          {/* Month (was "As on Date") */}
          <div style={{ minWidth: 130 }}>
            <label style={{ fontSize: '0.66rem', fontWeight: 700, color: C.slate, display: 'block', marginBottom: 3 }}>
              Month
            </label>
            <PeriodDropdown
              value={modalFilters.period}
              onChange={(periodCode) => setModalFilters(f => ({ ...f, period: periodCode, asOnDate: periodCode }))}
              periods={filterOptions?.periods || []}
              width={130}
            />
          </div>

          {/* Compare Month (was "Compare With") */}
          <div style={{ minWidth: 130 }}>
            <label style={{ fontSize: '0.66rem', fontWeight: 700, color: C.slate, display: 'block', marginBottom: 3 }}>
              Compare Month
            </label>
            <PeriodDropdown
              value={modalFilters.comparePeriod}
              allowNone={true}
              onChange={(periodCode) => setModalFilters(f => ({ ...f, comparePeriod: periodCode, compareDate: periodCode }))}
              periods={filterOptions?.periods || []}
              width={130}
            />
          </div>

          {/* Currency */}
          <div style={{ minWidth: 90 }}>
            <label style={{ fontSize: '0.66rem', fontWeight: 700, color: C.slate, display: 'block', marginBottom: 3 }}>
              Currency
            </label>
            <select
              style={selStyle}
              value={modalFilters.currency}
              onChange={e => setModalFilters(f => ({ ...f, currency: e.target.value }))}
            >
              {(filterOptions?.currencies || ['AED', 'USD', 'SAR', 'QAR', 'OMR', 'INR']).map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
        </div>

        <button
          onClick={handleApply}
          disabled={loading}
          style={{
            padding: '7px 16px',
            background: loading ? '#94a3b8' : C.primary,
            color: '#fff',
            border: 'none',
            borderRadius: 8,
            fontSize: '0.74rem',
            fontWeight: 700,
            cursor: loading ? 'not-allowed' : 'pointer',
            alignSelf: 'flex-end',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          {loading && (
            <svg style={{ animation: 'spin 1s linear infinite' }} width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <circle cx="12" cy="12" r="10" strokeDasharray="32" strokeDashoffset="12" />
            </svg>
          )}
          {loading ? 'Applying...' : 'Apply Filters'}
        </button>
        <button
          onClick={handleReset}
          disabled={loading}
          style={{
            padding: '7px 12px', background: 'none', color: C.slate,
            border: 'none', fontSize: '0.74rem', fontWeight: 600,
            cursor: loading ? 'not-allowed' : 'pointer',
            alignSelf: 'flex-end',
          }}
        >
          Reset
        </button>
      </div>

      {/* DATA ENTRY IS IN PROGRESS BANNER */}
      <DataEntryBanner period={modalFilters.period || appliedFilters?.period || periodLabel} />

      {/* ── Toolbar: Search, Expand/Collapse & Exports ── */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 10,
        padding: '6px 2px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 260 }}>
          <div style={{ position: 'relative', width: 260 }}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#16a34a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}>
              <circle cx="11" cy="11" r="8"/>
              <path d="m21 21-4.3-4.3"/>
            </svg>
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search account name or code..."
              style={{
                width: '100%',
                padding: '6px 10px 6px 26px',
                fontSize: '0.72rem',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                outline: 'none',
              }}
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                style={{
                  position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)',
                  background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8', fontSize: '0.7rem'
                }}
              >
                ✕
              </button>
            )}
          </div>
          <span style={{
            fontSize: '0.68rem', fontWeight: 700, padding: '3px 8px', borderRadius: 6,
            background: initialStatementData.isBalanced ? '#dcfce7' : '#ffedd5',
            color: initialStatementData.isBalanced ? '#15803d' : '#c2410c',
            border: '1px solid ' + (initialStatementData.isBalanced ? '#bbf7d0' : '#fed7aa'),
          }}>
            {initialStatementData.isBalanced ? '✅ Balanced' : `⚠️ Out of Balance (${fmtTableCell(initialStatementData.diff)} ${modalFilters.currency})`}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <UnitToggle unit={modalUnit} onToggle={setModalUnit} currency={modalFilters.currency} />
          <div style={{ display: 'flex', alignItems: 'center', background: '#f1f5f9', borderRadius: 6, padding: 2 }}>
            <button
              onClick={expandAll}
              style={{
                fontSize: '0.68rem', fontWeight: 600, color: '#334155', background: 'transparent',
                border: 'none', borderRadius: 4, padding: '3px 8px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4
              }}
              title="Expand all sections"
            >
              ➕ Expand All
            </button>
            <button
              onClick={collapseAll}
              style={{
                fontSize: '0.68rem', fontWeight: 600, color: '#334155', background: 'transparent',
                border: 'none', borderRadius: 4, padding: '3px 8px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4
              }}
              title="Collapse all sections"
            >
              ➖ Collapse All
            </button>
          </div>

          <button
            onClick={handleExcel}
            style={{
              fontSize: '0.70rem', fontWeight: 700, color: '#15803d', background: '#f0fdf4',
              border: '1px solid #bbf7d0', borderRadius: 6, padding: '4px 10px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4
            }}
            title="Export detailed statement to Excel (.xlsx)"
          >
            📊 Export Excel
          </button>
          <button
            onClick={handlePDF}
            style={{
              fontSize: '0.70rem', fontWeight: 700, color: '#be123c', background: '#fff1f2',
              border: '1px solid #fecdd3', borderRadius: 6, padding: '4px 10px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4
            }}
            title="Export detailed statement to PDF (.pdf)"
          >
            📄 Export PDF
          </button>
        </div>
      </div>

      {/* ── Split 2-Panel Presentation (Assets vs Equity & Liabilities) ── */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gap: 14,
        position: 'relative',
        opacity: loading ? 0.6 : 1,
        pointerEvents: loading ? 'none' : 'auto',
        transition: 'opacity 0.2s ease',
      }}>
        {/* PANEL 1: ASSETS */}
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'visible', position: 'relative', display: 'flex', flexDirection: 'column' }}>
          <div className="bs-statement-table-scroll" style={{ overflow: 'visible', flex: 1, display: 'flex', flexDirection: 'column' }}>
            <table style={{ width: '100%', height: '100%', borderCollapse: 'separate', borderSpacing: 0, fontSize: '0.72rem' }}>
              {renderTableHeaders(
                `1. ASSETS (${modalUnit === 'millions' ? `${modalFilters.currency} Millions` : modalFilters.currency})`,
                fmtTableCell(initialStatementData.totalAssets.current, modalUnit),
                true
              )}
              <tbody>
                {renderSectionTable('I. CURRENT ASSETS', initialStatementData.currentAssets, cAssetsRows, 'currentAssets')}
                {renderSectionTable('II. NON CURRENT ASSETS', initialStatementData.nonCurrentAssets, ncAssetsRows, 'nonCurrentAssets')}
                <tr style={{ height: '100%' }}>
                  <td colSpan={hasCompare ? 5 : 2} style={{ border: 'none', padding: 0, background: 'transparent' }} />
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <td style={VTOT_L}>TOTAL ASSETS</td>
                  <td style={VTOT}>{fmtTableCell(initialStatementData.totalAssets.current, modalUnit)}</td>
                  {hasCompare && (
                    <>
                      <td style={VTOT}>{fmtTableCell(initialStatementData.totalAssets.compare, modalUnit)}</td>
                      <td style={{ ...VTOT, color: getVarColor(initialStatementData.totalAssets.variance) }}>{fmtTableCell(initialStatementData.totalAssets.variance, modalUnit)}</td>
                      <td style={{ ...VTOT, color: getVarColor(initialStatementData.totalAssets.variancePct) }}>{fmtTablePct(initialStatementData.totalAssets.variancePct)}</td>
                    </>
                  )}
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* PANEL 2: EQUITY & LIABILITIES */}
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'visible', position: 'relative', display: 'flex', flexDirection: 'column' }}>
          <div className="bs-statement-table-scroll" style={{ overflow: 'visible', flex: 1, display: 'flex', flexDirection: 'column' }}>
            <table style={{ width: '100%', height: '100%', borderCollapse: 'separate', borderSpacing: 0, fontSize: '0.72rem' }}>
              {renderTableHeaders(
                `2. EQUITY & LIABILITIES (${modalUnit === 'millions' ? `${modalFilters.currency} Millions` : modalFilters.currency})`,
                fmtTableCell(initialStatementData.totalEqLiab.current, modalUnit),
                false
              )}
              <tbody>
                {renderSectionTable('I. CURRENT LIABILITIES', initialStatementData.currentLiab, cLiabRows, 'currentLiab')}
                {renderSectionTable('II. NON CURRENT LIABILITIES', initialStatementData.nonCurrentLiab, ncLiabRows, 'nonCurrentLiab')}
                <tr style={{ background: '#f8fafc', borderTop: '1px solid #e2e8f0' }}>
                  <td style={{ ...VSH_L, color: '#c2410c' }}>TOTAL LIABILITIES</td>
                  <td style={{ ...VSH, color: '#c2410c' }}>{fmtTableCell(initialStatementData.totalLiab.current, modalUnit)}</td>
                  {hasCompare && (
                    <>
                      <td style={{ ...VSH, color: '#64748b' }}>{fmtTableCell(initialStatementData.totalLiab.compare, modalUnit)}</td>
                      <td style={{ ...VSH, color: getVarColor(initialStatementData.totalLiab.variance) }}>{fmtTableCell(initialStatementData.totalLiab.variance, modalUnit)}</td>
                      <td style={{ ...VSH, color: getVarColor(initialStatementData.totalLiab.variancePct) }}>{fmtTablePct(initialStatementData.totalLiab.variancePct)}</td>
                    </>
                  )}
                </tr>
                {renderSectionTable('III. EQUITY', initialStatementData.equity, equityRows, 'equity')}
                <tr style={{ background: '#f8fafc', borderTop: '1px solid #e2e8f0' }}>
                  <td style={{ ...VSH_L, color: '#15803d' }}>TOTAL EQUITY</td>
                  <td style={{ ...VSH, color: '#15803d' }}>{fmtTableCell(initialStatementData.equity.totalCurrent, modalUnit)}</td>
                  {hasCompare && (
                    <>
                      <td style={{ ...VSH, color: '#64748b' }}>{fmtTableCell(initialStatementData.equity.totalCompare, modalUnit)}</td>
                      <td style={{ ...VSH, color: getVarColor(initialStatementData.equity.totalVariance) }}>{fmtTableCell(initialStatementData.equity.totalVariance, modalUnit)}</td>
                      <td style={{ ...VSH, color: getVarColor(initialStatementData.equity.totalVariancePct) }}>{fmtTablePct(initialStatementData.equity.totalVariancePct)}</td>
                    </>
                  )}
                </tr>
                <tr style={{ height: '100%' }}>
                  <td colSpan={hasCompare ? 5 : 2} style={{ border: 'none', padding: 0, background: 'transparent' }} />
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <td style={{ ...VTOT_L, color: '#15803d', background: '#f0fdf4', borderTop: '2px solid #86efac' }}>
                    TOTAL EQUITY & LIABILITIES
                  </td>
                  <td style={{ ...VTOT, color: '#15803d', background: '#f0fdf4', borderTop: '2px solid #86efac' }}>
                    {fmtTableCell(initialStatementData.totalEqLiab.current, modalUnit)}
                  </td>
                  {hasCompare && (
                    <>
                      <td style={{ ...VTOT, color: '#15803d', background: '#f0fdf4', borderTop: '2px solid #86efac' }}>
                        {fmtTableCell(initialStatementData.totalEqLiab.compare, modalUnit)}
                      </td>
                      <td style={{ ...VTOT, color: getVarColor(initialStatementData.totalEqLiab.variance), background: '#f0fdf4', borderTop: '2px solid #86efac' }}>
                        {fmtTableCell(initialStatementData.totalEqLiab.variance, modalUnit)}
                      </td>
                      <td style={{ ...VTOT, color: getVarColor(initialStatementData.totalEqLiab.variancePct), background: '#f0fdf4', borderTop: '2px solid #86efac' }}>
                        {fmtTablePct(initialStatementData.totalEqLiab.variancePct)}
                      </td>
                    </>
                  )}
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    </div>
      )}
    </div>
  );
}

/* Subdivision View All Table */
function SubDivisionViewAll({ data, currency, periodLabel = '', appliedFilters = {} }) {
  const [subdivModalUnit, setSubdivModalUnit] = useState('aed');
  const rows = Array.isArray(data) ? data : (data?.data || []);
  if (!rows.length)
    return <div style={{ padding: 32, textAlign: 'center', color: C.muted, fontSize: '0.8rem' }}>No data available</div>;

  return (
    <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* DATA ENTRY IS IN PROGRESS BANNER */}
      <DataEntryBanner period={periodLabel || appliedFilters?.period} />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingBottom: 8, borderBottom: '1px solid #f1f5f9' }}>
        <div style={{ fontSize: '0.74rem', color: C.slate }}>
          Total Sub-Divisions: <strong style={{ color: C.navy }}>{rows.length}</strong> | Period: <strong style={{ color: C.navy }}>{periodLabel || '—'}</strong> | Currency: <strong style={{ color: C.navy }}>{currency}</strong>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <UnitToggle unit={subdivModalUnit} onToggle={setSubdivModalUnit} currency={currency} />
          <button
            onClick={() => exportSubDivisionToExcel(data, currency, { period: periodLabel, unit: subdivModalUnit, ...appliedFilters })}
            style={{
              padding: '4px 10px', fontSize: '0.72rem', fontWeight: 700, borderRadius: 6,
              border: '1px solid #bbf7d0', background: '#f0fdf4', color: '#15803d',
              cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4
            }}
            title="Export sub-divisions to Excel (.xlsx)"
          >
            📊 Excel
          </button>
          <button
            onClick={() => exportSubDivisionToPDF(data, currency, { period: periodLabel, unit: subdivModalUnit, ...appliedFilters })}
            style={{
              padding: '4px 10px', fontSize: '0.72rem', fontWeight: 700, borderRadius: 6,
              border: '1px solid #fecdd3', background: '#fff1f2', color: '#be123c',
              cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4
            }}
            title="Export sub-divisions to PDF (.pdf)"
          >
            📄 PDF
          </button>
        </div>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={MTH_L}>Sub-Division</th>
              <th style={MTH_L}>Legal Entity</th>
              <th style={MTH_L}>Parent Division</th>
              <th style={{ ...MTH, width: 80 }}>Code</th>
              <th style={MTH}>Net Balance ({subdivModalUnit === 'millions' ? `${currency} Millions` : currency})</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => {
              const net = row.grand_total ?? row.balance_amount ?? 0;
              const netColor = net >= 0 ? C.navy : C.rose;
              return (
                <tr
                  key={`${row.sub_division_id ?? row.sub_division_code ?? 'subdiv'}-${i}`}
                  onMouseEnter={e => e.currentTarget.style.background = '#f8faff'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                >
                  <td style={{ ...MTD_L, fontWeight: 600 }}>{row.sub_division_name || '—'}</td>
                  <td style={{ ...MTD_L, fontSize: '0.7rem', color: C.slate }}>{row.legal_entity_name || '—'}</td>
                  <td style={{ ...MTD_L, fontSize: '0.7rem', color: C.slate }}>{row.parent_division_name || '—'}</td>
                  <td style={{ ...MTD, fontFamily: 'monospace', fontSize: '0.68rem', color: C.slate }}>{row.sub_division_code || '—'}</td>
                  <td style={{ ...MTD, fontWeight: 700, color: netColor }}>
                    {fmtTableCell(Math.abs(net), subdivModalUnit)}
                    {net < 0 && <span style={{ marginLeft: 4, fontSize: '0.6rem', color: C.rose, fontWeight: 600 }}>Δ</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ── Trend View All Modal Content (Multi-Select Filters, Chart, Table & Exports) ── */
function TrendViewAll({
  trendData,
  currency,
  filterOptions,
  appliedFilters,
  onApplyFilters,
  loading,
}) {
  const [modalFilters, setModalFilters] = useState({
    legalGroup:     appliedFilters?.legalGroup     || ['All'],
    legalEntity:    appliedFilters?.legalEntity    || ['All'],
    parentDivision: appliedFilters?.parentDivision || ['All'],
    subdivision:    appliedFilters?.subdivision    || ['All'],
    period:         appliedFilters?.period         || '',
    currency:       currency || 'AED',
  });

  const modalOptions = useModalCascadingFilters(modalFilters, filterOptions);

  // Re-sync whenever parent appliedFilters or currency changes
  useEffect(() => {
    setModalFilters({
      legalGroup:     appliedFilters?.legalGroup     || ['All'],
      legalEntity:    appliedFilters?.legalEntity    || ['All'],
      parentDivision: appliedFilters?.parentDivision || ['All'],
      subdivision:    appliedFilters?.subdivision    || ['All'],
      period:         appliedFilters?.period         || '',
      currency:       currency || 'AED',
    });
  }, [appliedFilters, currency]);

  const series = trendData?.series || [];

  const handleApply = () => {
    if (onApplyFilters) onApplyFilters(modalFilters);
  };

  const handleExcel = () => {
    exportTrendToExcel(series, modalFilters.currency);
  };

  const handlePDF = () => {
    exportTrendToPDF(series, modalFilters.currency);
  };

  return (
    <div style={{ padding: '12px 18px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Filter Bar inside Modal */}
      <div style={{
        padding: '12px 14px',
        background: '#f8fafc',
        borderRadius: 10,
        border: '1px solid #e2e8f0',
        display: 'flex',
        flexWrap: 'wrap',
        gap: 10,
        alignItems: 'center',
        justifyContent: 'space-between',
      }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', flex: 1 }}>
          {/* Legal Group */}
          <div style={{ minWidth: 150, maxWidth: 200, flex: 1 }}>
            <label style={{ fontSize: '0.66rem', fontWeight: 700, color: C.slate, display: 'block', marginBottom: 3 }}>
              Legal Group
            </label>
            <MultiSelect
              options={modalOptions?.legalGroups || []}
              value={modalFilters.legalGroup}
              onChange={v => setModalFilters(f => ({ ...f, legalGroup: v, legalEntity: ['All'], parentDivision: ['All'], subdivision: ['All'] }))}
              placeholder="All Groups"
            />
          </div>

          {/* Legal Entity */}
          <div style={{ minWidth: 150, maxWidth: 200, flex: 1 }}>
            <label style={{ fontSize: '0.66rem', fontWeight: 700, color: C.slate, display: 'block', marginBottom: 3 }}>
              Legal Entity
            </label>
            <MultiSelect
              options={modalOptions?.legalEntities || []}
              value={modalFilters.legalEntity}
              onChange={v => setModalFilters(f => ({ ...f, legalEntity: v, parentDivision: ['All'], subdivision: ['All'] }))}
              placeholder="All Entities"
            />
          </div>

          {/* Parent Division */}
          <div style={{ minWidth: 150, maxWidth: 200, flex: 1 }}>
            <label style={{ fontSize: '0.66rem', fontWeight: 700, color: C.slate, display: 'block', marginBottom: 3 }}>
              Parent Division
            </label>
            <MultiSelect
              options={modalOptions?.parentDivisions || []}
              value={modalFilters.parentDivision}
              onChange={v => setModalFilters(f => ({ ...f, parentDivision: v, subdivision: ['All'] }))}
              placeholder="All Divisions"
            />
          </div>

          {/* Sub-Division */}
          <div style={{ minWidth: 150, maxWidth: 200, flex: 1 }}>
            <label style={{ fontSize: '0.66rem', fontWeight: 700, color: C.slate, display: 'block', marginBottom: 3 }}>
              Sub-Division
            </label>
            <MultiSelect
              options={modalOptions?.subdivisions || []}
              value={modalFilters.subdivision}
              onChange={v => setModalFilters(f => ({ ...f, subdivision: v }))}
              placeholder="All Sub-Divisions"
            />
          </div>

          {/* Month (was "As on Date") */}
          <div style={{ minWidth: 130 }}>
            <label style={{ fontSize: '0.66rem', fontWeight: 700, color: C.slate, display: 'block', marginBottom: 3 }}>
              Month
            </label>
            <PeriodDropdown
              value={modalFilters.period}
              onChange={(periodCode) => setModalFilters(f => ({ ...f, period: periodCode, asOnDate: periodCode }))}
              periods={filterOptions?.periods || []}
              width={130}
            />
          </div>

          {/* Currency */}
          <div style={{ minWidth: 90 }}>
            <label style={{ fontSize: '0.66rem', fontWeight: 700, color: C.slate, display: 'block', marginBottom: 3 }}>
              Currency
            </label>
            <select
              style={selStyle}
              value={modalFilters.currency}
              onChange={e => setModalFilters(f => ({ ...f, currency: e.target.value }))}
            >
              {(filterOptions?.currencies || ['AED', 'USD', 'SAR', 'QAR', 'OMR', 'INR']).map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          {/* Apply Button */}
          <button
            onClick={handleApply}
            style={{
              marginTop: 16,
              padding: '6px 14px',
              background: C.primary,
              color: '#fff',
              border: 'none',
              borderRadius: 7,
              fontSize: '0.74rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Apply
          </button>
        </div>

        {/* Export Buttons */}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 16 }}>
          <button
            onClick={handleExcel}
            style={{
              display: 'flex', alignItems: 'center', gap: 5,
              padding: '6px 12px',
              background: '#f0fdf4', color: '#15803d',
              border: '1px solid #bbf7d0', borderRadius: 7,
              fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer',
            }}
          >
            📊 Excel
          </button>
          <button
            onClick={handlePDF}
            style={{
              display: 'flex', alignItems: 'center', gap: 5,
              padding: '6px 12px',
              background: '#fff1f2', color: '#be123c',
              border: '1px solid #fecdd3', borderRadius: 7,
              fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer',
            }}
          >
            📄 PDF
          </button>
        </div>
      </div>

      {/* DATA ENTRY IS IN PROGRESS BANNER */}
      <DataEntryBanner period={modalFilters.period || appliedFilters?.period || trendData?.endPeriod} />

      {loading ? (
        <div style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {[...Array(6)].map((_, i) => <Skeleton key={i} h={30} />)}
        </div>
      ) : !series.length ? (
        <div style={{ padding: 40, textAlign: 'center', color: C.muted, fontSize: '0.8rem' }}>
          No trend data available for the selected filters
        </div>
      ) : (
        <>
          {/* Chart in Modal */}
          <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: '14px 18px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div style={{ fontWeight: 700, fontSize: '0.84rem', color: C.navy }}>
                Previous 6 Months Trend: Assets vs Liabilities vs Equity
              </div>
              <div style={{ display: 'flex', gap: 16, fontSize: '0.72rem', fontWeight: 600 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#4f46e5' }}>
                  <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#4f46e5' }} /> Total Assets
                </span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#be123c' }}>
                  <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#be123c' }} /> Total Liabilities
                </span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#15803d' }}>
                  <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#15803d' }} /> Total Equity
                </span>
              </div>
            </div>
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={series} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis dataKey="period" tick={{ fill: '#64748b', fontSize: 11, fontWeight: 600 }} axisLine={false} tickLine={false} dy={6} />
                <YAxis tick={{ fill: '#64748b', fontSize: 11, fontWeight: 600 }} axisLine={false} tickLine={false} tickFormatter={fmtAxisNum} width={52} />
                <Tooltip formatter={(v, n) => [fmtKPI(v, modalFilters.currency), n]} contentStyle={{ fontSize: 11, borderRadius: 8, border: `1px solid ${C.border}` }} />
                <Line type="monotone" dataKey="totalAssets" name="Total Assets" stroke="#4f46e5" strokeWidth={2.5} dot={{ r: 4, fill: '#4f46e5' }} activeDot={{ r: 6 }} />
                <Line type="monotone" dataKey="totalLiabilities" name="Total Liabilities" stroke="#be123c" strokeWidth={2.5} dot={{ r: 4, fill: '#be123c' }} activeDot={{ r: 6 }} />
                <Line type="monotone" dataKey="totalEquity" name="Total Equity" stroke="#15803d" strokeWidth={2.5} dot={{ r: 4, fill: '#15803d' }} activeDot={{ r: 6 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>

          {/* Table in Modal */}
          <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: 12 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.74rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={MTH_L}>Period</th>
                  <th style={MTH}>Total Assets ({modalFilters.currency})</th>
                  <th style={MTH}>Assets MoM %</th>
                  <th style={MTH}>Total Liabilities ({modalFilters.currency})</th>
                  <th style={MTH}>Liab MoM %</th>
                  <th style={MTH}>Total Equity ({modalFilters.currency})</th>
                  <th style={MTH}>Equity MoM %</th>
                  <th style={MTH}>Liab/Equity</th>
                  <th style={MTH}>Debt/Equity</th>
                </tr>
              </thead>
              <tbody>
                {series.map(row => (
                  <tr
                    key={row.period}
                    onMouseEnter={e => e.currentTarget.style.background = '#f8faff'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                    style={{ borderBottom: '1px solid #f1f5f9' }}
                  >
                    <td style={{ ...MTD_L, fontWeight: 700 }}>{row.period}</td>
                    <td style={{ ...MTD, fontWeight: 600, color: '#4f46e5' }}>{fmtTableCell(row.totalAssets)}</td>
                    <td style={{ ...MTD, color: getVarColor(row.assetsMoMPct), fontWeight: 600 }}>
                      {row.assetsMoMPct != null ? `${row.assetsMoMPct >= 0 ? '+' : ''}${row.assetsMoMPct.toFixed(2)}%` : '—'}
                    </td>
                    <td style={{ ...MTD, fontWeight: 600, color: '#be123c' }}>{fmtTableCell(row.totalLiabilities)}</td>
                    <td style={{ ...MTD, color: getVarColor(row.liabMoMPct), fontWeight: 600 }}>
                      {row.liabMoMPct != null ? `${row.liabMoMPct >= 0 ? '+' : ''}${row.liabMoMPct.toFixed(2)}%` : '—'}
                    </td>
                    <td style={{ ...MTD, fontWeight: 600, color: '#15803d' }}>{fmtTableCell(row.totalEquity)}</td>
                    <td style={{ ...MTD, color: getVarColor(row.equityMoMPct), fontWeight: 600 }}>
                      {row.equityMoMPct != null ? `${row.equityMoMPct >= 0 ? '+' : ''}${row.equityMoMPct.toFixed(2)}%` : '—'}
                    </td>
                    <td style={{ ...MTD, fontWeight: 600 }}>{row.liabilityToEquity != null ? `${row.liabilityToEquity.toFixed(2)}x` : '—'}</td>
                    <td style={{ ...MTD, fontWeight: 600 }}>{row.debtToEquity != null ? `${row.debtToEquity.toFixed(2)}x` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

/* ── Composition View All Modal Content (Multi-Select Filters, Donut Charts, Breakdown Tables & Exports) ── */
function CompositionViewAll({
  statementData,
  currency,
  periodLabel,
  comparePeriodLabel,
  hasCompare,
  filterOptions,
  appliedFilters,
  onApplyFilters,
  loading,
}) {
  const [modalFilters, setModalFilters] = useState({
    legalGroup:     appliedFilters?.legalGroup     || ['All'],
    legalEntity:    appliedFilters?.legalEntity    || ['All'],
    parentDivision: appliedFilters?.parentDivision || ['All'],
    subdivision:    appliedFilters?.subdivision    || ['All'],
    period:         appliedFilters?.period         || '',
    currency:       currency || 'AED',
  });

  const modalOptions = useModalCascadingFilters(modalFilters, filterOptions);

  // Re-sync whenever parent appliedFilters or currency changes
  useEffect(() => {
    setModalFilters({
      legalGroup:     appliedFilters?.legalGroup     || ['All'],
      legalEntity:    appliedFilters?.legalEntity    || ['All'],
      parentDivision: appliedFilters?.parentDivision || ['All'],
      subdivision:    appliedFilters?.subdivision    || ['All'],
      period:         appliedFilters?.period         || '',
      currency:       currency || 'AED',
    });
  }, [appliedFilters, currency]);

  if (!statementData) {
    return <div style={{ padding: 32, textAlign: 'center', color: C.muted, fontSize: '0.8rem' }}>No composition data available</div>;
  }

  const assetTotal = statementData.totalAssets.current || 1;
  const nonCurrentAssetPct = ((statementData.nonCurrentAssets.totalCurrent / assetTotal) * 100).toFixed(1);
  const currentAssetPct = ((statementData.currentAssets.totalCurrent / assetTotal) * 100).toFixed(1);

  const liabEqTotal = statementData.totalEqLiab.current || 1;
  const equityPct = ((statementData.equity.totalCurrent / liabEqTotal) * 100).toFixed(1);
  const nonCurrentLiabPct = ((statementData.nonCurrentLiab.totalCurrent / liabEqTotal) * 100).toFixed(1);
  const currentLiabPct = ((statementData.currentLiab.totalCurrent / liabEqTotal) * 100).toFixed(1);

  const assetSegments = [
    { name: 'Non-current Assets', value: statementData.nonCurrentAssets.totalCurrent, color: '#6366f1', pct: nonCurrentAssetPct },
    { name: 'Current Assets', value: statementData.currentAssets.totalCurrent, color: '#3b82f6', pct: currentAssetPct },
  ];

  const liabEqSegments = [
    { name: 'Equity', value: statementData.equity.totalCurrent, color: '#10b981', pct: equityPct },
    { name: 'Non-current Liabilities', value: statementData.nonCurrentLiab.totalCurrent, color: '#8b5cf6', pct: nonCurrentLiabPct },
    { name: 'Current Liabilities', value: statementData.currentLiab.totalCurrent, color: '#f59e0b', pct: currentLiabPct },
  ];

  const handleApply = () => {
    if (onApplyFilters) onApplyFilters(modalFilters);
  };

  const handleExcel = () => {
    exportCompositionToExcel({
      period: periodLabel,
      assets: {
        total: statementData.totalAssets.current,
        nonCurrent: { amount: statementData.nonCurrentAssets.totalCurrent, pct: nonCurrentAssetPct },
        current: { amount: statementData.currentAssets.totalCurrent, pct: currentAssetPct },
      },
      liabEquity: {
        total: statementData.totalEqLiab.current,
        equity: { amount: statementData.equity.totalCurrent, pct: equityPct },
        nonCurrentLiab: { amount: statementData.nonCurrentLiab.totalCurrent, pct: nonCurrentLiabPct },
        currentLiab: { amount: statementData.currentLiab.totalCurrent, pct: currentLiabPct },
      },
    }, modalFilters.currency);
  };

  const handlePDF = () => {
    exportCompositionToPDF({
      period: periodLabel,
      assets: {
        total: statementData.totalAssets.current,
        nonCurrent: { amount: statementData.nonCurrentAssets.totalCurrent, pct: nonCurrentAssetPct },
        current: { amount: statementData.currentAssets.totalCurrent, pct: currentAssetPct },
      },
      liabEquity: {
        total: statementData.totalEqLiab.current,
        equity: { amount: statementData.equity.totalCurrent, pct: equityPct },
        nonCurrentLiab: { amount: statementData.nonCurrentLiab.totalCurrent, pct: nonCurrentLiabPct },
        currentLiab: { amount: statementData.currentLiab.totalCurrent, pct: currentLiabPct },
      },
    }, modalFilters.currency);
  };

  return (
    <div style={{ padding: '12px 18px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Filter Bar inside Modal */}
      <div style={{
        padding: '12px 14px',
        background: '#f8fafc',
        borderRadius: 10,
        border: '1px solid #e2e8f0',
        display: 'flex',
        flexWrap: 'wrap',
        gap: 10,
        alignItems: 'center',
        justifyContent: 'space-between',
      }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', flex: 1 }}>
          {/* Legal Group */}
          <div style={{ minWidth: 150, maxWidth: 200, flex: 1 }}>
            <label style={{ fontSize: '0.66rem', fontWeight: 700, color: C.slate, display: 'block', marginBottom: 3 }}>
              Legal Group
            </label>
            <MultiSelect
              options={modalOptions?.legalGroups || []}
              value={modalFilters.legalGroup}
              onChange={v => setModalFilters(f => ({ ...f, legalGroup: v, legalEntity: ['All'], parentDivision: ['All'], subdivision: ['All'] }))}
              placeholder="All Groups"
            />
          </div>

          {/* Legal Entity */}
          <div style={{ minWidth: 150, maxWidth: 200, flex: 1 }}>
            <label style={{ fontSize: '0.66rem', fontWeight: 700, color: C.slate, display: 'block', marginBottom: 3 }}>
              Legal Entity
            </label>
            <MultiSelect
              options={modalOptions?.legalEntities || []}
              value={modalFilters.legalEntity}
              onChange={v => setModalFilters(f => ({ ...f, legalEntity: v, parentDivision: ['All'], subdivision: ['All'] }))}
              placeholder="All Entities"
            />
          </div>

          {/* Parent Division */}
          <div style={{ minWidth: 150, maxWidth: 200, flex: 1 }}>
            <label style={{ fontSize: '0.66rem', fontWeight: 700, color: C.slate, display: 'block', marginBottom: 3 }}>
              Parent Division
            </label>
            <MultiSelect
              options={modalOptions?.parentDivisions || []}
              value={modalFilters.parentDivision}
              onChange={v => setModalFilters(f => ({ ...f, parentDivision: v, subdivision: ['All'] }))}
              placeholder="All Divisions"
            />
          </div>

          {/* Sub-Division */}
          <div style={{ minWidth: 150, maxWidth: 200, flex: 1 }}>
            <label style={{ fontSize: '0.66rem', fontWeight: 700, color: C.slate, display: 'block', marginBottom: 3 }}>
              Sub-Division
            </label>
            <MultiSelect
              options={modalOptions?.subdivisions || []}
              value={modalFilters.subdivision}
              onChange={v => setModalFilters(f => ({ ...f, subdivision: v }))}
              placeholder="All Sub-Divisions"
            />
          </div>

          {/* Month (was "As on Date") */}
          <div style={{ minWidth: 130 }}>
            <label style={{ fontSize: '0.66rem', fontWeight: 700, color: C.slate, display: 'block', marginBottom: 3 }}>
              Month
            </label>
            <PeriodDropdown
              value={modalFilters.period}
              onChange={(periodCode) => setModalFilters(f => ({ ...f, period: periodCode, asOnDate: periodCode }))}
              periods={filterOptions?.periods || []}
              width={130}
            />
          </div>

          {/* Currency */}
          <div style={{ minWidth: 90 }}>
            <label style={{ fontSize: '0.66rem', fontWeight: 700, color: C.slate, display: 'block', marginBottom: 3 }}>
              Currency
            </label>
            <select
              style={selStyle}
              value={modalFilters.currency}
              onChange={e => setModalFilters(f => ({ ...f, currency: e.target.value }))}
            >
              {(filterOptions?.currencies || ['AED', 'USD', 'SAR', 'QAR', 'OMR', 'INR']).map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          {/* Apply Button */}
          <button
            onClick={handleApply}
            style={{
              marginTop: 16,
              padding: '6px 14px',
              background: C.primary,
              color: '#fff',
              border: 'none',
              borderRadius: 7,
              fontSize: '0.74rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Apply
          </button>
        </div>

        {/* Export Buttons */}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 16 }}>
          <button
            onClick={handleExcel}
            style={{
              display: 'flex', alignItems: 'center', gap: 5,
              padding: '6px 12px',
              background: '#f0fdf4', color: '#15803d',
              border: '1px solid #bbf7d0', borderRadius: 7,
              fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer',
            }}
          >
            📊 Excel
          </button>
          <button
            onClick={handlePDF}
            style={{
              display: 'flex', alignItems: 'center', gap: 5,
              padding: '6px 12px',
              background: '#fff1f2', color: '#be123c',
              border: '1px solid #fecdd3', borderRadius: 7,
              fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer',
            }}
          >
            📄 PDF
          </button>
        </div>
      </div>

      {/* DATA ENTRY IS IN PROGRESS BANNER */}
      <DataEntryBanner period={modalFilters.period || appliedFilters?.period || periodLabel} />

      {/* Two Composition Breakdown Cards — totals pinned to bottom so they align on the same line */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: 16, alignItems: 'end' }}>
        {/* 1. Asset Composition Card */}
        <div style={{ border: '1px solid #e2e8f0', borderRadius: 12, padding: 16, background: '#fff', display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontWeight: 800, fontSize: '0.86rem', color: C.navy, marginBottom: 4 }}>
            1. Asset Composition
          </div>
          <div style={{ fontSize: '0.68rem', color: C.muted, marginBottom: 12 }}>
            Non-current Assets vs Current Assets share of Total Assets
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 160, position: 'relative' }}>
            <ResponsiveContainer width="100%" height={160}>
              <PieChart>
                <Pie
                  data={assetSegments}
                  cx="50%" cy="50%"
                  innerRadius={45} outerRadius={65}
                  dataKey="value"
                  paddingAngle={3}
                >
                  {assetSegments.map(d => <Cell key={d.name} fill={d.color} stroke="none" />)}
                </Pie>
                <Tooltip formatter={(v, n) => [fmtKPI(v, modalFilters.currency), n]} />
              </PieChart>
            </ResponsiveContainer>
            <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)', textAlign: 'center', pointerEvents: 'none' }}>
              <div style={{ fontSize: '0.6rem', color: C.muted, fontWeight: 600 }}>Total Assets</div>
              <div style={{ fontSize: '0.8rem', fontWeight: 900, color: C.navy }}>{fmtKPI(statementData.totalAssets.current, modalFilters.currency)}</div>
            </div>
          </div>

          {/* Data rows — flex-grow so they push total to bottom */}
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.74rem', marginTop: 12, flexGrow: 1 }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th style={MTH_L}>Component</th>
                <th style={MTH}>Accounts</th>
                <th style={MTH}>Balance ({modalFilters.currency})</th>
                <th style={MTH}>Share %</th>
              </tr>
            </thead>
            <tbody>
              <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                <td style={{ ...MTD_L, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#6366f1' }} />
                  <span style={{ fontWeight: 600 }}>Non-current Assets</span>
                </td>
                <td style={MTD}>{statementData.nonCurrentAssets.rows.length}</td>
                <td style={{ ...MTD, fontWeight: 600 }}>{fmtTableCell(statementData.nonCurrentAssets.totalCurrent)}</td>
                <td style={{ ...MTD, fontWeight: 800, color: '#6366f1' }}>{nonCurrentAssetPct}%</td>
              </tr>
              <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                <td style={{ ...MTD_L, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#3b82f6' }} />
                  <span style={{ fontWeight: 600 }}>Current Assets</span>
                </td>
                <td style={MTD}>{statementData.currentAssets.rows.length}</td>
                <td style={{ ...MTD, fontWeight: 600 }}>{fmtTableCell(statementData.currentAssets.totalCurrent)}</td>
                <td style={{ ...MTD, fontWeight: 800, color: '#3b82f6' }}>{currentAssetPct}%</td>
              </tr>
            </tbody>
          </table>
          {/* Total row — pinned at card bottom */}
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.74rem', borderTop: '2px solid #e2e8f0', marginTop: 0 }}>
            <tbody>
              <tr style={{ background: '#f8fafc', fontWeight: 800 }}>
                <td style={{ ...MTD_L, fontWeight: 800, color: C.navy }}>TOTAL ASSETS</td>
                <td style={{ ...MTD, fontWeight: 800 }}>{statementData.nonCurrentAssets.rows.length + statementData.currentAssets.rows.length}</td>
                <td style={{ ...MTD, fontWeight: 800, color: C.navy }}>{fmtTableCell(statementData.totalAssets.current)}</td>
                <td style={{ ...MTD, fontWeight: 800, color: C.navy }}>100.0%</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* 2. Liabilities & Equity Composition Card */}
        <div style={{ border: '1px solid #e2e8f0', borderRadius: 12, padding: 16, background: '#fff', display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontWeight: 800, fontSize: '0.86rem', color: C.navy, marginBottom: 4 }}>
            2. Liabilities & Equity Composition
          </div>
          <div style={{ fontSize: '0.68rem', color: C.muted, marginBottom: 12 }}>
            Equity, Non-current Liabilities & Current Liabilities share of Total Sources
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 160, position: 'relative' }}>
            <ResponsiveContainer width="100%" height={160}>
              <PieChart>
                <Pie
                  data={liabEqSegments}
                  cx="50%" cy="50%"
                  innerRadius={45} outerRadius={65}
                  dataKey="value"
                  paddingAngle={3}
                >
                  {liabEqSegments.map(d => <Cell key={d.name} fill={d.color} stroke="none" />)}
                </Pie>
                <Tooltip formatter={(v, n) => [fmtKPI(v, modalFilters.currency), n]} />
              </PieChart>
            </ResponsiveContainer>
            <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)', textAlign: 'center', pointerEvents: 'none' }}>
              <div style={{ fontSize: '0.6rem', color: C.muted, fontWeight: 600 }}>Total Liab & Eq</div>
              <div style={{ fontSize: '0.8rem', fontWeight: 900, color: C.navy }}>{fmtKPI(statementData.totalEqLiab.current, modalFilters.currency)}</div>
            </div>
          </div>

          {/* Data rows — flex-grow so they push total to bottom */}
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.74rem', marginTop: 12, flexGrow: 1 }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th style={MTH_L}>Component</th>
                <th style={MTH}>Accounts</th>
                <th style={MTH}>Balance ({modalFilters.currency})</th>
                <th style={MTH}>Share %</th>
              </tr>
            </thead>
            <tbody>
              <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                <td style={{ ...MTD_L, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10b981' }} />
                  <span style={{ fontWeight: 600 }}>Equity</span>
                </td>
                <td style={MTD}>{statementData.equity.rows.length}</td>
                <td style={{ ...MTD, fontWeight: 600 }}>{fmtTableCell(statementData.equity.totalCurrent)}</td>
                <td style={{ ...MTD, fontWeight: 800, color: '#10b981' }}>{equityPct}%</td>
              </tr>
              <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                <td style={{ ...MTD_L, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#8b5cf6' }} />
                  <span style={{ fontWeight: 600 }}>Non-current Liabilities</span>
                </td>
                <td style={MTD}>{statementData.nonCurrentLiab.rows.length}</td>
                <td style={{ ...MTD, fontWeight: 600 }}>{fmtTableCell(statementData.nonCurrentLiab.totalCurrent)}</td>
                <td style={{ ...MTD, fontWeight: 800, color: '#8b5cf6' }}>{nonCurrentLiabPct}%</td>
              </tr>
              <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                <td style={{ ...MTD_L, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#f59e0b' }} />
                  <span style={{ fontWeight: 600 }}>Current Liabilities</span>
                </td>
                <td style={MTD}>{statementData.currentLiab.rows.length}</td>
                <td style={{ ...MTD, fontWeight: 600 }}>{fmtTableCell(statementData.currentLiab.totalCurrent)}</td>
                <td style={{ ...MTD, fontWeight: 800, color: '#f59e0b' }}>{currentLiabPct}%</td>
              </tr>
            </tbody>
          </table>
          {/* Total row — pinned at card bottom, aligns with TOTAL ASSETS on the left */}
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.74rem', borderTop: '2px solid #e2e8f0', marginTop: 0 }}>
            <tbody>
              <tr style={{ background: '#f8fafc', fontWeight: 800 }}>
                <td style={{ ...MTD_L, fontWeight: 800, color: C.navy }}>TOTAL LIAB. & EQUITY</td>
                <td style={{ ...MTD, fontWeight: 800 }}>
                  {statementData.equity.rows.length + statementData.nonCurrentLiab.rows.length + statementData.currentLiab.rows.length}
                </td>
                <td style={{ ...MTD, fontWeight: 800, color: C.navy }}>{fmtTableCell(statementData.totalEqLiab.current)}</td>
                <td style={{ ...MTD, fontWeight: 800, color: C.navy }}>100.0%</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}

/* Drilldown Modal Content */
function DrilldownModal({ isOpen, onClose, data, currency }) {
  if (!isOpen) return null;
  const rows = data?.data || [];
  const account = data?.account_name || (rows[0] && rows[0].account_name) || '—';
  const computedRowSum = rows.reduce((sum, r) => sum + (Number(r.balance_amount) || 0), 0);
  const total = data?.frontPageBalance !== undefined && data?.frontPageBalance !== null
    ? Number(data.frontPageBalance)
    : (data?.consolidated_balance ?? computedRowSum);

  // Detect what columns are available in the data
  const hasSubDivision = rows.some(r => r.sub_division_name);
  const hasLegalEntity = rows.some(r => r.legal_entity_name || r.legal_entity || r.entity_name || r.entity) || hasSubDivision;
  // DR/CR column is always shown when drilldown rows are present (derived from signed balance)
  const hasDrCr = rows.length > 0;
  const hasLedger = rows.some(r => r.ledger_code && r.ledger_code !== '\u2014');
  const labelColSpan = 2 + (hasLegalEntity ? 1 : 0) + (hasSubDivision ? 1 : 0) + (hasLedger ? 1 : 0) + (hasDrCr ? 1 : 0);

  const modalContent = (
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{
        position: 'fixed', inset: 0,
        background: 'rgba(15,23,42,0.55)', backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '16px',
        overflow: 'hidden',
        zIndex: 999999,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: '#fff', borderRadius: 14,
          width: '95vw', maxWidth: 1080,
          maxHeight: 'calc(100vh - 32px)', display: 'flex', flexDirection: 'column',
          boxShadow: '0 24px 48px rgba(0,0,0,0.22)',
          overflow: 'hidden', border: '1px solid #e2e8f0',
        }}
      >
        <div style={{
          padding: '10px 18px', borderBottom: '1px solid #f1f5f9',
          background: 'linear-gradient(90deg,#f8fafc,#fff)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          flexShrink: 0,
        }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: '0.84rem', color: C.navy }}>{`Drilldown: ${account}`}</div>
            <div style={{ fontSize: '0.66rem', color: C.muted, marginTop: 1 }}>
              {`Period: ${data?.period_name || '\u2014'} | Currency: ${currency} | Total: ${fmtNum(Math.abs(total), currency)}`}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              onClick={() => exportDrilldownToExcel(data, currency)}
              style={{
                padding: '4px 10px', fontSize: '0.72rem', fontWeight: 700, borderRadius: 6,
                background: '#f0fdf4', color: '#16a34a', border: '1px solid #bbf7d0',
                cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4,
                transition: 'all 0.15s ease',
              }}
              title="Export drilldown to Excel (.xlsx)"
            >
              📊 Excel
            </button>
            <button
              onClick={() => exportDrilldownToPDF(data, currency)}
              style={{
                padding: '4px 10px', fontSize: '0.72rem', fontWeight: 700, borderRadius: 6,
                background: '#fff1f2', color: '#e11d48', border: '1px solid #fecdd3',
                cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4,
                transition: 'all 0.15s ease',
              }}
              title="Export drilldown to PDF (.pdf)"
            >
              📄 PDF
            </button>
            <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '1.15rem', cursor: 'pointer', color: C.slate, padding: '2px 6px', lineHeight: 1 }}>{'\u2715'}</button>
          </div>
        </div>
        <div style={{ padding: '0 14px', overflowY: 'auto', overflowX: 'hidden', flex: 1 }}>
          {/* DATA ENTRY IS IN PROGRESS BANNER */}
          <DataEntryBanner period={data?.period_name || data?.period} style={{ margin: '10px 0 6px 0' }} />

          {!rows.length ? (
            <div style={{ padding: 24, textAlign: 'center', color: C.muted, fontSize: '0.8rem' }}>No data available</div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, tableLayout: 'fixed' }}>
              <thead style={{ position: 'sticky', top: 0, zIndex: 10, background: '#f8fafc' }}>
                <tr>
                  <th style={{ ...MTH_L, position: 'sticky', top: 0, zIndex: 10, background: '#f8fafc', minWidth: 0, width: hasLegalEntity && hasSubDivision ? '19%' : '30%', padding: '7px 8px', fontSize: '0.70rem', borderBottom: '2px solid #cbd5e1' }}>Account</th>
                  <th style={{ ...MTH, position: 'sticky', top: 0, zIndex: 10, background: '#f8fafc', minWidth: 0, width: 68, textAlign: 'center', padding: '7px 6px', fontSize: '0.70rem', borderBottom: '2px solid #cbd5e1' }}>Code</th>
                  {hasLegalEntity && (
                    <th style={{ ...MTH_L, position: 'sticky', top: 0, zIndex: 10, background: '#f8fafc', minWidth: 0, width: hasSubDivision ? '28%' : '42%', padding: '7px 8px', fontSize: '0.70rem', borderBottom: '2px solid #cbd5e1' }}>Legal Entity</th>
                  )}
                  {hasSubDivision && (
                    <th style={{ ...MTH_L, position: 'sticky', top: 0, zIndex: 10, background: '#f8fafc', minWidth: 0, width: '17%', padding: '7px 8px', fontSize: '0.70rem', borderBottom: '2px solid #cbd5e1' }}>Sub-Division</th>
                  )}
                  {hasLedger && <th style={{ ...MTH, position: 'sticky', top: 0, zIndex: 10, background: '#f8fafc', minWidth: 0, width: 64, textAlign: 'center', padding: '7px 6px', fontSize: '0.70rem', borderBottom: '2px solid #cbd5e1' }}>Ledger</th>}
                  {hasDrCr && <th style={{ ...MTH, position: 'sticky', top: 0, zIndex: 10, background: '#f8fafc', minWidth: 0, width: 48, textAlign: 'center', padding: '7px 4px', fontSize: '0.70rem', borderBottom: '2px solid #cbd5e1' }}>DR/CR</th>}
                  <th style={{ ...MTH, position: 'sticky', top: 0, zIndex: 10, background: '#f8fafc', minWidth: 0, width: 118, textAlign: 'right', padding: '7px 8px', fontSize: '0.70rem', borderBottom: '2px solid #cbd5e1' }}>Balance Amount</th>
                  <th style={{ ...MTH, position: 'sticky', top: 0, zIndex: 10, background: '#f8fafc', minWidth: 0, width: 104, textAlign: 'right', padding: '7px 8px', fontSize: '0.70rem', borderBottom: '2px solid #cbd5e1' }}>% of Total</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => {
                  const amt = Number(row.balance_amount) || 0;
                  const isOpposing = row.is_opposing !== undefined
                    ? row.is_opposing
                    : (total !== 0 ? (total > 0 ? amt < 0 : amt > 0) : amt < 0);
                  // DR/CR derived from the actual signed balance of this row (not account normal nature)
                  // amt >= 0 → DR (debit balance)   |   amt < 0 → CR (credit balance)
                  const displayDrCr = amt >= 0 ? 'DR' : 'CR';
                  const pctVal = Math.abs(row.abs_pct_of_total ?? (total !== 0 ? Math.round((Math.abs(amt) / Math.abs(total)) * 100 * 10) / 10 : 0));

                  return (
                    <tr
                      key={`${row.account_code || row.sub_division_code || 'row'}-${i}`}
                      onMouseEnter={e => e.currentTarget.style.background = '#f8faff'}
                      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                    >
                      <td style={{ ...MTD_L, minWidth: 0, fontWeight: 600, fontSize: '0.71rem', whiteSpace: 'normal', wordBreak: 'break-word', lineHeight: 1.25, padding: '5px 8px' }}>
                        {row.account_name || row.sub_division_name || '\u2014'}
                      </td>
                      <td style={{ ...MTD, minWidth: 0, textAlign: 'center', fontFamily: 'monospace', fontSize: '0.67rem', color: '#475569', fontWeight: 600, whiteSpace: 'nowrap', padding: '5px 6px' }}>
                        {row.account_code || row.sub_division_code || '\u2014'}
                      </td>
                      {hasLegalEntity && (
                        <td style={{ ...MTD_L, minWidth: 0, fontSize: '0.71rem', color: '#1e293b', fontWeight: 500, whiteSpace: 'normal', wordBreak: 'break-word', lineHeight: 1.25, padding: '5px 8px' }}>
                          {row.legal_entity_name || row.legal_entity || row.entity_name || row.entity || '\u2014'}
                        </td>
                      )}
                      {hasSubDivision && (
                        <td style={{ ...MTD_L, minWidth: 0, fontSize: '0.71rem', color: '#334155', fontWeight: 500, whiteSpace: 'normal', wordBreak: 'break-word', lineHeight: 1.25, padding: '5px 8px' }}>
                          {row.sub_division_name || '\u2014'}
                        </td>
                      )}
                      {hasLedger && (
                        <td style={{ ...MTD, minWidth: 0, textAlign: 'center', fontSize: '0.67rem', color: C.muted, whiteSpace: 'nowrap', padding: '5px 6px' }}>
                          {row.ledger_code || '\u2014'}
                        </td>
                      )}
                      {hasDrCr && (
                        <td style={{
                          ...MTD,
                          minWidth: 0,
                          textAlign: 'center',
                          color: displayDrCr === 'CR' ? C.rose : C.green,
                          fontWeight: 700,
                          fontSize: '0.70rem',
                          whiteSpace: 'nowrap',
                          padding: '5px 4px'
                        }}>
                          {displayDrCr}
                        </td>
                      )}
                      <td style={{
                        ...MTD,
                        minWidth: 0,
                        textAlign: 'right',
                        fontWeight: 700,
                        fontSize: '0.71rem',
                        whiteSpace: 'nowrap',
                        padding: '5px 8px',
                        color: isOpposing ? C.rose : '#1e293b'
                      }}>
                        {isOpposing ? `-${fmtNum(Math.abs(amt), currency)}` : fmtNum(Math.abs(amt), currency)}
                      </td>
                      <td style={{ ...MTD, minWidth: 0, textAlign: 'right', whiteSpace: 'nowrap', padding: '5px 8px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, justifyContent: 'flex-end' }}>
                          <div style={{ width: 40, height: 4, background: '#f1f5f9', borderRadius: 2, overflow: 'hidden', flexShrink: 0 }}>
                            <div style={{ width: `${Math.min(pctVal, 100)}%`, height: '100%', background: isOpposing ? C.rose : C.primary, borderRadius: 2 }} />
                          </div>
                          <span style={{ fontSize: '0.68rem', fontWeight: 600, color: isOpposing ? C.rose : C.navy, minWidth: 32, textAlign: 'right' }}>
                            {isOpposing ? `-${fmtPct(pctVal)}` : fmtPct(pctVal)}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot style={{ position: 'sticky', bottom: 0, zIndex: 10 }}>
                <tr>
                  <td
                    colSpan={labelColSpan}
                    style={{
                      ...MTD_L,
                      position: 'sticky',
                      bottom: 0,
                      zIndex: 10,
                      background: '#f8fafc',
                      fontWeight: 800,
                      color: C.navy,
                      fontSize: '0.74rem',
                      letterSpacing: '0.04em',
                      padding: '8px 8px',
                      borderTop: '2px solid #cbd5e1',
                      borderBottom: 'none',
                      boxShadow: '0 -2px 6px rgba(0,0,0,0.04)',
                    }}
                  >
                    TOTAL
                  </td>
                  <td
                    style={{
                      ...MTD,
                      position: 'sticky',
                      bottom: 0,
                      zIndex: 10,
                      background: '#f8fafc',
                      minWidth: 0,
                      textAlign: 'right',
                      fontWeight: 800,
                      fontSize: '0.74rem',
                      color: C.navy,
                      whiteSpace: 'nowrap',
                      padding: '8px 8px',
                      borderTop: '2px solid #cbd5e1',
                      borderBottom: 'none',
                      boxShadow: '0 -2px 6px rgba(0,0,0,0.04)',
                    }}
                  >
                    {fmtNum(Math.abs(total), currency)}
                  </td>
                  <td
                    style={{
                      ...MTD,
                      position: 'sticky',
                      bottom: 0,
                      zIndex: 10,
                      background: '#f8fafc',
                      minWidth: 0,
                      textAlign: 'right',
                      fontWeight: 800,
                      fontSize: '0.72rem',
                      color: C.navy,
                      whiteSpace: 'nowrap',
                      padding: '8px 8px',
                      borderTop: '2px solid #cbd5e1',
                      borderBottom: 'none',
                      boxShadow: '0 -2px 6px rgba(0,0,0,0.04)',
                    }}
                  >
                    100.0%
                  </td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>
        {/* Footer */}
        <div style={{
          padding: '5px 16px', borderTop: '1px solid #f1f5f9',
          background: '#f8fafc', display: 'flex', justifyContent: 'flex-end',
          fontSize: '0.64rem', color: C.muted, fontWeight: 500, flexShrink: 0
        }}>
          <span>Source: Oracle Fusion Cloud</span>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}

/* Reconciliation View All */
function ReconciliationViewAll({ rows, currency, period }) {
  if (!rows?.length)
    return <div style={{ padding: 32, textAlign: 'center', color: C.muted, fontSize: '0.8rem' }}>No data available</div>;

  return (
    <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* DATA ENTRY IS IN PROGRESS BANNER */}
      <DataEntryBanner period={period} />
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          <th style={MTH_L}>Period</th>
          <th style={MTH}>Currency</th>
          
          <th style={MTH}>Net Variance</th>
          <th style={MTH}>Status</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr
            key={i}
            style={{ background: row.balance_status === 'UNBALANCED' ? '#fff7ed' : 'transparent' }}
            onMouseEnter={e => e.currentTarget.style.background = row.balance_status === 'UNBALANCED' ? '#fef3c7' : '#f8faff'}
            onMouseLeave={e => e.currentTarget.style.background = row.balance_status === 'UNBALANCED' ? '#fff7ed' : 'transparent'}
          >
            <td style={{ ...MTD_L, fontWeight: 600 }}>{row.period_name || row.period}</td>
            <td style={MTD}>{row.currency || currency}</td>
            <td style={{ ...MTD, color: C.rose }}>{fmtNum(Math.abs(row.sources_total ?? 0), row.currency || currency)}</td>
            <td style={{ ...MTD, color: C.green }}>{fmtNum(Math.abs(row.applications_total ?? 0), row.currency || currency)}</td>
            <td style={{ ...MTD, fontWeight: 700, color: Math.abs(row.net_variance ?? 0) < 1000 ? C.green : C.rose }}>
              {fmtNum(Math.abs(row.net_variance ?? 0), row.currency || currency)}
            </td>
            <td style={MTD}>
              <span style={{
                padding: '2px 10px', borderRadius: 12,
                fontSize: '0.66rem', fontWeight: 700,
                background: row.balance_status === 'BALANCED' ? '#f0fdf4' : '#fff7ed',
                color: row.balance_status === 'BALANCED' ? '#15803d' : '#c2410c',
                border: `1px solid ${row.balance_status === 'BALANCED' ? '#bbf7d0' : '#fed7aa'}`,
              }}>
                {row.balance_status}
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════
   MAIN PAGE COMPONENT
══════════════════════════════════════════════════════════════════════ */

import { getApiBaseUrl } from '../utils/apiBase';

function ExportButtons({
  endpoint,
  filters,
  subdivisionData,
  statementData,
  currency = 'AED',
  periodLabel = '',
  comparePeriodLabel = '',
}) {
  const [exporting, setExporting] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const handleExport = async (format) => {
    if (exporting) return;
    setExporting(format);

    try {
      if (endpoint === 'subdivision') {
        if (format === 'excel') {
          exportSubDivisionToExcel(subdivisionData, currency, { period: periodLabel, ...filters });
        } else {
          exportSubDivisionToPDF(subdivisionData, currency, { period: periodLabel, ...filters });
        }
        showToast(`${format === 'excel' ? 'Excel' : 'PDF'} export downloaded`, 'success');
        return;
      }

      if (endpoint === 'summary') {
        if (format === 'excel') {
          exportStatementToExcel(statementData, currency, { period: periodLabel, comparePeriod: comparePeriodLabel, ...filters });
        } else {
          exportStatementToPDF(statementData, currency, { period: periodLabel, comparePeriod: comparePeriodLabel, ...filters });
        }
        showToast(`${format === 'excel' ? 'Excel' : 'PDF'} export downloaded`, 'success');
        return;
      }
    } catch (e) {
      showToast(e.message || 'Export failed', 'error');
    } finally {
      setExporting(null);
    }
  };

  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
      {toast && <span style={{ fontSize: '0.7rem', color: toast.type === 'error' ? 'red' : 'green' }}>{toast.msg}</span>}
      <button
        onClick={() => handleExport('excel')}
        disabled={!!exporting}
        style={{
          padding: '4px 8px', fontSize: '0.75rem', borderRadius: 4,
          border: '1px solid #bbf7d0', background: '#f0fdf4', color: '#15803d',
          cursor: exporting ? 'not-allowed' : 'pointer', fontWeight: 600,
        }}
        title={`Export ${endpoint === 'subdivision' ? 'sub-divisions' : 'statement'} to Excel (.xlsx)`}
      >
        Excel
      </button>
      <button
        onClick={() => handleExport('pdf')}
        disabled={!!exporting}
        style={{
          padding: '4px 8px', fontSize: '0.75rem', borderRadius: 4,
          border: '1px solid #fecdd3', background: '#fff1f2', color: '#be123c',
          cursor: exporting ? 'not-allowed' : 'pointer', fontWeight: 600,
        }}
        title={`Export ${endpoint === 'subdivision' ? 'sub-divisions' : 'statement'} to PDF (.pdf)`}
      >
        PDF
      </button>
    </div>
  );
}

export default function BalanceSheet() {
  const { hasExportRight } = useAuth();

  /* ── Filter state ──────────────────────────────────────────────── */
  const [filters,        setFilters]        = useState(DEFAULT_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(DEFAULT_FILTERS);

  /* ── Dropdown options ──────────────────────────────────────────── */
  const [filterOptions, setFilterOptions] = useState({
    periods:        [],
    currencies:     ['AED', 'USD', 'SAR', 'QAR', 'OMR', 'INR'],
    legalGroups:    [],
    legalEntities:  [],
    parentDivisions:[],
    subdivisions:   [],
    ledgers:        ['All'],
  });

  /* ── Data state ────────────────────────────────────────────────── */
  const [summaryData,        setSummaryData]        = useState(null);
  const [compareSummaryData, setCompareSummaryData] = useState(null);
  const [subdivisionData,    setSubdivisionData]    = useState(null);
  const [subdivUnit,         setSubdivUnit]         = useState('aed');
  const [trendData,          setTrendData]          = useState(null);
  const [trend6MonthData,    setTrend6MonthData]    = useState(null);
  const [reconciliationRows, setReconciliationRows] = useState([]);
  const [lastFetchedAt,      setLastFetchedAt]      = useState(null);

  /* ── Drilldown ─────────────────────────────────────────────────── */
  const [drilldownOpen,    setDrilldownOpen]    = useState(false);
  const [drilldownData,    setDrilldownData]    = useState(null);
  const [drilldownLoading, setDrilldownLoading] = useState(false);
  const [drilldownError,   setDrilldownError]   = useState(null);

  /* ── Section collapse state (inline statement) ─────────────────── */
  const [sectionExpanded, setSectionExpanded] = useState({});
  const [statementExpanded, setStatementExpanded] = useState({
    currentAssets: true,
    nonCurrentAssets: true,
    currentLiab: true,
    nonCurrentLiab: true,
    equity: true,
  });
  const toggleStatementSection = useCallback((key) => setStatementExpanded(prev => ({ ...prev, [key]: !prev[key] })), []);
  const expandAllStatement = useCallback(() => setStatementExpanded({
    currentAssets: true,
    nonCurrentAssets: true,
    currentLiab: true,
    nonCurrentLiab: true,
    equity: true,
  }), []);
  const collapseAllStatement = useCallback(() => setStatementExpanded({
    currentAssets: false,
    nonCurrentAssets: false,
    currentLiab: false,
    nonCurrentLiab: false,
    equity: false,
  }), []);

  /* ── Loading & Error ───────────────────────────────────────────── */
  const [loading, setLoading] = useState({
    filters: true,
    summary: false,
    compareSummary: false,
    subdivision: false,
    trend: false,
    reconciliation: false,
  });
  const [errors, setErrors] = useState({});

  /* ── Toast ─────────────────────────────────────────────────────── */
  const [toast, setToast] = useState(null);
  // FIX M4: memoize showToast so it is stable across renders
  const showToast = useCallback((msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  }, []);

  /* ── ViewAll modal ─────────────────────────────────────────────── */
  // 'statement' | 'subdivision' | 'trend' | 'reconciliation' | null
  const [pageTab, setPageTab] = useState('statement'); // 'statement' | 'mom'
  const [openModal, setOpenModal] = useState(null);
  const closeModal = useCallback(() => setOpenModal(null), []);

  /* ── Export ────────────────────────────────────────────────────── */
  const [exporting, setExporting] = useState(null);

  const isFirstFilterLoad = useRef(true);
  const defaultLegalGroupId = useRef(['All']);
  // Always holds the latest filters object so cascade effects avoid stale closures
  const filtersRef = useRef(DEFAULT_FILTERS);
  useEffect(() => { filtersRef.current = filters; }, [filters]);

  /* ── Load filter options (supports cascading) ─────────────────── */
  const loadFilterOptions = useCallback(async (currentFilters = {}) => {
    setLoading(prev => ({ ...prev, filters: true }));
    try {
      const data = await fetchBSFilters(currentFilters);
      const periods = data?.periods || [];
      const apiCurrencies = (
        data?.reporting_currencies ||
        data?.currencies ||
        []
      ).filter(c => c && c !== 'All');
      const DEFAULT_CURRENCIES = ['AED', 'USD', 'SAR', 'QAR', 'OMR', 'INR'];
      const mergedCurrencies = apiCurrencies.length > 0
        ? Array.from(new Set([...apiCurrencies, ...DEFAULT_CURRENCIES]))
        : DEFAULT_CURRENCIES;

      const legalGroupsList = data?.legal_groups || [];
      defaultLegalGroupId.current = ['All'];

      const hasActivePD = currentFilters.parentDivision && !currentFilters.parentDivision.includes('All') && currentFilters.parentDivision.length > 0;
      const hasActiveLE = currentFilters.legalEntity && !currentFilters.legalEntity.includes('All') && currentFilters.legalEntity.length > 0;

      setFilterOptions(prev => ({
        ...prev,
        periods: periods.length ? periods : prev.periods,
        currencies:     mergedCurrencies,
        legalGroups:    legalGroupsList.length ? legalGroupsList : prev.legalGroups,
        legalEntities:  (hasActivePD || hasActiveLE) && prev.legalEntities?.length ? prev.legalEntities : (data?.legal_entities || []),
        parentDivisions:hasActivePD && prev.parentDivisions?.length ? prev.parentDivisions : (data?.parent_divisions || []),
        subdivisions:   data?.subdivisions || [],
        ledgers:        ['All', ...(data?.ledgers || []).filter(l => l && l !== 'All')],
      }));

      // Auto-select latest closed period (defaulting to Oct-26) on initial load; keep legalGroup as 'All' so both FJ Group and Raphael Khlat / RKME are loaded
      if (isFirstFilterLoad.current) {
        isFirstFilterLoad.current = false;
        const normList = periods.map(p => typeof p === 'object' ? p.period : p).filter(Boolean);
        const first  = normList[0] || ((periods[0] && typeof periods[0] === 'object' ? periods[0].period : periods[0]) || '');
        const second = normList[1] || ((periods[1] && typeof periods[1] === 'object' ? periods[1].period : periods[1]) || '');
        const targetLegalGroup = currentFilters.legalGroup && currentFilters.legalGroup.length > 0 ? currentFilters.legalGroup : ['All'];

        // Use period code directly -- no calendar date conversion needed (supports Period 13)
        setFilters(f        => ({ ...f, period: f.period || first, asOnDate: f.period || first, comparePeriod: f.comparePeriod || second, compareDate: f.comparePeriod || second, legalGroup: targetLegalGroup }));
        setAppliedFilters(f => ({ ...f, period: f.period || first, asOnDate: f.period || first, comparePeriod: f.comparePeriod || second, compareDate: f.comparePeriod || second, legalGroup: targetLegalGroup }));
      }
    } catch (err) {
      console.error('[BalanceSheet] loadFilterOptions error:', err);
      setErrors(prev => ({ ...prev, filters: err?.message || 'Failed to load filters' }));
    } finally {
      setLoading(prev => ({ ...prev, filters: false }));
    }
  }, []);

  /* ── Cascading filter options on hierarchy change ──────────────── */
  const hierarchyKey = useMemo(
    () => JSON.stringify({
      lg: filters.legalGroup,
      le: filters.legalEntity,
      pd: filters.parentDivision,
    }),
    [filters.legalGroup, filters.legalEntity, filters.parentDivision]
  );

  const isInitialMount = useRef(true);
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      loadFilterOptions();
      return;
    }
    loadFilterOptions({
      legalGroup:     filtersRef.current.legalGroup,
      legalEntity:    filtersRef.current.legalEntity,
      parentDivision: filtersRef.current.parentDivision,
      isCascade: true,
    });
  }, [hierarchyKey, loadFilterOptions]);

  /* ── Fetch all data ────────────────────────────────────────────── */
  const fetchAll = useCallback((f) => {
    if (!f.period || !f.currency) return;

    const hasCompare = Boolean(f.comparePeriod && f.comparePeriod !== f.period);

    setLoading({
      filters: false,
      summary: true,
      compareSummary: hasCompare,
      subdivision: true,
      trend: true,
      reconciliation: true,
    });
    setErrors({});

    const guard = (key, promise) =>
      promise
        .catch(err => { setErrors(prev => ({ ...prev, [key]: err?.message || 'Failed to load data' })); return null; })
        .finally(() => setLoading(prev => ({ ...prev, [key]: false })));

    const allowedGroupIds = (filterOptions.legalGroups || [])
      .map(g => (typeof g === 'object' && g !== null ? (g.id !== undefined ? g.id : g.value) : g))
      .filter(id => id !== undefined && id !== null && id !== 'All' && !isNaN(Number(id)))
      .map(Number);

    const filtersWithAllowed = {
      ...f,
      allowedLegalGroups: allowedGroupIds.length > 0 ? allowedGroupIds : undefined,
    };

    guard('summary', fetchBSSummary(filtersWithAllowed)).then(d => { if (d) { setSummaryData(d); setLastFetchedAt(new Date()); } });

    if (hasCompare) {
      guard('compareSummary', fetchBSSummary({ ...filtersWithAllowed, period: f.comparePeriod })).then(d => {
        setCompareSummaryData(d || null);
      });
    } else {
      setCompareSummaryData(null);
    }

    guard('subdivision', fetchBSSubDivision(filtersWithAllowed)).then(d => { if (d) setSubdivisionData(d); });
    guard('trend', fetchBS6MonthTrend(filtersWithAllowed, filterOptions.periods)).then(d => {
      if (d) {
        setTrend6MonthData(d);
        setTrendData(d.series);
      }
    });
    guard('reconciliation', fetchBSReconciliation({ currency: f.currency })).then(d => {
      if (d) setReconciliationRows(Array.isArray(d) ? d : []);
    });
  }, [filterOptions.periods, filterOptions.legalGroups]);

  /* ── Trigger fetch when applied filters change ─────────────────── */
  // FIX M2/C3: depend on a stable serialised key of the full applied filter set so
  // changes to any filter field (entity, ledger, comparePeriod) also trigger a
  // reload. We do NOT call fetchAll inside handleApply to avoid double-fetching.
  const appliedKey = useMemo(
    () => JSON.stringify(appliedFilters),
    [appliedFilters],
  );
  useEffect(() => {
    if (appliedFilters.period) fetchAll(appliedFilters);
    // appliedKey is the stable serialised version of appliedFilters — safe single dep
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedKey]);

  /* ── Drilldown handler ─────────────────────────────────────────── */
  const handleDrilldown = async (account) => {
    setDrilldownOpen(true);
    setDrilldownLoading(true);
    setDrilldownError(null);
    try {
      const allowedGroupIds = (filterOptions.legalGroups || [])
        .map(g => (typeof g === 'object' && g !== null ? (g.id !== undefined ? g.id : g.value) : g))
        .filter(id => id !== undefined && id !== null && id !== 'All' && !isNaN(Number(id)))
        .map(Number);

      const data = await fetchBSDrilldown({
        period:         account.period || appliedFilters.period,
        currency:       appliedFilters.currency,
        accountCode:    account.account_code,
        accountName:    account.account_name,
        ledger:         appliedFilters.ledger,
        legalGroup:     appliedFilters.legalGroup,
        allowedLegalGroups: allowedGroupIds.length > 0 ? allowedGroupIds : undefined,
        legalEntity:    appliedFilters.legalEntity,
        parentDivision: appliedFilters.parentDivision,
        subdivision:    appliedFilters.subdivision,
      });
      if (data) {
        data.frontPageBalance = account.balance_amount ?? account.current ?? account.balance ?? account.amount;
      }
      setDrilldownData(data);
    } catch (err) {
      setDrilldownError(err?.message || 'Failed to load drilldown data');
    } finally {
      setDrilldownLoading(false);
    }
  };

  /* ── Apply / Reset ─────────────────────────────────────────────── */
  // FIX M2: removed redundant fetchAll() call — the useEffect above handles it
  // when appliedFilters changes, preventing a double API request.
  const handleApply = useCallback(() => { setAppliedFilters({ ...filters }); }, [filters]);
  const handleReset = useCallback(() => {
    const normList = (filterOptions.periods || []).map(p => typeof p === 'object' ? p.period : p).filter(Boolean);
    const first  = normList[0] || ((filterOptions.periods[0] && typeof filterOptions.periods[0] === 'object' ? filterOptions.periods[0].period : filterOptions.periods[0]) || '');
    const second = normList[1] || ((filterOptions.periods[1] && typeof filterOptions.periods[1] === 'object' ? filterOptions.periods[1].period : filterOptions.periods[1]) || '');
    const reset = {
      ...DEFAULT_FILTERS,
      period: first,
      asOnDate: first,          // period code directly
      comparePeriod: second,
      compareDate: second,      // period code directly
      currency: 'AED',
      legalGroup: defaultLegalGroupId.current || ['All'],
    };
    setFilters(reset); setAppliedFilters(reset);
  }, [filterOptions.periods]);

  /* ── Derived values ────────────────────────────────────────────── */
  const currency    = appliedFilters.currency || 'AED';
  const getPeriodLabel = (val) => {
    const p = filterOptions.periods.find(x => (typeof x === 'object' ? x.period : x) === val);
    return typeof p === 'object' ? p.period_name : (formatPeriod(p || val) || val);
  };
  const periodLabel = getPeriodLabel(appliedFilters.period) || '—';
  const comparePeriodFormatted = appliedFilters.comparePeriod ? getPeriodLabel(appliedFilters.comparePeriod) : '';
  const compareLbl  = comparePeriodFormatted ? `vs ${comparePeriodFormatted}` : '';

  // Current & Compare metrics extraction
  const currentMetrics = useMemo(() => extractBSMetrics(summaryData), [summaryData]);
  const compareMetrics = useMemo(() => extractBSMetrics(compareSummaryData), [compareSummaryData]);
  const kpiTotals = currentMetrics; // preserve compatibility with statement view & inline insights

  const hasCompareData = Boolean(appliedFilters.comparePeriod && appliedFilters.comparePeriod !== appliedFilters.period && compareSummaryData);

  const statementData = useMemo(() => {
    return buildStatementData(summaryData, hasCompareData ? compareSummaryData : null);
  }, [summaryData, compareSummaryData, hasCompareData]);

  const movements = useMemo(() => {
    if (!hasCompareData) {
      return {
        assets: null,
        liabilities: null,
        equity: null,
        debtToEquityDiff: null,
        liabilityToEquityDiff: null,
        debtToEquity: null,
        liabilityToEquity: null,
      };
    }
    return {
      assets:                calcMovement(currentMetrics.totalAssets, compareMetrics.totalAssets),
      liabilities:           calcMovement(currentMetrics.totalLiabilities, compareMetrics.totalLiabilities),
      equity:                calcMovement(currentMetrics.totalEquity, compareMetrics.totalEquity),
      debtToEquityDiff:      (currentMetrics.debtToEquity !== null && compareMetrics.debtToEquity !== null)
                               ? (currentMetrics.debtToEquity - compareMetrics.debtToEquity) : null,
      liabilityToEquityDiff: (currentMetrics.liabilityToEquity !== null && compareMetrics.liabilityToEquity !== null)
                               ? (currentMetrics.liabilityToEquity - compareMetrics.liabilityToEquity) : null,
      debtToEquity:          calcMovement(currentMetrics.debtToEquity, compareMetrics.debtToEquity),
      liabilityToEquity:     calcMovement(currentMetrics.liabilityToEquity, compareMetrics.liabilityToEquity),
    };
  }, [hasCompareData, currentMetrics, compareMetrics]);

  /* ── Trend chart data ──────────────────────────────────────────── */
  const _rawTrendData = Array.isArray(trendData) ? trendData : (trendData?.series || trendData?.data || []);
  const trendSeries = _rawTrendData.map(p => ({
    period:   p.period_name || p.period_code || p.period || 'Unknown',
    balance:  Math.abs(p.total_balance ?? p.balance_amount ?? p.balance ?? 0),
    mom_pct:  p.mom_pct ?? p.period_pct ?? p.variance_pct ?? 0,
  }));

  /* ── Sub-division table rows ───────────────────────────────────── */
  const subdivRows = Array.isArray(subdivisionData) ? subdivisionData : (subdivisionData?.data || []);

  /* ── Export ────────────────────────────────────────────────────── */
  const handleExport = useCallback((format, section = 'summary') => {
    if (exporting) return;
    setExporting(`${section}-${format}`);
    try {
      if (section === 'subdivision') {
        if (format === 'excel') exportSubDivisionToExcel(subdivisionData, currency, { period: periodLabel, ...appliedFilters });
        else exportSubDivisionToPDF(subdivisionData, currency, { period: periodLabel, ...appliedFilters });
        showToast(`${format.toUpperCase()} export downloaded successfully.`, 'success');
      } else {
        if (format === 'excel') exportStatementToExcel(statementData, currency, { period: periodLabel, comparePeriod: comparePeriodFormatted, ...appliedFilters });
        else exportStatementToPDF(statementData, currency, { period: periodLabel, comparePeriod: comparePeriodFormatted, ...appliedFilters });
        showToast(`${format.toUpperCase()} export downloaded successfully.`, 'success');
      }
    } catch (err) {
      showToast(`Export failed: ${err?.message || 'Unknown error'}. Please try again.`, 'error');
    } finally {
      setExporting(null);
    }
  }, [exporting, subdivisionData, statementData, currency, periodLabel, comparePeriodFormatted, appliedFilters, showToast]);

  /* ── Kebab menu items ──────────────────────────────────────────── */
  // FIX M6: memoize menu item arrays — prevents KebabMenu re-renders on every keystroke
  const summaryMenuItems = useMemo(() => [
    { icon: '🔎', label: 'View All',    action: () => setOpenModal('statement')  },
    { icon: '📊', label: 'Export Excel', action: () => handleExport('excel', 'summary') },
    { icon: '📄', label: 'Export PDF',   action: () => handleExport('pdf',   'summary') },
  ], [handleExport]);
  const subdivMenuItems = useMemo(() => [
    { icon: '🔎', label: 'View All',    action: () => setOpenModal('subdivision') },
    { icon: '📊', label: 'Export Excel', action: () => handleExport('excel', 'subdivision') },
    { icon: '📄', label: 'Export PDF',   action: () => handleExport('pdf',   'subdivision') },
  ], [handleExport]);
  const trendMenuItems  = useMemo(() => [
    { icon: '🔎', label: 'View All',     action: () => setOpenModal('trend') },
    { icon: '📊', label: 'Export Excel', action: () => exportTrendToExcel(trend6MonthData?.series || [], currency, appliedFilters) },
    { icon: '📄', label: 'Export PDF',   action: () => exportTrendToPDF(trend6MonthData?.series || [], currency, appliedFilters) },
  ], [trend6MonthData, currency, appliedFilters]);
  const compositionMenuItems = useMemo(() => [
    { icon: '🔎', label: 'View All',     action: () => setOpenModal('composition') },
    { icon: '📊', label: 'Export Excel', action: () => exportCompositionToExcel(statementData, currency, appliedFilters) },
    { icon: '📄', label: 'Export PDF',   action: () => exportCompositionToPDF(statementData, currency, appliedFilters) },
  ], [statementData, currency, appliedFilters]);
  const reconMenuItems  = useMemo(() => [{ icon: '🔎', label: 'View All', action: () => setOpenModal('reconciliation') }], []);

  /* ── KPI Card definitions (CFO UAT-1 Revisions) ────────────────── */
  const kpiCards = [
    {
      id: 'total-assets',
      label: 'Total Assets',
      value: (loading.summary || currentMetrics.noData) ? '—' : fmtKPI(currentMetrics.totalAssets, currency),
      subValue: `${periodLabel} • ${currency}`,
      changePct: movements.assets,
      compareLabel: compareLbl,
      color: '#2563eb', iconBg: '#dbeafe', cardBg: '#f0f5ff',
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>,
    },
    {
      id: 'total-liabilities',
      lowerIsBetter: true,
      label: 'Total Liabilities',
      value: (loading.summary || currentMetrics.noData) ? '—' : fmtKPI(currentMetrics.totalLiabilities, currency),
      subValue: `${periodLabel} • ${currency}`,
      changePct: movements.liabilities,
      compareLabel: compareLbl,
      color: '#ea580c', iconBg: '#fed7aa', cardBg: '#fff7ed',
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>,
    },
    {
      id: 'total-equity',
      label: 'Total Equity',
      value: (loading.summary || currentMetrics.noData) ? '—' : fmtKPI(currentMetrics.totalEquity, currency),
      subValue: `${periodLabel} • ${currency}`,
      changePct: movements.equity,
      compareLabel: compareLbl,
      color: '#9333ea', iconBg: '#e9d5ff', cardBg: '#faf5ff',
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M6 18h8"/><path d="M3 22h18"/><path d="M14 22a7 7 0 1 0 0-14h-1"/><path d="M9 14h2"/></svg>,
    },
    {
      id: 'debt-to-equity',
        lowerIsBetter: true,
      label: 'Debt-to-Equity Ratio',
      value: (loading.summary || currentMetrics.noData) ? '—' : (currentMetrics.debtToEquity !== null ? `${currentMetrics.debtToEquity.toFixed(2)} : 1` : '—'),
      valueColor: (!loading.summary && currentMetrics.debtToEquity !== null)
        ? (currentMetrics.debtToEquity <= 1.0 ? '#16a34a' : '#0f172a')
        : undefined,
      isRatio: true,
      changeDiff: movements.debtToEquityDiff,
      compareLabel: compareLbl,
      color: '#0284c7', iconBg: '#bae6fd', cardBg: '#f0f9ff',
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><line x1="12" y1="6" x2="12" y2="8"/><line x1="12" y1="16" x2="12" y2="18"/></svg>,
    },
    {
      id: 'liability-to-equity',
        lowerIsBetter: true,
      label: 'Liability-to-Equity Ratio',
      value: (loading.summary || currentMetrics.noData) ? '—' : (currentMetrics.liabilityToEquity !== null ? `${currentMetrics.liabilityToEquity.toFixed(2)} : 1` : '—'),
      valueColor: (!loading.summary && currentMetrics.liabilityToEquity !== null)
        ? (currentMetrics.liabilityToEquity <= 1.0 ? '#16a34a' : '#0f172a')
        : undefined,
      isRatio: true,
      changeDiff: movements.liabilityToEquityDiff,
      compareLabel: compareLbl,
      color: '#0d9488', iconBg: '#99f6e4', cardBg: '#f0fdfa',
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/></svg>,
    },
  ];

  /* ══════════════════════════════════════════════════════════════════
     RENDER
  ══════════════════════════════════════════════════════════════════ */
  return (
    <div className="animate-in" style={{ padding: '20px 0 32px', background: C.bg, minHeight: '100%' }}>

      <style>{`
        @keyframes bs-shimmer  { from { background-position: 200% 0; } to { background-position: -200% 0; } }
        @keyframes bs-fadeIn   { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
        @keyframes bs-menuPop  { from { opacity: 0; transform: scale(0.94) translateY(-4px); } to { opacity: 1; transform: scale(1) translateY(0); } }
        @keyframes bs-modalPop { from { opacity: 0; transform: scale(0.96); } to { opacity: 1; transform: scale(1); } }
        @media (max-width: 1400px) { .bs-kpi-grid { grid-template-columns: repeat(3, 1fr) !important; } }
        @media (max-width: 1200px) { .bs-kpi-grid { grid-template-columns: repeat(3, 1fr) !important; } .bs-statement-grid { grid-template-columns: 1fr 1fr !important; } }
        @media (max-width: 900px)  { .bs-kpi-grid { grid-template-columns: repeat(2, 1fr) !important; } .bs-statement-grid { grid-template-columns: 1fr !important; } }
        @media (max-width: 560px)  { .bs-kpi-grid { grid-template-columns: 1fr !important; } .bs-chart-grid { grid-template-columns: 1fr !important; } .bs-recon-row { flex-wrap: wrap !important; } }
        .bs-statement-table-scroll::-webkit-scrollbar { width: 12px; height: 12px; }
        .bs-statement-table-scroll::-webkit-scrollbar-track { background: #e2e8f0; border-radius: 6px; }
        .bs-statement-table-scroll::-webkit-scrollbar-thumb { background: #64748b; border-radius: 6px; border: 3px solid #e2e8f0; }
        .bs-statement-table-scroll::-webkit-scrollbar-thumb:hover { background: #334155; }
      `}</style>

      {/* FIX C4: visible amber banner when backend is unavailable and mock data is active */}
      <DemoModeBanner />
      {toast && <ExportToast message={toast.msg} type={toast.type} />}


      {/* ══ VIEW ALL MODALS ══ */}
      <ViewAllModal isOpen={openModal === 'statement'} onClose={closeModal}
        title="Detailed Balance Sheet Statement"
        subtitle={`Assets vs Equity & Liabilities Hierarchy | Period: ${periodLabel} ${hasCompareData ? `vs ${comparePeriodFormatted}` : ''} | Currency: ${currency}`}
      >
        <StatementViewAll
          statementData={statementData}
          summaryData={summaryData}
          compareSummaryData={hasCompareData ? compareSummaryData : null}
          currency={currency}
          periodLabel={periodLabel}
          comparePeriodLabel={comparePeriodFormatted}
          hasCompare={Boolean(hasCompareData)}
          filterOptions={filterOptions}
          appliedFilters={appliedFilters}
          onApplyFilters={(f) => {
            setAppliedFilters(prev => ({ ...prev, ...f }));
            setFilters(prev => ({ ...prev, ...f }));
            fetchAll({ ...appliedFilters, ...f });
          }}
          onDrilldown={handleDrilldown}
          loading={loading.summary}
        />
      </ViewAllModal>

      <ViewAllModal isOpen={openModal === 'subdivision'} onClose={closeModal}
        title="Balance Sheet by Sub-Division"
        subtitle={`Period: ${periodLabel} | ${subdivisionData?.pagination?.total_subdivisions ?? '—'} sub-divisions`}
      >
        <SubDivisionViewAll data={subdivisionData} currency={currency} periodLabel={periodLabel} appliedFilters={appliedFilters} />
      </ViewAllModal>

      <ViewAllModal isOpen={openModal === 'trend'} onClose={closeModal}
        title="Assets vs Liabilities vs Equity Trend (Previous 6 Months)"
        subtitle={`Currency: ${currency} | Periods: ${trend6MonthData?.startPeriod || '—'} → ${trend6MonthData?.endPeriod || '—'}`}
      >
        <TrendViewAll
          trendData={trend6MonthData}
          currency={currency}
          filterOptions={filterOptions}
          appliedFilters={appliedFilters}
          onApplyFilters={(f) => {
            setAppliedFilters(prev => ({ ...prev, ...f }));
            setFilters(prev => ({ ...prev, ...f }));
            fetchAll({ ...appliedFilters, ...f });
          }}
          loading={loading.trend}
        />
      </ViewAllModal>

      <ViewAllModal isOpen={openModal === 'composition'} onClose={closeModal}
        title="Balance Sheet Composition Analysis"
        subtitle={`Asset Composition and Liabilities & Equity Breakdown | Period: ${periodLabel} | Currency: ${currency}`}
      >
        <CompositionViewAll
          statementData={statementData}
          currency={currency}
          periodLabel={periodLabel}
          comparePeriodLabel={comparePeriodFormatted}
          hasCompare={hasCompareData}
          filterOptions={filterOptions}
          appliedFilters={appliedFilters}
          onApplyFilters={(f) => {
            setAppliedFilters(prev => ({ ...prev, ...f }));
            setFilters(prev => ({ ...prev, ...f }));
            fetchAll({ ...appliedFilters, ...f });
          }}
          loading={loading.summary}
        />
      </ViewAllModal>

      <ViewAllModal isOpen={openModal === 'reconciliation'} onClose={closeModal}
        title="Balance Sheet Reconciliation"
        subtitle={`BALANCED when |Net Variance| < 1,000`}
      >
        <ReconciliationViewAll rows={reconciliationRows} currency={currency} period={filters.period || appliedFilters.period} />
      </ViewAllModal>

      {/* ══ PAGE HEADER ══ */}
      <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h1 style={{ fontSize: '1.45rem', fontWeight: 800, color: C.navy, margin: 0, display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ fontSize: '1.3rem' }}>🏦</span> Balance Sheet Analysis</h1>
          <p style={{ fontSize: '0.76rem', color: C.slate, margin: '3px 0 0' }}>
            View the financial position of the company across different dimensions.
          </p>
          {lastFetchedAt && (
            <p style={{ fontSize: '0.7rem', color: C.muted, margin: '2px 0 0', display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ display: 'inline-block', width: 6, height: 6, borderRadius: '50%', background: '#22c55e' }} />
              Last Updated On: <strong style={{ color: C.slate }}>
                {[
                  String(lastFetchedAt.getDate()).padStart(2, '0'),
                  String(lastFetchedAt.getMonth() + 1).padStart(2, '0'),
                  lastFetchedAt.getFullYear(),
                ].join('-')}
                {' '}at{' '}
                {lastFetchedAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
              </strong>
            </p>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {/* Export buttons */}
          <button
            id="btn-bs-export-excel"
            onClick={() => handleExport('excel', 'summary')}
            disabled={!!exporting}
            style={{
              display: 'flex', alignItems: 'center', gap: 5,
              padding: '7px 14px',
              background: exporting?.includes('excel') ? '#d1fae5' : '#f0fdf4',
              color: '#15803d', border: '1px solid #bbf7d0',
              borderRadius: 8, fontSize: '0.76rem', fontWeight: 700,
              cursor: exporting ? 'not-allowed' : 'pointer', opacity: exporting ? 0.7 : 1,
            }}
          >
            {exporting?.includes('excel') ? '⏳' : '📊'} Excel
          </button>
          <button
            id="btn-bs-export-pdf"
            onClick={() => handleExport('pdf', 'summary')}
            disabled={!!exporting}
            style={{
              display: 'flex', alignItems: 'center', gap: 5,
              padding: '7px 14px',
              background: exporting?.includes('pdf') ? '#fee2e2' : '#fff1f2',
              color: '#be123c', border: '1px solid #fecdd3',
              borderRadius: 8, fontSize: '0.76rem', fontWeight: 700,
              cursor: exporting ? 'not-allowed' : 'pointer', opacity: exporting ? 0.7 : 1,
            }}
          >
            {exporting?.includes('pdf') ? '⏳' : '📄'} PDF
          </button>
        </div>
      </div>

      {/* ══ FILTER BAR (CFO UAT-1 Revisions) ══ */}
      <div className="card" style={{ padding: '10px 14px', marginBottom: 16, display: 'flex', alignItems: 'flex-end', gap: 6, flexWrap: 'wrap', overflow: 'visible' }}>
        {/* 1. Legal Group (Multi-select) */}
        <FilterField label="Legal Group">
          <MultiSelect
            options={filterOptions.legalGroups}
            value={filters.legalGroup}
            onChange={v => { setFilters(prev => ({ ...prev, legalGroup: v, legalEntity: ['All'], parentDivision: ['All'], subdivision: ['All'] })); }}
            style={{ width: 150, minWidth: 150 }}
          />
        </FilterField>

        {/* 2. Legal Entity (Multi-select) */}
        <FilterField label="Legal Entity">
          <MultiSelect
            options={filterOptions.legalEntities}
            value={filters.legalEntity}
            onChange={v => setFilters(prev => ({ ...prev, legalEntity: v, parentDivision: ['All'], subdivision: ['All'] }))}
            style={{ width: 150, minWidth: 150 }}
          />
        </FilterField>

        {/* 3. Parent Division (Multi-select) */}
        <FilterField label="Parent Division">
          <MultiSelect
            options={filterOptions.parentDivisions}
            value={filters.parentDivision}
            onChange={v => setFilters(prev => ({ ...prev, parentDivision: v, subdivision: ['All'] }))}
            style={{ width: 120, minWidth: 120 }}
          />
        </FilterField>

        {/* 4. Sub-Division (Multi-select) */}
        <FilterField label="Sub-Division">
          <MultiSelect
            options={filterOptions.subdivisions}
            value={filters.subdivision}
            onChange={v => setFilters(prev => ({ ...prev, subdivision: v }))}
            style={{ width: 120, minWidth: 120 }}
          />
        </FilterField>

        {/* 5. Month (accounting period selector — no day-level date picker) */}
        <FilterField label="Month">
          <PeriodDropdown
            id="filter-bs-period"
            value={filters.period}
            onChange={(periodCode) => {
              const normList = (filterOptions?.periods || []).map(p => typeof p === 'object' ? p.period : p).filter(Boolean);
              const getShiftedCompare = (curCompare) => {
                if (curCompare === periodCode) {
                  const idx = normList.indexOf(periodCode);
                  if (idx !== -1 && normList[idx + 1]) return normList[idx + 1];
                }
                return curCompare;
              };
              setFilters(prev => {
                const nextCompare = getShiftedCompare(prev.comparePeriod);
                return { ...prev, period: periodCode, asOnDate: periodCode, comparePeriod: nextCompare, compareDate: nextCompare };
              });
              setAppliedFilters(prev => {
                const nextCompare = getShiftedCompare(prev.comparePeriod);
                return { ...prev, period: periodCode, asOnDate: periodCode, comparePeriod: nextCompare, compareDate: nextCompare };
              });
            }}
            periods={filterOptions?.periods || []}
            disabled={loading.filters}
            width={130}
          />
        </FilterField>

        <FilterField label="Compare Month">
          <PeriodDropdown
            id="filter-bs-compare"
            value={filters.comparePeriod}
            allowNone={true}
            onChange={(periodCode) => {
              setFilters(prev => ({ ...prev, comparePeriod: periodCode, compareDate: periodCode }));
              setAppliedFilters(prev => ({ ...prev, comparePeriod: periodCode, compareDate: periodCode }));
            }}
            periods={filterOptions?.periods || []}
            disabled={loading.filters}
            width={130}
          />
          {filters.comparePeriod && filters.comparePeriod === filters.period && (
            <span style={{
              display: 'block', marginTop: 3, fontSize: '0.62rem', color: '#b45309',
              background: '#fef3c7', border: '1px solid #fde68a',
              borderRadius: 4, padding: '2px 6px', whiteSpace: 'nowrap',
            }}>
              ⚠️ Compare period must differ from Month
            </span>
          )}
        </FilterField>

        {/* 7. Reporting Currency */}
        <FilterField label="Reporting Currency">
          <select
            id="filter-bs-currency"
            style={{ ...selStyle, width: 95, minWidth: 95 }}
            value={filters.currency}
            onChange={e => {
              const c = e.target.value;
              setFilters(prev => ({ ...prev, currency: c }));
              setAppliedFilters(prev => ({ ...prev, currency: c }));
            }}
          >
            {filterOptions.currencies.map(c => <option key={c}>{c}</option>)}
          </select>
        </FilterField>

        {/* Apply & Reset */}
        <button
          id="btn-bs-apply"
          onClick={handleApply}
          style={{ padding: '7px 20px', background: C.primary, color: '#fff', border: 'none', borderRadius: 8, fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer', alignSelf: 'flex-end', whiteSpace: 'nowrap' }}
        >
          Apply
        </button>
        <button
          id="btn-bs-reset"
          onClick={handleReset}
          style={{ background: 'none', border: 'none', color: C.slate, fontWeight: 600, fontSize: '0.78rem', cursor: 'pointer', alignSelf: 'flex-end', padding: '7px 4px', whiteSpace: 'nowrap' }}
        >
          Reset
        </button>
      </div>

      {errors.filters && <ErrorBanner message={errors.filters} onRetry={loadFilterOptions} />}

      {/* ══ PAGE-LEVEL VIEW TABS (Statement Overview vs Month on Month) ══ */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 6, marginBottom: 16,
        borderBottom: '1px solid #e2e8f0', paddingBottom: 0,
      }}>
        {[
          { key: 'statement', label: '📊 Balance Sheet Statement' },
          { key: 'mom',       label: '📅 Month on Month (MoM)' },
        ].map(tab => {
          const active = pageTab === tab.key;
          return (
            <button
              key={tab.key}
              id={`tab-bs-${tab.key}`}
              type="button"
              onClick={() => setPageTab(tab.key)}
              style={{
                padding: '9px 18px',
                border: 'none',
                borderBottom: active ? `3px solid ${C.primary}` : '3px solid transparent',
                background: active ? '#eff6ff' : 'transparent',
                color: active ? C.primary : C.slate,
                fontSize: '0.80rem',
                fontWeight: 800,
                cursor: 'pointer',
                borderRadius: '8px 8px 0 0',
                transition: 'all 0.15s ease',
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {pageTab === 'mom' ? (
        <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: 20 }}>
          <DataEntryBanner period={filters.period || appliedFilters.period} />
          <BSMoMViewAll
            currency={currency}
            filterOptions={filterOptions}
            appliedFilters={appliedFilters}
            onDrilldown={handleDrilldown}
          />
        </div>
      ) : (
        <>
      {/* ══ KPI CARDS ══ */}
      <div style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <span style={{ fontWeight: 800, fontSize: '0.88rem', color: C.navy }}>Key Performance Indicators</span>
            {hasExportRight("BALANCE_SHEET") && (
              <ExportButtons
                endpoint="summary"
                filters={appliedFilters}
                statementData={statementData}
                currency={currency}
                periodLabel={periodLabel}
                comparePeriodLabel={comparePeriodFormatted}
              />
            )}
          </div>
          {/* Balance status badge */}
          {!loading.summary && summaryData && (
            <BalanceBadge
              status={summaryData.status}
              variance={summaryData.grand_total}
              currency={currency}
            />
          )}
        </div>

        {/* DATA ENTRY IS IN PROGRESS BANNER */}
        <DataEntryBanner period={filters.period || appliedFilters.period} />

        {/* 5-column responsive KPI grid — matches SR auto-fit pattern */}
        <div className="bs-kpi-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: 'var(--card-gap, 10px)' }}>
          {kpiCards.map(kpi => (
            <KPICard
              key={kpi.id}
              {...kpi}
              loading={loading.summary || loading.compareSummary}
              error={errors.summary}
            />
          ))}
        </div>
      </div>

      {/* ══ CHARTS ROW: Trend | Assets Composition | Liabilities Composition ══ */}
      {/* FIX m5: bs-chart-grid responsive class applied via media-query above */}
      {(() => {
        /* ── Shared DonutCard renderer ── */
        const DonutCard = ({ title, subtitle, segments, total, totalLabel, isLoading, menuItems }) => {
          const chartKey = `donut-${segments.length}-${Math.round(total)}`;
          return (
            <div className="card" style={{ padding: '16px 20px 12px', display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: '0.88rem', color: C.navy }}>{title}</div>
                  <div style={{ fontSize: '0.65rem', color: C.muted, marginTop: 1 }}>{subtitle}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {menuItems && <KebabMenu id={`menu-bs-${title.toLowerCase().replace(/[^a-z0-9]/g, '-')}`} items={menuItems} />}
                </div>
              </div>

              {isLoading ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '8px 0' }}>
                  {[...Array(4)].map((_, i) => <Skeleton key={i} h={22} />)}
                </div>
              ) : total === 0 ? (
                <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.muted, fontSize: '0.78rem' }}>
                  No data available
                </div>
              ) : (
                <>
                  <div style={{ position: 'relative', height: 165 }}>
                    <ResponsiveContainer key={chartKey} width="100%" height={165}>
                      <PieChart>
                        <Pie
                          data={segments}
                          cx="50%" cy="50%"
                          innerRadius={48} outerRadius={68}
                          dataKey="value"
                          paddingAngle={3}
                          startAngle={90} endAngle={-270}
                          isAnimationActive={true}
                          animationDuration={800}
                        >
                          {segments.map(d => (
                            <Cell key={d.name} fill={d.color} stroke="none" />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(v, n) => [fmtKPI(v, currency), n]}
                          contentStyle={{ fontSize: 11, borderRadius: 8, border: `1px solid ${C.border}` }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)', textAlign: 'center', pointerEvents: 'none' }}>
                      <div style={{ fontSize: '0.56rem', color: C.muted, fontWeight: 700, textTransform: 'uppercase' }}>{totalLabel || 'Total'}</div>
                      <div style={{ fontSize: '0.80rem', fontWeight: 900, color: C.navy }}>{fmtKPI(total, currency)}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                    {segments.map(d => {
                      const pct = total > 0 ? ((d.value / total) * 100).toFixed(1) : '0.0';
                      return (
                        <div key={d.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <div style={{ width: 9, height: 9, borderRadius: '50%', background: d.color, flexShrink: 0 }} />
                            <span style={{ fontSize: '0.67rem', color: C.slate, fontWeight: 600 }}>{d.name}</span>
                          </div>
                          <div>
                            <span style={{ fontSize: '0.7rem', fontWeight: 800, color: C.navy }}>{pct}%</span>
                            <span style={{ fontSize: '0.6rem', color: C.muted, marginLeft: 4 }}>({fmtKPI(d.value, currency)})</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          );
        };

        const totAssets = statementData?.totalAssets?.current || 0;
        const ncAssets = statementData?.nonCurrentAssets?.totalCurrent || 0;
        const cAssets = statementData?.currentAssets?.totalCurrent || 0;
        const assetSegments = [
          { name: 'Non-current Assets', value: ncAssets, color: '#3b82f6' },
          { name: 'Current Assets', value: cAssets, color: '#06b6d4' },
        ];

        const totEqLiab = statementData?.totalEqLiab?.current || 0;
        const eqAmt = statementData?.equity?.totalCurrent || 0;
        const ncLiabAmt = statementData?.nonCurrentLiab?.totalCurrent || 0;
        const cLiabAmt = statementData?.currentLiab?.totalCurrent || 0;
        const liabEqSegments = [
          { name: 'Equity', value: eqAmt, color: '#10b981' },
          { name: 'Non-current Liabilities', value: ncLiabAmt, color: '#8b5cf6' },
          { name: 'Current Liabilities', value: cLiabAmt, color: '#f59e0b' },
        ];

        const trendList = trend6MonthData?.series || [];
        const latestPoint = trendList.length > 0 ? trendList[trendList.length - 1] : null;

        return (
          <div className="bs-chart-grid" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 16, marginBottom: 16 }}>

            {/* ── Balance Sheet Trend (Assets vs Liabilities vs Equity - Previous 6 Months) ── */}
            <div className="card" style={{ padding: '16px 20px 12px', display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: '0.88rem', color: C.navy }}>Assets vs Liabilities vs Equity Trend</div>
                  <div style={{ fontSize: '0.65rem', color: C.muted, marginTop: 1 }}>
                    Previous 6 Months ({trend6MonthData?.startPeriod || '—'} → {trend6MonthData?.endPeriod || '—'}) | {currency}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <KebabMenu id="menu-bs-trend" items={trendMenuItems} />
                </div>
              </div>

              {errors.trend ? (
                <ErrorBanner message={errors.trend} onRetry={() => fetchAll(appliedFilters)} />
              ) : loading.trend ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '8px 0' }}>
                  {[...Array(5)].map((_, i) => <Skeleton key={i} h={20} />)}
                </div>
              ) : (trendList.length === 0 || trendList.every(d => (d.totalAssets === 0 || d.totalAssets == null) && (d.totalLiabilities === 0 || d.totalLiabilities == null) && (d.totalEquity === 0 || d.totalEquity == null))) ? (
                <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.muted, fontSize: '0.78rem' }}>
                  No data available
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', gap: 14, marginBottom: 6, paddingLeft: 4, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.66rem', fontWeight: 600, color: C.slate }}>
                      <div style={{ width: 14, height: 3, borderRadius: 1.5, background: '#4f46e5' }} />
                      Total Assets
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.66rem', fontWeight: 600, color: C.slate }}>
                      <div style={{ width: 14, height: 3, borderRadius: 1.5, background: '#be123c' }} />
                      Total Liabilities
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.66rem', fontWeight: 600, color: C.slate }}>
                      <div style={{ width: 14, height: 3, borderRadius: 1.5, background: '#15803d' }} />
                      Total Equity
                    </div>
                  </div>

                  <ResponsiveContainer width="100%" height={170}>
                    <LineChart data={trendList} margin={{ top: 5, right: 14, left: -14, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                      <XAxis dataKey="period" tick={{ fill: '#94a3b8', fontSize: 10, fontWeight: 600 }} axisLine={false} tickLine={false} dy={6} />
                      <YAxis tick={{ fill: '#94a3b8', fontSize: 10, fontWeight: 600 }} axisLine={false} tickLine={false} tickFormatter={fmtAxisNum} width={48} />
                      <Tooltip content={<ChartTooltip currency={currency} />} />
                      <Line type="monotone" dataKey="totalAssets" name="Total Assets" stroke="#4f46e5" strokeWidth={2.5} dot={{ r: 3, fill: '#4f46e5' }} activeDot={{ r: 5 }} />
                      <Line type="monotone" dataKey="totalLiabilities" name="Total Liabilities" stroke="#be123c" strokeWidth={2.5} dot={{ r: 3, fill: '#be123c' }} activeDot={{ r: 5 }} />
                      <Line type="monotone" dataKey="totalEquity" name="Total Equity" stroke="#15803d" strokeWidth={2.5} dot={{ r: 3, fill: '#15803d' }} activeDot={{ r: 5 }} />
                    </LineChart>
                  </ResponsiveContainer>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginTop: 8, padding: '8px 10px', background: '#f8fafc', borderRadius: 8 }}>
                    <div>
                      <div style={{ fontSize: '0.58rem', color: C.muted, fontWeight: 700, textTransform: 'uppercase' }}>Assets (6M Δ)</div>
                      <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#4f46e5' }}>
                        {latestPoint ? fmtKPI(latestPoint.totalAssets, currency) : '—'}
                      </div>
                      <div style={{ fontSize: '0.62rem', fontWeight: 700, color: (trend6MonthData?.summary?.assetsChange ?? 0) >= 0 ? C.green : C.rose }}>
                        {trend6MonthData?.summary?.assetsPct != null ? `${trend6MonthData.summary.assetsPct >= 0 ? '+' : ''}${trend6MonthData.summary.assetsPct.toFixed(1)}%` : '—'}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.58rem', color: C.muted, fontWeight: 700, textTransform: 'uppercase' }}>Liabilities (6M Δ)</div>
                      <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#be123c' }}>
                        {latestPoint ? fmtKPI(latestPoint.totalLiabilities, currency) : '—'}
                      </div>
                      <div style={{ fontSize: '0.62rem', fontWeight: 700, color: (trend6MonthData?.summary?.liabChange ?? 0) <= 0 ? C.green : C.rose }}>
                        {trend6MonthData?.summary?.liabPct != null ? `${trend6MonthData.summary.liabPct >= 0 ? '+' : ''}${trend6MonthData.summary.liabPct.toFixed(1)}%` : '—'}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.58rem', color: C.muted, fontWeight: 700, textTransform: 'uppercase' }}>Equity (6M Δ)</div>
                      <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#15803d' }}>
                        {latestPoint ? fmtKPI(latestPoint.totalEquity, currency) : '—'}
                      </div>
                      <div style={{ fontSize: '0.62rem', fontWeight: 700, color: (trend6MonthData?.summary?.equityChange ?? 0) >= 0 ? C.green : C.rose }}>
                        {trend6MonthData?.summary?.equityPct != null ? `${trend6MonthData.summary.equityPct >= 0 ? '+' : ''}${trend6MonthData.summary.equityPct.toFixed(1)}%` : '—'}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* ── Asset Composition (Non-current vs Current Assets) ── */}
            <DonutCard
              title="Asset Composition"
              subtitle={`Application of Funds — ${currency}`}
              segments={assetSegments}
              total={totAssets}
              totalLabel="Total Assets"
              isLoading={loading.summary}
              menuItems={compositionMenuItems}
            />

            {/* ── Liabilities & Equity Composition (Equity vs Non-current vs Current Liabilities) ── */}
            <DonutCard
              title="Liabilities & Equity Composition"
              subtitle={`Sources of Funds — ${currency}`}
              segments={liabEqSegments}
              total={totEqLiab}
              totalLabel="Total Liab & Eq"
              isLoading={loading.summary}
              menuItems={compositionMenuItems}
            />
          </div>
        );
      })()}

      {/* == BALANCE SHEET STATEMENT (inline 3-column card layout matching sample) == */}
      {(loading.summary || summaryData?.sections?.length > 0) && (
        <div style={{ marginBottom: 20 }}>
          {/* Header Bar */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 12,
            padding: '10px 16px',
            background: '#fff',
            borderRadius: 12,
            border: '1px solid #e2e8f0',
            flexWrap: 'wrap',
            gap: 10,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 800, fontSize: '0.92rem', color: C.navy }}>Balance Sheet Statement</span>
              <span style={{ fontSize: '0.72rem', color: C.slate }}>
                Period: {periodLabel} {hasCompareData ? 'vs ' + comparePeriodFormatted : ''} | Currency: {currency}
              </span>
              {summaryData?.status && (
                <span style={{
                  padding: '2px 8px', borderRadius: 8, fontSize: '0.66rem', fontWeight: 700,
                  background: summaryData.status === 'BALANCED' ? '#dcfce7' : '#ffedd5',
                  color: summaryData.status === 'BALANCED' ? '#15803d' : '#c2410c',
                  border: '1px solid ' + (summaryData.status === 'BALANCED' ? '#bbf7d0' : '#fed7aa'),
                }}>
                  {summaryData.status}
                </span>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {/* Expand All / Collapse All controls */}
              <div style={{ display: 'flex', alignItems: 'center', background: '#f1f5f9', borderRadius: 6, padding: 2 }}>
                <button
                  onClick={expandAllStatement}
                  style={{
                    fontSize: '0.68rem', fontWeight: 600, color: '#334155', background: 'transparent',
                    border: 'none', borderRadius: 4, padding: '3px 8px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4
                  }}
                  title="Expand all sections down to account level"
                >
                  ➕ Expand All
                </button>
                <button
                  onClick={collapseAllStatement}
                  style={{
                    fontSize: '0.68rem', fontWeight: 600, color: '#334155', background: 'transparent',
                    border: 'none', borderRadius: 4, padding: '3px 8px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4
                  }}
                  title="Collapse all sections to high-level subtotals"
                >
                  ➖ Collapse All
                </button>
              </div>

              {/* Client-side Excel & PDF Exports */}
              <button
                onClick={() => exportStatementToExcel(statementData, currency, { period: periodLabel, comparePeriod: comparePeriodFormatted, ...appliedFilters })}
                style={{
                  fontSize: '0.68rem', fontWeight: 700, color: '#15803d', background: '#f0fdf4',
                  border: '1px solid #bbf7d0', borderRadius: 6, padding: '4px 10px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4
                }}
                title="Export detailed hierarchical statement to Excel (.xlsx)"
              >
                📊 Excel
              </button>
              <button
                onClick={() => exportStatementToPDF(statementData, currency, { period: periodLabel, comparePeriod: comparePeriodFormatted, ...appliedFilters })}
                style={{
                  fontSize: '0.68rem', fontWeight: 700, color: '#be123c', background: '#fff1f2',
                  border: '1px solid #fecdd3', borderRadius: 6, padding: '4px 10px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4
                }}
                title="Export detailed hierarchical statement to PDF (.pdf)"
              >
                📄 PDF
              </button>

              <button
                onClick={() => setOpenModal('statement')}
                style={{
                  fontSize: '0.70rem', color: '#2563eb', background: '#eff6ff',
                  border: '1px solid #bfdbfe', borderRadius: 6, padding: '4px 12px',
                  cursor: 'pointer', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4
                }}
              >
                🔎 View All
              </button>
            </div>
          </div>

          <StatementCards
            statementData={statementData}
            currency={currency}
            periodLabel={periodLabel}
            comparePeriodLabel={comparePeriodFormatted}
            hasCompare={Boolean(hasCompareData)}
            onDrilldown={handleDrilldown}
            loading={loading.summary || (Boolean(appliedFilters.comparePeriod) && loading.compareSummary)}
            expanded={statementExpanded}
            onToggle={toggleStatementSection}
          />
        </div>
      )}




        </>
      )}

      <div style={{ fontSize: '0.64rem', color: C.muted, display: 'flex', justifyContent: 'space-between', paddingTop: 8, flexWrap: 'wrap', gap: 4 }}>
        <span>
          All values in {currency} &nbsp;|&nbsp; Period: {periodLabel}
          {appliedFilters.comparePeriod ? ` | Compared with: ${formatPeriod(appliedFilters.comparePeriod)}` : ''}
          {lastFetchedAt ? ` | Last Updated On: ${lastFetchedAt}` : ''}
        </span>
        <span>☁️ Source: Oracle Fusion Cloud</span>
      </div>

      {/* ══ DRILLDOWN MODAL (Rendered last to ensure top z-index) ══ */}
      {drilldownOpen && (
        drilldownLoading ? (
          <ViewAllModal isOpen onClose={() => setDrilldownOpen(false)} title="Loading drilldown…" subtitle="">
            <div style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {[...Array(6)].map((_, i) => <Skeleton key={i} h={28} w={`${55 + (i % 3) * 15}%`} />)}
            </div>
          </ViewAllModal>
        ) : drilldownError ? (
          <ViewAllModal isOpen onClose={() => setDrilldownOpen(false)} title="Drilldown Error" subtitle="">
            <div style={{ padding: 24 }}><ErrorBanner message={drilldownError} onRetry={() => setDrilldownOpen(false)} /></div>
          </ViewAllModal>
        ) : (
          <DrilldownModal
            isOpen
            onClose={() => setDrilldownOpen(false)}
            data={drilldownData}
            currency={currency}
          />
        )
      )}

    </div>
  );
}



