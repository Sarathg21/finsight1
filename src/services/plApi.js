/**
 * P&L Report API Service
 * ─────────────────────────
 * Mirrors salesRevenueApi.js patterns:
 *  - JWT Bearer token from localStorage
 *  - Demo-mode mock fallback (no token → rich mock data)
 *  - In-flight deduplication cache
 *  - Cascading filter support via /api/pl/filters
 *
 * Base URL: VITE_API_BASE_URL env var (defaults to '' for Vite proxy)
 */

// Keep ?? (not ||) — empty string means relative paths (Vite proxy), not fallback to default
import { LEGAL_ENTITIES } from '../data/masterData';
import { getApiBaseUrl } from '../utils/apiBase';
const API_BASE = getApiBaseUrl();

/* ── Auth headers ───────────────────────────────────────────────── */
function getAuthHeaders() {
  const token = localStorage.getItem('finsight_token') || localStorage.getItem('token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

/* ══════════════════════════════════════════════════════════════════
   MOCK DATA  (used in demo mode — no JWT token present)
══════════════════════════════════════════════════════════════════ */

const MOCK_FILTERS = {
  legal_groups: ['FJ Group', 'RKME Group'],

  legal_entities: [
    'Alpha Ducts LLC',
    'Alpine Coils Industry LLC',
    'DC Serve Equipment Trading LLC',
    'FJ Care Airconditioning Trading LLC',
    'FJ Care Technical Services LLC',
  ],

  parent_divisions: [
    'Alpha Ducts',
    'Alpine Coils',
    'Corporate Services',
    'FJ Care',
    'Flowtech UAE, QTR, OMN',
    'RKME',
  ],

  subdivisions: [
    'Air Handling Unit',
    'Alpha Ducts',
    'Corporate Administration',
    'Corporate Finance',
    'FJ Care',
    'Flowtech',
    'RKME',
  ],

  years: [2026],

  periods: [
    'Jan-26',
    'Feb-26',
    'Mar-26',
    'Apr-26',
    'May-26',
    'Jun-26',
    'Jul-26',
    'Aug-26',
    'Sep-26',
  ],

  compare_periods: [],

  currencies: [
    'AED',
    'INR',
    'OMR',
    'QAR',
    'SAR',
    'USD',
  ],
};

const MOCK_SUMMARY = {
  // Revenue
  total_revenue: 14250000,
  // Cost of Sales
  cost_of_sales: 9787500,
  // Gross Profit
  gross_profit: 4462500,
  gross_profit_pct: 31.31,
  // Other Income
  other_income: 325000,
  // Operating Expenses
  operating_expenses: 2480000,
  // EBITDA
  ebitda: 2307500,
  ebitda_pct: 16.19,
  // PBT / Tax / NP
  pbt: 1865000,
  tax_expense: 354350,
  net_profit: 1510650,
  net_profit_pct: 10.60,
  // Compare period values (for variance calculation)
  compare_total_revenue: 13100000,
  compare_gross_profit: 3930000,
  compare_gross_profit_pct: 30.00,
  compare_ebitda: 2031000,
  compare_ebitda_pct: 15.50,
  compare_net_profit: 1376000,
  compare_net_profit_pct: 10.50,
  // Variance %
  revenue_variance_pct: 8.78,
  gross_profit_variance_pct: 13.55,
  ebitda_variance_pct: 13.61,
  net_profit_variance_pct: 9.78,
};

const MOCK_TREND = [
  { period_name: 'Jul-25', total_revenue: 10200000, gross_profit: 3162000, ebitda: 1632000, net_profit: 1071900 },
  { period_name: 'Aug-25', total_revenue: 10850000, gross_profit: 3364500, ebitda: 1736000, net_profit: 1138000 },
  { period_name: 'Sep-25', total_revenue: 11400000, gross_profit: 3534000, ebitda: 1824000, net_profit: 1197000 },
  { period_name: 'Oct-25', total_revenue: 12100000, gross_profit: 3751000, ebitda: 1936000, net_profit: 1271000 },
  { period_name: 'Nov-25', total_revenue: 12800000, gross_profit: 3968000, ebitda: 2048000, net_profit: 1344000 },
  { period_name: 'Dec-25', total_revenue: 13900000, gross_profit: 4309000, ebitda: 2224000, net_profit: 1460000 },
  { period_name: 'Jan-26', total_revenue: 12500000, gross_profit: 3875000, ebitda: 2000000, net_profit: 1313000 },
  { period_name: 'Feb-26', total_revenue: 13100000, gross_profit: 3930000, ebitda: 2031000, net_profit: 1376000 },
  { period_name: 'Mar-26', total_revenue: 13500000, gross_profit: 4185000, ebitda: 2160000, net_profit: 1418000 },
  { period_name: 'Apr-26', total_revenue: 14100000, gross_profit: 4371000, ebitda: 2256000, net_profit: 1494000 },
  { period_name: 'May-26', total_revenue: 13800000, gross_profit: 4278000, ebitda: 2208000, net_profit: 1463000 },
  { period_name: 'Jun-26', total_revenue: 14250000, gross_profit: 4462500, ebitda: 2307500, net_profit: 1510650 },
];

const MOCK_COMPARISON = [
  {
    metric: 'Revenue',
    current: 14250000,
    compare: 13100000,
    prior_year: 11800000,
  },
  {
    metric: 'Gross Profit',
    current: 4462500,
    compare: 3930000,
    prior_year: 3304000,
  },
  {
    metric: 'EBITDA',
    current: 2307500,
    compare: 2031000,
    prior_year: 1770000,
  },
  {
    metric: 'Net Profit',
    current: 1510650,
    compare: 1376000,
    prior_year: 1180000,
  },
];

const MOCK_EXPENSE_BREAKDOWN = {
  total_expenses: 2480000,
  items: [
    { name: 'Personnel Expenses', amount: 868000, pct: 35.00 },
    { name: 'General & Administrative', amount: 496000, pct: 20.00 },
    { name: 'Sales & Distribution', amount: 347200, pct: 14.00 },
    { name: 'Rent, Utilities & Office', amount: 322400, pct: 13.00 },
    { name: 'Depreciation', amount: 247680, pct: 9.99 },
    { name: 'Finance Cost', amount: 198720, pct: 8.01 },
  ],
};

// P&L Statement – each row has: label, current, compare, var_value, var_pct, ytd_current, ytd_prev, ytd_var_pct
// Positive var_value / var_pct = Green; Negative = Red
const MOCK_STATEMENT = {
  income: [
    { label: 'Revenue from Sales of Goods & Services', current: 13800000, compare: 12700000, var_value: 1100000, var_pct: 8.66, ytd_current: 153600000, ytd_prev: 140200000, ytd_var_pct: 9.56 },
    { label: 'Rental Income', current: 300000, compare: 270000, var_value: 30000, var_pct: 11.11, ytd_current: 3200000, ytd_prev: 2900000, ytd_var_pct: 10.34 },
    { label: 'Other Revenue', current: 150000, compare: 130000, var_value: 20000, var_pct: 15.38, ytd_current: 1600000, ytd_prev: 1400000, ytd_var_pct: 14.29 },
    { label: 'Total Revenue', current: 14250000, compare: 13100000, var_value: 1150000, var_pct: 8.78, ytd_current: 158400000, ytd_prev: 144500000, ytd_var_pct: 9.62, isTotal: true },
  ],
  cost_of_sales: [
    { label: 'Cost of Material', current: 6600000, compare: 6100000, var_value: 500000, var_pct: 8.20, ytd_current: 73200000, ytd_prev: 67800000, ytd_var_pct: 7.96 },
    { label: 'Direct Labour', current: 1200000, compare: 1100000, var_value: 100000, var_pct: 9.09, ytd_current: 13200000, ytd_prev: 11900000, ytd_var_pct: 10.92 },
    { label: 'Manufacturing / Direct Overheads', current: 850000, compare: 790000, var_value: 60000, var_pct: 7.59, ytd_current: 9350000, ytd_prev: 8500000, ytd_var_pct: 10.00 },
    { label: 'Manufacturing Overhead Absorption', current: -250000, compare: -225000, var_value: -25000, var_pct: -11.11, ytd_current: -2750000, ytd_prev: -2500000, ytd_var_pct: -10.00 },
    { label: 'Direct Expenses RKME', current: 1387500, compare: 1285000, var_value: 102500, var_pct: 7.98, ytd_current: 15312500, ytd_prev: 13900000, ytd_var_pct: 10.16 },
    { label: 'Cost of Sales', current: 9787500, compare: 9050000, var_value: 737500, var_pct: 8.15, ytd_current: 108312500, ytd_prev: 99600000, ytd_var_pct: 8.75, isTotal: true },
    { label: 'Gross Profit', current: 4462500, compare: 4050000, var_value: 412500, var_pct: 10.19, ytd_current: 50087500, ytd_prev: 44900000, ytd_var_pct: 11.55, isGrossProfit: true },
    { label: 'Gross Profit %', current: 31.31, compare: 30.92, var_value: 0.39, var_pct: null, ytd_current: 31.62, ytd_prev: 31.08, ytd_var_pct: null, isPct: true },
  ],
  expenses: [
    { label: 'Personnel Expenses', current: 868000, compare: 802000, var_value: 66000, var_pct: 8.23, ytd_current: 9568000, ytd_prev: 8700000, ytd_var_pct: 9.98 },
    { label: 'General Administrative Expenses', current: 496000, compare: 458000, var_value: 38000, var_pct: 8.30, ytd_current: 5466000, ytd_prev: 5000000, ytd_var_pct: 9.32 },
    { label: 'Sales & Distribution Expenses', current: 347200, compare: 320000, var_value: 27200, var_pct: 8.50, ytd_current: 3822400, ytd_prev: 3450000, ytd_var_pct: 10.79 },
    { label: 'Rent, Utilities & Office Expenses', current: 322400, compare: 298000, var_value: 24400, var_pct: 8.19, ytd_current: 3554400, ytd_prev: 3200000, ytd_var_pct: 11.08 },
    { label: 'Depreciation', current: 247680, compare: 228000, var_value: 19680, var_pct: 8.63, ytd_current: 2724480, ytd_prev: 2500000, ytd_var_pct: 8.98 },
    { label: 'Finance Cost', current: 198720, compare: 184000, var_value: 14720, var_pct: 7.99, ytd_current: 2187040, ytd_prev: 1975000, ytd_var_pct: 10.74 },
    { label: 'Total Expenses', current: 2480000, compare: 2290000, var_value: 190000, var_pct: 8.30, ytd_current: 27322320, ytd_prev: 24825000, ytd_var_pct: 10.06, isTotal: true },
    { label: 'EBITDA', current: 2307500, compare: 2031000, var_value: 276500, var_pct: 13.61, ytd_current: 26258180, ytd_prev: 23112500, ytd_var_pct: 13.61, isEbitda: true },
    { label: 'EBITDA %', current: 16.19, compare: 15.50, var_value: 0.69, var_pct: null, ytd_current: 16.59, ytd_prev: 15.99, ytd_var_pct: null, isPct: true },
  ],
  bottom: [
    { label: 'Profit Before Tax', current: 1865000, compare: 1720000, var_value: 145000, var_pct: 8.43, ytd_current: 20558000, ytd_prev: 18700000, ytd_var_pct: 9.93 },
    { label: 'Tax Expense', current: 354350, compare: 326800, var_value: 27550, var_pct: 8.43, ytd_current: 3906020, ytd_prev: 3553000, ytd_var_pct: 9.93 },
    { label: 'Net Profit', current: 1510650, compare: 1376000, var_value: 134650, var_pct: 9.78, ytd_current: 16651980, ytd_prev: 15147000, ytd_var_pct: 9.94, isNetProfit: true },
  ],
};

/* ── Mock router ────────────────────────────────────────────────── */
function getMockDataForPath(path, params = {}) {
  if (path.includes('/filters')) return MOCK_FILTERS;

  if (path.includes('/summary')) return MOCK_SUMMARY;

  if (path.includes('/trend')) {
    if (params.period_name) {
      const idx = MOCK_TREND.findIndex(
        m => m.period_name === params.period_name
      );

      if (idx !== -1) {
        // Selected month + previous 5 months
        return MOCK_TREND.slice(
          Math.max(0, idx - 5),
          idx + 1
        );
      }
    }

    // Default: latest 6 months
    return MOCK_TREND.slice(-6);
  }

  if (path.includes('/comparison')) return MOCK_COMPARISON;

  if (path.includes('/expense-breakdown')) return MOCK_EXPENSE_BREAKDOWN;

  if (path.includes('/statement')) return MOCK_STATEMENT;

  return {};
}

/* ══════════════════════════════════════════════════════════════════
   CORE FETCH WRAPPER
   Deduplicates identical concurrent GET requests only.
══════════════════════════════════════════════════════════════════ */

const apiCache = new Map();

/**
 * Central request handler.
 *
 * - Deduplicates identical concurrent requests.
 * - Includes the authentication token in the request key.
 * - Preserves query parameters and comparison periods.
 * - Removes settled requests from the cache.
 * - Allows failed requests to be retried.
 * - Preserves existing mock-data fallback behavior.
 *
 * @param {string} path
 * @param {object} params
 * @returns {Promise<any>}
 */
async function apiCall(path, params = {}) {
  const token = localStorage.getItem('finsight_token') || localStorage.getItem('token');

  // Preserve existing demo-mode behavior.
  if (!token) {
    console.warn(
      `[plApi] Token missing. Returning mock fallback for: ${path}`
    );

    return new Promise((resolve) => {
      setTimeout(() => {
        resolve(getMockDataForPath(path, params));
      }, 300);
    });
  }

  // Build the URL using the existing parameter conventions.
  const urlParams = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (
      value === undefined ||
      value === null ||
      value === '' ||
      value === 'All' ||
      value === 'all'
    ) {
      continue;
    }

    if (Array.isArray(value)) {
      if (
        value.length === 0 ||
        (value.length === 1 &&
          (value[0] === 'All' || value[0] === 'all'))
      ) {
        continue;
      }

      value.forEach((item) => {
        if (
          item !== undefined &&
          item !== null &&
          item !== '' &&
          item !== 'All' &&
          item !== 'all'
        ) {
          urlParams.append(key, String(item));
        }
      });
    } else {
      urlParams.append(key, String(value));
    }
  }

  const queryString = urlParams.toString();

  const url = `${getApiBaseUrl()}${path}${queryString ? `?${queryString}` : ''}`;

  // Different URLs or authentication tokens must remain separate.
  const requestKey = `${token}::${url}`;

  // Reuse an identical request only while it is in flight.
  const existingRequest = apiCache.get(requestKey);

  if (existingRequest) {
    return existingRequest;
  }

  /*
   * Defer execution by one microtask so the promise is inserted into
   * the cache before the request starts.
   */
  const requestPromise = Promise.resolve().then(async () => {
    try {
      let response;

      try {
        response = await fetch(url, {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        });
      } catch (networkErr) {
        const err = {
          status: 0,
          message: `Network error: ${networkErr.message}`,
        };

        console.error(
          '[plApi] Network error on',
          url,
          networkErr
        );

        throw err;
      }

      // Preserve the existing unauthorized fallback.
      if (response.status === 401) {
        console.warn(
          '[plApi] 401 Unauthorized. Clearing token → mock fallback.'
        );

        localStorage.removeItem('finsight_token');

        return getMockDataForPath(path, params);
      }

      // Preserve the existing server-error fallback.
      if (response.status >= 500) {
        console.warn(
          `[plApi] ${response.status} server error on ${url} → mock fallback.`
        );

        return getMockDataForPath(path, params);
      }

      if (!response.ok) {
        const rawBody = await response.text().catch(() => '');

        let body = {};

        try {
          body = JSON.parse(rawBody);
        } catch {
          // Response body is not JSON.
        }

        let message =
          body?.error?.message ||
          body?.message;

        if (!message && body?.detail) {
          message =
            typeof body.detail === 'string'
              ? body.detail
              : Array.isArray(body.detail)
                ? body.detail
                  .map((item) =>
                    typeof item === 'object'
                      ? item.msg || JSON.stringify(item)
                      : String(item)
                  )
                  .join(', ')
                : JSON.stringify(body.detail);
        }

        if (
          !message &&
          body?.error &&
          typeof body.error === 'string'
        ) {
          message = body.error;
        }

        if (!message) {
          message =
            rawBody.slice(0, 120) ||
            response.statusText ||
            'Error occurred';
        }

        console.error(
          `[plApi] ${response.status} on ${url}\nBody:`,
          rawBody.slice(0, 500)
        );

        throw {
          status: response.status,
          message: String(message),
          rawBody: rawBody.slice(0, 300),
        };
      }

      let json = await response.json();

      // Convert formatted numeric strings into numbers.
      json = cleanNumbers(json);

      // Normalize direct arrays while preserving the existing API shape.
      if (Array.isArray(json)) {
        return { data: json };
      }

      return json;
    } finally {
      /*
       * Remove only this request's cache entry.
       * A newer request must never be removed by an older request.
       */
      if (apiCache.get(requestKey) === requestPromise) {
        apiCache.delete(requestKey);
      }
    }
  });

  // Cache the pending promise before another identical call can start.
  apiCache.set(requestKey, requestPromise);

  return requestPromise;
}

/**
 * Deeply converts formatted numeric strings such as:
 * "1,234,567.89" → 1234567.89
 *
 * This supports chart components that require numeric values.
 */
function cleanNumbers(obj) {
  if (Array.isArray(obj)) {
    return obj.map(cleanNumbers);
  }

  if (obj !== null && typeof obj === 'object') {
    const cleaned = {};

    for (const [key, value] of Object.entries(obj)) {
      cleaned[key] = cleanNumbers(value);
    }

    return cleaned;
  }

  if (typeof obj === 'string') {
    // Match integers and decimals, with optional comma separators.
    if (/^-?[\d,]+(\.\d+)?$/.test(obj)) {
      const stripped = obj.replace(/,/g, '');

      if (stripped.length > 0 && stripped !== '-') {
        const parsed = Number(stripped);

        if (!Number.isNaN(parsed)) {
          return parsed;
        }
      }
    }

    return obj;
  }

  return obj;
}
/* ══════════════════════════════════════════════════════════════════
   FILTER PARAMS BUILDER
══════════════════════════════════════════════════════════════════ */

/**
 * Map frontend camelCase filter state → backend snake_case query params.
 * Only includes non-empty / non-"All" values.
 */
function buildPLParams(filters = {}) {
  const active = (val) => {
    if (!val) return undefined;
    const actualVal = Array.isArray(val) ? val[0] : val;
    if (
      actualVal === undefined ||
      actualVal === null ||
      actualVal === '' ||
      actualVal === 'All' ||
      actualVal === 'all'
    ) {
      return undefined;
    }
    return actualVal;
  };

  const activeIds = (arr) => {
    if (!arr || !Array.isArray(arr)) return undefined;
    const ids = arr
      .filter(v => v !== 'All' && v !== 'all' && v !== '' && v != null)
      .map(v => (typeof v === 'number' ? v : parseInt(v, 10)))
      .filter(v => !isNaN(v));
    return ids.length > 0 ? ids : undefined;
  };

  const activeStrings = (arr) => {
    if (!arr || !Array.isArray(arr)) {
      if (arr === 'All' || !arr) return undefined;
      return [arr];
    }
    const strs = arr.filter(v => v !== 'All' && v !== 'all' && v !== '' && v != null);
    return strs.length > 0 ? strs : undefined;
  };

  return {
    legal_group_id: activeIds(filters.legalGroupId),
    legal_entity_id: activeIds(filters.legalEntityId),
    parent_division_id: activeIds(filters.parentDivisionId),
    subdivision_id: activeIds(filters.subdivisionId),

    year: active(filters.year),

    period_name: filters.periodName || undefined,
    compare_period_name: filters.comparePeriodName || undefined,

    currency: active(filters.currency),
  };
}



/* ══════════════════════════════════════════════════════════════════
   EXPORT HELPER
══════════════════════════════════════════════════════════════════ */

/**
 * Trigger a file download for P&L section export.
 *
 * Backend endpoints:
 *   GET /api/pl/trend/export
 *   GET /api/pl/comparison/export
 *   GET /api/pl/expense-breakdown/export
 *   GET /api/pl/statement/export
 *
 * Backend format:
 *   excel | pdf
 *
 * @param {'trend'|'comparison'|'expense'|'statement'} reportName
 * @param {'excel'|'pdf'} format
 * @param {object} filters - current applied filters
 */
export function exportPL(reportName, format, filters = {}) {
  const token = localStorage.getItem('finsight_token');

  const reportPathMap = {
    trend: 'trend',
    comparison: 'comparison',
    expense: 'expense-breakdown',
    statement: 'statement',
  };

  const backendReportName = reportPathMap[reportName];

  if (!backendReportName) {
    return Promise.reject(
      new Error(`Export is not supported for "${reportName}".`)
    );
  }

  // Backend accepts: excel | pdf
  const backendFormat = format === 'xlsx' ? 'excel' : format;

  if (!['excel', 'pdf'].includes(backendFormat)) {
    return Promise.reject(
      new Error(`Unsupported export format: ${format}`)
    );
  }

  const params = {
    ...buildPLParams(filters),
    format: backendFormat,
  };

  const urlParams = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    if (
      value === undefined ||
      value === null ||
      value === '' ||
      value === 'All' ||
      value === 'all'
    ) {
      return;
    }

    if (Array.isArray(value)) {
      value.forEach((item) => {
        if (
          item !== undefined &&
          item !== null &&
          item !== '' &&
          item !== 'All' &&
          item !== 'all'
        ) {
          urlParams.append(key, String(item));
        }
      });
    } else {
      urlParams.append(key, String(value));
    }
  });

  const qs = urlParams.toString();

  const url =
    `${getApiBaseUrl()}/api/pl/${backendReportName}/export` +
    `${qs ? `?${qs}` : ''}`;

  console.log('[plApi] Export request:', {
    reportName,
    backendReportName,
    format: backendFormat,
    url,
  });

  return fetch(url, {
    method: 'GET',
    headers: {
      ...(token
        ? {
          Authorization: `Bearer ${token}`,
        }
        : {}),
      Accept:
        backendFormat === 'pdf'
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    },
  })
    .then(async (response) => {
      console.log('[plApi] Export response:', {
        status: response.status,
        statusText: response.statusText,
        contentType: response.headers.get('content-type'),
        contentDisposition: response.headers.get('content-disposition'),
        contentLength: response.headers.get('content-length'),
      });

      if (!response.ok) {
        let errorMessage =
          `Export failed: ${response.status} ${response.statusText}`;

        const responseContentType =
          response.headers.get('content-type') || '';

        try {
          if (responseContentType.includes('application/json')) {
            const errorData = await response.json();

            if (Array.isArray(errorData?.detail)) {
              errorMessage = errorData.detail
                .map(
                  (item) =>
                    item?.msg ||
                    item?.message ||
                    JSON.stringify(item)
                )
                .join(', ');
            } else if (errorData?.detail) {
              errorMessage =
                typeof errorData.detail === 'string'
                  ? errorData.detail
                  : JSON.stringify(errorData.detail);
            } else {
              errorMessage =
                errorData?.message ||
                errorData?.error ||
                errorMessage;
            }
          } else {
            const text = await response.text();

            if (text) {
              errorMessage = text;
            }
          }
        } catch (error) {
          console.error(
            '[plApi] Could not parse error response:',
            error
          );
        }

        throw new Error(errorMessage);
      }

      // IMPORTANT:
      // Fetch binary response exactly once as Blob.
      const blob = await response.blob();

      console.log('[plApi] Binary response:', {
        type: blob.type,
        size: blob.size,
      });

      if (!blob || blob.size === 0) {
        throw new Error(
          'Backend returned an empty export file.'
        );
      }

      // ------------------------------------------------------------
      // Validate PDF
      // ------------------------------------------------------------
      if (backendFormat === 'pdf') {
        const header = await blob.slice(0, 5).text();

        console.log('[plApi] PDF signature:', header);

        if (header !== '%PDF-') {
          throw new Error(
            'Backend did not return a valid PDF file.'
          );
        }
      }

      // ------------------------------------------------------------
      // Validate XLSX
      // XLSX is a ZIP file and starts with PK
      // ------------------------------------------------------------
      if (backendFormat === 'excel') {
        const header = await blob.slice(0, 2).text();

        console.log('[plApi] XLSX signature:', header);

        if (header !== 'PK') {
          throw new Error(
            'Backend did not return a valid Excel XLSX file.'
          );
        }
      }

      return blob;
    })
    .then((blob) => {
      const contentType =
        backendFormat === 'pdf'
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

      // Force the correct MIME type.
      const fileBlob = new Blob([blob], {
        type: contentType,
      });

      const blobUrl =
        window.URL.createObjectURL(fileBlob);

      const link =
        document.createElement('a');

      link.href = blobUrl;

      const extension =
        backendFormat === 'excel'
          ? 'xlsx'
          : 'pdf';

      const date =
        new Date().toISOString().slice(0, 10);

      const fileName =
        `PL_${backendReportName}_Export_${date}.${extension}`;

      link.download = fileName;

      // Some browsers need the element in DOM.
      document.body.appendChild(link);

      console.log(
        '[plApi] Starting download:',
        fileName
      );

      link.click();

      link.remove();

      // Revoke after browser has started reading the Blob.
      setTimeout(() => {
        window.URL.revokeObjectURL(blobUrl);
      }, 2000);

      return fileBlob;
    });
}

