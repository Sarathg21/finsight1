import { useAuth } from '../context/AuthContext';
import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis,
  AreaChart, Area,
  CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend, LabelList,
} from 'recharts';
import {
  fetchAccessMe,
  fetchRolePermissions,
  fetchFilterOptions,
  fetchDetails,
  fetchLegalEntityDetail,
  fetchParentDivisionDetail,
  fetchParentDivisionMonthly,
  fetchSubdivisionDetail,
  fetchSalesmanDetail,
  fetchSalesmanSummary,
  fetchSummary,
  fetchGrossMargin,
  exportSalesRevenue,
  fetchTrend,
  fetchLegalEntity,
  fetchParentDivision,
  fetchSubdivision,
  fetchBySalesman,
  fetchTopCustomers,
  fetchCustomerSummary,
  fetchCustomerDetail,
  fetchSummaryDetail,
} from '../services/salesRevenueApi';

import { C, CHART_COLORS } from '../utils/theme';
import { analyzeAuthorizedScope } from '../utils/authorizedScope';
import ErrorBoundary from '../components/ErrorBoundary';
import useFullscreen from '../hooks/useFullscreen';
import FullscreenToggleButton from '../components/Common/FullscreenToggleButton';


/* ─── Default filter state ──────────────────────────────────────── */
const _today = new Date();
const _y = _today.getFullYear();
const _m = _today.getMonth(); // 0-indexed
const pad = n => String(n).padStart(2, '0');
const FIRST_DAY = `${_y}-${pad(_m + 1)}-01`;
const LAST_DAY  = `${_y}-${pad(_m + 1)}-${pad(new Date(_y, _m + 1, 0).getDate())}`;

const DEFAULT_FILTERS = {
  // Hierarchy filters - ID-based (dynamically populated from backend master data)
  legalGroupId:       null,
  legalEntityId:      ['All'],
  parentDivisionId:   ['All'],
  subdivisionId:      ['All'],
  analysisCodeId:     'All',
  // People / currency filters
  salesman:           'All',
  customerType:       'All',
  salesCategories:    ['External Sales', 'RP Cross Sales'], // RP Duplicate Sales unchecked by default
  invoiceCurrency:    'All',
  reportingCurrency:  'AED', // will be overridden by default_reporting_currency from API on first load
  fromDate:           FIRST_DAY,
  toDate:             LAST_DAY,
};

const DETAILS_PAGE_SIZE = 10;

/* ─── Loading Skeleton ──────────────────────────────────────────── */
function Skeleton({ h = 20, w = '100%', radius = 6 }) {
  return (
    <div style={{
      height: h, width: w, borderRadius: radius,
      background: 'linear-gradient(90deg,#e2e8f0 25%,#f1f5f9 50%,#e2e8f0 75%)',
      backgroundSize: '200% 100%',
      animation: 'shimmer 1.4s infinite',
    }} />
  );
}

/* ─── CountUp Animation ─────────────────────────────────────────── */
const CountUp = ({ end, duration = 1.2, formatter }) => {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let startTimestamp = null;
    let reqId;
    const step = (timestamp) => {
      if (!startTimestamp) startTimestamp = timestamp;
      const progress = Math.min((timestamp - startTimestamp) / (duration * 1000), 1);
      // easeOutExpo
      const ease = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
      setCount(end * ease);
      if (progress < 1) {
        reqId = window.requestAnimationFrame(step);
      } else {
        setCount(end);
      }
    };
    reqId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(reqId);
  }, [end, duration]);

  return <>{formatter ? formatter(count) : count}</>;
};

/* ─── Export Toast ───────────────────────────────────────────────── */
function ExportToast({ message, type }) {
  if (!message) return null;
  const isError = type === 'error';
  return (
    <div style={{
      position: 'fixed', bottom: 24, right: 24, zIndex: 9999,
      background: isError ? '#fff1f2' : '#f0fdf4',
      border: `1px solid ${isError ? '#fecdd3' : '#bbf7d0'}`,
      color: isError ? '#be123c' : '#15803d',
      borderRadius: 10, padding: '10px 18px',
      fontSize: '0.78rem', fontWeight: 700,
      boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
      display: 'flex', alignItems: 'center', gap: 4,
      animation: 'fadeIn 0.2s ease',
    }}>
      {isError ? '⚠ ' : '✓ '}{message}
    </div>
  );
}

/* ─── Export Buttons ─────────────────────────────────────────────── */
function ExportButtons({ endpoint, filters, size = 'sm' }) {
  const [exporting, setExporting] = useState(null); // 'excel' | 'pdf' | 'error'
  const [toast,     setToast]     = useState(null);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const handleExport = (format) => {
    if (exporting) return;
    setExporting(format);
    // exportSalesRevenue returns a Promise only when token exists; otherwise void
    const result = exportSalesRevenue(endpoint, format, filters);
    const finish = (ok, err) => {
      setExporting(null);
      if (!ok) showToast(err || 'Export failed', 'error');
      else showToast(`${format === 'excel' ? 'Excel' : 'PDF'} export started — check Downloads`, 'success');
    };
    if (result && typeof result.then === 'function') {
      result.then(() => finish(true)).catch(e => finish(false, e?.message));
    } else {

      setTimeout(() => finish(true), 800);
    }
  };

  const btnBase = {
    display: 'flex', alignItems: 'center', gap: 4,
    border: 'none', borderRadius: 7, cursor: 'pointer',
    fontWeight: 700, transition: 'all 0.15s', outline: 'none',
    fontSize: size === 'sm' ? '0.70rem' : '0.74rem',
    padding: size === 'sm' ? '5px 10px' : '6px 13px',
  };

  return (
    <>
      {toast && <ExportToast message={toast.msg} type={toast.type} />}
      <div style={{ display: 'flex', gap: 6 }}>
        <button
          id={`btn-export-excel-${endpoint}`}
          onClick={() => handleExport('excel')}
          disabled={!!exporting}
          title="Export to Excel"
          style={{
            ...btnBase,
            background: exporting === 'excel' ? '#d1fae5' : '#f0fdf4',
            color: '#15803d',
            border: '1px solid #bbf7d0',
            opacity: exporting ? 0.7 : 1,
            cursor: exporting ? 'not-allowed' : 'pointer',
          }}
        >
          {exporting === 'excel' ? '⏳' : '📊'} Excel
        </button>
        <button
          id={`btn-export-pdf-${endpoint}`}
          onClick={() => handleExport('pdf')}
          disabled={!!exporting}
          title="Export to PDF"
          style={{
            ...btnBase,
            background: exporting === 'pdf' ? '#fee2e2' : '#fff1f2',
            color: '#be123c',
            border: '1px solid #fecdd3',
            opacity: exporting ? 0.7 : 1,
            cursor: exporting ? 'not-allowed' : 'pointer',
          }}
        >
          {exporting === 'pdf' ? '⏳' : '📄'} PDF
        </button>
      </div>
    </>
  );
}

/* ─── Chart Menu (3-dot kebab) ───────────────────────────────────── */
function ChartMenu({ onViewAll, endpoint, filters }) {
  const [open, setOpen] = useState(false);
  const [exporting, setExporting] = useState(null);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const handleExport = (format) => {
    setExporting(format);
    try { exportSalesRevenue(endpoint, format, filters); } catch (e) { console.error(e); }
    setTimeout(() => setExporting(null), 2000);
    setOpen(false);
  };

  const menuItems = [
    ...(onViewAll ? [{ label: '🔎 View All', action: () => { onViewAll(); setOpen(false); } }] : []),
    { label: exporting === 'excel' ? '⏳ Exporting…' : '📊 Export Excel', action: () => handleExport('excel') },
    { label: exporting === 'pdf'   ? '⏳ Exporting…' : '📄 Export PDF',   action: () => handleExport('pdf') },
  ];

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        onClick={() => setOpen(v => !v)}
        title="Options"
        style={{
          background: open ? '#f1f5f9' : 'none',
          border: 'none', cursor: 'pointer',
          padding: '4px 6px', borderRadius: 6,
          fontSize: '1.1rem', color: '#94a3b8',
          lineHeight: 1, transition: 'all 0.15s',
          display: 'flex', alignItems: 'center',
          outline: 'none',
        }}
      >
        ⋮
      </button>

      {open && (
        <div style={{
          position: 'absolute', right: 0, top: 'calc(100% + 4px)',
          background: '#fff', borderRadius: 10,
          boxShadow: '0 8px 24px rgba(0,0,0,0.13)',
          border: '1px solid #e2e8f0',
          minWidth: 160, zIndex: 100,
          overflow: 'hidden',
          animation: 'scaleUp 0.14s cubic-bezier(0.34,1.56,0.64,1) forwards',
        }}>
          {menuItems.map((item, i) => (
            <button
              key={i}
              onClick={item.action}
              style={{
                display: 'block', width: '100%',
                textAlign: 'left', padding: '9px 14px',
                background: 'none', border: 'none',
                fontSize: '0.75rem', fontWeight: 600,
                color: '#334155', cursor: 'pointer',
                transition: 'background 0.12s',
                borderTop: i > 0 ? '1px solid #f1f5f9' : 'none',
              }}
              onMouseEnter={e => e.currentTarget.style.background = '#f8fafc'}
              onMouseLeave={e => e.currentTarget.style.background = 'none'}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}


/* ─── Modal Close Button ─────────────────────────────────────────── */
function ModalCloseButton({ onClick }) {
  const [hover, setHover] = useState(false);
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        background: hover ? '#f1f5f9' : 'none',
        border: 'none',
        fontSize: '0.85rem',
        color: C.slate,
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 28,
        height: 28,
        borderRadius: '50%',
        transition: 'all 0.15s',
        outline: 'none',
      }}
      title="Close"
    >
      ✕
    </button>
  );
}

/* ─── Custom Info Tooltip ────────────────────────────────────────── */
function InfoTooltip({ text }) {
  const [show, setShow] = useState(false);
  return (
    <span
      onMouseEnter={() => setShow(true)}
      onMouseLeave={() => setShow(false)}
      style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginLeft: 6, zIndex: show ? 50 : 1 }}
    >
      <span
        style={{
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          width: 14, height: 14, borderRadius: '50%',
          background: '#e0e7ff', color: '#3730a3',
          fontSize: '9px', fontWeight: 800, cursor: 'help',
          transition: 'background 0.15s, color 0.15s'
        }}
      >
        i
      </span>
      <div style={{
        position: 'absolute', bottom: '100%', left: '50%',
        marginBottom: 8, padding: '8px 12px', background: '#1e293b', color: '#fff',
        fontSize: '0.72rem', fontWeight: 500, borderRadius: 8,
        whiteSpace: 'normal', minWidth: 160, maxWidth: 220, textAlign: 'center', lineHeight: 1.4,
        boxShadow: '0 4px 12px rgba(0,0,0,0.15)', pointerEvents: 'none',
        opacity: show ? 1 : 0, visibility: show ? 'visible' : 'hidden',
        transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
        transformOrigin: 'bottom center',
        transform: show ? 'translateX(-50%) scale(1)' : 'translateX(-50%) scale(0.95)'
      }}>
        {text}
        <div style={{
          position: 'absolute', top: '100%', left: '50%', transform: 'translateX(-50%)',
          borderWidth: 5, borderStyle: 'solid', borderColor: '#1e293b transparent transparent transparent'
        }} />
      </div>
    </span>
  );
}

/* ─── AED / AED Millions Toggle (matches Balance Sheet style) ───── */
function UnitToggle({ unit, onToggle, currency = 'AED' }) {
  const isAED = unit === 'aed';
  const isMillions = unit === 'millions';
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <button
        type="button"
        onClick={() => onToggle('aed')}
        style={{
          height: 28, minWidth: 42, padding: '0 10px', borderRadius: 6,
          border: isAED ? '1px solid #5B3FE4' : '1px solid #E2E8F0',
          background: isAED ? '#5B3FE4' : '#FFFFFF',
          color: isAED ? '#FFFFFF' : '#334155',
          fontSize: 10, fontWeight: 600, cursor: 'pointer',
          transition: 'all 0.15s ease', outline: 'none',
        }}
        title={`Display in ${currency}`}
      >{currency}</button>
      <button
        type="button"
        onClick={() => onToggle('millions')}
        style={{
          height: 28, minWidth: 78, padding: '0 10px', borderRadius: 6,
          border: isMillions ? '1px solid #5B3FE4' : '1px solid #E2E8F0',
          background: isMillions ? '#5B3FE4' : '#FFFFFF',
          color: isMillions ? '#FFFFFF' : '#334155',
          fontSize: 10, fontWeight: 600, cursor: 'pointer',
          transition: 'all 0.15s ease', outline: 'none',
        }}
        title={`Display in ${currency} Millions`}
      >{currency} Millions</button>
    </div>
  );
}

/* ─── Detail API Modal ───────────────────────────────────────────── */
/**
 * A View-All modal that fetches from a backend detail API on open,
 * then renders all rows dynamically from the response.
 * Includes Excel & PDF export buttons.
 */