/* ══════════════════════════════════════════════════════════════════
   PUBLIC API FUNCTIONS
══════════════════════════════════════════════════════════════════ */

/**
 * GET /api/pl/filters
 * Cascading filter options. Pass partial filters to narrow downstream dropdowns.
 *
 * @param {object} params  Optional: { legal_group, legal_entity, parent_division }
 * @returns {{ legal_groups, legal_entities, parent_divisions, subdivisions, periods }}
 */
export async function fetchPLFilters(filters = {}) {
  const apiParams = {
    ...buildPLParams(filters),
  };

  const raw = await apiCall('/api/pl/filter-options', apiParams);

  const unwrap = (r) =>
    (
      r &&
      typeof r === 'object' &&
      !Array.isArray(r) &&
      (
        r.legal_entities !== undefined
          ? r
          : (r.data || r.result || r)
      )
    ) || r;

  const res = unwrap(raw) || {};

  const normalizeIdName = (list) => {
    if (!Array.isArray(list)) return [];

    const mapped = list.map((e, i) => {
      if (typeof e === 'object' && e !== null) {
        return {
          id: String(
            e.value !== undefined
              ? e.value
              : (e.id !== undefined ? e.id : String(i))
          ),
          name: String(
            e.label !== undefined
              ? e.label
              : (e.name !== undefined ? e.name : String(e))
          ),
        };
      }

      return {
        id: String(e),
        name: String(e),
      };
    });

    // Remove backend dummy "All" option
    return mapped.filter(
      (item) =>
        item.name.toLowerCase() !== 'all' &&
        item.id !== '-1'
    );
  };

  return {
    legalGroups: normalizeIdName(res.legal_groups),
    legalEntities: normalizeIdName(res.legal_entities),
    parentDivisions: normalizeIdName(res.parent_divisions),
    subdivisions: normalizeIdName(res.subdivisions),

    // Backend-driven filters
    years: Array.isArray(res.years)
      ? res.years
      : [],

    periods: Array.isArray(res.periods)
      ? res.periods
      : [],

    comparePeriods: Array.isArray(res.compare_periods)
      ? res.compare_periods
      : [],

    currencies: Array.isArray(res.currencies) && res.currencies.length > 0
      ? res.currencies
      : ['AED'],
  };
}

/**
 * GET /api/pl/summary
 * KPI card data.
 *
 * @param {object} filters  Applied filter state
 * @returns {{ total_revenue, cost_of_sales, gross_profit, gross_profit_pct,
 *             other_income, operating_expenses, ebitda, ebitda_pct,
 *             pbt, tax_expense, net_profit, net_profit_pct, … compare_* }}
 */
export async function fetchPLSummary(filters) {
  return apiCall('/api/pl/summary', buildPLParams(filters));
}

/**
 * GET /api/pl/trend
 * Line chart data — monthly P&L trend.
 *
 * @param {object} filters
 * @returns {Array<{ period_name, total_revenue, gross_profit, ebitda, net_profit }>}
 */
export async function fetchPLTrend(filters) {
  const data = await apiCall('/api/pl/trend', buildPLParams(filters));
  // Normalize: backend may return array directly or wrapped in .data
  return Array.isArray(data) ? data : (data?.data || []);
}

/**
 * GET /api/pl/comparison
 * Bar chart data — selected vs compare vs prior year.
 *
 * @param {object} filters
 * @returns {Array<{ metric, current, compare, prior_year }>}
 */

export async function fetchPLComparison(filters = {}) {
  try {
    // IMPORTANT:
    // apiCall() expects the query params object directly.
    // Do NOT wrap it inside { params: ... }.
    const res = await apiCall(
      '/api/pl/comparison',
      buildPLParams(filters)
    );

    const rows = Array.isArray(res)
      ? res
      : Array.isArray(res?.data)
        ? res.data
        : [];

    return rows.map((item) => {
      const current =
        item.current ??
        item.current_period ??
        item.current_value ??
        item.currentPeriod ??
        item['Current Period'] ??
        null;

      const compare =
        item.compare ??
        item.compare_period ??
        item.compare_value ??
        item.comparePeriod ??
        item['Compare Period'] ??
        null;

      const prior =
        item.prior_year ??
        item.priorYear ??
        item.prior_year_value ??
        item['Prior Year'] ??
        null;

      return {
        ...item,

        metric: item.metric || item.Metric || '',

        current,

        compare,

        prior_year: prior,

        // IMPORTANT:
        // Use the backend favourability directly.
        // Do NOT calculate this from variance.
        favourability:
          item.favourability ??
          item.Favourability ??
          'neutral',
      };
    });
  } catch (error) {
    console.error('fetchPLComparison failed:', error);
    throw error;
  }
}