function DetailApiModal({
  isOpen,
  canExport,
  onClose,
  title,
  endpoint,
  fetchFn,
  columnDefs,
  filters,
  searchPlaceholder = 'Search...',
  maxWidth = '96vw',
  periodLabel = null,

  headerGroups = null,

  localFiltersConfig = null,
  dateFiltersConfig = null,
  showUnitToggle = false,
  currencyDecimals = 0,
  tabs = null,
  activeTabId = null,
}) {
  const { isMaximized, toggleFullscreen } = useFullscreen({ isOpen, onClose });
  const [rows, setRows]         = useState([]);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState(null);
  const [searchTerm, setSearch] = useState('');
  const [page, setPage]         = useState(0);
  const [sortConfig, setSortConfig] = useState({ key: null, direction: 'asc' });
  const pageSize = 15;

  const [localFiltersState, setLocalFiltersState] = useState({});
  const [dateFiltersState, setDateFiltersState]   = useState({});
  
  // Pending unapplied state
  const [pendingLocalFilters, setPendingLocalFilters] = useState({});
  const [pendingDateFilters, setPendingDateFilters]   = useState({});

  const [modalUnit, setModalUnit]                 = useState('aed');
  const [modalFilterOptions, setModalFilterOptions] = useState(null);

  useEffect(() => {
    if (!isOpen) {
      setModalFilterOptions(null);
      return;
    }
    const gId = pendingLocalFilters.legalGroupId;
    const eId = pendingLocalFilters.legalEntityId;
    const pId = pendingLocalFilters.parentDivisionId;

    if (gId || eId || pId) {
      fetchFilterOptions({
        legalGroupId: gId,
        legalEntityId: eId,
        parentDivisionId: pId,
      }).then(data => {
        if (data) {
          setModalFilterOptions({
            legalEntities: data.legal_entities || [],
            parentDivs: data.parent_divisions || [],
            subDivs: data.subdivisions || [],
          });
        }
      }).catch(() => {});
    }
  }, [isOpen, pendingLocalFilters.legalGroupId, pendingLocalFilters.legalEntityId, pendingLocalFilters.parentDivisionId]);

  useEffect(() => {
    if (isOpen && localFiltersConfig && filters) {
      const initialState = {};
      localFiltersConfig.forEach(cfg => {
        const val = filters[cfg.key];
        initialState[cfg.key] = Array.isArray(val) ? val : (val && val !== 'All' ? [val] : ['All']);
      });
      setLocalFiltersState(initialState);
      setPendingLocalFilters(initialState);
    }
    if (isOpen && dateFiltersConfig && filters) {
      const initial = {};
      dateFiltersConfig.forEach(cfg => {
        initial[cfg.fromKey] = filters[cfg.fromKey] || '';
        initial[cfg.toKey]   = filters[cfg.toKey]   || '';
      });
      setDateFiltersState(initial);
      setPendingDateFilters(initial);
    }
  }, [isOpen, filters, localFiltersConfig, dateFiltersConfig]);

  const activeFilters = useMemo(() => {
    const combined = { ...filters };
    if (localFiltersConfig) {
      localFiltersConfig.forEach(cfg => {
        if (localFiltersState[cfg.key] !== undefined) {
          combined[cfg.key] = localFiltersState[cfg.key];
        }
      });
    }
    if (dateFiltersConfig) {
      dateFiltersConfig.forEach(cfg => {
        if (dateFiltersState[cfg.fromKey]) combined[cfg.fromKey] = dateFiltersState[cfg.fromKey];
        if (dateFiltersState[cfg.toKey])   combined[cfg.toKey]   = dateFiltersState[cfg.toKey];
      });
    }
    return combined;
  }, [filters, localFiltersConfig, localFiltersState, dateFiltersConfig, dateFiltersState]);

  const effectivePeriodLabel = useMemo(() => {
    const formatModalDate = (iso) => {
      if (!iso) return '';
      const d = new Date(iso + 'T00:00:00');
      if (isNaN(d)) return String(iso);
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      return `${dd}-${mm}-${d.getFullYear()}`;
    };
    const cfg = Array.isArray(dateFiltersConfig) ? dateFiltersConfig[0] : null;
    if (cfg && activeFilters) {
      const from = formatModalDate(activeFilters[cfg.fromKey]);
      const to = formatModalDate(activeFilters[cfg.toKey]);
      if (from && to) return `${from} to ${to}`;
      if (from || to) return from || to;
    }
    return periodLabel;
  }, [dateFiltersConfig, activeFilters, periodLabel]);

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    setError(null);
    setRows([]);

    fetchFn(activeFilters)
      .then(res => {
        setRows(res?.data || []);
        setPage(0);
      })
      .catch(err => setError(err?.message || 'Failed to load data'))
      .finally(() => setLoading(false));
  }, [isOpen, activeFilters, fetchFn]);

  const handleApply = () => {
    if (dateFiltersConfig) {
      for (const cfg of dateFiltersConfig) {
        const from = pendingDateFilters[cfg.fromKey];
        const to = pendingDateFilters[cfg.toKey];
        if (from && to && new Date(from) > new Date(to)) {
          setError("From Date cannot be greater than To Date");
          return;
        }
      }
    }
    setError(null);
    setLocalFiltersState(pendingLocalFilters);
    setDateFiltersState(pendingDateFilters);
    setPage(0);
  };

  const handleReset = () => {
    const defaultLocal = {};
    const defaultDate = {};
    if (localFiltersConfig) {
      localFiltersConfig.forEach(cfg => {
        const val = filters[cfg.key];
        defaultLocal[cfg.key] = Array.isArray(val) ? val : (val && val !== 'All' ? [val] : ['All']);
      });
    }
    if (dateFiltersConfig) {
      dateFiltersConfig.forEach(cfg => {
        defaultDate[cfg.fromKey] = filters[cfg.fromKey] || '';
        defaultDate[cfg.toKey]   = filters[cfg.toKey]   || '';
      });
    }
    
    setPendingLocalFilters(defaultLocal);
    setPendingDateFilters(defaultDate);
    setLocalFiltersState(defaultLocal);
    setDateFiltersState(defaultDate);
    setPage(0);
  };

  if (!isOpen) return null;

  const filtered = rows.filter(r => {
    if (!searchTerm) return true;
    const q = searchTerm.toLowerCase();
    return columnDefs.some(col => String(r[col.key] || '').toLowerCase().includes(q));
  });

  const sorted = [...filtered].sort((a, b) => {
    if (!sortConfig.key) return 0;
    const valA = a[sortConfig.key];
    const valB = b[sortConfig.key];
    const isNum = (v) => v != null && !isNaN(v);
    if (isNum(valA) && isNum(valB)) {
      return sortConfig.direction === 'asc' ? Number(valA) - Number(valB) : Number(valB) - Number(valA);
    }
    const sA = String(valA || '').toLowerCase();
    const sB = String(valB || '').toLowerCase();
    return sortConfig.direction === 'asc' ? sA.localeCompare(sB) : sB.localeCompare(sA);
  });

  const totalPages = Math.ceil(sorted.length / pageSize);
  const paginated = sorted.slice(page * pageSize, (page + 1) * pageSize);

  const handleSort = (key) => {
    if (!key) return;
    setSortConfig(prev => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc'
    }));
  };

  const sumKey = (arr, key) => arr.reduce((acc, row) => acc + (Number(row[key]) || 0), 0);

  const fmtCurrency = (val) => {
    if (val === null || val === undefined) return '—';
    const raw = Number(val);
    if (isNaN(raw)) return '—';
    if (modalUnit === 'millions') {
      const m = raw / 1_000_000;
      return m.toFixed(2) + 'M';
    }
    return raw.toLocaleString('en-US', { minimumFractionDigits: currencyDecimals, maximumFractionDigits: currencyDecimals });
  };

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
      background: 'rgba(15, 23, 42, 0.35)', backdropFilter: 'blur(6px)',
      display: 'flex', alignItems: isMaximized ? 'stretch' : 'center', justifyContent: 'center',
      padding: isMaximized ? 0 : undefined,
      zIndex: 1000, animation: 'fadeIn 0.2s ease',
    }}>
      <style>{`
        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes scaleUp { from { transform: scale(0.95); opacity: 0; } to { transform: scale(1); opacity: 1; } }
      `}</style>
      <div
        className="finsight-view-all-modal"
        style={{
        background: '#fff',
        borderRadius: isMaximized ? 0 : 16,
        width: isMaximized ? '100vw' : '96vw',
        maxWidth: isMaximized ? '100vw' : maxWidth,
        height: isMaximized ? '100vh' : undefined,
        maxHeight: isMaximized ? '100vh' : '94vh',
        display: 'flex', flexDirection: 'column',
        boxShadow: isMaximized ? 'none' : '0 20px 60px rgba(0,0,0,0.18)',
        animation: 'scaleUp 0.18s cubic-bezier(0.34, 1.56, 0.64, 1) forwards',
        overflow: 'hidden',
        border: isMaximized ? 'none' : '1px solid #e2e8f0',
        transition: 'all 0.18s cubic-bezier(0.4, 0, 0.2, 1)',
      }}>
        {/* Header */}
        <div style={{
          padding: '14px 20px', borderBottom: '1px solid #f1f5f9',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          background: 'linear-gradient(90deg,#f8fafc,#fff)',
        }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 800, color: C.navy }}>
              {title}
            </h3>
            {effectivePeriodLabel && (
              <div style={{ fontSize: '0.68rem', color: '#64748b', marginTop: 2, fontWeight: 500 }}>
                Period: {effectivePeriodLabel}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {canExport && <ExportButtons endpoint={endpoint} filters={{ ...activeFilters, unit: typeof modalUnit !== 'undefined' ? modalUnit : 'aed' }} />}
            {showUnitToggle && (
              <UnitToggle
                unit={modalUnit}
                onToggle={setModalUnit}
                currency={filters?.reportingCurrency || 'AED'}
              />
            )}
            <FullscreenToggleButton
              isMaximized={isMaximized}
              onToggle={toggleFullscreen}
              titleMaximize="Maximize to full screen"
              titleMinimize="Restore window size"
            />
            <ModalCloseButton onClick={onClose} />
          </div>
        </div>

        {/* Search & Export Bar */}
        <div style={{
          padding: '8px 20px', borderBottom: '1px solid #f1f5f9',
          display: 'flex', gap: 6, alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          overflow: 'visible',
          position: 'relative',
          zIndex: 100,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', minWidth: 0 }}>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center', flexShrink: 0 }}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#16a34a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ position: 'absolute', left: 8, pointerEvents: 'none' }}>
                <circle cx="11" cy="11" r="8"/>
                <path d="m21 21-4.3-4.3"/>
              </svg>
              <input
                type="text"
                placeholder={searchPlaceholder}
                value={searchTerm}
                onChange={e => { setSearch(e.target.value); setPage(0); }}
                style={{
                  padding: '5px 8px 5px 26px', borderRadius: 7, border: '1px solid #cbd5e1',
                  fontSize: '0.74rem', width: 135, outline: 'none', height: 28, boxSizing: 'border-box'
                }}
              />
            </div>
            {localFiltersConfig && localFiltersConfig.map((cfg, idx) => {
              const selectedValues = pendingLocalFilters[cfg.key] || ['All'];
              const autoWidth = cfg.width || (
                (cfg.label || '').length > 14 ? 132 :
                (cfg.label || '').length > 11 ? 120 :
                114
              );
              const options = (
                cfg.key === 'legalEntityId' ? (modalFilterOptions?.legalEntities || cfg.options) :
                cfg.key === 'parentDivisionId' ? (modalFilterOptions?.parentDivs || cfg.options) :
                cfg.key === 'subdivisionId' ? (modalFilterOptions?.subDivs || cfg.options) :
                cfg.options
              );
              return (
                <div key={idx} style={{ width: autoWidth, minWidth: autoWidth, position: 'relative', flexShrink: 0 }}>
                  <MultiSelect
                    options={options}
                    value={selectedValues}
                    onChange={(vals) => {
                      setPendingLocalFilters(prev => {
                        const next = { ...prev, [cfg.key]: vals };
                        if (cfg.key === 'legalGroupId') {
                          next.legalEntityId = ['All'];
                          next.parentDivisionId = ['All'];
                          next.subdivisionId = ['All'];
                        } else if (cfg.key === 'legalEntityId') {
                          next.parentDivisionId = ['All'];
                          next.subdivisionId = ['All'];
                        } else if (cfg.key === 'parentDivisionId') {
                          next.subdivisionId = ['All'];
                        }
                        return next;
                      });
                    }}
                    placeholder={`All ${cfg.label || ''}`}
                  />
                </div>
              );
            })}
            {dateFiltersConfig && dateFiltersConfig.map((cfg, idx) => (
              <div key={`df-${idx}`} style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, whiteSpace: 'nowrap' }}>Period:</span>
                
                <div style={{ position: 'relative', flexShrink: 0 }}>
                  <input
                    id={`hidden-${cfg.fromKey}`} type="date"
                    value={pendingDateFilters[cfg.fromKey] || ''}
                    onChange={e => setPendingDateFilters(prev => ({ ...prev, [cfg.fromKey]: e.target.value }))}
                    style={{ position: "absolute", width: 1, height: 1, opacity: 0, pointerEvents: "none" }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const el = document.getElementById(`hidden-${cfg.fromKey}`);
                      if (el) { el.showPicker ? el.showPicker() : el.click(); }
                    }}
                    style={{
                        width: 98, minWidth: 98, height: 28, boxSizing: "border-box", border: "1px solid #cbd5e1",
                        borderRadius: 6, padding: "0 22px 0 8px", background: "#f8fafc", color: "#334155",
                        fontSize: '0.74rem', fontWeight: 500, outline: "none", cursor: "pointer", textAlign: "left", position: "relative",
                        whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis"
                    }}
                  >
                    {pendingDateFilters[cfg.fromKey] ? pendingDateFilters[cfg.fromKey].split('-').reverse().join('-') : 'Select'}
                    <span style={{ position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)", fontSize: 13, pointerEvents: "none", display: "inline-flex", alignItems: "center", justifyContent: "center", height: "100%" }}>
                        📅
                    </span>
                  </button>
                </div>

                <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>-</span>

                <div style={{ position: 'relative', flexShrink: 0 }}>
                  <input
                    id={`hidden-${cfg.toKey}`} type="date"
                    value={pendingDateFilters[cfg.toKey] || ''}
                    onChange={e => setPendingDateFilters(prev => ({ ...prev, [cfg.toKey]: e.target.value }))}
                    style={{ position: "absolute", width: 1, height: 1, opacity: 0, pointerEvents: "none" }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const el = document.getElementById(`hidden-${cfg.toKey}`);
                      if (el) { el.showPicker ? el.showPicker() : el.click(); }
                    }}
                    style={{
                        width: 98, minWidth: 98, height: 28, boxSizing: "border-box", border: "1px solid #cbd5e1",
                        borderRadius: 6, padding: "0 22px 0 8px", background: "#f8fafc", color: "#334155",
                        fontSize: '0.74rem', fontWeight: 500, outline: "none", cursor: "pointer", textAlign: "left", position: "relative",
                        whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis"
                    }}
                  >
                    {pendingDateFilters[cfg.toKey] ? pendingDateFilters[cfg.toKey].split('-').reverse().join('-') : 'Select'}
                    <span style={{ position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)", fontSize: 13, pointerEvents: "none", display: "inline-flex", alignItems: "center", justifyContent: "center", height: "100%" }}>
                        📅
                    </span>
                  </button>
                </div>

              </div>
            ))}
            
            {(localFiltersConfig || dateFiltersConfig) && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 2, flexShrink: 0 }}>
                <button onClick={handleApply} style={{
                  background: C.blue, color: '#fff', border: 'none', height: 28, padding: '0 12px',
                  fontWeight: 700, borderRadius: 6, fontSize: '0.74rem', cursor: 'pointer', whiteSpace: 'nowrap'
                }}>Apply</button>
                <button onClick={handleReset} style={{
                  background: '#f1f5f9', border: '1px solid #cbd5e1', color: '#475569', height: 28, padding: '0 10px',
                  fontWeight: 600, borderRadius: 6, fontSize: '0.74rem', cursor: 'pointer', whiteSpace: 'nowrap',
                  display: 'inline-flex', alignItems: 'center', gap: 3
                }}>
                  <span>↺</span> Reset
                </button>
              </div>
            )}
          </div>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0, marginLeft: 'auto' }}>
            {!loading && sorted.length > 0 && (
              <span style={{ fontSize: '0.70rem', color: C.muted, fontWeight: 600, whiteSpace: 'nowrap' }}>
                {sorted.length} {searchTerm ? 'matches' : 'records'}
              </span>
            )}
            {canExport && <ExportButtons endpoint={endpoint} filters={{ ...activeFilters, unit: typeof modalUnit !== 'undefined' ? modalUnit : 'aed' }} />}
          </div>
        </div>

        {/* ── Date validation error banner ── */}
        {error && error.includes('Date') && (
          <div style={{
            margin: '0 0 8px', padding: '8px 16px',
            background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 8,
            color: '#92400e', fontSize: '0.74rem', fontWeight: 600,
            display: 'flex', alignItems: 'center', gap: 6
          }}>
            ⚠ {error}
          </div>
        )}

        {tabs && tabs.length > 0 && (
          <div style={{ padding: '12px 20px 0' }}>
            <div style={{ display: 'flex', background: '#f1f5f9', borderRadius: 8, padding: 4, width: 'fit-content' }}>
              {tabs.map(tab => (
                <button
                  key={tab.id}
                  onClick={tab.onClick}
                  style={{
                    background: activeTabId === tab.id ? '#2563eb' : 'transparent',
                    color: activeTabId === tab.id ? '#fff' : '#64748b',
                    border: 'none',
                    padding: '6px 16px',
                    borderRadius: 6,
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {/* Table */}
        <div className="modal-table-scroll" style={{ flex: 1, overflowY: 'auto', overflowX: 'auto', padding: '0 16px 0' }}>
          <ErrorBoundary name="DetailApiModalTable">
            {loading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingTop: 24 }}>
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} h={18} />
                ))}
              </div>
            ) : error ? (
              <div style={{
                margin: '24px 0', padding: '14px 18px',
                background: '#fff1f2', border: '1px solid #fecdd3',
                borderRadius: 10, color: '#be123c', fontSize: '0.8rem',
              }}>
                ⚠ {error}
              </div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, marginTop: 12 }}>
                <thead>
                  {headerGroups && (
                    <tr>
                      {headerGroups.map((group, i) => (
                        <th key={`hg-${i}`} colSpan={group.colSpan} style={{
                          ...TH, padding: '9px 8px',
                          position: 'sticky', top: 0,
                          background: '#f1f5f9', zIndex: 3,
                          textAlign: 'center',
                          borderBottom: '1px solid #cbd5e1',
                          borderRight: i < headerGroups.length - 1 ? '1px solid #cbd5e1' : 'none',
                          color: C.navy,
                        }}>
                          {group.label}
                        </th>
                      ))}
                    </tr>
                  )}
                  <tr>
                    {columnDefs.map((col, i) => (
                      <th key={i} onClick={() => handleSort(col.key)} style={{
                        ...TH, padding: '9px 10px',
                        position: 'sticky', top: headerGroups ? 35 : 0,
                        background: '#f8fafc', zIndex: 3,
                        textAlign: col.align || 'left',
                        borderBottom: '2px solid #e2e8f0',
                        cursor: 'pointer', userSelect: 'none',
                        borderRight: (headerGroups && col.groupEnd) ? '1px solid #cbd5e1' : 'none',
                        width: col.width,
                        minWidth: col.minWidth,
                        maxWidth: col.maxWidth,
                        whiteSpace: 'nowrap',
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: col.align === 'right' ? 'flex-end' : col.align === 'center' ? 'center' : 'flex-start', gap: 4, whiteSpace: 'nowrap' }}>
                          {col.label}
                          {sortConfig.key === col.key && (
                            <span style={{ fontSize: '0.7rem', color: C.blue }}>{sortConfig.direction === 'asc' ? '▲' : '▼'}</span>
                          )}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {paginated.length > 0 ? (
                    paginated.map((row, idx) => (
                      <tr key={idx} style={{
                        borderBottom: '1px solid #f1f5f9',
                        background: idx % 2 === 0 ? '#fff' : '#f8fafc',
                        transition: 'background 0.1s',
                      }}
                        onMouseEnter={e => e.currentTarget.style.background = '#eff6ff'}
                        onMouseLeave={e => e.currentTarget.style.background = idx % 2 === 0 ? '#fff' : '#f8fafc'}
                      >
                        {columnDefs.map((col, ci) => (
                          <td key={ci}
                            title={(typeof row[col.key] === 'string' && isNaN(Number(row[col.key]))) ? row[col.key] : undefined}
                            style={{
                              ...TD, padding: '8px 10px',
                              textAlign: col.align || 'left',
                              fontWeight: ci === 0 ? 600 : 'normal',
                              color: ci === 0 ? C.navy : '#334155',
                              borderRight: (headerGroups && col.groupEnd) ? '1px solid #e2e8f0' : 'none',
                              width: col.width,
                              minWidth: col.minWidth,
                              maxWidth: col.maxWidth,
                              whiteSpace: col.whiteSpace || 'normal',
                              wordBreak: 'break-word',
                              overflow: col.overflow,
                              textOverflow: col.textOverflow,
                            }}>
                            {(() => {
                              try {
                                const modalFmt = showUnitToggle ? fmtCurrency : undefined;
                                if (col.fmt) {
                                  return col.fmt(row[col.key], row, modalFmt);
                                }
                                if (showUnitToggle && col.isCurrency) {
                                  return fmtCurrency(row[col.key]);
                                }
                                return row[col.key] ?? '—';
                              } catch (e) {
                                return String(row[col.key] ?? '—');
                              }
                            })()}
                          </td>
                        ))}
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={columnDefs.length} style={{
                        textAlign: 'center', padding: '36px 0',
                        color: C.muted, fontSize: '0.8rem',
                      }}>
                        No records found.
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot style={{ position: 'sticky', bottom: 0, zIndex: 10 }}>
                  <tr>
                    {columnDefs.map((col, ci) => {
                      const stickyTdStyle = {
                        ...TD,
                        position: 'sticky',
                        bottom: 0,
                        background: '#f8fafc',
                        zIndex: 10,
                        borderTop: '2px solid #cbd5e1',
                        borderRight: (headerGroups && col.groupEnd) ? '1px solid #cbd5e1' : 'none',
                        boxShadow: '0 -3px 8px rgba(0,0,0,0.08)',
                        padding: '9px 10px',
                        width: col.width,
                        minWidth: col.minWidth,
                        maxWidth: col.maxWidth,
                        whiteSpace: col.whiteSpace || 'nowrap',
                      };
                      if (ci === 0) {
                        return (
                          <td key={ci} style={{ ...stickyTdStyle, fontWeight: 800, color: C.navy }}>
                            Total
                          </td>
                        );
                      }
                      // totalFn: receives all sorted rows, returns formatted string
                      if (col.totalFn) {
                        let totalVal = '—';
                        try {
                          const modalFmt = showUnitToggle ? fmtCurrency : undefined;
                          totalVal = col.totalFn(sorted, modalFmt);
                        } catch (e) {
                          console.warn('[DetailApiModal] totalFn error for', col.key, e);
                        }
                        return (
                          <td key={ci} style={{ ...stickyTdStyle, textAlign: col.align || 'left', fontWeight: 800, color: C.navy }}>
                            {totalVal}
                          </td>
                        );
                      }
                      // noTotal: show dash
                      if (col.noTotal) return <td key={ci} style={{ ...stickyTdStyle, color: C.muted }}>—</td>;
                      // Auto-sum numeric columns
                      const numericVals = sorted
                        .map(row => {
                          const raw = row[col.key];
                          return raw != null && !isNaN(Number(raw)) ? Number(raw) : null;
                        })
                        .filter(v => v !== null);
                      if (numericVals.length > 0 && numericVals.length === sorted.length) {
                        const sum = numericVals.reduce((s, v) => s + v, 0);
                        let displayed = sum.toLocaleString('en-US', { maximumFractionDigits: 0 });
                        if (col.fmt) {
                          try {
                            displayed = col.fmt(sum, {});
                          } catch (e) {
                            // fallback
                          }
                        }
                        return (
                          <td key={ci} style={{ ...stickyTdStyle, textAlign: col.align || 'left', fontWeight: 800, color: C.navy }}>
                            {displayed}
                          </td>
                        );
                      }
                      return <td key={ci} style={{ ...stickyTdStyle, color: C.muted }}>—</td>;
                    })}
                  </tr>
                </tfoot>
              </table>
            )}
          </ErrorBoundary>
        </div>

        {/* Footer with Pagination */}
        <div style={{
          padding: '12px 20px', borderTop: '1px solid #f1f5f9',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          background: '#f8fafc', flexWrap: 'wrap', gap: 4
        }}>
          <div style={{ fontSize: '0.72rem', color: C.slate }}>
            {sorted.length > 0
              ? `Showing ${page * pageSize + 1}–${Math.min((page + 1) * pageSize, sorted.length)} of ${sorted.length} records`
              : 'No records'}
          </div>
          <div style={{ fontSize: '0.68rem', color: C.muted, fontWeight: 500 }}>
            Source: Oracle Fusion Cloud
          </div>
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <button
              onClick={() => setPage(p => Math.max(0, p - 1))}
              disabled={page === 0}
              style={{
                padding: '5px 12px', borderRadius: 7, border: `1px solid ${C.border}`,
                background: page === 0 ? '#f1f5f9' : '#fff',
                color: page === 0 ? C.muted : C.navy,
                fontSize: '0.72rem', fontWeight: 600, cursor: page === 0 ? 'not-allowed' : 'pointer',
              }}
            >← Prev</button>
            <span style={{ fontSize: '0.72rem', fontWeight: 600, color: C.navy, minWidth: 40, textAlign: 'center' }}>
              {sorted.length > 0 ? page + 1 : 0} / {totalPages}
            </span>
            <button
              onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
              disabled={page >= totalPages - 1}
              style={{
                padding: '5px 12px', borderRadius: 7, border: `1px solid ${C.border}`,
                background: page >= totalPages - 1 ? '#f1f5f9' : '#fff',
                color: page >= totalPages - 1 ? C.muted : C.navy,
                fontSize: '0.72rem', fontWeight: 600, cursor: page >= totalPages - 1 ? 'not-allowed' : 'pointer',
              }}
            >Next →</button>
            <div style={{ width: 1, height: 20, background: C.border, margin: '0 4px' }} />
            <button onClick={onClose} style={{
              padding: '6px 18px', background: '#e2e8f0', color: C.slate,
              border: 'none', borderRadius: 8, fontSize: '0.74rem',
              fontWeight: 700, cursor: 'pointer',
            }}>Close</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Error Banner ──────────────────────────────────────────────── */
function ErrorBanner({ message, onRetry }) {
  return (
    <div style={{
      background: '#fff1f2', border: '1px solid #fecdd3',
      borderRadius: 10, padding: '10px 16px',
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      gap: 4, fontSize: '0.78rem', color: '#be123c',
    }}>
      <span>⚠ {message}</span>
      {onRetry && (
        <button onClick={onRetry} style={{
          background: '#be123c', color: '#fff', border: 'none',
          borderRadius: 6, padding: '4px 12px', fontSize: '0.72rem',
          fontWeight: 700, cursor: 'pointer',
        }}>Retry</button>
      )}
    </div>
  );
}

/* ─── CFO Pending Placeholder Card ─────────────────────────────── */
function PendingCard({ title, icon, minHeight = 180 }) {
  return (
    <div style={{
      background: '#fff', borderRadius: 14,
      border: `1px dashed ${C.border}`,
      padding: '16px 18px', minHeight,
      display: 'flex', flexDirection: 'column',
      boxShadow: '0 2px 6px rgba(0,0,0,0.03)',
      position: 'relative', overflow: 'hidden',
    }}>
      <div style={{
        position: 'absolute', inset: 0,
        background: 'rgba(248,250,252,0.88)',
        backdropFilter: 'blur(2px)',
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        gap: 4, zIndex: 2,
      }}>
        <div style={{
          width: 44, height: 44, borderRadius: '50%',
          background: 'linear-gradient(135deg,#fef3c7,#fde68a)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: '1.4rem',
        }}>{icon}</div>
        <div style={{ fontWeight: 800, fontSize: '0.82rem', color: C.navy }}>{title}</div>
        <div style={{
          display: 'inline-flex', alignItems: 'center', gap: 6,
          background: '#fffbeb', border: '1px solid #fde68a',
          borderRadius: 100, padding: '4px 12px',
          fontSize: '0.68rem', fontWeight: 700, color: '#b45309',
        }}>
          ⏳ Data source pending from CFO
        </div>
      </div>
      <div style={{ opacity: 0.25 }}>
        <div style={{ fontWeight: 700, fontSize: '0.82rem', color: C.navy, marginBottom: 12 }}>{title}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {[80, 60, 90, 50, 70].map((w, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <div style={{ width: 12, height: 12, borderRadius: 2, background: CHART_COLORS[i] }} />
              <div style={{ height: 8, width: `${w}%`, borderRadius: 4, background: '#cbd5e1' }} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ─── KPI Pending Card (small) ──────────────────────────────────── */
function KPIPendingCard({ label, icon, iconBg }) {
  return (
    <div style={{
      background: '#fff', borderRadius: 14,
      border: `1px dashed #e2e8f0`, padding: '16px 16px 10px',
      boxShadow: '0 2px 6px rgba(0,0,0,0.03)',
      display: 'flex', flexDirection: 'column', gap: 6,
      position: 'relative', overflow: 'hidden',
    }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <div>
          <div style={{
            fontSize: '0.66rem', color: '#1e3a8a', fontWeight: 700,
            letterSpacing: '-0.02em', marginBottom: 6,
          }}>{label}</div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5,
            background: '#fffbeb', border: '1px solid #fde68a',
            borderRadius: 100, padding: '3px 10px',
            fontSize: '0.62rem', fontWeight: 700, color: '#b45309',
          }}>
            ⏳ Pending CFO
          </div>
        </div>
        <div style={{
          width: 36, height: 36, borderRadius: 10,
          background: iconBg || 'linear-gradient(135deg,#fef3c7,#fde68a)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: '1.1rem', flexShrink: 0, marginLeft: 8,
          opacity: 0.6,
        }}>{icon}</div>
      </div>
    </div>
  );
}

/* ─── Mini Sparkline ────────────────────────────────────────────── */
function Sparkline({ data, color, height = 40 }) {
  if (!data || data.length < 2) return null;
  const max = Math.max(...data);
  const min = Math.min(...data);
  const w = 100, h = height;
  const xs = data.map((_, i) => (i / (data.length - 1)) * w);
  const ys = data.map(v => h - ((v - min) / (max - min || 1)) * h * 0.85 - h * 0.07);
  const points = xs.map((x, i) => `${x},${ys[i]}`).join(' ');
  const areaPoints = `0,${h} ${points} ${w},${h}`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height, display: 'block', overflow: 'visible' }}>
      <defs>
        <linearGradient id={`sg-${color.replace('#', '')}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.25" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={areaPoints} fill={`url(#sg-${color.replace('#', '')})`} />
      <polyline points={points} fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={xs[xs.length - 1]} cy={ys[ys.length - 1]} r="3" fill={color} />
    </svg>
  );
}

function KPICard({ label, numericValue, textValue, changePct, changeLabel, up, icon, iconBg, sparkData, sparkColor, loading, error, cardBg, accentColor, currency, target, variancePct, variance, hideTargetUI, title, tooltip, tooltipAlign }) {
  const [displayVal, setDisplayVal] = useState(0);
  const [hover, setHover]           = useState(false);

  useEffect(() => {
    if (numericValue === null || numericValue === undefined) return;
    setDisplayVal(0);
    const targetVal = numericValue;
    const duration = 900;
    const step = targetVal / (duration / 16);
    let cur = 0;
    const timer = setInterval(() => {
      cur += step;
      if (cur >= targetVal) { setDisplayVal(targetVal); clearInterval(timer); }
      else setDisplayVal(cur);
    }, 16);
    return () => clearInterval(timer);
  }, [numericValue]);

  const formattedNum = numericValue !== null && numericValue !== undefined
    ? `${currency || ''} ${fmtAxisNum(displayVal)}`
    : textValue || '—';

  const accent = accentColor || '#2563eb';
  const tooltipText = tooltip || title;

  return (
    <div
      id={`kpi-${label.replace(/\s+/g, '-').toLowerCase()}`}
      title={tooltipText || undefined}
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
      {/* Floating Hover Tooltip (e.g. Division info on Top Salesperson) */}
      {hover && tooltipText && (
        <div style={{
          position: 'absolute',
          bottom: 'calc(100% + 8px)',
          ...(tooltipAlign === 'right' ? {
            right: 0,
            left: 'auto',
            transform: 'none',
          } : tooltipAlign === 'left' ? {
            left: 0,
            right: 'auto',
            transform: 'none',
          } : {
            left: '50%',
            transform: 'translateX(-50%)',
          }),
          background: '#0f172a',
          color: '#ffffff',
          padding: '7px 12px',
          borderRadius: 8,
          fontSize: '0.72rem',
          fontWeight: 600,
          whiteSpace: 'normal',
          maxWidth: '300px',
          wordBreak: 'break-word',
          boxShadow: '0 8px 24px rgba(0,0,0,0.25)',
          pointerEvents: 'none',
          zIndex: 9999,
          lineHeight: 1.4,
        }}>
          {typeof tooltipText === 'string' && tooltipText.includes(' | ') ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {tooltipText.split(' | ').map((part, idx) => {
                const [k, ...v] = part.split(': ');
                return (
                  <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <span style={{ color: '#94a3b8', fontWeight: 500 }}>{k}:</span>
                    <span style={{ color: '#f8fafc', fontWeight: 700 }}>{v.join(': ')}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            tooltipText
          )}
          <div style={{
            position: 'absolute',
            top: '100%',
            ...(tooltipAlign === 'right' ? {
              right: 28,
              left: 'auto',
              transform: 'none',
            } : tooltipAlign === 'left' ? {
              left: 28,
              right: 'auto',
              transform: 'none',
            } : {
              left: '50%',
              transform: 'translateX(-50%)',
            }),
            borderWidth: '5px 5px 0',
            borderStyle: 'solid',
            borderColor: '#0f172a transparent transparent',
            width: 0,
            height: 0,
          }} />
        </div>
      )}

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
          <span style={{ fontSize: '0.82rem', color: C.muted, fontWeight: 600 }}>—</span>
        ) : (
          <div style={{
            fontSize: '1.02rem',
            fontWeight: 800, color: '#0f172a', lineHeight: 1.1,
            letterSpacing: '-0.02em',
            display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', wordBreak: 'break-word'
          }}>
            {formattedNum}
          </div>
        )}

        {/* Existing Change Info */}
        {(changePct !== undefined || changeLabel) && !loading && !error && (!target) && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap',
            fontSize: '0.62rem', fontWeight: 600, color: '#64748b',
            lineHeight: 1.1
          }}>
            {(changePct !== undefined && changePct !== null) && <VarBadge val={changePct} />}
            {changeLabel && <span>{changeLabel}</span>}
          </div>
        )}

        {/* Target & Achievement Row — CFO Standard Single-Line Layout */}
        {!loading && !error && target != null && !hideTargetUI && (
          <div
            title={`Target: ${currency ? currency + ' ' : ''}${fmtAxisNum(target)} | Variance: ${variancePct != null ? (variancePct >= 0 ? '+' : '') + Number(variancePct).toFixed(1) + '%' : '—'}`}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'flex-start', gap: 4,
              fontSize: '0.58rem', fontWeight: 600, color: '#475569',
              marginTop: 4, padding: '2px 5px', background: 'rgba(0,0,0,0.035)', borderRadius: 6,
              width: 'fit-content', maxWidth: '100%', boxSizing: 'border-box', whiteSpace: 'nowrap', overflow: 'visible'
            }}
          >
            <span style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
              Target: <span style={{ color: '#0f172a', fontWeight: 700 }}>{currency ? `${currency} ` : ''}{fmtAxisNum(target)}</span>
            </span>
            <span style={{
              color: variancePct >= 0 ? '#10b981' : '#ef4444',
              display: 'inline-flex', alignItems: 'center', gap: 1,
              fontWeight: 700, flexShrink: 0, fontSize: '0.58rem'
            }}>
              {variancePct >= 0 ? '▲' : '▼'}{variancePct != null ? `${Math.abs(Number(variancePct)).toFixed(1)}%` : '—'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Chart Card ────────────────────────────────────────────────── */
function ChartCard({ title, children, minHeight, loading, error, onRetry, action }) {
  return (
    <div style={{
      background: '#fff', borderRadius: 14,
      border: `1px solid ${C.border}`, padding: '16px 18px',
      boxShadow: '0 2px 6px rgba(0,0,0,0.04)',
      display: 'flex', flexDirection: 'column', minHeight: minHeight || 'auto',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <span style={{ fontWeight: 700, fontSize: '0.82rem', color: C.navy }}>{title}</span>
        {action}
      </div>
      {error
        ? <ErrorBanner message={error} onRetry={onRetry} />
        : loading
          ? <div style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingTop: 8 }}>
              <Skeleton h={14} w="60%" />
              <Skeleton h={130} />
            </div>
          : <div style={{ flex: 1 }}>{children}</div>
      }
    </div>
  );
}

/* ─── Custom Tooltip ────────────────────────────────────────────── */
const CustomTooltip = ({ active, payload, label, currency }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{
      background: 'rgba(255, 255, 255, 0.85)', border: `1px solid rgba(226, 232, 240, 0.8)`,
      backdropFilter: 'blur(6px)',
      borderRadius: 6, padding: '5px 8px',
      fontSize: '0.68rem',
      minWidth: 110,
    }}>
      <div style={{ fontWeight: 700, color: C.navy, marginBottom: 4, borderBottom: `1px solid ${C.border}`, paddingBottom: 4 }}>
        {label}
      </div>
      {payload.map((p, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4, marginBottom: 3 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, background: p.color, display: 'inline-block' }} />
            <span style={{ color: C.slate }}>{p.name}</span>
          </div>
          <span style={{ fontWeight: 800, color: C.navy }}>
            {currency ? `${currency} ` : ''}{Number(p.value).toLocaleString('en-US', { maximumFractionDigits: 0 })}
          </span>
        </div>
      ))}
    </div>
  );
};

/* ─── Variance Badge ────────────────────────────────────────────── */
function VarBadge({ val }) {
  if (val === null || val === undefined) return <span style={{ color: C.muted }}>—</span>;
  const up = val >= 0;
  return (
    <span style={{
      color: up ? C.green : C.rose,
      fontWeight: 700, fontSize: '0.76rem',
      display: 'inline-flex', alignItems: 'center', gap: 2,
    }}>
      {up ? '▲' : '▼'} {Math.abs(val).toFixed(2)}%
    </span>
  );
}

/* ─── Legend Dot ────────────────────────────────────────────────── */
function LegendDot({ color, label, dashed }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
      <span style={{
        width: 18, height: 2.5,
        background: dashed ? 'transparent' : color,
        borderTop: dashed ? `2.5px dashed ${color}` : 'none',
        display: 'inline-block', borderRadius: 1,
      }} />
      <span style={{ fontSize: '0.62rem', color: C.slate, fontWeight: 500 }}>{label}</span>
    </div>
  );
}

/* ─── Custom X-Axis Tick ─────────────────────────────────────────── */
function CustomXAxisTick({ x, y, payload }) {
  const text = payload?.value || '';
  // Truncate if extremely long
  const display = text.length > 25 ? text.substring(0, 22) + '...' : text;
  return (
    <g transform={`translate(${x},${y})`}>
      <text
        x={0}
        y={0}
        dy={10}
        textAnchor="end"
        fill={C.slate}
        fontSize={9}
        transform="rotate(-35)"
      >
        {display}
      </text>
    </g>
  );
}

function SubDivXAxisTick({ x, y, payload }) {
  const text = (payload?.value || '').replace(/\n/g, ' ');
  const display = text.length > 20 ? text.substring(0, 18) + '…' : text;
  return (
    <g transform={`translate(${x},${y})`}>
      <text
        x={0}
        y={0}
        dy={4}
        textAnchor="end"
        fill="#475569"
        fontSize={10}
        fontWeight={600}
        transform="rotate(-45)"
      >
        {display}
      </text>
    </g>
  );
}

/* ─── Shared Filter Select Style ────────────────────────────────── */
const selStyle = {
  appearance: 'none', padding: '6px 28px 6px 10px',
  fontSize: '0.78rem', fontWeight: 500, color: '#334155',
  background: '#fff', border: `1px solid ${C.border}`,
  borderRadius: 7, cursor: 'pointer', outline: 'none', width: '100%',
  backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%2394a3b8' d='M6 8L1 3h10z'/%3E%3C/svg%3E")`,
  backgroundRepeat: 'no-repeat', backgroundPosition: 'right 8px center',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  maxWidth: 180,
};

const truncateLabel = (str, maxLen = 40) => {
  if (!str) return '';
  return str.length > maxLen ? str.substring(0, maxLen) + '...' : str;
};

function FilterField({ label, children }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 85, flex: '0 0 auto' }}>
      <span style={{
        fontSize: '0.66rem', color: '#1e3a8a', fontWeight: 700,
        letterSpacing: '-0.02em', whiteSpace: 'nowrap',
      }}>{label}</span>
      {children}
    </div>
  );
}


function headerBtn(bg, color, border) {
  return {
    padding: '7px 14px', background: bg, color,
    border: border ? `1px solid ${border}` : 'none',
    borderRadius: 8, fontWeight: 600,
    fontSize: '0.78rem', cursor: 'pointer',
    display: 'flex', alignItems: 'center', gap: 5,
    transition: 'all 0.18s',
  };
}

/* ─── Table Styles ──────────────────────────────────────────────── */
const TH = {
  padding: '10px 16px', fontSize: '0.74rem', fontWeight: 700, color: '#1e3a8a',
  background: '#f8fafc',
  borderBottom: `2px solid #e2e8f0`, whiteSpace: 'nowrap',
};
const TD = { padding: '8px 16px', fontSize: '0.74rem', color: '#334155' };
const TH_LG = {
  padding: '10px 16px', fontSize: '0.74rem', fontWeight: 700, color: '#1e3a8a',
  background: '#f8fafc',
  borderBottom: `2px solid #e2e8f0`, whiteSpace: 'nowrap',
};
const TD_LG = { padding: '8px 16px', fontSize: '0.74rem', color: '#334155' };

/* ─── Axis Number Formatter ─────────────────────────────────────── */
const fmtAxisNum = (v) => {
  if (v === 0) return '0';
  if (Math.abs(v) >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1)}B`;
  if (Math.abs(v) >= 1_000_000)     return `${(v / 1_000_000).toFixed(1)}M`;
  if (Math.abs(v) >= 1_000)         return `${(v / 1_000).toFixed(0)}K`;
  return String(v);
};

/* ─── Uniform Axis Number Formatter ─────────────────────────────── */
const fmtUniform = (v, maxVal) => {
  if (v === 0) return '0';
  const absMax = Math.abs(maxVal || v);
  if (absMax >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1)}B`;
  if (absMax >= 1_000_000)     return `${(v / 1_000_000).toFixed(1)}M`;
  if (absMax >= 1_000)         return `${(v / 1_000).toFixed(0)}K`;
  return String(v);
};