/**
 * GET /api/pl/expense-breakdown
 * Donut chart data — expense category breakdown.
 *
 * @param {object} filters
 * @returns {{ total_expenses, items: Array<{ name, amount, pct }> }}
 */
export async function fetchPLExpenseBreakdown(filters) {
  const data = await apiCall('/api/pl/expense-breakdown', buildPLParams(filters));

  // Extract items array whether it's { items: [] }, { data: [] }, or just []
  const rawItems = data?.items || (Array.isArray(data?.data) ? data.data : (Array.isArray(data) ? data : []));

  // Normalize item properties
  const items = rawItems.map(item => {
    const amount = Number(item.amount ?? item.value ?? item.Amount ?? 0);
    return {
      ...item,
      name: item.name || item.category || item.expense_category || item.label || item.Category || item.Name || 'Unknown',
      amount,
      pct: item.pct ?? item.percentage ?? item.Percentage ?? null
    };
  });

  // Calculate total if not provided explicitly
  const total_expenses = data?.total_expenses ?? items.reduce((sum, i) => sum + i.amount, 0);

  // If pct is missing from backend entirely, we calculate it dynamically
  items.forEach(item => {
    if (item.pct == null && total_expenses > 0) {
      item.pct = (item.amount / total_expenses) * 100;
    }
  });

  return { total_expenses, items };
}

/**
 * GET /api/pl/statement
 * Full P&L statement table rows.
 *
 * @param {object} filters
 * @returns {{ income, cost_of_sales, expenses, bottom }}
 *   Each section is an array of row objects:
 *   { label, current, compare, var_value, var_pct, ytd_current, ytd_prev, ytd_var_pct,
 *     isTotal?, isGrossProfit?, isEbitda?, isNetProfit?, isPct? }
 */
/**
 * GET /api/pl/statement
 * Full P&L Detailed Statement table rows.
 *
 * Backend returns a flat array:
 * [
 *   {
 *     section,
 *     particulars,
 *     row_type,
 *     display_order,
 *     is_subtotal,
 *     current_ptd,
 *     compare_ptd,
 *     target_ptd,
 *     variance_pct_current_vs_compare,
 *     variance_pct_current_vs_target,
 *     current_ytd,
 *     target_ytd,
 *     variance_pct_ytd_vs_target
 *   }
 * ]
 *
 * Target-related fields may currently be null.
 * IMPORTANT:
 * Never convert null target values to 0.
 */
export async function fetchPLStatement(filters = {}) {
  const res = await apiCall(
    '/api/pl/statement',
    buildPLParams(filters)
  );

  // ------------------------------------------------------------
  // Existing mock fallback
  // ------------------------------------------------------------
  if (
    res &&
    !Array.isArray(res) &&
    (
      Array.isArray(res.income) ||
      Array.isArray(res.cost_of_sales) ||
      Array.isArray(res.expenses) ||
      Array.isArray(res.bottom)
    )
  ) {
    return res;
  }

  // ------------------------------------------------------------
  // Extract the backend flat array
  //
  // apiCall() wraps a direct backend array as:
  // { data: [...] }
  // ------------------------------------------------------------
  const rawRows =
    Array.isArray(res)
      ? res
      : Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res?.rows)
          ? res.rows
          : Array.isArray(res?.items)
            ? res.items
            : [];

  // ------------------------------------------------------------
  // Normalize backend rows
  // ------------------------------------------------------------
  const rows = rawRows.map((item, index) => {
    const normalized = {
      // Section
      section:
        item.section ??
        item.Section ??
        'OTHER',

      // Display label
      particulars:
        item.particulars ??
        item.Particulars ??
        item.label ??
        item.name ??
        '—',

      // ----------------------------------------------------------
      // PTD
      // ----------------------------------------------------------
      current_ptd:
        item.current_ptd ??
        item.current_period ??
        item.current ??
        null,

      compare_ptd:
        item.compare_ptd ??
        item.compare_period ??
        item.compare ??
        null,

      target_ptd:
        item.target_ptd ??
        item.target_period ??
        item.target ??
        null,

      // ----------------------------------------------------------
      // PTD variance %
      // ----------------------------------------------------------
      variance_pct_current_vs_compare:
        item.variance_pct_current_vs_compare ??
        null,

      variance_pct_current_vs_target:
        item.variance_pct_current_vs_target ??
        null,

      // ----------------------------------------------------------
      // YTD
      // ----------------------------------------------------------
      current_ytd:
        item.current_ytd ??
        item.ytd_current ??
        null,

      target_ytd:
        item.target_ytd ??
        item.ytd_target ??
        null,

      // ----------------------------------------------------------
      // YTD variance %
      //
      // IMPORTANT:
      // Actual backend field = variance_pct_ytd_vs_target
      // ----------------------------------------------------------
      variance_pct_ytd_vs_target:
        item.variance_pct_ytd_vs_target ??
        null,

      // ----------------------------------------------------------
      // CFO hierarchy metadata
      // ----------------------------------------------------------
      row_type:
        item.row_type ??
        item.rowType ??
        'detail',

      display_order:
        Number(
          item.display_order ??
          item.displayOrder ??
          index
        ),

      is_subtotal:
        item.is_subtotal === true ||
        item.is_subtotal === 1 ||
        item.is_subtotal === 'true',

      // ----------------------------------------------------------
      // Preserve ALL original backend fields
      // ----------------------------------------------------------
      ...item,
    };

    // ------------------------------------------------------------
    // Re-apply normalized fields after ...item
    // so component always receives these exact names.
    // ------------------------------------------------------------
    return {
      ...normalized,

      section:
        item.section ??
        item.Section ??
        'OTHER',

      particulars:
        item.particulars ??
        item.Particulars ??
        item.label ??
        item.name ??
        '—',

      current_ptd:
        item.current_ptd ??
        item.current_period ??
        item.current ??
        null,

      compare_ptd:
        item.compare_ptd ??
        item.compare_period ??
        item.compare ??
        null,

      target_ptd:
        item.target_ptd ??
        item.target_period ??
        item.target ??
        null,

      variance_pct_current_vs_compare:
        item.variance_pct_current_vs_compare ??
        null,

      variance_pct_current_vs_target:
        item.variance_pct_current_vs_target ??
        null,

      current_ytd:
        item.current_ytd ??
        item.ytd_current ??
        null,

      target_ytd:
        item.target_ytd ??
        item.ytd_target ??
        null,

      variance_pct_ytd_vs_target:
        item.variance_pct_ytd_vs_target ??
        null,

      row_type:
        item.row_type ??
        item.rowType ??
        'detail',

      display_order:
        Number(
          item.display_order ??
          item.displayOrder ??
          index
        ),

      is_subtotal:
        item.is_subtotal === true ||
        item.is_subtotal === 1 ||
        item.is_subtotal === 'true',
    };
  });

  // ------------------------------------------------------------
  // Backend controls statement order.
  // ------------------------------------------------------------
  rows.sort(
    (a, b) =>
      Number(a.display_order) -
      Number(b.display_order)
  );

  console.log(
    '[fetchPLStatement] normalized rows:',
    rows
  );

  // ------------------------------------------------------------
  // Return flat structure.
  // ------------------------------------------------------------
  return {
    data: rows,
    rows,
  };
}