/* ─── Entity Color Mapping ──────────────────────────────────────── */
const DONUT_PALETTE = ['#6366f1', '#10b981', '#f59e0b', '#0ea5e9', '#f43f5e', '#14b8a6', '#8b5cf6', '#f97316', '#06b6d4', '#84cc16', '#ec4899', '#a16207'];
const ENTITY_COLORS = {
  'Multiplast Dubai LLC':                    '#6366f1',
  'DC Serve Equipment Trading LLC':          '#10b981',
  'Tawreed Co LLC':                          '#3b82f6',
  'FJ Trading & Engineering Co WLL':         '#f59e0b',
  'Future Journey Energy Solutions LLC':     '#8b5cf6',
  'Alpha Ducts LLC':                         '#0ea5e9',
  'FJ Care Air Condition Trading LLC':       '#14b8a6',
  'Others':                                  '#94a3b8',
};
const _entityColorCache = new Map();
let _entityColorIdx = 0;
const getEntityColor = (name) => {
  if (!name) return DONUT_PALETTE[0];
  if (ENTITY_COLORS[name]) return ENTITY_COLORS[name];
  if (_entityColorCache.has(name)) return _entityColorCache.get(name);
  const usedColors = new Set(Object.values(ENTITY_COLORS));
  const available = DONUT_PALETTE.filter(c => !usedColors.has(c));
  const color = available[_entityColorIdx % available.length];
  _entityColorIdx++;
  _entityColorCache.set(name, color);
  return color;
};
/* ─── Multi-Select Dropdown ────────────────────────────────────── */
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
    ? normOptions.filter(o => String(o.id) !== 'All' && String(o.name || '').toLowerCase().includes(q))
    : normOptions;

  const isAll = !value || (value.length === 1 && String(value[0]) === 'All');
  const allRealIds = normOptions.filter(o => String(o.id) !== 'All').map(o => String(o.id));

  const toggle = (optId) => {
    if (String(optId) === 'All') { onChange(['All']); return; }
    const cur = isAll ? allRealIds : (value || []).map(String).filter(v => v !== 'All');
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


  const selectedVals = normOptions.filter(o => value && value.some(v => String(v) === String(o.id)));
  const label = isAll ? placeholder : selectedVals.length === 1 ? String(selectedVals[0].name || '') : (selectedVals.length + ' selected');

  return (
    <div ref={ref} style={{ position: 'relative', ...style }}>
      {/* Trigger button — unchanged */}
      <div onClick={() => setOpen(o => !o)} style={{
        ...selStyle,
        padding: '4px 6px',
        height: 28,
        boxSizing: 'border-box',
        fontSize: '0.73rem',
        backgroundImage: 'none',
        appearance: 'none',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
        userSelect: 'none'
      }}>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, minWidth: 0, paddingRight: 2 }}>{label}</span>
        <span style={{ fontSize: '0.62rem', color: '#94a3b8', flexShrink: 0 }}>{open ? '\u25B2' : '\u25BC'}</span>
      </div>

      {open && (
        <div style={{ position: 'absolute', top: '100%', left: 0, minWidth: '220px', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, boxShadow: '0 8px 24px rgba(0,0,0,0.18)', zIndex: 9999, marginTop: 4, display: 'flex', flexDirection: 'column' }}>

          {/* ── Search input (only addition) ── */}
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
          {!q && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 12px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc' }}>
              <span
                onClick={() => onChange(['All'])}
                style={{ fontSize: '0.75rem', fontWeight: 600, color: '#2563eb', cursor: 'pointer' }}
              >Select All</span>
              <span
                onClick={() => onChange([])}
                style={{ fontSize: '0.75rem', fontWeight: 600, color: '#ef4444', cursor: 'pointer' }}
              >Clear</span>
            </div>
          )}

          {/* ── Scrollable options list ── */}
          <div style={{ maxHeight: 200, overflowY: 'auto' }}>


            {/* Filtered option rows */}
            {visibleOptions.map(opt => {
              if (opt.id === 'All') return null;
              const selected = isAll || (value && value.some(v => String(v) === String(opt.id)));
              return (
                <div key={opt.id} onClick={() => toggle(opt.id)} style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '7px 12px', cursor: 'pointer', fontSize: '0.78rem', background: selected ? '#eff6ff' : '#fff', color: selected ? '#2563eb' : '#334155', fontWeight: selected ? 600 : 400, borderBottom: '1px solid #f8fafc', whiteSpace: 'normal', lineHeight: 1.25 }} onMouseEnter={e => { if (!selected) e.currentTarget.style.background = '#f8fafc'; }} onMouseLeave={e => { if (!selected) e.currentTarget.style.background = '#fff'; }}>
                  <span style={{ width: 14, height: 14, border: '1.5px solid ' + (selected ? '#2563eb' : '#cbd5e1'), borderRadius: 3, background: selected ? '#2563eb' : '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    {selected && <span style={{ color: '#fff', fontSize: '0.6rem', lineHeight: 1 }}>✓</span>}
                  </span>
                  {opt.name}
                </div>
              );
            })}

            {/* Empty state when search yields no results */}
            {q && visibleOptions.length === 0 && (
              <div style={{ padding: '10px 12px', fontSize: '0.75rem', color: '#94a3b8', textAlign: 'center' }}>
                No results for &ldquo;{searchQuery}&rdquo;
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Searchable Single-Select for Salesperson ────────────────────── */
function SearchableSalesmanSelect({ options = [], value, onChange, disabled, style }) {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const ref = useRef(null);
  const searchRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
        setSearchQuery('');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (open && searchRef.current) {
      setTimeout(() => searchRef.current && searchRef.current.focus(), 0);
    }
    if (!open) setSearchQuery('');
  }, [open]);

  const normOptions = useMemo(() => {
    return (options || []).map(o => {
      const rawLabel = typeof o === 'string' ? o : (o?.label ?? o?.salesman_name ?? o?.sales_person ?? String(o?.value || o));
      const val = typeof o === 'string' ? o : (o?.employee_id ?? o?.value ?? rawLabel);
      const isAll = val === 'All' || String(rawLabel).toLowerCase().includes('all sales');
      return {
        id: isAll ? 'All' : String(val),
        name: isAll ? 'All' : rawLabel,
      };
    });
  }, [options]);

  const q = searchQuery.trim().toLowerCase();
  const visibleOptions = q
    ? normOptions.filter(o => o.id === 'All' || String(o.name || '').toLowerCase().includes(q))
    : normOptions;

  const selectedOpt = normOptions.find(o => String(o.id) === String(value));
  const displayLabel = (value === 'All' || !value || !selectedOpt) ? 'All' : selectedOpt.name;

  return (
    <div ref={ref} style={{ position: 'relative', ...style }}>
      <button
        type="button"
        id="filter-salesman"
        onClick={() => !disabled && setOpen(prev => !prev)}
        disabled={disabled}
        title={displayLabel}
        style={{
          ...selStyle,
          width: '100%',
          minWidth: 92,
          height: 32,
          padding: '0 8px',
          boxSizing: 'border-box',
          fontSize: '0.78rem',
          backgroundImage: 'none',
          appearance: 'none',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          cursor: disabled ? 'not-allowed' : 'pointer',
          whiteSpace: 'nowrap',
          userSelect: 'none',
          opacity: disabled ? 0.6 : 1,
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, minWidth: 0, textAlign: 'left', paddingRight: 4 }}>
          {displayLabel}
        </span>
        <span style={{ fontSize: '0.62rem', color: '#94a3b8', flexShrink: 0 }}>
          {open ? '▲' : '▼'}
        </span>
      </button>

      {open && (
        <div style={{
          position: 'absolute',
          top: '100%',
          left: 0,
          minWidth: 260,
          maxWidth: 320,
          background: '#fff',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
          zIndex: 9999,
          marginTop: 4,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden'
        }}>
          {/* Search bar header */}
          <div style={{ padding: '6px 8px', borderBottom: '1px solid #e2e8f0', background: '#fff' }}>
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
                placeholder="Search salesperson..."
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

          {/* Options list */}
          <div style={{ maxHeight: 220, overflowY: 'auto' }}>
            {visibleOptions.map((opt, idx) => {
              const isSelected = String(opt.id) === String(value) || (opt.id === 'All' && (!value || value === 'All'));
              return (
                <div
                  key={`salesman-opt-${idx}-${opt.id}`}
                  onClick={() => {
                    onChange(opt.id);
                    setOpen(false);
                    setSearchQuery('');
                  }}
                  style={{
                    padding: '8px 12px',
                    cursor: 'pointer',
                    fontSize: '0.78rem',
                    background: isSelected ? '#eff6ff' : '#fff',
                    color: isSelected ? '#2563eb' : '#334155',
                    fontWeight: isSelected ? 700 : 400,
                    borderBottom: '1px solid #f8fafc',
                    whiteSpace: 'normal',
                    wordBreak: 'break-word',
                    lineHeight: '1.35',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                  onMouseEnter={e => { if (!isSelected) e.currentTarget.style.background = '#f8fafc'; }}
                  onMouseLeave={e => { if (!isSelected) e.currentTarget.style.background = '#fff'; }}
                >
                  <span style={{ flex: 1, minWidth: 0, wordBreak: 'break-word', lineHeight: '1.35' }} title={opt.name}>
                    {opt.name}
                  </span>
                  {isSelected && <span style={{ color: '#2563eb', fontSize: '0.75rem', fontWeight: 700, flexShrink: 0, marginLeft: 8 }}>✓</span>}
                </div>
              );
            })}

            {visibleOptions.length === 0 && (
              <div style={{ padding: '10px 12px', fontSize: '0.75rem', color: '#94a3b8', textAlign: 'center' }}>
                No salesperson matches &ldquo;{searchQuery}&rdquo;
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}


/* ─── External Customer Validator ───────────────────────────────── */
// CFO UAT: Top Customers card must only display genuine external customers.
// Related-party / internal entities (tagged with (R) in ERP, e.g., Flowtech (R)) are excluded.
const isExternalCustomer = (c) => {
  if (!c) return false;
  const name = String(c.customer_name || c.name || '').trim();
  if (/\((?:r|related|internal)\)/i.test(name)) return false;
  if (/\b(?:intercompany|related\s*party)\b/i.test(name)) return false;

  const type = String(c.customer_type || c.customerType || c.type || '').toLowerCase().trim();
  if (type === 'internal' || type === 'related party' || type === 'related_party' || type === 'intercompany') return false;

  if (c.is_related_party === true || c.is_internal === true || c.is_related === true) return false;

  const salesCat = String(c.sales_category || c.salesCategory || '').toLowerCase().trim();
  if (salesCat.includes('rp cross') || salesCat.includes('rp duplicate') || salesCat.includes('internal') || salesCat.includes('related')) return false;

  return true;
};

/* ═══════════════════════════════════════════════════════════════ */
/*  MAIN COMPONENT                                                  */
/* ═══════════════════════════════════════════════════════════════ */

export default function SalesRevenueReport() {
  const navigate = useNavigate();

  /* ── Filter state ─────────────────────────────────────────────── */
  const [filters,        setFilters]        = useState(DEFAULT_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(DEFAULT_FILTERS);

  // Hide all target-related UI when Customer Type = Internal or External.
  // Targets are maintained at full-group level only, not split by customer type.
  const hideTargetUI = appliedFilters.customerType === 'Internal' || appliedFilters.customerType === 'External';
  const currentCurrency = appliedFilters.reportingCurrency || 'AED';

  const [userAccess, setUserAccess] = useState(null);
  const [userAccessLoaded, setUserAccessLoaded] = useState(false);
  const [permissions, setPermissions] = useState([]);

  const normalizePermissions = (response) => {
    if (Array.isArray(response)) return response;
    if (response && Array.isArray(response.data)) return response.data;
    if (response && Array.isArray(response.permissions)) return response.permissions;
    if (response && typeof response === 'object') return [response];
    return [];
  };


  /* ── Filter options ──────────────────────────────────────────── */
  const [filterOptions, setFilterOptions] = useState({
    legalGroups:             [],   // [{id, name}] - loaded dynamically from backend
    legalEntities:           [],   // [{id, name}]
    parentDivs:              [],   // [{id, name}]
    subDivs:                 [],   // [{id, name}]
    analysisCodes:           [],   // [{id, name}]
    salesmen:                [],   // strings or {employee_id, salesman_name}
    customerTypes:           ['All'], // strings
    salesCategories:         ['External Sales', 'RP Cross Sales', 'RP Duplicate Sales'],   // strings
    invoiceCurrencies:       ['All'],
    reportingCurrencies:     ['AED'],
    defaultReportingCurrency:'AED',
    dataAsOf: null,
    periods: [],
  });
  const [filtersReady, setFiltersReady] = useState(false);

  /* ── Chart / KPI data state ───────────────────────────────────── */
  const [summary,             setSummary]             = useState(null);
  const [trendData,           setTrendData]           = useState([]);
  const [legalEntData,        setLegalEntData]        = useState([]);
  const [parentDivData,       setParentDivData]       = useState([]);
  const [subDivData,          setSubDivData]          = useState([]);
  const [subdivisionRawData,  setSubdivisionRawData]  = useState([]);  // raw rows from /subdivision-detail
  const [topCustomersData,    setTopCustomersData]    = useState([]);
  const [bySalesmanData,      setBySalesmanData]      = useState([]);
  const [salesmanSummaryData, setSalesmanSummaryData] = useState([]);
  const [grossMarginData,     setGrossMarginData]     = useState(null);
  const [legalEntityDetailRaw, setLegalEntityDetailRaw] = useState([]);
  const [summaryDetailData,   setSummaryDetailData]   = useState([]);
  const [activeTab,           setActiveTab]           = useState('all');

  /* ── /details pagination state ────────────────────────────────── */
  const [detailRows,       setDetailRows]       = useState([]);
  const [detailTotalCount, setDetailTotalCount] = useState(0);
  const [detailPage,       setDetailPage]       = useState(0); // 0-indexed

  const [hoveredParentDiv, setHoveredParentDiv] = useState(null);
  const [excludeOthers, setExcludeOthers] = useState(false);

  /* ── View-All modal state ─────────────────────────────────────── */
  const [openModal, setOpenModal] = useState(null); // 'legalEntity' | 'parentDiv' | 'subDiv' | 'salesman'
  const [consolidatedTab, setConsolidatedTab] = useState('consolidated');

  /* ── Display unit toggle: AED full vs AED in Millions ─────────── */
  const [inMillions, setInMillions] = useState(false);

  /* ── Loading flags ────────────────────────────────────────────── */
  const [loading, setLoading] = useState({
    filters: true, summary: true, trend: true,
    legalEnt: true, parentDiv: true, subDiv: true, details: true,
    topCustomers: true, bySalesman: true, grossMargin: true,
    salesmanSummary: true,
  });

  /* ── Error state ──────────────────────────────────────────────── */
  const [errors, setErrors] = useState({});
  const [publicIp, setPublicIp] = useState('');

  useEffect(() => {
    const hasError = Object.values(errors).some(Boolean);
    if (hasError && !publicIp) {
      fetch('https://api.ipify.org?format=json')
        .then(res => res.json())
        .then(data => setPublicIp(data.ip))
        .catch(err => console.error('Failed to get public IP:', err));
    }
  }, [errors, publicIp]);

  const applyLargestRemainder = (data, key = 'percentage', decimals = 2) => {
    if (!data || !Array.isArray(data) || data.length === 0) return data;
    const factor = Math.pow(10, decimals);
    let totalInt = 0;
    
    // First pass: extract integer parts and compute total
    const mapped = data.map((item, idx) => {
      const val = Number(item[key]);
      if (isNaN(val)) return { ...item, _lr_idx: idx, _lr_int: 0, _lr_dec: 0 };
      const scaled = val * factor;
      const intPart = Math.floor(scaled);
      const decPart = scaled - intPart;
      totalInt += intPart;
      return { ...item, _lr_idx: idx, _lr_int: intPart, _lr_dec: decPart };
    });

    const targetTotal = 100 * factor;
    let diff = targetTotal - totalInt;
    
    // Safety check: if the raw values didn't sum to roughly 100 before, don't force them
    const rawSum = data.reduce((s, row) => s + (Number(row[key]) || 0), 0);
    if (Math.abs(rawSum - 100) > 2) return data; // Not a 100% distribution

    // Distribute the remainder
    mapped.sort((a, b) => b._lr_dec - a._lr_dec);
    for (let i = 0; i < diff && i < mapped.length; i++) {
      mapped[i]._lr_int += 1;
    }
    
    // Restore order and apply
    mapped.sort((a, b) => a._lr_idx - b._lr_idx);
    return mapped.map(item => {
      const newItem = { ...item };
      if ('_lr_int' in item) {
        newItem[key] = (item._lr_int / factor).toFixed(decimals);
        delete newItem._lr_idx;
        delete newItem._lr_int;
        delete newItem._lr_dec;
      }
      return newItem;
    });
  };

  /* ── Formatters ───────────────────────────────────────────────── */
  const fmtCurrency = (v) => {
    if (v === null || v === undefined) return '—';
    const raw = Number(v);
    if (inMillions) {
      const m = raw / 1_000_000;
      return m.toFixed(2) + 'M';
    }
    return raw.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  };
  const fmtPctCol = (v, digits = 1) => {
    if (v == null || isNaN(v)) return '-';
    const num = Number(v);
    return num < 0 ? <span style={{ color: '#ef4444' }}>{num.toFixed(digits)}%</span> : `${num.toFixed(digits)}%`;
  };

  const fmtPct = (v) => {
    if (v === null || v === undefined) return 'N/A';
    const num = Number(v);
    if (isNaN(num)) return 'N/A';
    return num < 0 ? <span style={{ color: '#ef4444' }}>{num.toFixed(1)}%</span> : `${num.toFixed(1)}%`;
  };
  const fmtTableNum = (v) => v !== null && v !== undefined ? Number(v).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 }) : '—';
  const fmtDate = (v) => v ? new Date(v).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
  const fmtDisplayDate = (iso) => {
    if (!iso) return '';
    const d = new Date(iso + 'T00:00:00');
    if (isNaN(d)) return iso;
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}-${month}-${year}`;
  };
  const appliedPeriodLabel = (() => {
    const from = fmtDisplayDate(appliedFilters.fromDate);
    const to   = fmtDisplayDate(appliedFilters.toDate);
    return (from && to) ? `${from} to ${to}` : (from || to || null);
  })();

  /* ── Auth redirect helper ─────────────────────────────────────── */
  const handle401 = useCallback((err) => {
    if (err?.status === 401 || err?.isAuthError) {
      navigate('/login');
    }
  }, [navigate]);

  const { user, loading: authLoading, hasExportRight } = useAuth();
  const canExport = hasExportRight('SALES_REVENUE');

  /* ── Load Access and Permissions ────────────────────────────── */
  useEffect(() => {
    let cancelled = false;
    setUserAccessLoaded(false);
    fetchAccessMe()
      .then(data => {
        if (cancelled) return;
        setUserAccess(data);
        setUserAccessLoaded(true);
        if (data && data.role_code) {
          return fetchRolePermissions(data.role_code)
            .then(perms => { if (!cancelled) setPermissions(normalizePermissions(perms)); })
            .catch(() => { if (!cancelled) setPermissions([]); });
        }
      })
      .catch(err => {
        console.warn('Failed to fetch user access:', err);
        if (!cancelled) {
          setUserAccess(null);
          setUserAccessLoaded(true);
        }
      });
    return () => { cancelled = true; };
  }, [user?.user_profile_id]);

  /* ── Load filter options (Cascading) ─────────────────────────── */
  const isFirstFilterLoad = useRef(true);
  const defaultLegalGroupId = useRef(null);
  const [unfilteredCounts, setUnfilteredCounts] = useState(null);

  const authorizedScope = useMemo(() => {
    if (authLoading || !userAccessLoaded || !filtersReady) {
      return { isRestricted: false, dimensions: [] };
    }
    const effectiveAccess = userAccess ?? user;
    return analyzeAuthorizedScope(effectiveAccess, filterOptions, unfilteredCounts);
  }, [authLoading, userAccessLoaded, filtersReady, userAccess, user, filterOptions, unfilteredCounts]);
  useEffect(() => {
    setLoading(prev => ({ ...prev, filters: true }));
    fetchFilterOptions({
      legalGroupId:     filters.legalGroupId || undefined,
      legalEntityId:    filters.legalEntityId,
      parentDivisionId: filters.parentDivisionId,
      subdivisionId:    filters.subdivisionId,
      salesman:         filters.salesman,
      customerType:     filters.customerType,
    })
      .then(data => {
        // Always include the standard UAT reporting currencies
        const REQUIRED_CURRENCIES = ['AED', 'INR', 'OMR', 'QAR', 'SAR', 'USD'];
        const rawRC = data.reporting_currencies || data.currencies || [];
        const fromDb = (Array.isArray(rawRC) ? rawRC : [])
          .map(o => (typeof o === 'object' ? (o.currency_code || o.currency) : o))
          .filter(Boolean).map(c => String(c).toUpperCase());
        const mergedCurrencies = [...new Set([...fromDb, ...REQUIRED_CURRENCIES])].sort();

        // Backend-provided default reporting currency (currently AED)
        const backendDefault = data.default_reporting_currency || 'AED';

        const legalGroupsList = Array.isArray(data.legal_groups) ? data.legal_groups : [];

        const fjGroup = legalGroupsList.find(g =>
          String(g.name || g.label || '').toLowerCase().includes('fj') ||
          String(g.id || '').toLowerCase().includes('fj')
        );
        const resolvedDefaultGroup = fjGroup || legalGroupsList[0] || null;
        if (resolvedDefaultGroup && resolvedDefaultGroup.id != null) {
          defaultLegalGroupId.current = [resolvedDefaultGroup.id];
        }

        const nextEntities = data.legal_entities || [];
        const nextParentDivs = data.parent_divisions || [];
        const nextSubDivs = data.subdivisions || [];
        const isUnfilteredSelection =
          (!filters.legalEntityId || (filters.legalEntityId.length === 1 && filters.legalEntityId[0] === 'All')) &&
          (!filters.parentDivisionId || (filters.parentDivisionId.length === 1 && filters.parentDivisionId[0] === 'All')) &&
          (!filters.subdivisionId || (filters.subdivisionId.length === 1 && filters.subdivisionId[0] === 'All')) &&
          (!filters.salesman || filters.salesman === 'All');
        if (isUnfilteredSelection) {
          setUnfilteredCounts(prev => {
            const base = prev || { legalEntities: 0, parentDivs: 0, subDivs: 0 };
            const next = {
              legalEntities: Math.max(base.legalEntities, nextEntities.length),
              parentDivs: Math.max(base.parentDivs, nextParentDivs.length),
              subDivs: Math.max(base.subDivs, nextSubDivs.length),
            };
            if (prev && next.legalEntities === prev.legalEntities && next.parentDivs === prev.parentDivs && next.subDivs === prev.subDivs) {
              return prev;
            }
            return next;
          });
        }

        setFilterOptions(prev => ({
          ...prev,
          // {id, name} arrays — already normalized in fetchFilterOptions
          legalGroups:   legalGroupsList,
          legalEntities: data.legal_entities   || [],
          parentDivs:    data.parent_divisions  || [],
          subDivs:       data.subdivisions      || [],
          analysisCodes: data.analysis_codes    || [],
          salesmen:      [{ label: 'All Salesperson', value: 'All' }, ...(data.salesmen || [])],
          customerTypes: ['All', ...(data.customer_types || [])],
          salesCategories: data.sales_categories || ['External Sales', 'RP Cross Sales', 'RP Duplicate Sales'],
          invoiceCurrencies: ['All', ...(data.invoice_currencies || [])],
          reportingCurrencies: mergedCurrencies,
          defaultReportingCurrency: backendDefault,
          dataAsOf: data.data_as_of || null,
        }));

        // Apply backend defaults on the very first load:
        if (isFirstFilterLoad.current) {
          isFirstFilterLoad.current = false;
          const targetGroupId = resolvedDefaultGroup ? [resolvedDefaultGroup.id] : (filters.legalGroupId || null);
          setFilters(prev => ({
            ...prev,
            reportingCurrency: prev.reportingCurrency || backendDefault,
            ...(targetGroupId ? { legalGroupId: targetGroupId } : {}),
            salesCategories: prev.salesCategories?.length ? prev.salesCategories : ['External Sales', 'RP Cross Sales'],
          }));
          setAppliedFilters(prev => ({
            ...prev,
            reportingCurrency: prev.reportingCurrency || backendDefault,
            ...(targetGroupId ? { legalGroupId: targetGroupId } : {}),
            salesCategories: prev.salesCategories?.length ? prev.salesCategories : ['External Sales', 'RP Cross Sales'],
          }));
          setFiltersReady(true);
        }
      })
      .catch(err => {
        handle401(err);
        setErrors(prev => ({ ...prev, filters: err.message || 'Failed to load filter options' }));
        if (isFirstFilterLoad.current) {
          isFirstFilterLoad.current = false;
          setFiltersReady(true);
        }
      })
      .finally(() => setLoading(prev => ({ ...prev, filters: false })));
  }, [filters.legalGroupId, filters.legalEntityId, filters.parentDivisionId, handle401]); // legalGroupId cascades to entities, divisions, subdivisions

  /* ── Fetch details page ───────────────────────────────────────── */
  const fetchDetailsPage = useCallback((f, page) => {
    setLoading(prev => ({ ...prev, details: true }));
    const offset = page * DETAILS_PAGE_SIZE;
    fetchDetails(f, DETAILS_PAGE_SIZE, offset)
      .then(d => {
        setDetailRows(d?.data || []);
        setDetailTotalCount(d?.total_count ?? 0);
      })
      .catch(err => {
        handle401(err);
        const msg = err?.rawBody
          ? `${err.message} — Backend detail: ${err.rawBody}`
          : err.message || 'Failed to load details';
        setErrors(prev => ({ ...prev, details: msg }));
      })
      .finally(() => setLoading(prev => ({ ...prev, details: false })));
  }, [handle401]);

  /* ── Fetch all data sections when applied filters change ────────── */
  const fetchAll = useCallback((f) => {
    setLoading({
      filters: false, summary: true, trend: true, legalEnt: true,
      parentDiv: true, subDiv: true, details: true,
      topCustomers: true, bySalesman: false, grossMargin: true,
      salesmanSummary: true,
    });
    setErrors({});
    setDetailPage(0);
    setTrendData([]);
    setGrossMarginData(null);

    const guard = (key, promise) =>
      promise
        .catch(err => {
          handle401(err);
          const msg = err?.rawBody
            ? `${err.message} — Backend detail: ${err.rawBody}`
            : err.message || 'Failed to load data';
          setErrors(prev => ({ ...prev, [key]: msg }));
          return null;
        })
        .finally(() => setLoading(prev => ({ ...prev, [key]: false })));

    
    // =========================================================================
    // STAGE 1: Critical KPIs (Summary, Trend, Gross Margin)
    // =========================================================================
    Promise.all([
      (async () => {
        // 0. Summary — GET /api/sales-revenue/summary
    return guard('summary', fetchSummary(f)).then(d => {
      if (!d) return;

      const normHighlight = (nameVal, salesVal, pctVal) => {
        if (!nameVal) return null;
        const name = typeof nameVal === 'object' ? nameVal.name : nameVal;
        const value = salesVal ?? (typeof nameVal === 'object' ? nameVal.value : null);
        const pct   = pctVal   ?? (typeof nameVal === 'object' ? nameVal.pct   : null);
        return { name, value: value ? Number(value) : null, pct: pct ? Number(pct) : null };
      };

      setSummary({
        // ── CFO UAT Primary fields ──────────────────────────────────────
        sales_ptd:               d.sales_ptd               ?? null,
        sales_ytd:               d.sales_ytd               ?? null,
        gross_profit_ptd:        d.gross_profit_ptd        ?? null,
        gross_profit_ytd:        d.gross_profit_ytd        ?? null,
        // Target fields
        target_sales_ptd:        d.target_sales_ptd        ?? null,
        target_sales_ytd:        d.target_sales_ytd        ?? null,
        target_gross_margin_ptd: d.target_gross_margin_ptd ?? null,
        target_gross_margin_ytd: d.target_gross_margin_ytd ?? null,
        target_gross_margin_pct: d.target_gross_margin_pct ?? null,
        // Variance fields
        variance_target_ptd:     d.variance_target_ptd     ?? null,
        variance_target_ytd:     d.variance_target_ytd     ?? null,
        variance_target_ptd_pct: d.variance_target_ptd_pct ?? null,
        variance_target_ytd_pct: d.variance_target_ytd_pct ?? null,
        // Achievement fields
        achievement_ptd_pct:     d.achievement_ptd_pct     ?? null,
        achievement_ytd_pct:     d.achievement_ytd_pct     ?? null,

        // ── Legacy fallbacks for components not yet updated ─────────────
        total_revenue:           d.sales_ytd               ?? null,
        mtd_revenue:             d.sales_ptd               ?? null,
        ytd_revenue:             d.sales_ytd               ?? null,
        prev_mtd_revenue:        d.sales_ptd_py            ?? null,
        prev_ytd_revenue:        d.sales_ytd_py            ?? null,
        mtd_change_pct:          d.variance_ptd_py_pct     ?? null,
        ytd_change_pct:          d.variance_ytd_py_pct     ?? null,

        gross_margin:            d.gross_profit_ytd        ?? null,
        gross_margin_pct:        d.gross_margin_pct        ?? null,

        // ── Dimensions / Highlights ─────────────────────────────────────
        total_customers:         d.total_customers         ?? null,
        total_salesmen:          d.total_salesmen          ?? null,
        top_legal_entity:    normHighlight(d.top_legal_entity, d.top_legal_entity_sales, d.top_legal_entity_pct),
        top_parent_division: normHighlight(d.top_parent_division, d.top_parent_division_sales, d.top_parent_division_pct),

        // ── Metadata ────────────────────────────────────────────────────
        reporting_currency:      d.reporting_currency      ?? null,
        data_as_of:              d.data_as_of              ?? null,
        current_year_label:      d.current_year_label      || 'Current Year',
        previous_year_label:     d.previous_year_label     || 'Previous Year',
      });
    });
      })(),
      (async () => {
        // 1. Revenue Trend — GET /api/sales-revenue/trend
    //    CFO UAT: API now returns: [{ period_name, sales, sales_py, target_sales, ... }]
    //    Recommended chart series: Current Year Actual, Previous Year Actual, Target
    //    Do NOT calculate target in React — use target_sales from backend.
    return guard('trend', fetchTrend(f)).then(d => {
      if (!d) return;
      const arr = Array.isArray(d) ? d : (d?.data || []);

      // Generate a 12-month skeleton
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const yearStr = f.fromDate && /^\d{4}/.test(f.fromDate) ? f.fromDate.slice(2, 4) : String(new Date().getFullYear()).slice(-2);
      const skeleton = months.map(m => ({
        period: `${m}-${yearStr}`,
        currentYear: null,
        previousYear: null,
        target_sales: null,
        variance_py_pct: null,
        variance_target_pct: null
      }));

      let hasCustomPeriods = false;
      arr.forEach(item => {
        const periodStr = item.period_name ?? item.period ?? '';
        const val      = item.sales        != null ? Number(item.sales)        : null;
        const valPY    = item.sales_py     != null ? Number(item.sales_py)     : null;
        const valTgt   = item.target_sales != null ? Number(item.target_sales) : null;
        const match = skeleton.find(s => periodStr.startsWith(s.period.split('-')[0]));
        if (match) {
          match.currentYear  = val;
          match.previousYear = valPY;
          match.target_sales = valTgt;
          match.variance_py_pct = item.variance_py_pct != null ? Number(item.variance_py_pct) : null;
          match.variance_target_pct = item.variance_target_pct != null ? Number(item.variance_target_pct) : null;
          match.period = periodStr;
        } else {
          hasCustomPeriods = true;
        }
      });

      setTrendData(hasCustomPeriods ? arr.map(item => ({
        period:               item.period_name ?? item.period ?? '',
        currentYear:          item.sales        != null ? Number(item.sales)        : null,
        previousYear:         item.sales_py     != null ? Number(item.sales_py)     : null,
        target_sales:         item.target_sales != null ? Number(item.target_sales) : null,
        variance_py_pct:      item.variance_py_pct     != null ? Number(item.variance_py_pct)     : null,
        variance_target_pct:  item.variance_target_pct != null ? Number(item.variance_target_pct) : null,
      })) : skeleton);
    });
      })(),
      (async () => {
        // 2. Gross Margin — GET /api/sales-revenue/gross-margin
    return guard('grossMargin', fetchGrossMargin(f)).then(d => {
      if (!d) return;
      setGrossMarginData(d);
    });
      })()
    ]).then(() => {
      // =========================================================================
      // STAGE 2: Hierarchy Charts (Legal Entity, Parent Div, Sub-Div)
      // =========================================================================
      Promise.all([
        (async () => {
          // 4. Legal Entity
    return guard('legalEnt', fetchLegalEntityDetail(f)).then(d => {
      if (!d || !d.data) return;
      const arr = d.data;
      setLegalEntityDetailRaw(arr); // raw rows for summary table (new field names)

      const grouped = {};
      const pctMap  = {};
      arr.forEach(row => {
        const name = row.legal_entity || 'Unknown';
        // CFO UAT: use sales_ptd as primary; fall back to legacy sales field
        grouped[name] = (grouped[name] || 0) + (Number(row.sales_ptd ?? row.sales) || 0);
        if (pctMap[name] === undefined) pctMap[name] = Number(row.percentage) || 0;
      });

      const chartDataAll = Object.keys(grouped)
        .map(name => ({ name, value: grouped[name], pct: pctMap[name] }))
        .sort((a, b) => b.value - a.value);

      let chartData = [];
      if (chartDataAll.length > 5) {
        const top5 = chartDataAll.slice(0, 5);
        const othersValue = chartDataAll.slice(5).reduce((sum, item) => sum + item.value, 0);
        const othersPct   = chartDataAll.slice(5).reduce((sum, item) => sum + (item.pct || 0), 0);
        chartData = [...top5, { name: 'Others', value: othersValue, pct: othersPct }];
      } else {
        chartData = chartDataAll;
      }

      setLegalEntData(chartData.map((item, i) => ({
        ...item,
        color: CHART_COLORS[i % CHART_COLORS.length],
      })));
    });
        })(),
        (async () => {
          // 5. Parent Division
    return guard('parentDiv', fetchParentDivisionDetail(f)).then(d => {
      if (!d || !d.data) return;
      const arr = d.data;

      const grouped = {};
      const pctMap  = {};
      arr.forEach(row => {
        const name = row.parent_division || row.division_name || row.division_code || 'Unknown';
        // CFO UAT: use sales_ptd as primary
        grouped[name] = (grouped[name] || 0) + (Number(row.sales_ptd ?? row.sales) || 0);
        if (pctMap[name] === undefined) pctMap[name] = Number(row.percentage) || 0;
      });

      const chartDataAll = Object.keys(grouped)
        .map(name => ({ name, value: grouped[name], pct: pctMap[name] }))
        .sort((a, b) => b.value - a.value);

      let chartData = [];
      if (chartDataAll.length > 5) {
        const top5 = chartDataAll.slice(0, 5);
        const othersValue = chartDataAll.slice(5).reduce((sum, item) => sum + item.value, 0);
        const othersPct   = chartDataAll.slice(5).reduce((sum, item) => sum + (item.pct || 0), 0);
        chartData = [...top5, { name: 'Others', value: othersValue, pct: othersPct }];
      } else {
        chartData = chartDataAll;
      }

      setParentDivData(chartData);
    });
        })(),
        (async () => {
          // 6. Sub-Division
    return guard('subDiv', fetchSubdivisionDetail(f)).then(d => {
      if (!d || !d.data) return;
      // Store raw rows for the inline Detailed View table and fix rounding
      setSubdivisionRawData(applyLargestRemainder(d.data, 'percentage', 2));

      const grouped = {};
      const pctMap  = {};
      d.data.forEach(row => {
        const rawName = row.subdivision || row.subdivision_name || row.subdivision_code || 'Unknown';
        const name = String(rawName).replace(/\s/g, '\n');
        // CFO UAT: use sales_ptd as primary
        grouped[name] = (grouped[name] || 0) + (Number(row.sales_ptd ?? row.sales_aed ?? row.sales) || 0);
        if (pctMap[name] === undefined) pctMap[name] = Number(row.percentage) || 0;
      });

      const chartDataAll = Object.keys(grouped)
        .map(name => ({ name, value: grouped[name], pct: pctMap[name] }))
        .sort((a, b) => b.value - a.value);

      let chartData = [];
      if (chartDataAll.length > 5) {
        const top5 = chartDataAll.slice(0, 5);
        const othersValue = chartDataAll.slice(5).reduce((sum, item) => sum + item.value, 0);
        const othersPct   = chartDataAll.slice(5).reduce((sum, item) => sum + (item.pct || 0), 0);
        chartData = [...top5, { name: 'Others', value: othersValue, pct: othersPct }];
      } else {
        chartData = chartDataAll;
      }

      setSubDivData(chartData.map((item, i) => ({
        ...item,
        color: CHART_COLORS[i % CHART_COLORS.length],
      })));
    });
        })()
      ]).then(() => {
        // =========================================================================
        // STAGE 3: Heavy Dimensions (Salesman, Customers)
        // =========================================================================
        // 3. Salesman Summary — GET /api/sales-revenue/salesman-summary
    //    Used for: Top Salesman KPI card + Salesman View All modal
    guard('salesmanSummary', fetchSalesmanSummary(f)).then(d => {

      const rows = Array.isArray(d) ? d : (d?.data ?? []);
      if (!rows.length) return;
      // Filter out "Unassigned Salesman" rows — they inflate totals and have no target
      const filteredRows = rows.filter(row => {
        const name = (row.salesman_name || row.sales_person || row.salesman || '').toLowerCase();
        return !name.includes('unassigned');
      });
      setSalesmanSummaryData(filteredRows);
      // Populate bySalesmanData chart
      const chartData = rows
        .filter(row => {
          const name = row.salesman_name || row.sales_person || row.salesman;
          return name && name !== '';
        })
        .map(row => ({
          name:  row.salesman_name || row.sales_person || row.salesman || 'Unknown',
          // Use sales_ptd as primary per CFO UAT handoff; fall back to sales for backward compat
          value: Number(row.sales_ptd ?? row.sales ?? 0),
          // Do NOT fabricate target — salesperson target allocation not available
          pct:   Number(row.percentage || 0),
        }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 15);
      setBySalesmanData(chartData);
    });
        
        // 8. Top Customers — External Customers only (per CFO / Jeemon Sir requirement)
    const topCustParams = {
      ...f,
      customerType: 'External',
      customer_type: 'External',
      salesCategories: ['External Sales'],
      sales_category: 'External Sales',
      limit: 50,
    };
    guard('topCustomers', fetchTopCustomers(topCustParams)).then(d => {
      if (!d || !d.data) return;
      const rawList = Array.isArray(d.data) ? d.data : [];
      const externalOnly = rawList.filter(isExternalCustomer);
      const mapped = externalOnly.map(c => ({
        name: c.customer_name || c.name || 'Unknown',
        value: Number(c.sales ?? c.value ?? 0),
        pct: Number(c.percentage ?? c.contribution_pct ?? c.pct ?? 0),
        customerType: 'External',
      }));
      setTopCustomersData(mapped);
    });
        
        // 7. Details (page 0)
    guard('details', fetchDetails(f, DETAILS_PAGE_SIZE, 0)).then(d => {
      if (!d || !d.data) return;
      setDetailRows(d.data);
      setDetailTotalCount(d.total_count || d.total || d.count || d.data.length);
    });
      });
    });

  }, [handle401]);

  useEffect(() => {
    if (!filtersReady) return;
    fetchAll(appliedFilters);
  }, [filtersReady, appliedFilters, fetchAll]);

  /* ── Filter apply behavior (auto-apply removed per CFO review) ──── */
  // Users must click 'Apply' to refresh the dashboard data.

  /* ── When page changes, re-fetch details only ─────────────────── */
  const prevPageRef = useRef(0);
  useEffect(() => {
    if (detailPage === prevPageRef.current) return;
    prevPageRef.current = detailPage;
    fetchDetailsPage(appliedFilters, detailPage);
  }, [detailPage, appliedFilters, fetchDetailsPage]);

  /* ── Filter handlers ──────────────────────────────────────────── */
  const handleApply = () => setAppliedFilters({ ...filters });
  const handleReset = () => {
    const resetFilters = {
      ...DEFAULT_FILTERS,
      legalGroupId: defaultLegalGroupId.current || (filterOptions.legalGroups?.[0] ? [filterOptions.legalGroups[0].id] : null),
      salesCategories: ['External Sales', 'RP Cross Sales'],
    };
    setFilters(resetFilters);
    setAppliedFilters(resetFilters);
  };
    const updateFilter = (key, val) => {
    setFilters(prev => {
      const next = { ...prev, [key]: val };
      // Cascade resets using arrays
      if (key === 'legalGroupId') { next.legalEntityId = ['All']; next.parentDivisionId = ['All']; next.subdivisionId = ['All']; }
      if (key === 'legalEntityId') { next.parentDivisionId = ['All']; next.subdivisionId = ['All']; }
      if (key === 'parentDivisionId') { next.subdivisionId = ['All']; }
      return next;
    });
  };
/* ── Derived KPI values from /summary ─────────────────────────── */
  // Revenue
  // CFO UAT Update: Use reporting currency values by default
  const totalRevenue    = summary?.sales_ptd ?? summary?.total_revenue ?? summary?.ytd_revenue ?? null;
  const mtdRevenue      = summary?.sales_ptd ?? summary?.mtd_revenue ?? null;
  const ytdRevenue      = summary?.sales_ytd ?? summary?.ytd_revenue ?? null;
  // Variance vs Target % is preferred over MoM change if targets exist
  const mtdChangePct    = summary?.variance_target_ptd_pct ?? summary?.mtd_change_pct ?? null;
  const ytdChangePct    = summary?.variance_target_ytd_pct ?? summary?.ytd_change_pct ?? null;

  // New Target fields
  const ptdTarget       = summary?.target_sales_ptd ?? null;
  const ptdAchievement  = summary?.achievement_ptd_pct ?? null;
  const ptdVariance     = summary?.variance_target_ptd ?? null;

  // Gross Profit MTD — exclusively from /summary which computes the correct MTD period.
  // DO NOT fall back to grossMarginData.gross_margin — that is the full-period total,
  // not the MTD value, and would show an incorrect inflated number (e.g. 5.9M) when
  // Sales MTD is 0 (no data in the selected month).
  const grossMargin    = summary?.gross_profit_ptd ?? summary?.gross_profit_mtd ?? null;
  const grossMarginPct  = grossMarginData?.margin_pct ?? grossMarginData?.gross_margin_pct ?? summary?.gross_margin_pct ?? null;
  const grossMarginChg  = grossMarginData?.mtd_change_pct   ?? grossMarginData?.gross_margin_change_pct ?? summary?.gross_margin_change_pct ?? null;
  // Counts
  const totalCustomers  = summary?.total_customers  ?? null;
  const totalSalesmen   = summary?.total_salesmen   ?? null;
  // Highlights
  const topLE           = summary?.top_legal_entity;
  const topPD           = summary?.top_parent_division;
  const rawDataAsOf = summary?.data_as_of || summary?.dataAsOf || filterOptions.dataAsOf;
  const dataAsOf = rawDataAsOf
    ? new Date(rawDataAsOf).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    : '—';

  // Top Salesman: Find the first valid salesperson (excluding 'Unassigned Salesman' and 0 sales)
  const topSalesmanRecord = salesmanSummaryData && salesmanSummaryData.length > 0
    ? salesmanSummaryData.find(row => {
        const name = row.salesman_name || row.sales_person || row.salesman || '';
        const salesVal = Number(row.sales ?? row.sales_ptd ?? 0);
        return !name.toLowerCase().includes('unassigned') && salesVal > 0;
      })
    : null;
  const topSalesmanName  = topSalesmanRecord?.salesman_name || topSalesmanRecord?.sales_person || topSalesmanRecord?.salesman || '—';
  const topSalesmanValue   = topSalesmanRecord ? Number(topSalesmanRecord.sales ?? topSalesmanRecord.sales_ptd ?? 0) : null;
  const topSalesmanDiv = topSalesmanRecord?.parent_division || topSalesmanRecord?.division || (Array.isArray(topSalesmanRecord?.parent_divisions) ? topSalesmanRecord.parent_divisions.join(', ') : null) || '—';
  const topSalesmanSubDiv = topSalesmanRecord?.subdivision || topSalesmanRecord?.sub_division || (Array.isArray(topSalesmanRecord?.subdivisions) ? topSalesmanRecord.subdivisions.join(', ') : null) || null;
  const topSalesmanTooltip = topSalesmanRecord
    ? `Division: ${topSalesmanDiv}${topSalesmanSubDiv && topSalesmanSubDiv !== '—' ? ` | Sub-Division: ${topSalesmanSubDiv}` : ''}`
    : undefined;

  /* ── Spark data from trend ────────────────────────────────────── */
  const sparkMTD = trendData.map(d => d.currentYear).filter(Boolean);
  const sparkYTD = sparkMTD; // same source — API returns current year only

  /* ── Year labels ─────────────────────────────────────────────── */
  const currentYearLabel  = summary?.current_year_label  || 'Current Year';
  const previousYearLabel = summary?.previous_year_label || 'Previous Year';

  /* ── Details pagination derived ───────────────────────────────── */
  const totalPages   = Math.max(1, Math.ceil(detailTotalCount / DETAILS_PAGE_SIZE));
  const pageStart    = detailPage * DETAILS_PAGE_SIZE + 1;
  const pageEnd      = Math.min((detailPage + 1) * DETAILS_PAGE_SIZE, detailTotalCount);

  /* ── Column definitions for View-All modals ──────────────────── */
  // rc = selected reporting currency (used in all column headers)
  const rc = currentCurrency;

  const legalEntityHeaderGroups = [
    { label: '', colSpan: 2 },
    { label: 'Sales Revenue – Ledger Currency', colSpan: 2 },
    { label: `Sales Revenue (${currentCurrency})`, colSpan: 2 },
    { label: `Target Revenue (${currentCurrency})`, colSpan: 2 },
    { label: 'Variance vs Target', colSpan: 2 },
    { label: '', colSpan: 1 }
  ];

  const legalEntityCols = [
    {
      label: 'Legal Entity',
      key: 'legal_entity',
      align: 'left',
      minWidth: '80px',
      maxWidth: '140px',
      whiteSpace: 'normal',
      wordBreak: 'break-word',
      fmt: (v, row) => v ?? row.entity_name ?? '-',
    },
    {
      label: 'Ledger Currency',
      key: 'ledger_currency',
      align: 'center',
      minWidth: '90px',
      fmt: v => v ?? '-',
      groupEnd: true,
    },
    {
      label: 'MTD',
      key: 'sales_ptd_ledger_currency',
      align: 'right',
      minWidth: '120px',
      isCurrency: true, fmt: v => v != null ? fmtCurrency(v) : '-',
      noTotal: true,
    },
    {
      label: 'YTD',
      key: 'sales_ytd_ledger_currency',
      align: 'right',
      minWidth: '120px',
      isCurrency: true, fmt: v => v != null ? fmtCurrency(v) : '-',
      groupEnd: true,
      noTotal: true,
    },
    {
      label: 'MTD',
      key: 'sales_ptd',
      align: 'right',
      minWidth: '105px',
      isCurrency: true,
      fmt: (v, row, fmtFn = fmtCurrency) => {
        const val = v ?? row?.sales_ptd_aed;
        return val != null ? fmtFn(val) : '-';
      },
      totalFn: (rows, fmtFn = fmtCurrency) => fmtFn(rows.reduce((s, r) => s + (Number(r.sales_ptd ?? r.sales_ptd_aed) || 0), 0)),
    },
    {
      label: 'YTD',
      key: 'sales_ytd',
      align: 'right',
      minWidth: '105px',
      isCurrency: true,
      fmt: (v, row, fmtFn = fmtCurrency) => {
        const val = v ?? row?.sales_ytd_aed;
        return val != null ? fmtFn(val) : '-';
      },
      groupEnd: true,
      totalFn: (rows, fmtFn = fmtCurrency) => fmtFn(rows.reduce((s, r) => s + (Number(r.sales_ytd ?? r.sales_ytd_aed) || 0), 0)),
    },
    {
      label: 'MTD',
      key: 'target_sales_ptd',
      align: 'right',
      minWidth: '105px',
      isCurrency: true,
      fmt: (v, row, fmtFn = fmtCurrency) => (v != null) ? fmtFn(v) : '-',
      totalFn: (rows, fmtFn = fmtCurrency) => {
        const sum = rows.reduce((s, r) => s + (Number(r.target_sales_ptd) || 0), 0);
        return sum > 0 ? fmtFn(sum) : '-';
      },
    },
    {
      label: 'YTD',
      key: 'target_sales_ytd',
      align: 'right',
      minWidth: '105px',
      isCurrency: true,
      fmt: (v, row, fmtFn = fmtCurrency) => (v != null) ? fmtFn(v) : '-',
      groupEnd: true,
      totalFn: (rows, fmtFn = fmtCurrency) => {
        const sum = rows.reduce((s, r) => s + (Number(r.target_sales_ytd) || 0), 0);
        return sum > 0 ? fmtFn(sum) : '-';
      },
    },
    {
      label: 'MTD %',
      key: 'variance_target_ptd_pct',
      align: 'right',
      minWidth: '90px',
      fmt: (v, row) => {
        if (v != null && !isNaN(v)) return fmtPctCol(v, 1);
        const rawSales = row?.sales_ptd ?? row?.sales_ptd_aed;
        if (row && rawSales != null && row.target_sales_ptd) {
          const s = Number(rawSales) || 0;
          const t = Number(row.target_sales_ptd) || 0;
          if (t !== 0) return fmtPctCol(((s - t) / Math.abs(t)) * 100, 1);
        }
        return '-';
      },
      totalFn: rows => {
        const s = rows.reduce((acc, r) => acc + (Number(r.sales_ptd ?? r.sales_ptd_aed) || 0), 0);
        const t = rows.reduce((acc, r) => acc + (Number(r.target_sales_ptd) || 0), 0);
        if (!t) return '-';
        return fmtPctCol(((s - t) / Math.abs(t)) * 100, 1);
      }
    },
    {
      label: 'YTD %',
      key: 'variance_target_ytd_pct',
      align: 'right',
      minWidth: '90px',
      groupEnd: true,
      fmt: (v, row) => {
        if (v != null && !isNaN(v)) return fmtPctCol(v, 1);
        const rawSales = row?.sales_ytd ?? row?.sales_ytd_aed;
        if (row && rawSales != null && row.target_sales_ytd) {
          const s = Number(rawSales) || 0;
          const t = Number(row.target_sales_ytd) || 0;
          if (t !== 0) return fmtPctCol(((s - t) / Math.abs(t)) * 100, 1);
        }
        return '-';
      },
      totalFn: rows => {
        const s = rows.reduce((acc, r) => acc + (Number(r.sales_ytd ?? r.sales_ytd_aed) || 0), 0);
        const t = rows.reduce((acc, r) => acc + (Number(r.target_sales_ytd) || 0), 0);
        if (!t) return '-';
        return fmtPctCol(((s - t) / Math.abs(t)) * 100, 1);
      }
    },
    {
      label: '% Share',
      key: 'percentage',
      align: 'right',
      minWidth: '85px',
      fmt: v => fmtPctCol(v, 2),
      totalFn: rows => fmtPctCol(rows.reduce((s, r) => s + (Number(r.percentage) || 0), 0), 2)
    },
  ];

  const parentDivisionHeaderGroups = [
    { label: '', colSpan: 1 },
    { label: `Sales Revenue (${currentCurrency})`, colSpan: 2 },
    { label: `Target Revenue (${currentCurrency})`, colSpan: 2 },
    { label: 'Variance vs Target', colSpan: 2 },
    { label: '', colSpan: 1 }
  ];

  const parentDivisionCols = [
    { label: 'Parent Division', key: 'parent_division',       align: 'left', minWidth: '120px', whiteSpace: 'normal', fmt: (v, row) => v ?? row.division_name ?? '-', groupEnd: true },
    { label: 'MTD',             key: 'sales_ptd',             align: 'right', minWidth: '105px', isCurrency: true, fmt: (v, row, fmtFn = fmtCurrency) => { const val = v ?? row?.sales_ptd_aed; return val != null ? fmtFn(val) : '-'; },
      totalFn: (rows, fmtFn = fmtCurrency) => fmtFn(rows.reduce((s, r) => s + (Number(r.sales_ptd ?? r.sales_ptd_aed) || 0), 0)),
    },
    { label: 'YTD',             key: 'sales_ytd',             align: 'right', minWidth: '105px', isCurrency: true, fmt: (v, row, fmtFn = fmtCurrency) => { const val = v ?? row?.sales_ytd_aed; return val != null ? fmtFn(val) : '-'; }, groupEnd: true,
      totalFn: (rows, fmtFn = fmtCurrency) => fmtFn(rows.reduce((s, r) => s + (Number(r.sales_ytd ?? r.sales_ytd_aed) || 0), 0)),
    },
    { label: 'MTD',             key: 'target_sales_ptd',      align: 'right', minWidth: '105px', isCurrency: true, fmt: (v, row, fmtFn = fmtCurrency) => (v != null) ? fmtFn(v) : '-',
      totalFn: (rows, fmtFn = fmtCurrency) => {
        const sum = rows.reduce((s, r) => s + (Number(r.target_sales_ptd) || 0), 0);
        return sum > 0 ? fmtFn(sum) : '-';
      },
    },
    { label: 'YTD',             key: 'target_sales_ytd',      align: 'right', minWidth: '105px', isCurrency: true, fmt: (v, row, fmtFn = fmtCurrency) => (v != null) ? fmtFn(v) : '-', groupEnd: true,
      totalFn: (rows, fmtFn = fmtCurrency) => {
        const sum = rows.reduce((s, r) => s + (Number(r.target_sales_ytd) || 0), 0);
        return sum > 0 ? fmtFn(sum) : '-';
      },
    },
    { label: 'MTD %',           key: 'variance_target_ptd_pct', align: 'right', minWidth: '90px',
      fmt: (v, row) => {
        if (v != null && !isNaN(v)) return fmtPctCol(v, 1);
        const rawSales = row?.sales_ptd ?? row?.sales_ptd_aed;
        if (row && rawSales != null && row.target_sales_ptd) {
          const s = Number(rawSales) || 0;
          const t = Number(row.target_sales_ptd) || 0;
          if (t !== 0) return fmtPctCol(((s - t) / Math.abs(t)) * 100, 1);
        }
        return '-';
      },
      totalFn: rows => {
        const s = rows.reduce((acc, r) => acc + (Number(r.sales_ptd ?? r.sales_ptd_aed) || 0), 0);
        const t = rows.reduce((acc, r) => acc + (Number(r.target_sales_ptd) || 0), 0);
        if (!t) return '-';
        return fmtPctCol(((s - t) / Math.abs(t)) * 100, 1);
      }
    },
    { label: 'YTD %',           key: 'variance_target_ytd_pct', align: 'right', minWidth: '90px', groupEnd: true,
      fmt: (v, row) => {
        if (v != null && !isNaN(v)) return fmtPctCol(v, 1);
        const rawSales = row?.sales_ytd ?? row?.sales_ytd_aed;
        if (row && rawSales != null && row.target_sales_ytd) {
          const s = Number(rawSales) || 0;
          const t = Number(row.target_sales_ytd) || 0;
          if (t !== 0) return fmtPctCol(((s - t) / Math.abs(t)) * 100, 1);
        }
        return '-';
      },
      totalFn: rows => {
        const s = rows.reduce((acc, r) => acc + (Number(r.sales_ytd ?? r.sales_ytd_aed) || 0), 0);
        const t = rows.reduce((acc, r) => acc + (Number(r.target_sales_ytd) || 0), 0);
        if (!t) return '-';
        return fmtPctCol(((s - t) / Math.abs(t)) * 100, 1);
      }
    },
    { label: '% Share',         key: 'percentage',            align: 'right', minWidth: '85px', fmt: v => fmtPctCol(v, 2),
      totalFn: rows => fmtPctCol(rows.reduce((s, r) => s + (Number(r.percentage) || 0), 0), 2)
    },
  ];

  const parentDivisionMoMCols = [
    { label: 'Parent Division', key: 'parent_division', align: 'left', minWidth: '140px', whiteSpace: 'normal', fmt: (v, row) => v ?? row.division_name ?? '-', groupEnd: true },
    { label: 'Jan', key: 'jan', align: 'right', minWidth: '95px', isCurrency: true, fmt: (v, _r, fmtFn = fmtCurrency) => (v != null) ? fmtFn(v) : '-', totalFn: (rows, fmtFn = fmtCurrency) => rows.every(r => r.jan == null) ? '—' : fmtFn(rows.reduce((s, r) => s + (Number(r.jan) || 0), 0)) },
    { label: 'Feb', key: 'feb', align: 'right', minWidth: '95px', isCurrency: true, fmt: (v, _r, fmtFn = fmtCurrency) => (v != null) ? fmtFn(v) : '-', totalFn: (rows, fmtFn = fmtCurrency) => rows.every(r => r.feb == null) ? '—' : fmtFn(rows.reduce((s, r) => s + (Number(r.feb) || 0), 0)) },
    { label: 'Mar', key: 'mar', align: 'right', minWidth: '95px', isCurrency: true, fmt: (v, _r, fmtFn = fmtCurrency) => (v != null) ? fmtFn(v) : '-', totalFn: (rows, fmtFn = fmtCurrency) => rows.every(r => r.mar == null) ? '—' : fmtFn(rows.reduce((s, r) => s + (Number(r.mar) || 0), 0)) },
    { label: 'Apr', key: 'apr', align: 'right', minWidth: '95px', isCurrency: true, fmt: (v, _r, fmtFn = fmtCurrency) => (v != null) ? fmtFn(v) : '-', totalFn: (rows, fmtFn = fmtCurrency) => rows.every(r => r.apr == null) ? '—' : fmtFn(rows.reduce((s, r) => s + (Number(r.apr) || 0), 0)) },
    { label: 'May', key: 'may', align: 'right', minWidth: '95px', isCurrency: true, fmt: (v, _r, fmtFn = fmtCurrency) => (v != null) ? fmtFn(v) : '-', totalFn: (rows, fmtFn = fmtCurrency) => rows.every(r => r.may == null) ? '—' : fmtFn(rows.reduce((s, r) => s + (Number(r.may) || 0), 0)) },
    { label: 'Jun', key: 'jun', align: 'right', minWidth: '95px', isCurrency: true, fmt: (v, _r, fmtFn = fmtCurrency) => (v != null) ? fmtFn(v) : '-', totalFn: (rows, fmtFn = fmtCurrency) => rows.every(r => r.jun == null) ? '—' : fmtFn(rows.reduce((s, r) => s + (Number(r.jun) || 0), 0)) },
    { label: 'Jul', key: 'jul', align: 'right', minWidth: '95px', isCurrency: true, fmt: (v, _r, fmtFn = fmtCurrency) => (v != null) ? fmtFn(v) : '-', totalFn: (rows, fmtFn = fmtCurrency) => rows.every(r => r.jul == null) ? '—' : fmtFn(rows.reduce((s, r) => s + (Number(r.jul) || 0), 0)) },
    { label: 'Aug', key: 'aug', align: 'right', minWidth: '95px', isCurrency: true, fmt: (v, _r, fmtFn = fmtCurrency) => (v != null) ? fmtFn(v) : '-', totalFn: (rows, fmtFn = fmtCurrency) => rows.every(r => r.aug == null) ? '—' : fmtFn(rows.reduce((s, r) => s + (Number(r.aug) || 0), 0)) },
    { label: 'Sep', key: 'sep', align: 'right', minWidth: '95px', isCurrency: true, fmt: (v, _r, fmtFn = fmtCurrency) => (v != null) ? fmtFn(v) : '-', totalFn: (rows, fmtFn = fmtCurrency) => rows.every(r => r.sep == null) ? '—' : fmtFn(rows.reduce((s, r) => s + (Number(r.sep) || 0), 0)) },
    { label: 'Oct', key: 'oct', align: 'right', minWidth: '95px', isCurrency: true, fmt: (v, _r, fmtFn = fmtCurrency) => (v != null) ? fmtFn(v) : '-', totalFn: (rows, fmtFn = fmtCurrency) => rows.every(r => r.oct == null) ? '—' : fmtFn(rows.reduce((s, r) => s + (Number(r.oct) || 0), 0)) },
    { label: 'Nov', key: 'nov', align: 'right', minWidth: '95px', isCurrency: true, fmt: (v, _r, fmtFn = fmtCurrency) => (v != null) ? fmtFn(v) : '-', totalFn: (rows, fmtFn = fmtCurrency) => rows.every(r => r.nov == null) ? '—' : fmtFn(rows.reduce((s, r) => s + (Number(r.nov) || 0), 0)) },
    { label: 'Dec', key: 'dec', align: 'right', minWidth: '95px', isCurrency: true, fmt: (v, _r, fmtFn = fmtCurrency) => (v != null) ? fmtFn(v) : '-', groupEnd: true, totalFn: (rows, fmtFn = fmtCurrency) => rows.every(r => r.dec == null) ? '—' : fmtFn(rows.reduce((s, r) => s + (Number(r.dec) || 0), 0)) },
    { label: 'Total', key: 'total', align: 'right', minWidth: '120px', isCurrency: true, fmt: (v, row, fmtFn = fmtCurrency) => { const val = v ?? row?.total_revenue ?? row?.total_aed; return val != null ? fmtFn(val) : '-'; }, totalFn: (rows, fmtFn = fmtCurrency) => rows.every(r => (r.total ?? r.total_revenue ?? r.total_aed) == null) ? '—' : fmtFn(rows.reduce((s, r) => s + (Number(r.total ?? r.total_revenue ?? r.total_aed) || 0), 0)) },
  ];

  const parentDivisionMoMHeaderGroups = [
    { label: '', colSpan: 1 },
    { label: 'Monthly Sales Revenue', colSpan: 12 },
    { label: '', colSpan: 1 },
  ];

  // Consolidated View (Full details per sub-division)
  const subDivisionHeaderGroups = [
    { label: '', colSpan: 4 },
    { label: 'Sales Revenue – Ledger Currency', colSpan: 2 },
    { label: `Sales Revenue (${currentCurrency})`, colSpan: 2 },
    { label: `Target Revenue (${currentCurrency})`, colSpan: 2 },
    { label: 'Variance', colSpan: 2 },
    { label: '', colSpan: 1 }
  ];

  const subdivisionCols = [
    { label: 'Sub-Division',                 key: 'subdivision',               align: 'left', minWidth: '100px', whiteSpace: 'normal', fmt: (v, row) => v ?? row?.subdivision_name ?? row?.name ?? '-', noTotal: true },
    { label: 'Parent Division',              key: 'parent_division',           align: 'left', minWidth: '100px', whiteSpace: 'normal', fmt: (v, row) => v ?? row?.division_name ?? '-', noTotal: true },
    { label: 'Legal Entity',                 key: 'legal_entity',              align: 'left', minWidth: '85px',  whiteSpace: 'normal', fmt: (v, row) => v ?? row?.entity_name ?? '-', noTotal: true },
    { label: 'Ledger Currency',              key: 'ledger_currency',           align: 'center', minWidth: '85px', fmt: v => v ?? '-', noTotal: true },
    { label: 'MTD',                          key: 'sales_ptd_ledger_currency', align: 'right', minWidth: '105px', isCurrency: true, fmt: (v, _r, fmtFn = fmtCurrency) => v != null ? fmtFn(v) : '-', noTotal: true },
    { label: 'YTD',                          key: 'sales_ytd_ledger_currency', align: 'right', minWidth: '105px', isCurrency: true, fmt: (v, _r, fmtFn = fmtCurrency) => v != null ? fmtFn(v) : '-', groupEnd: true, noTotal: true },
    { label: 'MTD',                          key: 'sales_ptd',                 align: 'right', minWidth: '105px', isCurrency: true, fmt: (v, row, fmtFn = fmtCurrency) => { const val = v ?? row?.sales_ptd_aed; return val != null ? fmtFn(val) : '-'; },
      totalFn: (rows, fmtFn = fmtCurrency) => fmtFn(rows.reduce((s, r) => s + (Number(r.sales_ptd ?? r.sales_ptd_aed) || 0), 0)),
    },
    { label: 'YTD',                          key: 'sales_ytd',                 align: 'right', minWidth: '105px', isCurrency: true, fmt: (v, row, fmtFn = fmtCurrency) => { const val = v ?? row?.sales_ytd_aed; return val != null ? fmtFn(val) : '-'; }, groupEnd: true,
      totalFn: (rows, fmtFn = fmtCurrency) => fmtFn(rows.reduce((s, r) => s + (Number(r.sales_ytd ?? r.sales_ytd_aed) || 0), 0)),
    },
    { label: 'MTD',                          key: 'target_sales_ptd',          align: 'right', minWidth: '105px', isCurrency: true, fmt: (v, _r, fmtFn = fmtCurrency) => (v != null) ? fmtFn(v) : '-',
      totalFn: (rows, fmtFn = fmtCurrency) => {
        const sum = rows.reduce((s, r) => s + (Number(r.target_sales_ptd) || 0), 0);
        return sum > 0 ? fmtFn(sum) : '-';
      },
    },
    { label: 'YTD',                          key: 'target_sales_ytd',          align: 'right', minWidth: '105px', isCurrency: true, fmt: (v, _r, fmtFn = fmtCurrency) => (v != null) ? fmtFn(v) : '-', groupEnd: true,
      totalFn: (rows, fmtFn = fmtCurrency) => {
        const sum = rows.reduce((s, r) => s + (Number(r.target_sales_ytd) || 0), 0);
        return sum > 0 ? fmtFn(sum) : '-';
      },
    },
    { label: 'MTD %',                        key: 'variance_target_ptd_pct',   align: 'right', minWidth: '90px',
      fmt: (v, row) => {
        if (v != null && !isNaN(v)) return fmtPctCol(v, 1);
        const rawSales = row?.sales_ptd ?? row?.sales_ptd_aed;
        if (row && rawSales != null && row.target_sales_ptd) {
          const s = Number(rawSales) || 0;
          const t = Number(row.target_sales_ptd) || 0;
          if (t !== 0) return fmtPctCol(((s - t) / Math.abs(t)) * 100, 1);
        }
        return '-';
      },
      totalFn: rows => {
        const s = rows.reduce((acc, r) => acc + (Number(r.sales_ptd ?? r.sales_ptd_aed) || 0), 0);
        const t = rows.reduce((acc, r) => acc + (Number(r.target_sales_ptd) || 0), 0);
        if (!t) return '-';
        return fmtPctCol(((s - t) / Math.abs(t)) * 100, 1);
      }
    },
    { label: 'YTD %',                        key: 'variance_target_ytd_pct',   align: 'right', minWidth: '90px', groupEnd: true,
      fmt: (v, row) => {
        if (v != null && !isNaN(v)) return fmtPctCol(v, 1);
        const rawSales = row?.sales_ytd ?? row?.sales_ytd_aed;
        if (row && rawSales != null && row.target_sales_ytd) {
          const s = Number(rawSales) || 0;
          const t = Number(row.target_sales_ytd) || 0;
          if (t !== 0) return fmtPctCol(((s - t) / Math.abs(t)) * 100, 1);
        }
        return '-';
      },
      totalFn: rows => {
        const s = rows.reduce((acc, r) => acc + (Number(r.sales_ytd ?? r.sales_ytd_aed) || 0), 0);
        const t = rows.reduce((acc, r) => acc + (Number(r.target_sales_ytd) || 0), 0);
        if (!t) return '-';
        return fmtPctCol(((s - t) / Math.abs(t)) * 100, 1);
      }
    },
    { label: '% Share',                      key: 'percentage',                align: 'right', minWidth: '85px', fmt: v => fmtPctCol(v, 2),
      totalFn: rows => fmtPctCol(rows.reduce((s, r) => s + (Number(r.percentage) || 0), 0), 2)
    },
  ];

  const trendCols = [
    {
      label: 'Period',
      key: 'period',
      align: 'left',
      minWidth: '95px',
      fmt: (v, r) => v || r.period_name || '—',
      noTotal: false,
    },
    {
      label: 'SALES (MTD)',
      key: 'sales',
      align: 'right',
      minWidth: '130px',
      isCurrency: true,
      fmt: (v, _r, fmtFn = fmtCurrency) => v != null ? fmtFn(v) : '—',
      totalFn: (rows, fmtFn = fmtCurrency) => fmtFn(rows.reduce((s, r) => s + (Number(r.sales) || 0), 0)),
    },
    {
      label: 'TARGET SALES (MTD)',
      key: 'target_sales',
      align: 'right',
      minWidth: '140px',
      isCurrency: true,
      fmt: (v, _r, fmtFn = fmtCurrency) => (v != null && Number(v) > 0) ? fmtFn(v) : '—',
      totalFn: (rows, fmtFn = fmtCurrency) => {
        const s = rows.reduce((acc, r) => acc + (Number(r.target_sales) || 0), 0);
        return s > 0 ? fmtFn(s) : '—';
      },
    },
    {
      label: 'PREVIOUS YEAR SALES (MTD)',
      key: 'sales_py',
      align: 'right',
      minWidth: '150px',
      isCurrency: true,
      fmt: (v, _r, fmtFn = fmtCurrency) => (v != null && Number(v) > 0) ? fmtFn(v) : '—',
      totalFn: (rows, fmtFn = fmtCurrency) => {
        const s = rows.reduce((acc, r) => acc + (Number(r.sales_py) || 0), 0);
        return s > 0 ? fmtFn(s) : '—';
      },
    },
    {
      label: 'VARIANCE % (VS PY)',
      key: 'variance_py_pct',
      align: 'right',
      minWidth: '130px',
      fmt: (v, row) => {
        if (v == null || !row.sales_py || Number(row.sales_py) === 0) return '—';
        const num = Number(v);
        const isPos = num >= 0;
        return (
          <span style={{ color: isPos ? '#16a34a' : '#ef4444', fontWeight: 600 }}>
            {isPos ? '▲ +' : '▼ '}{Math.abs(num).toFixed(1)}%
          </span>
        );
      },
      totalFn: rows => {
        const cy = rows.reduce((s, r) => s + (Number(r.sales) || 0), 0);
        const py = rows.reduce((s, r) => s + (Number(r.sales_py) || 0), 0);
        if (!py) return '—';
        const pct = ((cy - py) / Math.abs(py)) * 100;
        const isPos = pct >= 0;
        return (
          <span style={{ color: isPos ? '#16a34a' : '#ef4444', fontWeight: 700 }}>
            {isPos ? '▲ +' : '▼ '}{Math.abs(pct).toFixed(1)}%
          </span>
        );
      }
    },
    {
      label: 'VARIANCE % (VS TARGET)',
      key: 'variance_target_pct',
      align: 'right',
      minWidth: '140px',
      fmt: (v, row) => {
        if (v == null || !row.target_sales || Number(row.target_sales) === 0) return '—';
        const num = Number(v);
        const isPos = num >= 0;
        return (
          <span style={{ color: isPos ? '#16a34a' : '#ef4444', fontWeight: 600 }}>
            {isPos ? '▲ +' : '▼ '}{Math.abs(num).toFixed(1)}%
          </span>
        );
      },
      totalFn: rows => {
        const cy = rows.reduce((s, r) => s + (Number(r.sales) || 0), 0);
        const tgt = rows.reduce((s, r) => s + (Number(r.target_sales) || 0), 0);
        if (!tgt) return '—';
        const pct = ((cy - tgt) / Math.abs(tgt)) * 100;
        const isPos = pct >= 0;
        return (
          <span style={{ color: isPos ? '#16a34a' : '#ef4444', fontWeight: 700 }}>
            {isPos ? '▲ +' : '▼ '}{Math.abs(pct).toFixed(1)}%
          </span>
        );
      }
    },
  ];

  const customerSummaryCols = [
    { label: 'Customer Name',       key: 'customer_name',           align: 'left', width: '220px', maxWidth: '220px', minWidth: '130px', whiteSpace: 'normal', noTotal: true },
    { label: 'Account No.',         key: 'customer_account_number', align: 'left', minWidth: '95px', fmt: v => v ?? '-', noTotal: true },
    { label: 'Legal Entity',        key: 'legal_entity',            align: 'left', minWidth: '120px', whiteSpace: 'normal', fmt: (v, row) => { const x = row.legal_entities || row.legal_entity; return Array.isArray(x) ? x.join(', ') : (x ?? '—'); }, noTotal: true },
    { label: 'Parent Division',     key: 'parent_division',         align: 'left', minWidth: '120px', whiteSpace: 'normal', fmt: (v, row) => { const x = row.parent_divisions || row.parent_division; return Array.isArray(x) ? x.join(', ') : (x ?? '—'); }, noTotal: true },
    { label: `Sales Revenue (${currentCurrency})`, key: 'sales',                    align: 'right', isCurrency: true, fmt: (v, r, fmtFn = fmtCurrency) => fmtFn(v ?? r?.sales_aed),
      totalFn: (rows, fmtFn = fmtCurrency) => fmtFn(rows.reduce((s, r) => s + (Number(r.sales ?? r.sales_aed) || 0), 0))
    },
    { label: `Gross Margin (${currentCurrency})`,  key: 'gross_margin',             align: 'right', isCurrency: true, fmt: (v, r, fmtFn = fmtCurrency) => fmtFn(v ?? r?.gross_margin_aed),
      totalFn: (rows, fmtFn = fmtCurrency) => fmtFn(rows.reduce((s, r) => s + (Number(r.gross_margin ?? r.gross_margin_aed) || 0), 0))
    },
    { label: 'Gross Margin %',      key: 'gross_margin_pct',        align: 'right',
      fmt: (v, row) => {
        if (!row) return '-';
        const s = Number(row.sales ?? row.sales_aed) || 0;
        const gm = Number(row.gross_margin ?? row.gross_margin_aed) || 0;
        if (s === 0) return '-';
        return fmtP2((gm / s) * 100);
     }, noTotal: true
    },
    { label: '% Share of Sales',    key: 'percentage',              align: 'right', fmt: v => fmtPctCol(v, 2), noTotal: true },
  ];

  const customerDetailCols = [
    { label: 'Account Number',   key: 'customer_account_number', align: 'left', minWidth: '95px' },
    { label: 'Customer Name',    key: 'customer_name',           align: 'left', width: '220px', maxWidth: '220px', minWidth: '130px', whiteSpace: 'normal' },
    { label: 'Type',             key: 'customer_type',           align: 'center', minWidth: '85px', fmt: v => v ?? '—' },
    { label: 'Sales Category',   key: 'sales_category',          align: 'left',   minWidth: '110px', whiteSpace: 'normal', fmt: v => v ?? '—' },
    { label: 'Legal Entity',     key: 'legal_entity',            align: 'left', minWidth: '120px', whiteSpace: 'normal' },
    { label: 'Parent Division',  key: 'parent_division',         align: 'left', minWidth: '120px', whiteSpace: 'normal', fmt: v => v ?? '—' },
    { label: 'Ledger Currency',  key: 'ledger_currency',         align: 'center', fmt: (v) => v ?? '—' },
    { label: 'Sales in Ledger Currency', key: 'sales_ledger_currency', align: 'right', noTotal: true,
      fmt: (v, row) => {
        const cur = row.ledger_currency || '';
        return (v !== null && v !== undefined)
          ? `${cur} ${Number(v).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`.trim()
          : '—';
      }
    },
    { label: `Revenue (${rc})`,  key: 'sales',                   align: 'right', isCurrency: true, fmt: fmtCurrency },
    // Gross Margin currency treatment under review — not changing
    { label: 'Gross Margin',     key: 'gross_margin',            align: 'right', isCurrency: true, fmt: fmtCurrency },
    { label: '% Share',          key: 'contribution_pct',        align: 'right', fmt: v => fmtPctCol(v, 2) },
  ];

  // Salesman View All — aggregated (13 cols grouped: 5 dims, 3 Achievement, 3 Target, 2 Variance)
  const fmtC2 = (v) => {
    if (v == null || isNaN(v) || v === '') return '—';
    return Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };
  const fmtP2 = (v) => {
    if (v == null || isNaN(v) || v === '') return '—';
    return `${Number(v).toFixed(2)}%`;
  };
  const isTargetApplicable = (row) => row.target_applicable !== false && row.has_salesman_target !== false;

  const salesmanSummaryCols = [
    {
      label: 'Salesperson',
      key: 'salesman_name',
      align: 'left',
      minWidth: '130px',
      whiteSpace: 'normal',
      fmt: (v, row) => v ?? row.sales_person ?? row.salesman ?? '—',
    },
    {
      label: 'Code',
      key: 'employee_id',
      align: 'center',
      minWidth: '75px',
      fmt: v => v ?? '—',
      noTotal: true,
    },
    {
      label: 'Legal Entity',
      key: 'legal_entity',
      align: 'left',
      minWidth: '120px',
      whiteSpace: 'normal',
      fmt: (v, row) => {
        const x = row.legal_entities || row.legal_entity;
        return Array.isArray(x) ? (x.length > 0 ? x.join(', ') : '—') : (x ?? '—');
      },
      noTotal: true,
    },
    {
      label: 'Parent Division',
      key: 'parent_division',
      align: 'left',
      minWidth: '120px',
      whiteSpace: 'normal',
      fmt: (v, row) => {
        const x = row.parent_divisions || row.parent_division;
        return Array.isArray(x) ? (x.length > 0 ? x.join(', ') : '—') : (x ?? '—');
      },
      noTotal: true,
    },
    {
      label: 'Sub-Division',
      key: 'subdivision',
      align: 'left',
      minWidth: '120px',
      whiteSpace: 'normal',
      fmt: (v, row) => {
        const x = row.subdivisions || row.subdivision;
        return Array.isArray(x) ? (x.length > 0 ? x.join(', ') : '—') : (x ?? '—');
      },
      noTotal: true,
      groupEnd: true,
    },
    // Achievement (Actuals)
    {
      label: `Sales (${rc})`,
      key: 'sales',
      align: 'right',
      minWidth: '115px',
      isCurrency: true,
      fmt: (v, row, fmtFn = fmtC2) => fmtFn(v ?? row.sales_ptd ?? row.sales_aed ?? row.sales_ptd_aed),
      totalFn: (rows, fmtFn = fmtC2) => fmtFn(rows.reduce((s, r) => s + (Number(r.sales ?? r.sales_ptd ?? r.sales_aed ?? r.sales_ptd_aed) || 0), 0)),
    },
    {
      label: `GM (${rc})`,
      key: 'gross_margin',
      align: 'right',
      minWidth: '115px',
      isCurrency: true,
      fmt: (v, row, fmtFn = fmtC2) => fmtFn(v ?? row.gross_margin_ptd ?? row.gross_margin_aed ?? row.gross_margin_ptd_aed),
      totalFn: (rows, fmtFn = fmtC2) => fmtFn(rows.reduce((s, r) => s + (Number(r.gross_margin ?? r.gross_margin_ptd ?? r.gross_margin_aed ?? r.gross_margin_ptd_aed) || 0), 0)),
    },
    {
      label: 'GM %',
      key: 'gross_margin_pct',
      align: 'right',
      minWidth: '85px',
      groupEnd: true,
      fmt: (v, row) => fmtP2(v ?? row.gross_margin_ptd_pct),
      totalFn: rows => {
        const totalSales = rows.reduce((s, r) => s + (Number(r.sales ?? r.sales_ptd ?? r.sales_aed ?? r.sales_ptd_aed) || 0), 0);
        const totalGm = rows.reduce((s, r) => s + (Number(r.gross_margin ?? r.gross_margin_ptd ?? r.gross_margin_aed ?? r.gross_margin_ptd_aed) || 0), 0);
        if (totalSales > 0) return fmtP2((totalGm / totalSales) * 100);
        return '—';
      },
    },
    // Target
    {
      label: 'Target Sales',
      key: 'target_sales_ptd',
      align: 'right',
      minWidth: '115px',
      isCurrency: true,
      fmt: (v, row, fmtFn = fmtC2) => {
        if (!isTargetApplicable(row)) return '—';
        return fmtFn(v ?? row.target_sales_ptd_aed ?? row.target_sales_aed ?? row.sales_target);
      },
      totalFn: (rows, fmtFn = fmtC2) => {
        const validRows = rows.filter(isTargetApplicable);
        if (validRows.length === 0) return '—';
        return fmtFn(validRows.reduce((s, r) => s + (Number(r.target_sales_ptd ?? r.target_sales_ptd_aed ?? r.target_sales_aed ?? r.sales_target) || 0), 0));
      },
    },
    {
      label: 'Target GM',
      key: 'target_gross_margin_ptd',
      align: 'right',
      minWidth: '115px',
      isCurrency: true,
      fmt: (v, row, fmtFn = fmtC2) => {
        if (!isTargetApplicable(row)) return '—';
        return fmtFn(v ?? row.target_gross_margin_ptd_aed ?? row.target_gm_aed ?? row.target_gross_margin ?? row.gm_target);
      },
      totalFn: (rows, fmtFn = fmtC2) => {
        const validRows = rows.filter(isTargetApplicable);
        if (validRows.length === 0) return '—';
        return fmtFn(validRows.reduce((s, r) => s + (Number(r.target_gross_margin_ptd ?? r.target_gross_margin_ptd_aed ?? r.target_gm_aed ?? r.target_gross_margin ?? r.gm_target) || 0), 0));
      },
    },
    {
      label: 'Target GM %',
      key: 'target_gross_margin_pct',
      align: 'right',
      minWidth: '95px',
      groupEnd: true,
      fmt: (v, row) => {
        if (!isTargetApplicable(row)) return '—';
        return fmtP2(v ?? row.target_gross_margin_pct ?? row.target_gm_pct);
      },
      totalFn: rows => {
        const validRows = rows.filter(isTargetApplicable);
        if (validRows.length === 0) return '—';
        const totalSales = validRows.reduce((s, r) => s + (Number(r.target_sales_ptd ?? r.target_sales_ptd_aed ?? r.target_sales_aed ?? r.sales_target) || 0), 0);
        const totalGm = validRows.reduce((s, r) => s + (Number(r.target_gross_margin_ptd ?? r.target_gross_margin_ptd_aed ?? r.target_gm_aed ?? r.target_gross_margin ?? r.gm_target) || 0), 0);
        if (totalSales > 0) return fmtP2((totalGm / totalSales) * 100);
        return '—';
      },
    },
    // Variance (rely completely on backend values if possible, with % variance against target in brackets)
    {
      label: 'Sales',
      key: 'variance_target_ptd',
      align: 'right',
      minWidth: '140px',
      fmt: (v, row, fmtFn = fmtC2) => {
        if (!isTargetApplicable(row)) return '—';
        let val = v ?? row.variance_target_ptd_aed ?? row.variance_target_sales ?? row.variance_sales_aed;
        const targetSales = Number(row.target_sales_ptd ?? row.target_sales_ptd_aed ?? row.target_sales_aed ?? row.sales_target ?? 0);
        if (val == null) {
          const actualSales = Number(row.sales ?? row.sales_ptd ?? row.sales_aed ?? row.sales_ptd_aed ?? 0);
          val = actualSales - targetSales;
        } else {
          val = Number(val);
        }
        const color = val < 0 ? '#ef4444' : val > 0 ? '#10b981' : '#64748b';
        let pct = null;
        if (row.variance_target_ptd_pct != null && !isNaN(row.variance_target_ptd_pct) && row.variance_target_ptd_pct !== '') {
          pct = Number(row.variance_target_ptd_pct);
        } else if (row.variance_target_sales_pct != null && !isNaN(row.variance_target_sales_pct) && row.variance_target_sales_pct !== '') {
          pct = Number(row.variance_target_sales_pct);
        } else if (row.variance_target_pct != null && !isNaN(row.variance_target_pct) && row.variance_target_pct !== '') {
          pct = Number(row.variance_target_pct);
        } else if (targetSales !== 0) {
          pct = (val / Math.abs(targetSales)) * 100;
        }

        const pctSign = pct != null && pct > 0 ? '+' : '';
        const pctText = (pct != null && isFinite(pct)) ? ` (${pctSign}${pct.toFixed(1)}%)` : '';

        return (
          <span style={{ color, fontWeight: 600, whiteSpace: 'nowrap' }}>
            {fmtFn(val)}
            {pctText && <span style={{ fontSize: '0.82em', fontWeight: 500, marginLeft: 4, opacity: 0.9 }}>{pctText}</span>}
          </span>
        );
      },
      totalFn: (rows, fmtFn = fmtC2) => {
        const validRows = rows.filter(isTargetApplicable);
        if (validRows.length === 0) return '—';
        const sumVar = validRows.reduce((s, r) => {
          let v = r.variance_target_ptd ?? r.variance_target_ptd_aed ?? r.variance_sales ?? r.variance_target_sales ?? r.variance_sales_aed;
          if (v == null) {
            const actualSales = Number(r.sales ?? r.sales_ptd ?? r.sales_aed ?? r.sales_ptd_aed ?? 0);
            const targetSales = Number(r.target_sales_ptd ?? r.target_sales_ptd_aed ?? r.target_sales_aed ?? r.sales_target ?? 0);
            v = actualSales - targetSales;
          }
          return s + (Number(v) || 0);
        }, 0);
        const sumTarget = validRows.reduce((s, r) => s + (Number(r.target_sales_ptd ?? r.target_sales_ptd_aed ?? r.target_sales_aed ?? r.sales_target) || 0), 0);
        const color = sumVar < 0 ? '#ef4444' : sumVar > 0 ? '#10b981' : '#64748b';
        let pctText = '';
        if (sumTarget !== 0) {
          const totalPct = (sumVar / Math.abs(sumTarget)) * 100;
          if (isFinite(totalPct)) {
            const sign = totalPct > 0 ? '+' : '';
            pctText = ` (${sign}${totalPct.toFixed(1)}%)`;
          }
        }
        return (
          <span style={{ color, fontWeight: 800, whiteSpace: 'nowrap' }}>
            {fmtFn(sumVar)}
            {pctText && <span style={{ fontSize: '0.82em', fontWeight: 600, marginLeft: 4, opacity: 0.9 }}>{pctText}</span>}
          </span>
        );
      },
    },
    {
      label: 'GM',
      key: 'variance_target_gross_margin_ptd',
      align: 'right',
      minWidth: '140px',
      fmt: (v, row, fmtFn = fmtC2) => {
        if (!isTargetApplicable(row)) return '—';
        let val = v ?? row.variance_target_gross_margin_ptd_aed ?? row.variance_target_gm ?? row.variance_gm_aed;
        const targetGm = Number(row.target_gross_margin_ptd ?? row.target_gross_margin_ptd_aed ?? row.target_gm_aed ?? row.target_gross_margin ?? row.gm_target ?? 0);
        if (val == null) {
          const actualGm = Number(row.gross_margin ?? row.gross_margin_ptd ?? row.gross_margin_aed ?? row.gross_margin_ptd_aed ?? 0);
          val = actualGm - targetGm;
        } else {
          val = Number(val);
        }
        const color = val < 0 ? '#ef4444' : val > 0 ? '#10b981' : '#64748b';
        let pct = null;
        if (row.variance_target_gross_margin_ptd_pct != null && !isNaN(row.variance_target_gross_margin_ptd_pct) && row.variance_target_gross_margin_ptd_pct !== '') {
          pct = Number(row.variance_target_gross_margin_ptd_pct);
        } else if (row.variance_target_gm_pct != null && !isNaN(row.variance_target_gm_pct) && row.variance_target_gm_pct !== '') {
          pct = Number(row.variance_target_gm_pct);
        } else if (targetGm !== 0) {
          pct = (val / Math.abs(targetGm)) * 100;
        }

        const pctSign = pct != null && pct > 0 ? '+' : '';
        const pctText = (pct != null && isFinite(pct)) ? ` (${pctSign}${pct.toFixed(1)}%)` : '';

        return (
          <span style={{ color, fontWeight: 600, whiteSpace: 'nowrap' }}>
            {fmtFn(val)}
            {pctText && <span style={{ fontSize: '0.82em', fontWeight: 500, marginLeft: 4, opacity: 0.9 }}>{pctText}</span>}
          </span>
        );
      },
      totalFn: (rows, fmtFn = fmtC2) => {
        const validRows = rows.filter(isTargetApplicable);
        if (validRows.length === 0) return '—';
        const sumVar = validRows.reduce((s, r) => {
          let v = r.variance_target_gross_margin_ptd ?? r.variance_target_gross_margin_ptd_aed ?? r.variance_gm ?? r.variance_target_gm ?? r.variance_gm_aed;
          if (v == null) {
            const actualGm = Number(r.gross_margin ?? r.gross_margin_ptd ?? r.gross_margin_aed ?? r.gross_margin_ptd_aed ?? 0);
            const targetGm = Number(r.target_gross_margin_ptd ?? r.target_gross_margin_ptd_aed ?? r.target_gm_aed ?? r.target_gross_margin ?? r.gm_target) || 0;
            v = actualGm - targetGm;
          }
          return s + (Number(v) || 0);
        }, 0);
        const sumTarget = validRows.reduce((s, r) => s + (Number(r.target_gross_margin_ptd ?? r.target_gross_margin_ptd_aed ?? r.target_gm_aed ?? r.target_gross_margin ?? r.gm_target) || 0), 0);
        const color = sumVar < 0 ? '#ef4444' : sumVar > 0 ? '#10b981' : '#64748b';
        let pctText = '';
        if (sumTarget !== 0) {
          const totalPct = (sumVar / Math.abs(sumTarget)) * 100;
          if (isFinite(totalPct)) {
            const sign = totalPct > 0 ? '+' : '';
            pctText = ` (${sign}${totalPct.toFixed(1)}%)`;
          }
        }
        return (
          <span style={{ color, fontWeight: 800, whiteSpace: 'nowrap' }}>
            {fmtFn(sumVar)}
            {pctText && <span style={{ fontSize: '0.82em', fontWeight: 600, marginLeft: 4, opacity: 0.9 }}>{pctText}</span>}
          </span>
        );
      },
    },
  ];

  // Header groups for salesman summary modal (2-row thead)
  const salesmanSummaryHeaderGroups = [
    { label: '', colSpan: 5 },
    { label: 'Achievement', colSpan: 3 },
    { label: 'Target', colSpan: 3 },
    { label: 'Variance', colSpan: 2 },
  ];

  // Salesman Detail drill-down — identical robust grouping and fields
  const salesmanDetailCols = salesmanSummaryCols;

  /* ────────────────────────────────────────────────────────────── */
  /*  RENDER                                                        */
  /* ────────────────────────────────────────────────────────────── */
  return (
    <ErrorBoundary name="SalesRevenueReport">
      <>
      {/* Shimmer keyframes */}
      <style>{`
        @keyframes shimmer {
          0%   { background-position: 200% 0; }
          100% { background-position: -200% 0; }
        }
        .modal-table-scroll::-webkit-scrollbar,
        .sr-table-scroll::-webkit-scrollbar { width: 14px; height: 14px; }
        .modal-table-scroll::-webkit-scrollbar-track,
        .sr-table-scroll::-webkit-scrollbar-track { background: #e2e8f0; border-radius: 6px; }
        .modal-table-scroll::-webkit-scrollbar-thumb,
        .sr-table-scroll::-webkit-scrollbar-thumb { background: #64748b; border-radius: 6px; border: 3px solid #e2e8f0; }
        .modal-table-scroll::-webkit-scrollbar-thumb:hover,
        .sr-table-scroll::-webkit-scrollbar-thumb:hover { background: #334155; }
      `}</style>

      <div className="animate-in" style={{
        padding: '20px 0 32px',
        background: C.bg, minHeight: '100%',
      }}>

        {/* ── Page Header ── */}
        <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 4 }}>
          <div>
            <h1 style={{ fontSize: '1.45rem', fontWeight: 800, color: C.navy, margin: 0, display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ fontSize: '1.3rem' }}>💹</span> Sales Revenue Dashboard
            </h1>
            <p style={{ fontSize: '0.78rem', color: C.slate, margin: '3px 0 0' }}>
              Track and analyze sales performance across all dimensions
              <br/><span style={{ background: '#f1f5f9', padding: '2px 8px', borderRadius: 4, display: 'inline-block', marginTop: 4, fontWeight: 600 }}>Viewing: {fmtDisplayDate(appliedFilters.fromDate)} to {fmtDisplayDate(appliedFilters.toDate)}</span>
              {dataAsOf && ` • Last Updated On: ${dataAsOf}`}
              &nbsp;|&nbsp;
              <span style={{ color: C.green, fontWeight: 700 }}>Currency: {currentCurrency}</span>
              &nbsp;|&nbsp;
              <span style={{ color: '#4f46e5', fontWeight: 700 }}>Fetched from Salesmen-wise Invoice Costing Report</span>
            </p>
          </div>
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          </div>
        </div>

        {/* ── Global API Connection Diagnostic Notice ── */}
        {Object.values(errors).some(Boolean) && (
          <div style={{
            background: 'rgba(239, 68, 68, 0.04)',
            border: '1px solid rgba(239, 68, 68, 0.25)',
            borderRadius: 12, padding: '14px 18px', marginBottom: 16,
            display: 'flex', gap: 4, alignItems: 'flex-start',
            boxShadow: '0 2px 8px rgba(239,68,68,0.04)',
          }}>
            <span style={{ fontSize: '1.25rem', marginTop: -2 }}>⚠️</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#991b1b', marginBottom: 4 }}>
                Data Fetch Error
              </div>
              <div style={{ fontSize: '0.74rem', color: '#7f1d1d', lineHeight: 1.5 }}>
                {Object.values(errors).filter(Boolean).map((e, i) => <div key={i}>{e}</div>)}
              </div>
            </div>
          </div>
        )}

        {/* ── Filter Options Error ── */}
        {errors.filters && (
          <div style={{ marginBottom: 12 }}>
            <ErrorBanner message={`Filter options: ${errors.filters}`} />
          </div>
        )}


        {/* ── Authorized Scope Banner (For Restricted Access Scope) ── */}
        {authorizedScope.isRestricted && (
          <div className="card" style={{ padding: '16px 20px', marginBottom: 16, backgroundColor: '#f8fafc', borderLeft: '4px solid #4f46e5' }}>
            <div style={{ display: 'flex', alignItems: 'center', marginBottom: 12 }}>
              <svg style={{ marginRight: 8 }} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#4f46e5" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>
              <span style={{ fontSize: '0.95rem', fontWeight: 700, color: '#1e293b' }}>Your Authorized Scope</span>
              <span style={{ fontSize: '0.75rem', color: '#64748b', marginLeft: 'auto' }}>Data shown is restricted to your assigned access scope.</span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '24px' }}>
              {authorizedScope.dimensions.map((dim) => (
                <div key={dim.key} style={{ display: 'flex', flexDirection: 'column' }}>
                  <span style={{ fontSize: '0.7rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 4 }}>{dim.label}</span>
                  <span style={{ fontSize: '0.9rem', fontWeight: 600, color: '#0f172a' }}>{dim.values.join(', ')}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Filter Bar (Fully Visible & Aligned at 100% Zoom) ── */}
        <div className="card" style={{
          padding: '10px 14px', marginBottom: 16,
          display: 'flex', alignItems: 'flex-end', gap: 6, flexWrap: 'wrap',
          overflow: 'visible'
        }}>

          {filterOptions.legalGroups && filterOptions.legalGroups.length > 0 && (
            <FilterField label="Legal Group">
              <MultiSelect options={filterOptions.legalGroups} value={filters.legalGroupId} onChange={v => updateFilter('legalGroupId', v)} style={{ width: 95 }} />
            </FilterField>
          )}

          {filterOptions.legalEntities.length > 0 && (
            <FilterField label="Legal Entity">
              <MultiSelect options={filterOptions.legalEntities} value={filters.legalEntityId} onChange={v => updateFilter('legalEntityId', v)} style={{ width: 95 }} />
            </FilterField>
          )}

          {filterOptions.parentDivs.length > 0 && (
            <FilterField label="Parent Division">
              <MultiSelect options={filterOptions.parentDivs} value={filters.parentDivisionId} onChange={v => updateFilter('parentDivisionId', v)} style={{ width: 98 }} />
            </FilterField>
          )}

          {(filterOptions.subDivs.length > 0 || (filters.subdivisionId && filters.subdivisionId[0] !== 'All')) && (
            <FilterField label="Sub-Division">
              <MultiSelect options={filterOptions.subDivs} value={filters.subdivisionId} onChange={v => updateFilter('subdivisionId', v)} style={{ width: 95 }} />
            </FilterField>
          )}

          {filterOptions.salesmen.length > 2 && (
            <FilterField label="Salesperson">
              <SearchableSalesmanSelect
                options={filterOptions.salesmen}
                value={filters.salesman}
                onChange={v => updateFilter('salesman', v)}
                disabled={filterOptions.salesmen.length <= 2}
                style={{ width: 105 }}
              />
            </FilterField>
          )}

          <FilterField label="Customer Type">
            <select
              id="filter-customerType"
              style={{ ...selStyle, width: 72, minWidth: 72, height: 32, padding: '0 16px 0 6px', fontSize: '0.78rem' }}
              value={filters.customerType}
              onChange={e => updateFilter('customerType', e.target.value)}
            >
              <option value="All">All</option>
              <option value="Internal">Internal</option>
              <option value="External">External</option>
            </select>
          </FilterField>

          <FilterField label="Sales Category">
            <MultiSelect
              options={filterOptions.salesCategories && filterOptions.salesCategories.length > 0 ? filterOptions.salesCategories : ['External Sales', 'RP Cross Sales', 'RP Duplicate Sales']}
              value={filters.salesCategories}
              onChange={v => updateFilter('salesCategories', v)}
              placeholder="All"
              style={{ width: 102 }}
            />
          </FilterField>

          <FilterField label="Reporting Currency">
            <select id="filter-currency" style={{ ...selStyle, width: 72, minWidth: 72, height: 32 }} value={filters.reportingCurrency} onChange={e => updateFilter('reportingCurrency', e.target.value)}>
              {filterOptions.reportingCurrencies.map(o => {
                const val = typeof o === 'object' ? (o.currency_code || o.currency) : o;
                return <option key={val} value={val}>{val}</option>;
              })}
            </select>
          </FilterField>



          {(() => {
            const now = new Date();
            const curYearNum = now.getFullYear();
            const curMonthNum = now.getMonth() + 1;
            const curDayPad = String(now.getDate()).padStart(2, '0');
            const curMonthPad = String(curMonthNum).padStart(2, '0');
            const currentSelectedYear = filters.fromDate ? filters.fromDate.split('-')[0] : String(curYearNum);
            const selectedYearNum = parseInt(currentSelectedYear, 10) || curYearNum;
            const yr2 = currentSelectedYear.slice(-2);

            const isFY = Boolean(filters.fromDate && filters.toDate && filters.fromDate.endsWith('-01-01') && filters.toDate.endsWith('-12-31'));
            const isYTD = Boolean(!isFY && filters.fromDate && filters.toDate && filters.fromDate.endsWith('-01-01') && !filters.toDate.endsWith('-01-31'));
            const selectedMonthStr = filters.fromDate ? (filters.fromDate.split('-')[1] || curMonthPad) : curMonthPad;
            const periodValue = isFY ? 'FY' : (isYTD ? 'YTD' : selectedMonthStr);

            const topYear = Math.max(curYearNum, selectedYearNum, 2026);
            const yearOptions = [];
            for (let y = topYear; y >= 2024; y--) yearOptions.push(String(y));

            const maxMonthForYear = selectedYearNum >= curYearNum
              ? Math.max(curMonthNum, parseInt(selectedMonthStr, 10) || 1)
              : 12;
            const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
            const monthOptions = [];
            for (let m = Math.min(12, maxMonthForYear); m >= 1; m--) {
              const code = String(m).padStart(2, '0');
              monthOptions.push({ code, label: `${monthNames[m - 1]}-${yr2}` });
            }

            const ytdEndDateForYear = (yrStr) => {
              const yNum = parseInt(yrStr, 10);
              if (yNum === curYearNum) return `${yrStr}-${curMonthPad}-${curDayPad}`;
              if (yNum < curYearNum) return `${yrStr}-12-31`;
              return `${yrStr}-01-31`;
            };

            return (
              <>
                <FilterField label="Year">
                  <select
                    id="filter-year"
                    style={{ ...selStyle, width: 72, minWidth: 72, height: 32, padding: '0 16px 0 6px', fontSize: '0.78rem' }}
                    value={currentSelectedYear}
                    onChange={e => {
                      const yr = e.target.value;
                      if (isFY) {
                        setFilters(prev => ({ ...prev, fromDate: `${yr}-01-01`, toDate: `${yr}-12-31` }));
                      } else if (isYTD) {
                        setFilters(prev => ({ ...prev, fromDate: `${yr}-01-01`, toDate: ytdEndDateForYear(yr) }));
                      } else {
                        const mo = filters.fromDate ? (filters.fromDate.split('-')[1] || curMonthPad) : curMonthPad;
                        const lastDay = new Date(parseInt(yr, 10), parseInt(mo, 10), 0).getDate();
                        setFilters(prev => ({
                          ...prev,
                          fromDate: `${yr}-${mo}-01`,
                          toDate: `${yr}-${mo}-${String(lastDay).padStart(2, '0')}`
                        }));
                      }
                    }}
                  >
                    {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
                  </select>
                </FilterField>

                <FilterField label="Period">
                  <select
                    id="filter-period"
                    style={{ ...selStyle, width: 86, minWidth: 86, height: 32, padding: '0 16px 0 6px', fontSize: '0.78rem' }}
                    value={periodValue}
                    onChange={e => {
                      const p = e.target.value;
                      const yr = filters.fromDate ? filters.fromDate.split('-')[0] : String(curYearNum);
                      if (p === 'YTD') {
                        setFilters(prev => ({ ...prev, fromDate: `${yr}-01-01`, toDate: ytdEndDateForYear(yr) }));
                      } else if (p === 'FY') {
                        setFilters(prev => ({ ...prev, fromDate: `${yr}-01-01`, toDate: `${yr}-12-31` }));
                      } else {
                        const mo = String(p).padStart(2, '0');
                        const lastDay = new Date(parseInt(yr, 10), parseInt(mo, 10), 0).getDate();
                        setFilters(prev => ({ ...prev, fromDate: `${yr}-${mo}-01`, toDate: `${yr}-${mo}-${String(lastDay).padStart(2, '0')}` }));
                      }
                    }}
                  >
                    {monthOptions.map(opt => (
                      <option key={opt.code} value={opt.code}>{opt.label}</option>
                    ))}
                    <option value="YTD">YTD</option>
                    <option value="FY">Full Year</option>
                  </select>
                </FilterField>
              </>
            );
          })()}

          {/* Action Buttons Cluster */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, alignSelf: 'flex-end', flexShrink: 0, paddingBottom: 1 }}>
            <button id="btn-apply-filter" onClick={handleApply} style={{
              ...headerBtn(C.blue, '#fff'),
              height: 32, padding: '0 14px', fontWeight: 700, borderRadius: 8, whiteSpace: 'nowrap',
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center'
            }}>Apply</button>
            <button id="btn-reset-filter" onClick={handleReset} title="Reset all filters" style={{
              background: 'none', border: 'none', color: '#94a3b8',
              height: 32, fontWeight: 500, fontSize: '0.68rem', cursor: 'pointer',
              padding: '0 2px', whiteSpace: 'nowrap', opacity: 0.8,
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center'
            }}>↺ Reset</button>
          </div>
        </div>


        {/* ── Revenue Dashboard KPI Cards (Responsive at 100% Zoom) ── */}
        <div className="grid-cols-6" style={{
          marginBottom: 16,
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))',
          gap: 'var(--card-gap, 10px)'
        }}>

          {/* 1. Total Sales (MTD) */}
          <KPICard hideTargetUI={hideTargetUI} currency={currentCurrency}
            label={"Total Sales (MTD)"}
            numericValue={mtdRevenue}
            changePct={mtdChangePct}
            changeLabel={ptdTarget != null ? "vs Target" : "vs Mar 2024"}
            up={mtdChangePct !== null ? mtdChangePct >= 0 : null}
            target={ptdTarget}
            variancePct={summary?.variance_target_ptd_pct ?? null}
            variance={ptdVariance}
            icon={<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>}
            iconBg="#dbeafe"
            cardBg="#f0f5ff"
            accentColor="#2563eb"
            sparkData={sparkMTD}
            sparkColor="#2563eb"
            loading={loading.summary}
            error={errors.summary}
          />

          {/* 2. Sales (YTD) */}
          <KPICard hideTargetUI={hideTargetUI} currency={currentCurrency}
            label={"Sales (YTD)"}
            numericValue={ytdRevenue}
            changePct={ytdChangePct}
            changeLabel={summary?.target_sales_ytd != null ? "vs Target" : "vs YTD Apr 2023"}
            up={ytdChangePct !== null ? ytdChangePct >= 0 : null}
            target={summary?.target_sales_ytd ?? null}
            variancePct={summary?.variance_target_ytd_pct ?? null}
            variance={summary?.variance_target_ytd ?? null}
            icon={<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><rect width="18" height="18" x="3" y="4" rx="2" ry="2"/><line x1="16" x2="16" y1="2" y2="6"/><line x1="8" x2="8" y1="2" y2="6"/><line x1="3" x2="21" y1="10" y2="10"/></svg>}
            iconBg="#dcfce7"
            cardBg="#f0fdf4"
            accentColor="#16a34a"
            sparkData={sparkMTD}
            sparkColor="#16a34a"
            loading={loading.summary}
            error={errors.summary}
          />

          {/* 3. Gross Profit (MTD) */}
          <KPICard hideTargetUI={hideTargetUI} currency={currentCurrency}
            label={"Gross Profit (MTD)"}
            numericValue={grossMargin}
            changePct={null}
            changeLabel="*As per Invoice Costing Report*"
            up={null}
            target={null}
            variancePct={null}
            icon={<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M12 20V10M18 20V4M6 20v-4"/></svg>}
            iconBg="#ede9fe"
            cardBg="#f5f3ff"
            accentColor="#8b5cf6"
            sparkData={sparkMTD}
            sparkColor="#8b5cf6"
            loading={loading.summary}
            error={errors.summary}
          />

          {/* 4. Top Legal Entity */}
          <KPICard hideTargetUI={hideTargetUI} currency={currentCurrency}
            label="Top Legal Entity"
            numericValue={null}
            textValue={topLE ? topLE.name : '—'}
            changePct={null}
            changeLabel={topLE?.value ? `${currentCurrency} ${fmtAxisNum(topLE.value)}` : ''}
            up={null}
            icon={<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>}
            iconBg="#ffedd5"
            cardBg="#fff7ed"
            accentColor="#ea580c"
            sparkData={null}
            sparkColor="#ea580c"
            loading={loading.summary}
            error={errors.summary}
          />

          {/* 5. Top Parent Division */}
          <KPICard hideTargetUI={hideTargetUI} currency={currentCurrency}
            label="Top Parent Division"
            tooltipAlign="right"
            numericValue={null}
            textValue={topPD ? topPD.name : '—'}
            changePct={null}
            changeLabel={topPD?.value ? `${currentCurrency} ${fmtAxisNum(topPD.value)}` : ''}
            up={null}
            icon={<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>}
            iconBg="#cffafe"
            cardBg="#ecfeff"
            accentColor="#0891b2"
            sparkData={null}
            sparkColor="#0891b2"
            loading={loading.summary}
            error={errors.summary}
          />

          {/* 6. Top Salesman */}
          <KPICard hideTargetUI={hideTargetUI} currency={currentCurrency}
            label="Top Salesperson"
            tooltipAlign="right"
            title={topSalesmanTooltip}
            tooltip={topSalesmanTooltip}
            numericValue={null}
            textValue={topSalesmanName}
            changePct={null}
            changeLabel={topSalesmanValue !== null ? `${currentCurrency} ${fmtAxisNum(topSalesmanValue)}` : ''}
            up={null}
            icon={<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 1 0-16 0"/></svg>}
            iconBg="#fce7f3"
            cardBg="#fdf2f8"
            accentColor="#db2777"
            sparkData={null}
            sparkColor="#db2777"
            loading={loading.summary}
            error={errors.summary}
          />
        </div>

        {/* ── Main Dashboard Charts Row ── */}
        {/* flex-wrap: hidden charts leave no blank columns */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--card-gap, 16px)', marginBottom: 16, alignItems: 'stretch' }}>

          {/* 1. Revenue Trend (Line Chart) */}
          <motion.div
            whileHover={{ y: -3, boxShadow: "0 12px 30px rgba(0, 0, 0, 0.08)" }}
            className="card animate-fade-slide-up"
            style={{ padding: '12px 16px 0', display: 'flex', flexDirection: 'column', transition: 'box-shadow 0.4s ease', flex: '1 1 300px', minWidth: 300 }}
          >
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 2 }}>
              <div>
                <div style={{ fontSize: '0.88rem', fontWeight: 800, color: C.navy }}>Revenue Trend ({currentCurrency})</div>
                {(() => {
                  const activePts = trendData.filter(d => d.currentYear != null && d.currentYear > 0);
                  if (activePts.length === 1) {
                    return <div key={activePts[0].period} className="animate-pop-in" style={{ fontSize: '0.72rem', color: C.muted, marginTop: 2 }}>{activePts[0].period} · Single period view</div>;
                  }
                  if (activePts.length > 1) {
                    return <div key={activePts.length} className="animate-pop-in" style={{ fontSize: '0.72rem', color: C.muted, marginTop: 2 }}>{activePts.length} periods · Current Year</div>;
                  }
                  return null;
                })()}
              </div>
              <ChartMenu onViewAll={() => setOpenModal('trend')} endpoint="trend" filters={{ ...appliedFilters, unit: inMillions ? 'millions' : 'aed' }} />
            </div>

            <AnimatePresence mode="wait">

            {loading.trend ? (
              <div style={{ flex: 1, background: 'linear-gradient(90deg,#f8fafc 25%,#f1f5f9 50%,#f8fafc 75%)', backgroundSize: '200% 100%', animation: 'shimmer 1.5s infinite', borderRadius: 8, margin: '12px 0' }} />
            ) : (errors.trend || trendData.length === 0) ? (
              <div style={{ textAlign: 'center', color: C.muted, fontSize: '0.8rem', paddingTop: 60 }}>No data available</div>
            ) : (() => {
              const activePts = trendData.filter(d => d.currentYear != null && d.currentYear > 0);
              const isSingle  = activePts.length <= 1;
              const singlePt  = isSingle ? (activePts[0] || trendData[0]) : null;
              const totalAED  = trendData.reduce((s, d) => s + (d.currentYear || 0), 0);

              if (isSingle && singlePt) {
                const rawVal  = singlePt.currentYear || 0;
                const fmtBig  = fmtAxisNum(rawVal);
                const fmtExact = rawVal.toLocaleString('en-AE', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
                return (
                  <motion.div
                    key={`single-${singlePt.period}`}
                    initial={{ opacity: 0, y: 15 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 15 }}
                    transition={{ duration: 0.4, ease: "easeOut" }}
                    style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', paddingBottom: 8 }}
                  >
                      {/* Date pill */}
                      <div style={{
                        display: 'inline-flex', alignItems: 'center', gap: 5,
                        background: '#eff6ff', border: '1px solid #bfdbfe',
                        borderRadius: 20, padding: '3px 12px',
                        fontSize: '0.72rem', fontWeight: 700, color: '#2563eb',
                        marginBottom: 14,
                      }}>
                        <span>🗓</span>
                        <span>{singlePt.period}</span>
                      </div>

                      {/* Large amount */}
                      <motion.div whileHover={{ scale: 1.01 }} className="animate-float-glow" style={{ fontSize: '1.60rem', fontWeight: 500, color: '#0f172a', lineHeight: 1, letterSpacing: '-0.2px' }}>
                        {currentCurrency} <CountUp end={rawVal} formatter={fmtAxisNum} duration={1.5} />
                      </motion.div>
                    <div style={{ fontSize: '0.78rem', color: C.muted, marginTop: 6, fontWeight: 500 }}>
                      {currentCurrency} <CountUp end={rawVal} duration={1.5} formatter={(v) => v.toLocaleString('en-AE', { minimumFractionDigits: 0, maximumFractionDigits: 0 })} />
                    </div>

                    {/* Single bar */}
                    <div style={{ width: '100%', marginTop: 24, marginBottom: 12 }}>
                      <ResponsiveContainer width="100%" height={180} minWidth={0}>
                        <BarChart data={[singlePt]} margin={{ top: 20, right: 40, left: 0, bottom: 0 }} maxBarSize={64}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="transparent" />
                          <XAxis dataKey="period" tick={{ fill: '#64748b', fontSize: 11, fontWeight: 700 }} axisLine={{ stroke: '#e2e8f0', strokeWidth: 2 }} tickLine={false} dy={8} />
                          <YAxis tick={{ fill: '#94a3b8', fontSize: 11, fontWeight: 600 }} tickCount={5} axisLine={false} tickLine={false} tickFormatter={fmtAxisNum} width={60} />
                          <Tooltip content={<CustomTooltip currency={currentCurrency} />} cursor={{ fill: 'rgba(226, 232, 240, 0.4)', rx: 8, ry: 8 }} offset={35} position={{ y: -30 }} wrapperStyle={{ animation: 'popIn 0.3s ease-out forwards' }} />
                          <Bar dataKey="currentYear" name="Sales" radius={[8, 8, 0, 0]} className="animate-bar-grow" isAnimationActive={true} animationDuration={1200} animationEasing="ease-out">
                            <Cell fill="url(#trendBarGrad)" filter="url(#barGlow)" />
                          </Bar>
                          <defs>
                            <linearGradient id="trendBarGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#6366f1" stopOpacity={1} />
                              <stop offset="100%" stopColor="#818cf8" stopOpacity={0.4} />
                            </linearGradient>
                            <filter id="barGlow" x="-20%" y="-20%" width="140%" height="140%">
                              <feDropShadow dx="0" dy="4" stdDeviation="6" floodColor="#6366f1" floodOpacity="0.3" />
                            </filter>
                          </defs>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    {/* Hint banner */}
                    <div style={{
                      width: 'calc(100% - 32px)', marginTop: 'auto',
                      padding: '12px 20px', borderRadius: 8,
                      background: '#f8fafc',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                      fontSize: '0.78rem', color: '#4f46e5', fontWeight: 700,
                    }}>
                      <span>💡</span>
                      <span>Broaden the date range to see a full revenue trend line</span>
                    </div>
                  </motion.div>
                );
              }

              /* ── Multi-period line chart (premium layout) ── */
              return (
                <motion.div
                  key={`multi-${activePts.length}-${activePts[0]?.period}`}
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 15 }}
                  transition={{ duration: 0.4, ease: "easeOut" }}
                  style={{ display: 'flex', flexDirection: 'column', flex: 1 }}
                >
                  <div style={{ flex: 1, minHeight: 160, width: '100%', marginTop: 8 }}>
                    <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={100}>
                    <AreaChart data={activePts} margin={{ top: 24, right: 10, left: -10, bottom: 0 }}>
                      <defs>
                        <filter id="lineShadow" x="-20%" y="-20%" width="140%" height="140%">
                          <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="#6366f1" floodOpacity="0.25" />
                        </filter>
                        <filter id="targetShadow" x="-20%" y="-20%" width="140%" height="140%">
                          <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#10b981" floodOpacity="0.4" />
                        </filter>
                        <linearGradient id="areaGradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#6366f1" stopOpacity={0.3}>
                            <animate attributeName="stopOpacity" values="0.2;0.5;0.2" dur="3s" repeatCount="indefinite" />
                          </stop>
                          <stop offset="95%" stopColor="#6366f1" stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" className="grid-fade-in" />
                      <XAxis className="axis-fade-in" dataKey="period" tick={{ fill: '#94a3b8', fontSize: 11, fontWeight: 700 }} axisLine={false} tickLine={false} dy={8} padding={{ left: 24, right: 34 }} />
                      <YAxis className="axis-fade-in" tick={{ fill: '#94a3b8', fontSize: 11, fontWeight: 600 }} tickCount={5} axisLine={false} tickLine={false} tickFormatter={fmtAxisNum} width={60} />
                      <Tooltip content={<CustomTooltip currency={currentCurrency} />} cursor={{ stroke: '#e2e8f0', strokeWidth: 2, strokeDasharray: '4 4' }} position={{ y: -30 }} wrapperStyle={{ zIndex: 100, animation: 'popIn 0.3s ease-out forwards' }} />

                      <Line
                        type="monotone"
                        dataKey={(d) => d.target_sales ?? d.target_sales_aed ?? null}
                        name="Target"
                        stroke="#10b981"
                        strokeWidth={2}
                        strokeDasharray="5 5"
                        dot={false}
                        activeDot={{ r: 5, stroke: '#10b981', strokeWidth: 2, fill: '#fff' }}
                        isAnimationActive={true}
                        animationDuration={1500}
                        connectNulls
                      />

                      <Area
                        type="monotone"
                        dataKey="currentYear"
                        name="Current Year"
                        stroke="#6366f1"
                        strokeWidth={3}
                        fill="url(#areaGradient)"
                        filter="url(#lineShadow)"
                        dot={(props) => {
                          const { cx, cy, index, payload } = props;
                          if (index === activePts.length - 1 && payload.currentYear !== null) {
                            return (
                              <circle key={`dot-${index}`} cx={cx} cy={cy} r={6} fill="#fff" stroke="#6366f1" strokeWidth={3} filter="url(#lineShadow)" />
                            );
                          }
                          return <circle key={`dot-${index}`} cx={cx} cy={cy} r={4} fill="#fff" stroke="#6366f1" strokeWidth={2} />;
                        }}
                        activeDot={{ r: 7, stroke: '#6366f1', strokeWidth: 3, fill: '#fff', filter: 'url(#lineShadow)' }}
                        isAnimationActive={true}
                        animationDuration={1500}
                        animationEasing="ease-out"
                      >
                        <LabelList
                          dataKey="currentYear"
                          position="top"
                          content={(props) => {
                            const { x, y, index, value } = props;
                            // Only show label for the last data point
                            if (index === activePts.length - 1 && value !== null) {
                              return (
                                <g transform={`translate(${x},${y - 16})`}>
                                  <text
                                    x="0"
                                    y="0"
                                    fill="#4f46e5"
                                    fontSize="12"
                                    fontWeight="900"
                                    textAnchor="middle"
                                    dominantBaseline="middle"
                                    style={{
                                      textShadow: '0px 0px 4px #fff, 0px 0px 4px #fff, 0px 0px 6px #fff'
                                    }}
                                  >
                                      <CountUp end={value} formatter={fmtAxisNum} />
                                    </text>
                                </g>
                              );
                            }
                            return null;
                          }}
                        />
                      </Area>
                    </AreaChart>
                  </ResponsiveContainer>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'center', gap: 16, marginTop: 12, marginBottom: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.8rem', color: '#475569', fontWeight: 600 }}>
                      <span style={{ width: 20, height: 4, background: '#6366f1', display: 'inline-block', borderRadius: 2 }} />
                      Current Year
                    </div>
                    {activePts.some(d => d.target_sales || d.target_sales_aed) && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.8rem', color: '#475569', fontWeight: 600 }}>
                        <span style={{ width: 20, height: 4, background: 'repeating-linear-gradient(90deg, #10b981, #10b981 4px, transparent 4px, transparent 8px)', display: 'inline-block', borderRadius: 2 }} />
                        Target
                      </div>
                    )}
                    {(() => {
                      const latest = [...trendData].reverse().find(d => d.currentYear != null);
                      if (latest) {
                        return (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.8rem', color: '#475569', fontWeight: 600 }}>
                            <span style={{ color: '#64748b' }}>Latest:</span>
                            <motion.span whileHover={{ scale: 1.05 }} style={{ color: '#6366f1', fontWeight: 800 }}>{currentCurrency} <CountUp end={latest.currentYear} formatter={fmtAxisNum} duration={1.5} /></motion.span>
                          </div>
                        );
                      }
                      return null;
                    })()}
                  </div>
                </motion.div>
              );
            })()}
            </AnimatePresence>
          </motion.div>


          {(filterOptions.legalEntities.length > 1 || legalEntData.length > 0) && (
          <div className="card" style={{ padding: '16px 16px 16px', display: 'flex', flexDirection: 'column', flex: '1 1 300px', minWidth: 300 }}>

            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 4 }}>
              <div>
                <div style={{ fontSize: '1rem', fontWeight: 800, color: '#1e293b', lineHeight: 1.2 }}>Revenue by Legal Entity</div>
                <div style={{ fontSize: '0.72rem', color: '#1e293b', marginTop: 3, fontWeight: 500 }}>{currentCurrency} contribution — 100% breakdown</div>
              </div>
              <ChartMenu onViewAll={() => setOpenModal('legalEntity')} endpoint="legal-entity-detail" filters={{ ...appliedFilters, unit: inMillions ? 'millions' : 'aed' }} />
            </div>

            {loading.legalEnt ? (
              <div style={{ flex: 1, minHeight: 200, background: 'linear-gradient(90deg,#f8fafc 25%,#f1f5f9 50%,#f8fafc 75%)', backgroundSize: '200% 100%', animation: 'shimmer 1.5s infinite', borderRadius: 8, marginTop: 16 }} />
            ) : legalEntData.length > 0 ? (() => {
              const total = legalEntData.reduce((s, d) => s + (d.value || 0), 0);
              // Fix 2: count active segments to eliminate seam on 100% single-slice
              const activeSegments = legalEntData.filter(d => d.value > 0).length;
              return (
                <>
                  {/* ── Large centered donut ── */}
                  <div style={{ width: '100%', display: 'flex', justifyContent: 'center', marginTop: 8 }}>
                    <ResponsiveContainer width="100%" height={180} minWidth={0}>
                      <PieChart>
                        <Pie
                          data={legalEntData}
                          cx="50%"
                          cy="50%"
                          innerRadius={64}
                          outerRadius={88}
                          paddingAngle={activeSegments === 1 ? 0 : 2}
                          dataKey="value"
                          stroke="none"
                          startAngle={90}
                          endAngle={-270}
                        >
                          {legalEntData.map((d, i) => (
                            <Cell key={i} fill={getEntityColor(d.name)} />
                          ))}
                        </Pie>

                        {/* Center: TOTAL label */}
                        <text
                          x="50%" y="44%"
                          textAnchor="middle"
                          dominantBaseline="middle"
                          style={{ fontSize: '0.55rem', fontWeight: 600, fill: '#94a3b8', letterSpacing: '0.12em', textTransform: 'uppercase' }}
                        >
                          TOTAL
                        </text>

                        {/* Center: AED value */}
                        <text
                          x="50%" y="58%"
                          textAnchor="middle"
                          dominantBaseline="middle"
                          style={{ fontSize: '1rem', fontWeight: 900, fill: '#0f172a' }}
                        >
                          {currentCurrency} {fmtAxisNum(total)}
                        </text>

                        <Tooltip content={<CustomTooltip currency={currentCurrency} />} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  {/* ── 2-column legend grid ── */}
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr',
                    gap: '6px 12px',
                    marginTop: 8,
                    paddingTop: 8,
                    borderTop: `1px solid ${C.border}`,
                  }}>
                    {legalEntData.map((d, i) => {
                      const color = getEntityColor(d.name);
                      const isZero = !d.value || d.value === 0;
                      const pct = d.pct ?? (total > 0 ? (d.value / total) * 100 : 0);
                      return (
                        <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 2, opacity: isZero ? 0.45 : 1 }}>
                          {/* Fix 5: Swatch + Name with ellipsis + title tooltip */}
                          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 7, minWidth: 0 }}>
                            <span style={{
                              flexShrink: 0,
                              width: 10, height: 10,
                              borderRadius: 3,
                              background: color,
                              marginTop: 3,
                            }} />
                            <span
                              title={d.name}
                              style={{
                                fontSize: '0.75rem',
                                fontWeight: 600,
                                color: '#1e293b',
                                lineHeight: 1.35,
                                display: '-webkit-box',
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: 'vertical',
                                overflow: 'hidden',
                                minWidth: 0,
                              }}
                            >
                              {d.name}
                            </span>
                          </div>
                          {/* Fix 4: consistent fmtAxisNum for both zero and non-zero values */}
                          <div style={{ paddingLeft: 17 }}>
                            <span style={{ fontSize: '0.8rem', fontWeight: 800, color }}>
                              {fmtAxisNum(d.value || 0)} <span style={{ fontWeight: 600, opacity: 0.9 }}>({pct.toFixed(1)}%)</span>
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              );
            })() : (
              <div style={{ textAlign: 'center', color: C.muted, fontSize: '0.8rem', paddingTop: 80 }}>No data</div>
            )}
          </div>


          )}


          {(filterOptions.parentDivs.length > 1 || parentDivData.length > 0) && (
          <div className="card" style={{ padding: '12px 16px 12px', display: 'flex', flexDirection: 'column', flex: '1 1 300px', minWidth: 300 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 12 }}>
              <div>
                <div style={{ fontSize: '1rem', fontWeight: 800, color: '#1e293b', lineHeight: 1.2 }}>Revenue by Parent Division</div>
                <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 3, fontWeight: 500 }}>{currentCurrency} — top divisions ranked</div>
              </div>
              <ChartMenu onViewAll={() => setOpenModal('parentDiv')} endpoint="parent-division-detail" filters={{ ...appliedFilters, unit: inMillions ? 'millions' : 'aed' }} />
            </div>

            {loading.parentDiv ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingTop: 4 }}>
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                      <div style={{ height: 11, width: `${55 + i * 5}%`, borderRadius: 4, background: 'linear-gradient(90deg,#e2e8f0 25%,#f1f5f9 50%,#e2e8f0 75%)', backgroundSize: '200% 100%', animation: 'shimmer 1.4s infinite' }} />
                      <div style={{ height: 11, width: 36, borderRadius: 4, background: 'linear-gradient(90deg,#e2e8f0 25%,#f1f5f9 50%,#e2e8f0 75%)', backgroundSize: '200% 100%', animation: 'shimmer 1.4s infinite' }} />
                    </div>
                    <div style={{ height: 7, borderRadius: 99, background: 'linear-gradient(90deg,#e2e8f0 25%,#f1f5f9 50%,#e2e8f0 75%)', backgroundSize: '200% 100%', animation: 'shimmer 1.4s infinite' }} />
                  </div>
                ))}
              </div>
            ) : parentDivData.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14, flex: 1, justifyContent: 'space-between', paddingTop: 2, paddingBottom: 6 }}>
                {(() => {
                  const maxVal = Math.max(...parentDivData.map(d => d.value || 0), 1);
                  const totalVal = parentDivData.reduce((s, d) => s + (d.value || 0), 0);
                  return (
                    <>
                      {parentDivData.map((d, i) => {
                    const barPct = Math.max((d.value / maxVal) * 100, 3);
                    const isHovered = hoveredParentDiv === i;
                    const color = d.color || getEntityColor(d.name);
                    const label = (d.name || '').replace(/\n/g, ' ');

                    return (
                      <div
                        key={i}
                        style={{ position: 'relative', cursor: 'pointer' }}
                        onMouseEnter={() => setHoveredParentDiv(i)}
                        onMouseLeave={() => setHoveredParentDiv(null)}
                      >
                        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 6 }}>
                          <span style={{
                            fontSize: '0.85rem', fontWeight: 800,
                            color: isHovered ? color : '#1e293b',
                            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                            maxWidth: '70%', transition: 'color 0.2s'
                          }}>
                            {label}
                          </span>
                          <span style={{
                            fontSize: '0.85rem', fontWeight: 900,
                            color: isHovered ? color : '#1e293b',
                            flexShrink: 0, marginLeft: 8, transition: 'color 0.2s'
                          }}>
                            {fmtAxisNum(d.value)}
                          </span>
                        </div>
                        <div style={{ position: 'relative', height: 10, borderRadius: 99, background: isHovered ? '#e0f2fe' : '#f1f5f9', overflow: 'hidden', transition: 'background 0.2s' }}>
                          <div style={{
                            position: 'absolute', left: 0, top: 0, bottom: 0,
                            width: `${barPct}%`,
                            borderRadius: 99,
                            background: color,
                            transition: 'width 0.6s cubic-bezier(0.4,0,0.2,1)',
                          }} />
                        </div>

                        {/* Custom Tooltip */}
                        {isHovered && (
                          <div style={{
                            position: 'absolute',
                            left: '20%',
                            top: '50%',
                            transform: 'translateY(-50%)',
                            background: '#fff', border: `1px solid ${C.border}`,
                            borderRadius: 10, padding: '12px 16px',
                            boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
                            zIndex: 50,
                            pointerEvents: 'none',
                            minWidth: 180,
                          }}>
                            <div style={{ fontWeight: 800, color: '#1e293b', marginBottom: 8, fontSize: '0.85rem' }}>
                              {label}
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 16px', alignItems: 'center' }}>
                              <span style={{ color: '#64748b', fontSize: '0.75rem', fontWeight: 500 }}>Revenue</span>
                              <span style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.85rem', textAlign: 'right' }}>
                                {currentCurrency} {Number(d.value || 0).toLocaleString()}
                              </span>

                              <span style={{ color: '#64748b', fontSize: '0.75rem', fontWeight: 500 }}>Share</span>
                              <span style={{ fontWeight: 800, color: '#6366f1', fontSize: '0.85rem', textAlign: 'right' }}>
                                {fmtPctCol(totalVal > 0 ? (d.value / totalVal) * 100 : 0, 1)}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                      })}
                      <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #e2e8f0', paddingTop: 6, marginTop: 2 }}>
                        <span style={{ fontSize: '0.65rem', color: '#94a3b8', fontWeight: 600 }}>0</span>
                        <span style={{ fontSize: '0.65rem', color: '#94a3b8', fontWeight: 600 }}>{fmtAxisNum(maxVal / 2)}</span>
                        <span style={{ fontSize: '0.65rem', color: '#94a3b8', fontWeight: 600 }}>{fmtAxisNum(maxVal)}</span>
                      </div>
                    </>
                  );
                })()}
              </div>
            ) : (
              <div style={{ textAlign: 'center', color: C.muted, fontSize: '0.8rem', paddingTop: 80 }}>No data</div>
            )}
          </div>
          )}
        </div>

                {/* ── Tertiary Analysis Row (Sub-Division, Customers, Salesman) ── */}
        {/* Uses flex-wrap so that when any chart is conditionally hidden, remaining cards reflow naturally */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--card-gap, 16px)', marginBottom: 16, alignItems: 'stretch' }}>
          {/* 1. Subdivision */}
          {(filterOptions.subDivs.length > 1 || subDivData.length > 0) && (
          <div className="card" style={{ padding: '16px 20px 12px', display: 'flex', flexDirection: 'column', flex: '1 1 300px', minWidth: 300 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 14 }}>
              <div>
                <div style={{ fontSize: '0.88rem', fontWeight: 800, color: C.navy }}>Revenue by Sub-Division ({currentCurrency})</div>
                <div style={{ fontSize: '0.68rem', color: C.muted, marginTop: 2 }}>{currentCurrency} — all sub-divisions compared</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <button
                  onClick={() => setExcludeOthers(!excludeOthers)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 4,
                    padding: '4px 10px', borderRadius: 20,
                    background: !excludeOthers ? '#eef2ff' : '#f8fafc',
                    border: `1px solid ${!excludeOthers ? '#c7d2fe' : '#e2e8f0'}`,
                    color: !excludeOthers ? '#4f46e5' : '#64748b',
                    fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer',
                    transition: 'all 0.2s',
                    userSelect: 'none'
                  }}
                >
                  <div style={{
                    width: 28, height: 16, borderRadius: 10,
                    background: !excludeOthers ? '#6366f1' : '#cbd5e1',
                    position: 'relative',
                    transition: 'background 0.3s'
                  }}>
                    <div style={{
                      position: 'absolute', top: 2, left: !excludeOthers ? 14 : 2,
                      width: 12, height: 12, borderRadius: '50%',
                      background: '#fff',
                      transition: 'left 0.3s cubic-bezier(0.4, 0.0, 0.2, 1)',
                      boxShadow: '0 1px 2px rgba(0,0,0,0.2)'
                    }} />
                  </div>
                  Include Others
                </button>
                <ChartMenu onViewAll={() => setOpenModal('subDiv')} endpoint="subdivision-detail" filters={{ ...appliedFilters, unit: inMillions ? 'millions' : 'aed' }} />
              </div>
            </div>

            {loading.subDiv ? (
              <div style={{ flex: 1, minHeight: 200, background: 'linear-gradient(90deg,#f8fafc 25%,#f1f5f9 50%,#f8fafc 75%)', backgroundSize: '200% 100%', animation: 'shimmer 1.5s infinite', borderRadius: 8, marginTop: 16 }} />
            ) : subDivData.length > 0 ? (
              <div style={{ width: '100%', marginTop: 12, flex: 1, minHeight: 260 }}>
                {(() => {
                  const filteredSubDivData = excludeOthers
                    ? subDivData.filter(d => d.name.trim().toLowerCase() !== 'others')
                    : subDivData;

                  return (
                    <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={100}>
                      <BarChart data={filteredSubDivData} margin={{ top: 20, right: 20, left: 20, bottom: 100 }} maxBarSize={56} barCategoryGap="20%">
                        <defs>
                          {filteredSubDivData.map((entry, index) => {
                            const globalIndex = subDivData.findIndex(d => d.name === entry.name);
                            const color = entry.color || CHART_COLORS[globalIndex % CHART_COLORS.length];
                            return (
                              <linearGradient key={`grad-${index}`} id={`grad-${index}`} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor={color} stopOpacity={1} />
                                <stop offset="100%" stopColor={color} stopOpacity={0.4} />
                              </linearGradient>
                            );
                          })}
                        </defs>
                        <CartesianGrid vertical={false} stroke="#f1f5f9" strokeDasharray="3 3" />
                        <XAxis
                          dataKey="name"
                          axisLine={{ stroke: '#e2e8f0' }}
                          tickLine={false}
                          interval={0}
                          tick={(props) => {
                            const { x, y, payload } = props;
                            // Vertical text layout as requested
                            return (
                              <g transform={`translate(${x},${y})`}>
                                <text
                                  x={0}
                                  y={0}
                                  dy={4}
                                  dx={-8}
                                  textAnchor="end"
                                  transform="rotate(-90)"
                                  style={{
                                    fontSize: '11px',
                                    fontWeight: 600,
                                    fill: '#64748b',
                                  }}
                                >
                                  {payload.value}
                                </text>
                              </g>
                            );
                          }}
                        />
                        <YAxis
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 10, fill: '#94a3b8', fontWeight: 600 }}
                          tickFormatter={(val) => fmtAxisNum(val)}
                          width={44}
                        />
                        <Tooltip
                          cursor={{ fill: 'rgba(226, 232, 240, 0.5)', rx: 8, ry: 8 }}
                          offset={24}
                          wrapperStyle={{ zIndex: 100, pointerEvents: 'none' }}
                          content={(props) => {
                            const { active, payload } = props;
                            if (active && payload && payload.length) {
                              const data = payload[0].payload;
                              const index = subDivData.findIndex(d => d.name === data.name);
                              const color = data.color || CHART_COLORS[index % CHART_COLORS.length] || '#3b82f6';
                              const total = subDivData.reduce((s, d) => s + (d.value || 0), 0);
                              const share = total > 0 ? ((data.value / total) * 100).toFixed(1) : 0;
                              return (
                                <div style={{
                                  background: '#fff', border: `1px solid ${C.border}`,
                                  borderRadius: 10, padding: '12px 16px',
                                  boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
                                  minWidth: 160,
                                }}>
                                  <div style={{ fontWeight: 800, color: '#1e293b', marginBottom: 8, fontSize: '0.85rem' }}>
                                    {data.name}
                                  </div>
                                  <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 16px', alignItems: 'center' }}>
                                    <span style={{ color: '#64748b', fontSize: '0.75rem', fontWeight: 500 }}>
                                      <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: color, marginRight: 6 }} />
                                      Revenue:
                                    </span>
                                    <span style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.85rem', textAlign: 'right' }}>
                                      {currentCurrency} {Number(data.value || 0).toLocaleString()}
                                    </span>
                                    <span style={{ color: '#64748b', fontSize: '0.75rem', fontWeight: 500, paddingLeft: 14 }}>Share:</span>
                                    <span style={{ fontWeight: 800, color: '#1e293b', fontSize: '0.85rem', textAlign: 'right' }}>
                                      {share}%
                                    </span>
                                  </div>
                                </div>
                              );
                            }
                            return null;
                          }}
                        />
                        <Bar
                          dataKey="value"
                          radius={[8, 8, 0, 0]}
                          isAnimationActive={true}
                          animationDuration={800}
                          animationEasing="ease-in-out"
                        >
                          {filteredSubDivData.map((entry, index) => {
                            return <Cell key={`cell-${index}`} fill={`url(#grad-${index})`} />;
                          })}
                          <LabelList
                            dataKey="value"
                            position="top"
                            content={(props) => {
                              const { x, y, width, value } = props;
                              return (
                                <text x={x + width / 2} y={y - 12} fill="#1e293b" fontSize="11" fontWeight="bold" textAnchor="middle" dominantBaseline="middle">
                                  {fmtAxisNum(value)}
                                </text>
                              );
                            }}
                          />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  );
                })()}
              </div>
            ) : (
              <div style={{ textAlign: 'center', color: C.muted, fontSize: '0.8rem', paddingTop: 80 }}>No data</div>
            )}
          </div>
          )}

          {/* 2. Top Customers */}
          <div className="card" style={{ padding: '16px 20px 12px', display: 'flex', flexDirection: 'column', flex: '1 1 300px', minWidth: 300 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 16 }}>
              <div style={{ fontSize: '0.88rem', fontWeight: 800, color: C.navy }}>Top 10 Customers by Sales ({currentCurrency})</div>
              <ChartMenu onViewAll={() => setOpenModal('customerSummary')} endpoint="customer-summary" filters={{ ...appliedFilters, customerType: 'External', customer_type: 'External', unit: inMillions ? 'millions' : 'aed' }} />
            </div>
            {loading.topCustomers ? (
              <div style={{ flex: 1, background: 'linear-gradient(90deg,#f8fafc 25%,#f1f5f9 50%,#f8fafc 75%)', backgroundSize: '200% 100%', animation: 'shimmer 1.5s infinite', borderRadius: 8 }} />
            ) : topCustomersData.length > 0 ? (
              <div style={{ flex: 1, overflowX: 'hidden', overflowY: 'auto', maxHeight: 280, borderRadius: 8, border: `1px solid ${C.border}` }}>
                <table style={{ width: '100%', height: '100%', tableLayout: 'fixed', borderCollapse: 'collapse', fontSize: '0.74rem' }}>
                  <thead style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 2 }}>
                    <tr>
                      <th style={{ textAlign: 'center', width: '10%' }}>#</th>
                      <th style={{ textAlign: 'left', width: '38%', whiteSpace: 'normal' }}>Customer Name</th>
                      <th style={{ textAlign: 'right', width: '32%', whiteSpace: 'normal' }}>Sales ({currentCurrency})</th>
                      <th style={{ textAlign: 'right', width: '20%', whiteSpace: 'normal' }}>% Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      const displayCustomers = topCustomersData.slice(0, 10);
                      const grandTotalCustomers = displayCustomers.reduce((s, c) => s + (Number(c.value) || 0), 0);
                      return displayCustomers.map((c, i) => {
                        const salesVal = Number(c.value) || 0;
                        /* Compute % Share across the displayed top external customers */
                        const pctVal = grandTotalCustomers > 0 ? (salesVal / grandTotalCustomers) * 100 : 0;
                        return (
                          <tr key={i}>
                            <td style={{ textAlign: 'center', fontWeight: 600 }}>{i + 1}</td>
                            <td style={{ textAlign: 'left', fontWeight: 600, textTransform: 'capitalize', wordBreak: 'break-word', whiteSpace: 'normal', color: '#0f172a' }} title={c.name}>{(c.name || '').toLowerCase()}</td>
                            <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
                              {salesVal.toLocaleString('en-AE', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 600 }}>{fmtPctCol(pctVal, 2)}</td>
                          </tr>
                        );
                      });
                    })()}
                  </tbody>
                  <tfoot style={{ position: 'sticky', bottom: 0, background: '#f8fafc', zIndex: 2, boxShadow: '0 -1px 0 #e2e8f0' }}>
                    {(() => {
                      const displayCustomers = topCustomersData.slice(0, 10);
                      const totalSales = displayCustomers.reduce((s, c) => s + (Number(c.value) || 0), 0);
                      return (
                        <tr style={{ background: '#f8fafc', fontWeight: 800, color: '#1e3a8a' }}>
                          <td colSpan={2} style={{ padding: '8px', textAlign: 'center' }}>Total</td>
                          <td style={{ padding: '8px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                            {totalSales.toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td style={{ padding: '8px', textAlign: 'right' }}>100.00%</td>
                        </tr>
                      );
                    })()}
                  </tfoot>
                </table>
              </div>
            ) : (
              <div style={{ textAlign: 'center', color: C.muted, fontSize: '0.8rem', paddingTop: 60 }}>No data available</div>
            )}
          </div>

          {/* 3. Revenue by Salesman */}
          <div className="card" style={{ padding: '16px 20px 12px', display: 'flex', flexDirection: 'column', flex: '1 1 300px', minWidth: 300 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 16 }}>
              <div style={{ fontSize: '0.88rem', fontWeight: 800, color: C.navy }}>Revenue by Salesperson ({currentCurrency})</div>
              <ChartMenu onViewAll={() => setOpenModal('salesmanSummary')} endpoint="salesman-summary" filters={{ ...appliedFilters, unit: inMillions ? 'millions' : 'aed' }} />
            </div>
            {loading.salesmanSummary ? (
              <div style={{ flex: 1, background: 'linear-gradient(90deg,#f8fafc 25%,#f1f5f9 50%,#f8fafc 75%)', backgroundSize: '200% 100%', animation: 'shimmer 1.5s infinite', borderRadius: 8 }} />
            ) : salesmanSummaryData.length > 0 ? (
              <div style={{ flex: 1, overflowX: 'hidden', borderRadius: 8, border: `1px solid ${C.border}` }}>
                <table style={{ width: '100%', height: '100%', tableLayout: 'fixed', borderCollapse: 'collapse', fontSize: '0.74rem' }}>
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'center', width: '10%' }}>#</th>
                      <th style={{ textAlign: 'left', width: '38%', whiteSpace: 'normal' }}>Salesperson</th>
                      <th style={{ textAlign: 'right', width: '32%', whiteSpace: 'normal' }}>Sales ({currentCurrency})</th>
                      <th style={{ textAlign: 'right', width: '20%', whiteSpace: 'normal' }}>% Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {salesmanSummaryData.slice(0, 5).map((c, i) => {
                      const name = c.salesman || c.sales_person || c.salesman_name || 'Unknown';
                      const salesVal = Number(c.sales) || 0;
                      const pctVal = c.percentage != null ? Number(c.percentage) : null;
                      return (
                        <tr key={i}>
                          <td style={{ textAlign: 'center', fontWeight: 600 }}>{i + 1}</td>
                          <td style={{ textAlign: 'left', fontWeight: 600, wordBreak: 'break-word', whiteSpace: 'normal', color: '#0f172a' }} title={name}>{name}</td>
                          <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
                            {salesVal.toLocaleString('en-AE', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 600 }}>{pctVal != null ? `${pctVal.toFixed(2)}%` : '—'}</td>
                        </tr>
                      );
                    })}
                    <tr style={{ background: '#f8fafc', fontWeight: 800, color: '#1e3a8a' }}>
                      <td colSpan={2} style={{ padding: '8px', textAlign: 'center' }}>
                        <span>Total</span>
                        <InfoTooltip text="This percentage represents the combined share of the Top 5 salespeople — not 100% of global revenue." />
                      </td>
                      <td style={{ padding: '8px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                        {salesmanSummaryData.slice(0, 5).reduce((s, c) => s + (Number(c.sales) || 0), 0)
                          .toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td style={{ padding: '8px', textAlign: 'right' }}>
                        <span>{salesmanSummaryData.slice(0, 5).reduce((s, c) => s + (Number(c.percentage) || 0), 0).toFixed(2)}%</span>
                        <span style={{ display: 'block', fontSize: '8.5px', fontWeight: 500, color: '#6366f1', marginTop: 1, wordBreak: 'break-word', whiteSpace: 'normal' }}>Top 5 Aggregate</span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <div style={{ textAlign: 'center', color: C.muted, fontSize: '0.8rem', paddingTop: 60 }}>No data available</div>
            )}
          </div>
        </div>

        {/* ── Sales Revenue Detailed View — sourced from /subdivision-detail ── */}
        <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: 8, marginTop: 14 }}>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 20px', borderBottom: `1px solid ${C.border}`, background: '#fff', flexWrap: 'wrap', gap: 4 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ fontWeight: 800, fontSize: '0.95rem', color: '#1e1b4b' }}>
                Sales Revenue Consolidated View
              </span>
              <span style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 500, padding: '2px 8px', background: '#f1f5f9', borderRadius: 12 }}>
                Amounts in {currentCurrency}{inMillions ? ' (M)' : ''}
              </span>
            </div>
            <ChartMenu onViewAll={() => setOpenModal('consolidatedView')} endpoint="subdivision-detail" filters={{ ...appliedFilters, unit: inMillions ? 'millions' : 'aed' }} />
          </div>

          {/* Table body */}
          <ErrorBoundary name="SalesRevenueConsolidatedView">
            {loading.subDiv ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '16px 20px' }}>
              {Array.from({ length: 10 }).map((_, i) => <Skeleton key={i} h={16} />)}
            </div>
          ) : (() => {
            const n = (r, ...keys) => {
              for (const k of keys) {
                const v = r[k];
                if (v !== undefined && v !== null && v !== '') return Number(v);
              }
              return null;
            };

            const TH_S = {
              background: '#f8fafc',
              fontSize: '0.74rem',
              padding: '8px 10px',
              fontWeight: 700,
              color: '#1e3a8a',
              textAlign: 'center',
              borderBottom: '2px solid #e2e8f0',
            };
            const TD_S = {
              fontSize: '0.74rem', padding: '8px 10px',
              color: '#334155', fontWeight: 500, textAlign: 'center',
              borderBottom: '1px solid #f1f5f9',
            };
            const TD_FOOT = {
              ...TD_S,
              color: '#1e3a8a',
              fontWeight: 800,
              background: '#f8fafc',
              borderTop: '2px solid #e2e8f0',
              borderBottom: 'none',
            };

            const rc = appliedFilters.reportingCurrency || 'AED';

            const fmtAED = v => (v !== null && v !== undefined && !isNaN(v))
              ? (inMillions ? (Number(v) / 1000000).toFixed(2) + 'M' : Number(v).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 }))
              : '—';
            // Only prepend currency if it is a real ISO code (not null / '—' / 'AED')
            const fmtLedger = (v, currency) => { if (v === null || v === undefined || isNaN(v)) return '-'; return inMillions ? (Number(v) / 1000000).toFixed(2) + 'M' : Number(v).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 }); };

            // Map subdivisionRawData rows — field names from /subdivision-detail endpoint
            const detailRows2 = [...subdivisionRawData].map(r => {
              const salesPtdAed = n(r, 'sales_ptd', 'sales_ptd_aed', 'sales', 'sales_aed');
              const targetSalesPtd = n(r, 'target_sales_ptd', 'target_sales_ptd_aed', 'target_sales', 'sales_target', 'target');
              const salesYtdAed = n(r, 'sales_ytd', 'sales_ytd_aed');
              const targetSalesYtd = n(r, 'target_sales_ytd', 'target_sales_ytd_aed');
              const vPtd = n(r, 'variance_target_ptd_pct') ?? (
                (salesPtdAed != null && targetSalesPtd)
                  ? ((salesPtdAed - targetSalesPtd) / Math.abs(targetSalesPtd)) * 100
                  : null
              );
              const vYtd = n(r, 'variance_target_ytd_pct') ?? (
                (salesYtdAed != null && targetSalesYtd)
                  ? ((salesYtdAed - targetSalesYtd) / Math.abs(targetSalesYtd)) * 100
                  : null
              );
              return {
                legalEntity:    r.legal_entity ?? '—',
                subDiv:         r.subdivision ?? '—',
                parentDiv:      r.parent_division ?? '—',
                ledgerCurrency: r.ledger_currency ?? null,
                salesLedger:    r.sales_ptd_ledger_currency ?? null,
                salesRC:        salesPtdAed,
                salesYtdAed:    salesYtdAed,
                targetSalesPtd: targetSalesPtd,
                targetSalesYtd: targetSalesYtd,
                variancePtdPct: vPtd,
                varianceYtdPct: vYtd,
                pct:            r.percentage ?? null,
              };
            }).sort((a, b) => {
              const c1 = String(a.legalEntity ?? '').localeCompare(String(b.legalEntity ?? ''));
              if (c1 !== 0) return c1;
              const c2 = String(a.parentDiv ?? '').localeCompare(String(b.parentDiv ?? ''));
              if (c2 !== 0) return c2;
              return String(a.subDiv ?? '').localeCompare(String(b.subDiv ?? ''));
            });

            return (
              <div className="sr-table-scroll" style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th rowSpan={2} style={{ ...TH_S, textAlign: 'center', verticalAlign: 'middle', width: '180px', maxWidth: '200px' }}>LEGAL ENTITY</th>
                      <th rowSpan={2} style={{ ...TH_S, textAlign: 'center', verticalAlign: 'middle', width: '130px' }}>SUB-DIVISION</th>
                      <th rowSpan={2} style={{ ...TH_S, textAlign: 'center', verticalAlign: 'middle', width: '120px' }}>PARENT DIVISION</th>
                      <th colSpan={2} style={{ ...TH_S, textAlign: 'center', verticalAlign: 'middle', background: '#f8fafc', borderBottom: '1px solid #cbd5e1', borderLeft: '1px solid #cbd5e1', borderRight: '1px solid #cbd5e1', color: C.navy }}>
                        SALES IN LEDGER CURRENCY
                      </th>
                      <th rowSpan={2} style={{ ...TH_S, textAlign: 'center', verticalAlign: 'middle', width: '110px' }}>SALES IN {currentCurrency}</th>
                      <th rowSpan={2} style={{ ...TH_S, textAlign: 'center', verticalAlign: 'middle', width: '110px' }}>TARGET IN {currentCurrency}</th>
                      <th colSpan={2} style={{ ...TH_S, textAlign: 'center', verticalAlign: 'middle', background: '#f1f5f9', borderBottom: '1px solid #cbd5e1', borderLeft: '1px solid #cbd5e1', borderRight: '1px solid #cbd5e1', color: C.navy }}>
                        VARIANCE
                      </th>
                      <th rowSpan={2} style={{ ...TH_S, textAlign: 'center', verticalAlign: 'middle', width: '80px' }}>% SHARE</th>
                    </tr>
                    <tr>
                      <th style={{ ...TH_S, textAlign: 'center', verticalAlign: 'middle', fontSize: '0.7rem', padding: '6px 8px', width: '82px', whiteSpace: 'nowrap', borderLeft: '1px solid #cbd5e1' }}>CURRENCY</th>
                      <th style={{ ...TH_S, textAlign: 'center', verticalAlign: 'middle', fontSize: '0.7rem', padding: '6px 8px', width: '90px', whiteSpace: 'nowrap', borderRight: '1px solid #cbd5e1' }}>AMOUNT</th>
                      <th style={{ ...TH_S, textAlign: 'center', verticalAlign: 'middle', fontSize: '0.7rem', padding: '6px 8px', width: '75px', whiteSpace: 'nowrap', borderLeft: '1px solid #cbd5e1' }}>MTD %</th>
                      <th style={{ ...TH_S, textAlign: 'center', verticalAlign: 'middle', fontSize: '0.7rem', padding: '6px 8px', width: '75px', whiteSpace: 'nowrap', borderRight: '1px solid #cbd5e1' }}>YTD %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detailRows2.length === 0 ? (
                      <tr>
                        <td colSpan={10} style={{ ...TD_S, textAlign: 'center', color: C.muted, padding: '40px 14px' }}>
                          No data available for the selected filters
                        </td>
                      </tr>
                    ) : detailRows2.slice(0, 10).map((row, idx) => {
                      const bgBase = idx % 2 === 0 ? '#fff' : '#fafbfd';
                      return (
                        <tr key={idx}
                          style={{ background: bgBase, transition: 'background 0.12s' }}
                          onMouseEnter={e => { e.currentTarget.style.background = '#f5f3ff'; }}
                          onMouseLeave={e => { e.currentTarget.style.background = bgBase; }}
                        >
                          <td style={{ ...TD_S, textAlign: 'left', fontWeight: 600, color: '#1e1b4b', width: '180px', maxWidth: '200px', whiteSpace: 'normal', wordBreak: 'break-word', lineHeight: 1.35 }}
                              title={row.legalEntity}>{row.legalEntity}</td>
                          <td style={{ ...TD_S, textAlign: 'left', width: '130px', whiteSpace: 'normal', wordBreak: 'break-word' }}>{row.subDiv}</td>
                          <td style={{ ...TD_S, textAlign: 'left', width: '120px', whiteSpace: 'normal', wordBreak: 'break-word' }}>{row.parentDiv}</td>
                          <td style={{ ...TD_S, textAlign: 'center', fontWeight: 600, width: '65px' }}>
                            {row.ledgerCurrency || '—'}
                          </td>
                          <td style={{ ...TD_S, textAlign: 'right', width: '95px' }}>{fmtLedger(row.salesLedger, row.ledgerCurrency)}</td>
                          <td style={{ ...TD_S, textAlign: 'right', fontWeight: 600, color: '#2563eb', width: '110px' }}>{fmtAED(row.salesRC)}</td>
                          <td style={{ ...TD_S, textAlign: 'right', fontWeight: 600, color: '#475569', width: '110px' }}>
                            {row.targetSalesPtd != null && !isNaN(row.targetSalesPtd) && Number(row.targetSalesPtd) > 0
                              ? fmtAED(row.targetSalesPtd)
                              : '—'}
                          </td>
                          <td style={{ ...TD_S, textAlign: 'right', width: '75px', borderLeft: '1px solid #f1f5f9' }}>
                            {row.variancePtdPct != null && !isNaN(row.variancePtdPct) ? fmtPctCol(row.variancePtdPct, 1) : '—'}
                          </td>
                          <td style={{ ...TD_S, textAlign: 'right', width: '75px', borderRight: '1px solid #f1f5f9' }}>
                            {row.varianceYtdPct != null && !isNaN(row.varianceYtdPct) ? fmtPctCol(row.varianceYtdPct, 1) : '—'}
                          </td>
                          <td style={{ ...TD_S, textAlign: 'right', width: '80px' }}>
                            {row.pct !== null && row.pct !== undefined ? `${Number(row.pct).toFixed(2)}%` : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td style={{ ...TD_FOOT, textAlign: 'left', width: '180px', maxWidth: '200px' }}>Total ({detailRows2.length} Sub-Divisions)</td>
                      <td style={{ ...TD_FOOT, textAlign: 'left', width: '130px' }}>—</td>
                      <td style={{ ...TD_FOOT, textAlign: 'left', width: '120px' }}>—</td>
                      <td style={{ ...TD_FOOT, textAlign: 'center', width: '65px' }}>—</td>
                      <td style={{ ...TD_FOOT, textAlign: 'right', width: '95px' }}>—</td>
                      <td style={{ ...TD_FOOT, textAlign: 'right', color: '#1e3a8a', width: '110px' }}>
                        {fmtAED(detailRows2.reduce((s, r) => s + (Number(r.salesRC) || 0), 0))}
                      </td>
                      <td style={{ ...TD_FOOT, textAlign: 'right', color: '#1e3a8a', width: '110px' }}>
                        {(() => {
                          const totalTgt = detailRows2.reduce((s, r) => s + (Number(r.targetSalesPtd) || 0), 0);
                          return totalTgt > 0 ? fmtAED(totalTgt) : '—';
                        })()}
                      </td>
                      <td style={{ ...TD_FOOT, textAlign: 'right', width: '75px', borderLeft: '1px solid #e2e8f0' }}>
                        {(() => {
                          const totalSales = detailRows2.reduce((s, r) => s + (Number(r.salesRC) || 0), 0);
                          const totalTgt = detailRows2.reduce((s, r) => s + (Number(r.targetSalesPtd) || 0), 0);
                          if (!totalTgt) return '—';
                          return fmtPctCol(((totalSales - totalTgt) / Math.abs(totalTgt)) * 100, 1);
                        })()}
                      </td>
                      <td style={{ ...TD_FOOT, textAlign: 'right', width: '75px', borderRight: '1px solid #e2e8f0' }}>
                        {(() => {
                          const totalYtd = detailRows2.reduce((s, r) => s + (Number(r.salesYtdAed) || 0), 0);
                          const totalTgtYtd = detailRows2.reduce((s, r) => s + (Number(r.targetSalesYtd) || 0), 0);
                          if (!totalTgtYtd) return '—';
                          return fmtPctCol(((totalYtd - totalTgtYtd) / Math.abs(totalTgtYtd)) * 100, 1);
                        })()}
                      </td>
                      <td style={{ ...TD_FOOT, textAlign: 'right', width: '80px' }}>
                        {fmtPctCol(detailRows2.reduce((s, r) => s + (Number(r.pct) || 0), 0), 2)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            );
          })()}
          </ErrorBoundary>

          {/* Footer note */}
          <div style={{ fontSize: '0.62rem', color: C.muted, padding: '8px 20px 10px', display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #f1f5f9', flexWrap: 'wrap', gap: 4 }}>
            <span>All values are in <strong>{currentCurrency}</strong> &nbsp;|&nbsp; {dataAsOf && `Last Updated On: ${dataAsOf}`}</span>
            <span>Source: Oracle Fusion Cloud</span>
          </div>
        </div>
        {/* ── Footer ── */}
        <div style={{
          fontSize: '0.65rem', color: C.muted,
          display: 'flex', justifyContent: 'space-between',
          paddingTop: 10, paddingBottom: 4, flexWrap: 'wrap', gap: 4,
        }}>
          <span>
            All values are in <strong>{currentCurrency}</strong>&nbsp;|&nbsp;
            {dataAsOf && `Last Updated On: ${dataAsOf}`}&nbsp;|&nbsp;
            <span style={{ color: C.green, fontWeight: 700 }}>● Live</span>
          </span>
          <span>☁️ Source: Oracle Fusion Cloud</span>
        </div>

      </div>

      {/* ── View-All Modals ── */}

      {/* Legal Entity Detail Modal — 11 cols */}
      <DetailApiModal
        canExport={canExport}
        isOpen={openModal === 'legalEntity'}
        onClose={() => setOpenModal(null)}
        title="Sales Revenue by Legal Entity Detailed View"
        endpoint="legal-entity-detail"
        fetchFn={(f) => fetchLegalEntityDetail(f).then(res => ({ ...res, data: applyLargestRemainder(res.data, 'percentage', 2) }))}
        columnDefs={legalEntityCols.filter(c => !hideTargetUI || (!(c.key || '').includes('target') && !(c.key || '').includes('variance') && !(c.label || '').includes('Target') && !(c.label || '').includes('Change %') && !(c.label || '').includes('Variance')))}
        headerGroups={legalEntityHeaderGroups.filter(g => !hideTargetUI || (!(g.label || '').includes('Target') && !(g.label || '').includes('Variance')))}
        filters={{ ...appliedFilters, unit: inMillions ? 'millions' : 'aed' }}
        localFiltersConfig={[
          { key: 'legalGroupId',       label: 'Legal Group',      options: filterOptions.legalGroups },
            { key: 'legalEntityId',    label: 'Legal Entity',    options: filterOptions.legalEntities },
          { key: 'parentDivisionId', label: 'Parent Division', options: filterOptions.parentDivs },
          { key: 'subdivisionId',    label: 'Sub-Division',    options: filterOptions.subDivs },
        ]}
        dateFiltersConfig={[
          { fromKey: 'fromDate', toKey: 'toDate', label: 'Period' },
        ]}
        showUnitToggle={true}
        searchPlaceholder="Search legal entities..."
        periodLabel={appliedPeriodLabel}
      />

      {/* Parent Division Detail Modal — 7 cols */}
      <DetailApiModal
        canExport={canExport}
        isOpen={openModal === 'parentDiv'}
        onClose={() => setOpenModal(null)}
        title="Sales Revenue by Parent Division Detailed View"
        endpoint="parent-division-detail"
        fetchFn={(f) => fetchParentDivisionDetail(f).then(res => ({ ...res, data: applyLargestRemainder(res.data, 'percentage', 2) }))}
        columnDefs={parentDivisionCols.filter(c => !hideTargetUI || (!(c.key || '').includes('target') && !(c.key || '').includes('variance') && !(c.label || '').includes('Target') && !(c.label || '').includes('Change %') && !(c.label || '').includes('Variance')))}
        headerGroups={parentDivisionHeaderGroups.filter(g => !hideTargetUI || (!(g.label || '').includes('Target') && !(g.label || '').includes('Variance')))}
        filters={{ ...appliedFilters, unit: inMillions ? 'millions' : 'aed' }}
        localFiltersConfig={[
          { key: 'legalGroupId',       label: 'Legal Group',      options: filterOptions.legalGroups },
            { key: 'legalEntityId',    label: 'Legal Entity',    options: filterOptions.legalEntities },
          { key: 'subdivisionId',    label: 'Sub-Division',    options: filterOptions.subDivs },
          { key: 'customerType',     label: 'Customer Type',   options: filterOptions.customerTypes },
          { key: 'salesCategories',  label: 'Sales Category',  options: filterOptions.salesCategories },
          { key: 'salesman',         label: 'Salesperson',     options: filterOptions.salesmen },
        ]}

        dateFiltersConfig={[
          { fromKey: 'fromDate', toKey: 'toDate', label: 'Period' },
        ]}
        showUnitToggle={true}
        searchPlaceholder="Search parent divisions..."
        periodLabel={appliedPeriodLabel}
      />

      {/* Sub-Division Detail Modal — 13 cols */}
      <DetailApiModal
        canExport={canExport}
        isOpen={openModal === 'subDiv'}
        onClose={() => setOpenModal(null)}
        title="Sales Revenue by Sub Division - Detailed View"
        endpoint="subdivision-detail"
        fetchFn={(f) => fetchSubdivisionDetail(f).then(res => ({ ...res, data: applyLargestRemainder(res.data, 'percentage', 2) }))}
        columnDefs={subdivisionCols.filter(c => !hideTargetUI || (!(c.key || '').includes('target') && !(c.key || '').includes('variance') && !(c.label || '').includes('Target') && !(c.label || '').includes('Change %') && !(c.label || '').includes('Variance')))}
        headerGroups={subDivisionHeaderGroups.filter(g => !hideTargetUI || (!(g.label || '').includes('Target') && !(g.label || '').includes('Variance')))}
        filters={{ ...appliedFilters, unit: inMillions ? 'millions' : 'aed' }}
        localFiltersConfig={[
          { key: 'legalGroupId',       label: 'Legal Group',      options: filterOptions.legalGroups },
            { key: 'legalEntityId',    label: 'Legal Entity',    options: filterOptions.legalEntities },
          { key: 'parentDivisionId', label: 'Parent Division', options: filterOptions.parentDivs },
          { key: 'subdivisionId',    label: 'Sub-Division',    options: filterOptions.subDivs },
        ]}
        dateFiltersConfig={[
          { fromKey: 'fromDate', toKey: 'toDate', label: 'Period' },
        ]}
        showUnitToggle={true}
        searchPlaceholder="Search sub-divisions..."
        periodLabel={appliedPeriodLabel}
      />

      {/* Consolidated View — View All Modal (separate from Sub-Division bar chart modal) */}
      <DetailApiModal
        canExport={canExport}
        isOpen={openModal === 'consolidatedView'}
        onClose={() => setOpenModal(null)}
        title={
          consolidatedTab === 'consolidated' ? "Sales Revenue Consolidated View" :
          consolidatedTab === 'parent' ? "Sales Revenue by Parent Division Detailed View" :
          "Sales Revenue by Parent Division - MoM"
        }
        endpoint={
          consolidatedTab === 'consolidated' ? "subdivision-detail" :
          consolidatedTab === 'parent' ? "parent-division-detail" :
          "parent-division-monthly"
        }
        fetchFn={(f) => {
          if (consolidatedTab === 'consolidated') {
            return fetchSubdivisionDetail(f).then(res => ({ ...res, data: applyLargestRemainder(res.data, 'percentage', 2) }));
          } else if (consolidatedTab === 'parent') {
            return fetchParentDivisionDetail(f).then(res => ({ ...res, data: applyLargestRemainder(res.data, 'percentage', 2) }));
          } else {
            return fetchParentDivisionMonthly(f);
          }
        }}
        columnDefs={
          consolidatedTab === 'consolidated' ? subdivisionCols.filter(c => !hideTargetUI || (!(c.key || '').includes('target') && !(c.key || '').includes('variance') && !(c.label || '').includes('Target') && !(c.label || '').includes('Change %') && !(c.label || '').includes('Variance'))) :
          consolidatedTab === 'parent' ? parentDivisionCols.filter(c => !hideTargetUI || (!(c.key || '').includes('target') && !(c.key || '').includes('variance') && !(c.label || '').includes('Target') && !(c.label || '').includes('Change %') && !(c.label || '').includes('Variance'))) :
          parentDivisionMoMCols
        }
        headerGroups={
          consolidatedTab === 'consolidated' ? subDivisionHeaderGroups.filter(g => !hideTargetUI || (!(g.label || '').includes('Target') && !(g.label || '').includes('Variance'))) :
          consolidatedTab === 'parent' ? parentDivisionHeaderGroups.filter(g => !hideTargetUI || (!(g.label || '').includes('Target') && !(g.label || '').includes('Variance'))) :
          parentDivisionMoMHeaderGroups
        }
        tabs={[
          { id: 'consolidated', label: 'Consolidated', onClick: () => setConsolidatedTab('consolidated') },
          { id: 'parent', label: 'Parent-wise', onClick: () => setConsolidatedTab('parent') },
          { id: 'mom', label: 'Month-on-Month', onClick: () => setConsolidatedTab('mom') }
        ]}
        activeTabId={consolidatedTab}
        filters={{ ...appliedFilters, unit: inMillions ? 'millions' : 'aed' }}
        localFiltersConfig={[
          { key: 'legalGroupId',       label: 'Legal Group',      options: filterOptions.legalGroups },
            { key: 'legalEntityId',    label: 'Legal Entity',    options: filterOptions.legalEntities },
          { key: 'parentDivisionId', label: 'Parent Division', options: filterOptions.parentDivs },
          { key: 'subdivisionId',    label: 'Sub-Division',    options: filterOptions.subDivs },
        ]}
        dateFiltersConfig={[
          { fromKey: 'fromDate', toKey: 'toDate', label: 'Period' },
        ]}
        showUnitToggle={true}
        searchPlaceholder="Search sub-divisions..."
        periodLabel={appliedPeriodLabel}
      />

      {/* Salesman View All Modal — uses /salesman-summary (aggregated) */}
      <DetailApiModal
        canExport={canExport}
        isOpen={openModal === 'salesmanSummary'}
        onClose={() => setOpenModal(null)}
        title="Revenue by Salesperson — Full Detail View"
        endpoint="salesman-summary"
        fetchFn={fetchSalesmanSummary}
        columnDefs={salesmanSummaryCols.filter(c => !hideTargetUI || (!(c.key || '').includes('target') && !(c.key || '').includes('variance') && !(c.label || '').includes('Target') && !(c.label || '').includes('Change %') && !(c.label || '').includes('Variance')))}
        headerGroups={salesmanSummaryHeaderGroups.filter(g => !hideTargetUI || (!(g.label || '').includes('Target') && !(g.label || '').includes('Variance')))}
        filters={{ ...appliedFilters, unit: inMillions ? 'millions' : 'aed' }}
        localFiltersConfig={[
          { key: 'legalGroupId',       label: 'Legal Group',      options: filterOptions.legalGroups },
            { key: 'legalEntityId',    label: 'Legal Entity',    options: filterOptions.legalEntities },
          { key: 'parentDivisionId', label: 'Parent Division', options: filterOptions.parentDivs },
          { key: 'subdivisionId',    label: 'Sub-Division',    options: filterOptions.subDivs },
        ]}
        dateFiltersConfig={[
          { fromKey: 'fromDate', toKey: 'toDate', label: 'Period' },
        ]}
        showUnitToggle={true}
        searchPlaceholder="Search salespeople..."
        periodLabel={appliedPeriodLabel}
      />

      {/* Salesman Detail Drill-Down Modal — uses /salesman-detail (13 cols) */}
      <DetailApiModal
        canExport={canExport}
        isOpen={openModal === 'salesmanDetail'}
        onClose={() => setOpenModal(null)}
        title="Salesperson Detail - Transaction Drill-Down"
        endpoint="salesman-detail"
        fetchFn={fetchSalesmanDetail}
        columnDefs={salesmanDetailCols.filter(c => !hideTargetUI || (!(c.key || '').includes('target') && !(c.key || '').includes('variance') && !(c.label || '').includes('Target') && !(c.label || '').includes('Change %') && !(c.label || '').includes('Variance')))}
        headerGroups={salesmanSummaryHeaderGroups.filter(g => !hideTargetUI || (!(g.label || '').includes('Target') && !(g.label || '').includes('Variance')))}
        filters={{ ...appliedFilters, unit: inMillions ? 'millions' : 'aed' }}
        localFiltersConfig={[
          { key: 'legalGroupId',       label: 'Legal Group',      options: filterOptions.legalGroups },
            { key: 'legalEntityId',    label: 'Legal Entity',    options: filterOptions.legalEntities },
          { key: 'parentDivisionId', label: 'Parent Division', options: filterOptions.parentDivs },
          { key: 'subdivisionId',    label: 'Sub-Division',    options: filterOptions.subDivs },
        ]}
        searchPlaceholder="Search salesperson detail..."
        periodLabel={appliedPeriodLabel}
      />


      {/* Customer Summary Modal */}
      <DetailApiModal
        canExport={canExport}
        isOpen={openModal === 'customerSummary'}
        onClose={() => setOpenModal(null)}
        title="Sales Revenue by Customers - Detailed View"
        endpoint="customer-summary"
        fetchFn={fetchCustomerSummary}
        columnDefs={customerSummaryCols.filter(c => !hideTargetUI || (!(c.key || '').includes('target') && !(c.key || '').includes('variance') && !(c.label || '').includes('Target') && !(c.label || '').includes('Change %') && !(c.label || '').includes('Variance')))}
        filters={{ ...appliedFilters, unit: inMillions ? 'millions' : 'aed' }}
        localFiltersConfig={[
          { key: 'legalGroupId', label: 'Groups', options: filterOptions.legalGroups },
            { key: 'legalEntityId', label: 'Entities', options: filterOptions.legalEntities },
          { key: 'parentDivisionId', label: 'Divisions', options: filterOptions.parentDivs },
          { key: 'subdivisionId', label: 'Sub-Divs', options: filterOptions.subDivs },
          { key: 'customerType', label: 'Type', options: filterOptions.customerTypes }
        ]}
        dateFiltersConfig={[
          { fromKey: 'fromDate', toKey: 'toDate', label: 'Period' },
        ]}
        showUnitToggle={true}
        searchPlaceholder="Search customers..."
        periodLabel={appliedPeriodLabel}
      />

      {/* Customer Detail Drill-Down Modal */}
      <DetailApiModal
        canExport={canExport}
        isOpen={openModal === 'customerDetail'}
        onClose={() => setOpenModal(null)}
        title="Customer Detail — Full Breakdown"
        endpoint="customer-detail"
        fetchFn={fetchCustomerDetail}
        columnDefs={customerDetailCols.filter(c => !hideTargetUI || (!(c.key || '').includes('target') && !(c.key || '').includes('variance') && !(c.label || '').includes('Target') && !(c.label || '').includes('Change %') && !(c.label || '').includes('Variance')))}
        filters={{ ...appliedFilters, unit: inMillions ? 'millions' : 'aed' }}
        localFiltersConfig={[
          { key: 'legalGroupId',       label: 'Legal Group',      options: filterOptions.legalGroups },
            { key: 'legalEntityId',    label: 'Legal Entity',    options: filterOptions.legalEntities },
          { key: 'parentDivisionId', label: 'Parent Division', options: filterOptions.parentDivs },
          { key: 'subdivisionId',    label: 'Sub-Division',    options: filterOptions.subDivs },
        ]}
        searchPlaceholder="Search customer detail..."
        periodLabel={appliedPeriodLabel}
      />

      {/* Summary Detail — Sales Revenue Consolidated Report */}
      <DetailApiModal
        canExport={canExport}
        isOpen={openModal === 'summaryDetail'}
        onClose={() => setOpenModal(null)}
        title="Sales Revenue Consolidated Report"
        endpoint="summary-detail"
        fetchFn={fetchSummaryDetail}
        filters={{ ...appliedFilters, unit: inMillions ? 'millions' : 'aed' }}
        localFiltersConfig={[
          { key: 'legalGroupId',       label: 'Legal Group',      options: filterOptions.legalGroups },
            { key: 'legalEntityId',    label: 'Legal Entity',    options: filterOptions.legalEntities },
          { key: 'parentDivisionId', label: 'Parent Division', options: filterOptions.parentDivs },
          { key: 'subdivisionId',    label: 'Sub-Division',    options: filterOptions.subDivs },
        ]}
        headerGroups={[
          { label: 'LE',                        colSpan: 1 },
          { label: 'Parent Division',           colSpan: 1 },
          { label: 'Sub Division',              colSpan: 1 },
          { label: `Sales Revenue (${currentCurrency})`,       colSpan: 2 },
          { label: `Target Sales Revenue (${currentCurrency})`,colSpan: 2 },
          { label: 'Change %',                  colSpan: 1 },
          { label: `Gross Margin (${currentCurrency})`,        colSpan: 3 },
          { label: `Target Gross Margin (${currentCurrency})`, colSpan: 3 },
          { label: 'Change %',                  colSpan: 1 },
        ]}
        columnDefs={(() => {
          const fmtAED = v => {
            if (v == null) return '—';
            const n = Number(v);
            if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
            if (Math.abs(n) >= 1_000)     return `${(n / 1_000).toFixed(1)}K`;
            return `${n.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
          };
          const fmtPct = v => {
              if (v == null || isNaN(v)) return '—';
              const num = Number(v);
              return num < 0 ? <span style={{ color: '#ef4444' }}>{num.toFixed(1)}%</span> : `${num.toFixed(1)}%`;
            };
          const sumKey = (rows, key) => rows.reduce((s, r) => s + (Number(r[key]) || 0), 0);

          return [
            // Identity
            { key: 'legal_entity',                  label: 'LE',              align: 'left',  noTotal: true },
            { key: 'parent_division',               label: 'Parent Division', align: 'left',  noTotal: true },
            { key: 'subdivision',                   label: 'Sub Division',    align: 'left',  noTotal: true, groupEnd: true },

            // Sales Revenue
            { key: 'revenue_ptd_aed',               label: 'MTD',             align: 'right', fmt: fmtAED, totalFn: rows => fmtAED(sumKey(rows, 'revenue_ptd_aed')) },
            { key: 'revenue_ytd_aed',               label: 'YTD',             align: 'right', fmt: fmtAED, totalFn: rows => fmtAED(sumKey(rows, 'revenue_ytd_aed')), groupEnd: true },
            
            // Target Sales Revenue
            { key: 'target_sales_ptd_aed',          label: 'MTD',             align: 'right', fmt: fmtAED, totalFn: rows => fmtAED(sumKey(rows, 'target_sales_ptd_aed')) },
            { key: 'target_sales_ytd_aed',          label: 'YTD',             align: 'right', fmt: fmtAED, totalFn: rows => fmtAED(sumKey(rows, 'target_sales_ytd_aed')), groupEnd: true },
            
            // Sales Change %
            { key: 'variance_target_ytd_pct',       label: 'Change %',        align: 'right', fmt: fmtPct, totalFn: rows => {
                const sY = sumKey(rows, 'revenue_ytd_aed');
                const tY = sumKey(rows, 'target_sales_ytd_aed');
                if (!tY) return '—';
                return fmtPct(((sY - tY) / Math.abs(tY)) * 100);
            }, groupEnd: true },

            // Gross Margin
            { key: 'gross_margin_ptd_aed',          label: 'MTD',             align: 'right', fmt: fmtAED, totalFn: rows => fmtAED(sumKey(rows, 'gross_margin_ptd_aed')) },
            { key: 'gross_margin_ytd_aed',          label: 'YTD',             align: 'right', fmt: fmtAED, totalFn: rows => fmtAED(sumKey(rows, 'gross_margin_ytd_aed')) },
            { key: 'gross_margin_pct',              label: 'GM %',            align: 'right', fmt: fmtPct, totalFn: rows => {
                const s = sumKey(rows, 'revenue_ytd_aed');
                const g = sumKey(rows, 'gross_margin_ytd_aed');
                if (!s) return '—';
                return fmtPct((g / s) * 100);
            }, groupEnd: true },

            // Target Gross Margin
            { key: 'target_gross_margin_ptd_aed',   label: 'MTD',             align: 'right', fmt: fmtAED, totalFn: rows => fmtAED(sumKey(rows, 'target_gross_margin_ptd_aed')) },
            { key: 'target_gross_margin_ytd_aed',   label: 'YTD',             align: 'right', fmt: fmtAED, totalFn: rows => fmtAED(sumKey(rows, 'target_gross_margin_ytd_aed')) },
            { key: 'target_gross_margin_pct',       label: 'GM %',            align: 'right', fmt: fmtPct, totalFn: rows => {
                const s = sumKey(rows, 'target_sales_ytd_aed');
                const g = sumKey(rows, 'target_gross_margin_ytd_aed');
                if (!s) return '—';
                return fmtPct((g / s) * 100);
            }, groupEnd: true },

            // GM Change %
            { key: 'variance_gm_ytd_pct',           label: 'Change %',        align: 'right', fmt: fmtPct, totalFn: rows => {
                const gY = sumKey(rows, 'gross_margin_ytd_aed');
                const tY = sumKey(rows, 'target_gross_margin_ytd_aed');
                if (!tY) return '—';
                return fmtPct(((gY - tY) / Math.abs(tY)) * 100);
            } }
          ];
        })()}

        searchPlaceholder="Search consolidated report..."
        periodLabel={appliedPeriodLabel}
      />



      {/* Revenue Trend Detailed View Modal */}
      <DetailApiModal
        canExport={canExport}
        isOpen={openModal === 'trend'}
        onClose={() => setOpenModal(null)}
        title="Revenue Trend Detailed View"
        endpoint="trend"
        fetchFn={async (f) => {
          let trendFilters = { ...f };
          if (trendFilters.toDate) {
            const [toYrStr, toMoStr] = String(trendFilters.toDate).split('-');
            const yr = parseInt(toYrStr, 10) || new Date(trendFilters.toDate).getFullYear();
            const mo = (toMoStr && /^\d{2}$/.test(toMoStr)) ? toMoStr : String(new Date(trendFilters.toDate).getMonth() + 1).padStart(2, '0');
            // If fromDate matches the single month of toDate (e.g. 2026-10-01 to 2026-10-31),
            // or is absent, expand to 01-Jan of that year so the full trend from start of year loads
            if (!trendFilters.fromDate || trendFilters.fromDate === `${yr}-${mo}-01`) {
              trendFilters.fromDate = `${yr}-01-01`;
            }
          }
          const res = await fetchTrend(trendFilters);
          const list = Array.isArray(res) ? res : (res?.data || []);
          const enriched = list.map(item => ({
            ...item,
            period: item.period_name || item.period || '',
            sales: item.sales != null ? Number(item.sales) : null,
            target_sales: item.target_sales != null ? Number(item.target_sales) : null,
            sales_py: (item.sales_py != null && Number(item.sales_py) !== 0) ? Number(item.sales_py) : null,
            variance_py_pct: item.variance_py_pct != null ? Number(item.variance_py_pct) : null,
            variance_target_pct: item.variance_target_pct != null ? Number(item.variance_target_pct) : null,
          }));
          return { data: enriched };
        }}
        columnDefs={trendCols}
        filters={{
          ...appliedFilters,
          fromDate: appliedFilters.toDate && /^\d{4}/.test(String(appliedFilters.toDate)) ? `${String(appliedFilters.toDate).slice(0, 4)}-01-01` : appliedFilters.fromDate
        }}
        localFiltersConfig={[
          { key: 'legalGroupId',       label: 'Legal Group',      options: filterOptions.legalGroups },
          { key: 'legalEntityId',      label: 'Legal Entity',     options: filterOptions.legalEntities },
          { key: 'parentDivisionId',   label: 'Parent Division',  options: filterOptions.parentDivs },
          { key: 'subdivisionId',      label: 'Sub-Division',     options: filterOptions.subDivs },
          { key: 'customerType',       label: 'Customer Type',    options: filterOptions.customerTypes },
          { key: 'salesCategories',    label: 'Sales Category',   options: filterOptions.salesCategories },
          { key: 'salesman',           label: 'Salesperson',      options: filterOptions.salesmen },
        ]}
        dateFiltersConfig={[
          { fromKey: 'fromDate', toKey: 'toDate', label: 'Period' },
        ]}
        showUnitToggle={true}
        searchPlaceholder="Search periods..."
        periodLabel={appliedPeriodLabel}
      />
      </>
    </ErrorBoundary>
  );
}