/* ══════════════════════════════════════════════════════════════════
   COST STRUCTURE ANALYSIS API
   ──────────────────────────────────────────────────────────────────

   Backend endpoints:

   GET /api/pl/cost-classification-monthly
   GET /api/pl/direct-cost-breakdown
   GET /api/pl/direct-cost-detail?category={category}
   GET /api/pl/direct-cost-monthly
   GET /api/pl/direct-cost-detail-monthly?category={category}

   IMPORTANT:
   - Uses the existing apiCall()
   - Uses the existing buildPLParams()
   - Uses existing JWT authentication
   - Does NOT calculate or reclassify financial values
   - Backend values are returned directly
   - Category is passed exactly as returned by backend
   - Existing P&L API functions are untouched
══════════════════════════════════════════════════════════════════ */


/**
 * Normalize an API response that may be:
 *
 * 1. Direct array
 * 2. { data: [] }
 * 3. { rows: [] }
 * 4. { items: [] }
 * 5. Object response
 *
 * No financial calculations are performed here.
 */
function normalizeCostStructureResponse(response) {
  if (Array.isArray(response)) {
    return response;
  }

  if (Array.isArray(response?.data)) {
    return response.data;
  }

  if (Array.isArray(response?.rows)) {
    return response.rows;
  }

  if (Array.isArray(response?.items)) {
    return response.items;
  }

  return response || {};
}


/* ══════════════════════════════════════════════════════════════════
   1. COST CLASSIFICATION MONTHLY
   GET /api/pl/cost-classification-monthly
══════════════════════════════════════════════════════════════════ */

/**
 * Month-on-Month Cost Classification chart data.
 *
 * Backend endpoint:
 * GET /api/pl/cost-classification-monthly
 *
 * @param {object} filters
 * @returns {object|Array}
 */
export async function fetchPLCostClassificationMonthly(filters = {}) {
  const params = buildPLParams(filters);

  const response = await apiCall(
    '/api/pl/cost-classification-monthly',
    params
  );

  return normalizeCostStructureResponse(response);
}


/* ══════════════════════════════════════════════════════════════════
   2. DIRECT COST BREAKDOWN
   GET /api/pl/direct-cost-breakdown
══════════════════════════════════════════════════════════════════ */

/**
 * Current PTD Cost Mix / Direct Cost Breakdown.
 *
 * Backend endpoint:
 * GET /api/pl/direct-cost-breakdown
 *
 * Direct-cost categories are supplied by the backend.
 *
 * Expected categories include:
 * - Cost of Material
 * - Direct Labour
 * - Manufacturing / Direct Overheads
 * - Overhead Absorption
 * - Direct Expenses - RKME
 *
 * No classification or recalculation is performed here.
 *
 * @param {object} filters
 * @returns {object|Array}
 */
export async function fetchPLDirectCostBreakdown(filters = {}) {
  const params = buildPLParams(filters);

  const response = await apiCall(
    '/api/pl/direct-cost-breakdown',
    params
  );

  return normalizeCostStructureResponse(response);
}


/* ══════════════════════════════════════════════════════════════════
   3. DIRECT COST DETAIL
   GET /api/pl/direct-cost-detail?category={category}
══════════════════════════════════════════════════════════════════ */

/**
 * Direct Cost Drill-Down.
 *
 * IMPORTANT:
 * The category MUST be the exact category value returned by
 * the backend.
 *
 * Example:
 * category = "Cost of Material"
 *
 * Backend request:
 * GET /api/pl/direct-cost-detail?category=Cost%20of%20Material
 *
 * @param {object} filters
 * @param {string} category
 * @returns {object|Array}
 */
export async function fetchPLDirectCostDetail(
  filters = {},
  category
) {
  if (
    category === undefined ||
    category === null ||
    category === '' ||
    category === 'All' ||
    category === 'all'
  ) {
    throw new Error(
      'A direct-cost category is required for the detail API.'
    );
  }

  const params = {
    ...buildPLParams(filters),

    // IMPORTANT:
    // Pass the backend category value exactly as received.
    category,
  };

  const response = await apiCall(
    '/api/pl/direct-cost-detail',
    params
  );

  return normalizeCostStructureResponse(response);
}


/* ══════════════════════════════════════════════════════════════════
   4. DIRECT COST MONTHLY
   GET /api/pl/direct-cost-monthly
══════════════════════════════════════════════════════════════════ */

/**
 * Month-on-Month Direct Cost data.
 *
 * Backend endpoint:
 * GET /api/pl/direct-cost-monthly
 *
 * @param {object} filters
 * @returns {object|Array}
 */
export async function fetchPLDirectCostMonthly(filters = {}) {
  const params = buildPLParams(filters);

  const response = await apiCall(
    '/api/pl/direct-cost-monthly',
    params
  );

  return normalizeCostStructureResponse(response);
}


/* ══════════════════════════════════════════════════════════════════
   5. DIRECT COST DETAIL MONTHLY
   GET /api/pl/direct-cost-detail-monthly?category={category}
══════════════════════════════════════════════════════════════════ */

/**
 * Monthly account-level drill-down.
 *
 * IMPORTANT:
 * The category MUST be the exact category returned by
 * the backend.
 *
 * Backend request:
 * GET /api/pl/direct-cost-detail-monthly?category=Cost%20of%20Material
 *
 * @param {object} filters
 * @param {string} category
 * @returns {object|Array}
 */
export async function fetchPLDirectCostDetailMonthly(
  filters = {},
  category
) {
  if (
    category === undefined ||
    category === null ||
    category === '' ||
    category === 'All' ||
    category === 'all'
  ) {
    throw new Error(
      'A direct-cost category is required for the monthly detail API.'
    );
  }

  const params = {
    ...buildPLParams(filters),

    // IMPORTANT:
    // Do not transform this value.
    // Backend category value is passed directly.
    category,
  };

  const response = await apiCall(
    '/api/pl/direct-cost-detail-monthly',
    params
  );

  return normalizeCostStructureResponse(response);
}





/**
 * GET /api/pl/parent-division-monthly
 *
 * Parent Division-wise Month-on-Month P&L data.
 *
 * Supported filters:
 * - parentDivisionId
 * - year
 * - reportingCurrency / currency
 * - legalGroupId
 * - legalEntityId
 * - subdivisionId
 *
 * Reuses existing JWT authentication, query parameter handling,
 * request deduplication and error handling.
 */
export async function fetchPLParentDivisionMonthly(filters = {}) {
  const builtParams = buildPLParams(filters);

  // Endpoint expects reporting_currency, not currency.
  const {
    currency,
    ...hierarchyParams
  } = builtParams;

  const reportingCurrency =
    currency ??
    filters.reportingCurrency ??
    filters.currency;

  const params = {
    ...hierarchyParams,
    ...(reportingCurrency &&
      reportingCurrency !== 'All' &&
      reportingCurrency !== 'all'
      ? { reporting_currency: reportingCurrency }
      : {}),
  };

  const response = await apiCall(
    '/api/pl/parent-division-monthly',
    params
  );

  // Preserve the complete API response:
  // { parent_division_id, year, reporting_currency, months, rows }
  return response;
}
