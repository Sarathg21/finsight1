
import React, { useMemo, useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Maximize2, Minimize2 } from "lucide-react";
import ExportButtons from "../Common/ExportButtons";
import { exportOpexCategoryBreakdown, getOpexFilterOptions } from "../../api/opexApi";

/* =========================================================
   FORMAT NUMBER
========================================================= */

const formatNumber = (value) => {
    if (
        value === null ||
        value === undefined ||
        value === "" ||
        value === "-"
    ) {
        return "—";
    }

    const number = Number(value);

    if (!Number.isFinite(number)) {
        return "—";
    }

    return number.toLocaleString("en-US", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
    });
};

/* =========================================================
   FORMAT PERCENTAGE
========================================================= */

const formatPercentage = (value) => {
    if (
        value === null ||
        value === undefined ||
        value === "" ||
        value === "-"
    ) {
        return "—";
    }

    const number = Number(value);

    if (!Number.isFinite(number)) {
        return "—";
    }

    return `${number.toLocaleString("en-US", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
    })}%`;
};

/* =========================================================
   GET VALUE
========================================================= */

const getValue = (row, keys = []) => {
    for (const key of keys) {
        if (
            row?.[key] !== null &&
            row?.[key] !== undefined &&
            row?.[key] !== ""
        ) {
            return row[key];
        }
    }

    return null;
};

/* =========================================================
   HAS VALUE
========================================================= */

const hasValue = (value) => {
    return (
        value !== null &&
        value !== undefined &&
        value !== ""
    );
};

/* =========================================================
   TABLE NUMBER COLORS
   Actual/target negatives remain red. Expense variances use
   favourable/unfavourable semantics: negative = green,
   positive = red, zero or unavailable = default color.
========================================================= */

const getNumberColor = (value, defaultColor = "#334155") => {
    if (value === null || value === undefined || value === "") {
        return defaultColor;
    }
    const number = Number(value);
    return Number.isFinite(number) && number < 0
        ? "#dc2626"
        : defaultColor;
};

const getVarianceColor = (value, defaultColor = "#334155") => {
    if (value === null || value === undefined || value === "") {
        return defaultColor;
    }
    const number = Number(value);
    if (!Number.isFinite(number) || number === 0) return defaultColor;
    return number < 0 ? "#16a34a" : "#dc2626";
};

/* =========================================================
   NATURAL ACCOUNT DISPLAY
   Prevent repeated account code when account_name already
   contains the same account code.
========================================================= */

const getNaturalAccountName = (account) => {
    const code = String(account?.account_code ?? "").trim();
    const name = String(account?.account_name ?? "").trim();

    if (!name) {
        return "—";
    }

    if (!code) {
        return name;
    }

    const escapedCode = code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    return (
        name.replace(
            new RegExp(
                `^${escapedCode}(?:\\s*[-–—:|]\\s*|\\s+)`,
                "i"
            ),
            ""
        ).trim() || name
    );
};

/* =========================================================
   FILTER OPTION HELPERS
========================================================= */

const getFilterOptionId = (option) => {
    if (option === null || option === undefined) {
        return "";
    }

    if (typeof option !== "object") {
        return String(option);
    }

    return (
        option.value ??
        option.id ??
        option.code ??
        option.legal_group_id ??
        option.legal_entity_id ??
        option.parent_division_id ??
        option.subdivision_id ??
        option.period_name ??
        option.year ??
        option.name ??
        ""
    );
};

const getFilterOptionName = (option) => {
    if (option === null || option === undefined) {
        return "";
    }

    if (typeof option !== "object") {
        return String(option);
    }

    return (
        option.name ??
        option.label ??
        option.display_name ??
        option.displayName ??
        option.description ??
        option.title ??
        option.text ??
        option.period_name ??
        option.value ??
        option.code ??
        option.id ??
        ""
    );
};

const normalizeMultiValue = (value) => {
    if (value === null || value === undefined || value === "") {
        return [];
    }

    if (Array.isArray(value)) {
        return value.map((v) => (typeof v === "object" ? getFilterOptionId(v) : String(v)));
    }

    if (typeof value === "object") {
        return [getFilterOptionId(value)];
    }

    return [String(value)];
};


/* =========================================================
   SELECTED REPORTING PERIOD / DATA-ENTRY STATUS
   Visible from the first day of the selected reporting month
   through the 9th of the following month. Hidden from the 10th.
========================================================= */

const OPEX_MONTH_LOOKUP = {
    jan: 0, january: 0,
    feb: 1, february: 1,
    mar: 2, march: 2,
    apr: 3, april: 3,
    may: 4,
    jun: 5, june: 5,
    jul: 6, july: 6,
    aug: 7, august: 7,
    sep: 8, sept: 8, september: 8,
    oct: 9, october: 9,
    nov: 10, november: 10,
    dec: 11, december: 11,
};

const getOpexSelectedOptionLabels = (selectedValues, options = []) => {
    const selected = normalizeMultiValue(selectedValues).map(String);
    return selected.map((value) => {
        const option = (Array.isArray(options) ? options : []).find(
            (item) => String(getFilterOptionId(item)) === value
        );
        return option ? String(getFilterOptionName(option)) : value;
    });
};

const getOpexMonthAndEmbeddedYear = (periodLabel) => {
    const label = String(periodLabel ?? "").trim();
    if (!label) return null;

    const isoMatch = label.match(/(?:^|\D)(\d{4})[-/](\d{1,2})(?:\D|$)/);
    if (isoMatch) {
        const month = Number(isoMatch[2]);
        if (month >= 1 && month <= 12) {
            return { monthIndex: month - 1, year: Number(isoMatch[1]) };
        }
    }

    const monthYearMatch = label.match(
        /([a-z]{3,9})[\s\-/]+(\d{2,4})|(?:^|\D)(\d{2,4})[\s\-/]+([a-z]{3,9})/i
    );
    if (monthYearMatch) {
        const monthText = (monthYearMatch[1] || monthYearMatch[4] || "").toLowerCase();
        const rawYear = monthYearMatch[2] || monthYearMatch[3];
        const monthIndex = OPEX_MONTH_LOOKUP[monthText];
        if (monthIndex !== undefined) {
            let year = Number(rawYear);
            if (rawYear.length === 2) year += year >= 70 ? 1900 : 2000;
            return { monthIndex, year };
        }
    }

    const monthMatch = label.match(/[a-z]{3,9}/i);
    if (monthMatch) {
        const monthIndex = OPEX_MONTH_LOOKUP[monthMatch[0].toLowerCase()];
        if (monthIndex !== undefined) return { monthIndex, year: null };
    }

    const numericMonth = Number(label);
    if (Number.isInteger(numericMonth) && numericMonth >= 1 && numericMonth <= 12) {
        return { monthIndex: numericMonth - 1, year: null };
    }

    return null;
};

const getOpexYearNumber = (yearLabel) => {
    const match = String(yearLabel ?? "").match(/\d{4}/);
    return match ? Number(match[0]) : null;
};

const isOpexDataEntryInProgress = (selectedFilters, filterOptions, now = new Date()) => {
    const selectedPeriods = getOpexSelectedOptionLabels(
        selectedFilters?.period,
        filterOptions?.periods
    );
    const selectedYears = getOpexSelectedOptionLabels(
        selectedFilters?.year,
        filterOptions?.years
    )
        .map(getOpexYearNumber)
        .filter((year) => Number.isInteger(year));

    if (!selectedPeriods.length) return false;

    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    return selectedPeriods.some((periodLabel) => {
        const period = getOpexMonthAndEmbeddedYear(periodLabel);
        if (!period) return false;

        const yearsToCheck = period.year
            ? [period.year]
            : selectedYears;

        return yearsToCheck.some((year) => {
            const reportingMonthStart = new Date(year, period.monthIndex, 1);
            const hideFrom = new Date(year, period.monthIndex + 1, 10);
            return today >= reportingMonthStart && today < hideFrom;
        });
    });
};

/* =========================================================
   CUSTOM MULTI-SELECT DROPDOWN COMPONENT (MATCHING UI REFERENCE)
========================================================= */
const MultiSelectDropdown = ({
    label,
    options = [],
    selectedValues = [],
    onChange,
}) => {
    const [isOpen, setIsOpen] = useState(false);
    const [searchTerm, setSearchTerm] = useState("");
    const [menuPosition, setMenuPosition] = useState(null);
    const containerRef = useRef(null);
    const triggerRef = useRef(null);
    const menuRef = useRef(null);

    const formattedOptions = useMemo(() => {
        const seen = new Set();
        return (Array.isArray(options) ? options : [])
            .map((opt) => ({
                id: String(getFilterOptionId(opt)),
                name: String(getFilterOptionName(opt)),
            }))
            .filter((opt) => {
                if (!opt.id || seen.has(opt.id)) return false;
                seen.add(opt.id);
                return true;
            });
    }, [options]);

    const normalizedSelectedValues = useMemo(
        () => normalizeMultiValue(selectedValues).map(String),
        [selectedValues]
    );

    const filteredOptions = useMemo(() => {
        const keyword = searchTerm.trim().toLowerCase();
        if (!keyword) return formattedOptions;
        return formattedOptions.filter((opt) =>
            opt.name.toLowerCase().includes(keyword) ||
            opt.id.toLowerCase().includes(keyword)
        );
    }, [formattedOptions, searchTerm]);

    const updateMenuPosition = () => {
        const trigger = triggerRef.current;
        if (!trigger || typeof window === "undefined") return;
        const rect = trigger.getBoundingClientRect();
        const viewportPadding = 8;
        const gap = 4;
        const width = Math.max(rect.width, 220);
        const availableBelow = window.innerHeight - rect.bottom - viewportPadding;
        const availableAbove = rect.top - viewportPadding;
        const openAbove = availableBelow < 220 && availableAbove > availableBelow;
        const maxHeight = Math.max(
            140,
            Math.min(320, openAbove ? availableAbove - gap : availableBelow - gap)
        );
        const left = Math.min(
            Math.max(viewportPadding, rect.left),
            Math.max(viewportPadding, window.innerWidth - width - viewportPadding)
        );

        setMenuPosition({
            left,
            width: Math.min(width, window.innerWidth - viewportPadding * 2),
            maxHeight,
            ...(openAbove
                ? { bottom: window.innerHeight - rect.top + gap }
                : { top: rect.bottom + gap }),
        });
    };

    useEffect(() => {
        if (!isOpen) return undefined;

        updateMenuPosition();

        const handleOutside = (event) => {
            const target = event.target;
            if (
                containerRef.current?.contains(target) ||
                menuRef.current?.contains(target)
            ) {
                return;
            }
            setIsOpen(false);
        };
        const handleViewportChange = () => updateMenuPosition();

        document.addEventListener("mousedown", handleOutside);
        document.addEventListener("touchstart", handleOutside, { passive: true });
        window.addEventListener("resize", handleViewportChange);
        // Capture scroll events from modal/table containers as well as the window.
        window.addEventListener("scroll", handleViewportChange, true);

        return () => {
            document.removeEventListener("mousedown", handleOutside);
            document.removeEventListener("touchstart", handleOutside);
            window.removeEventListener("resize", handleViewportChange);
            window.removeEventListener("scroll", handleViewportChange, true);
        };
    }, [isOpen]);

    const handleToggle = (id) => {
        const normalizedId = String(id);
        const nextValues = normalizedSelectedValues.includes(normalizedId)
            ? normalizedSelectedValues.filter((value) => value !== normalizedId)
            : [...normalizedSelectedValues, normalizedId];

        // Keep the menu mounted while the parent updates selected values/cascade data.
        onChange(nextValues);
    };

    const handleSelectAll = () => {
        const ids = formattedOptions.map((opt) => opt.id);
        onChange([...new Set([...normalizedSelectedValues, ...ids])]);
    };

    const handleClear = () => onChange([]);

    const displayLabel = useMemo(() => {
        if (!normalizedSelectedValues.length) return "Select";
        if (normalizedSelectedValues.length === 1) {
            const found = formattedOptions.find(
                (opt) => opt.id === normalizedSelectedValues[0]
            );
            return found?.name || "1 Selected";
        }
        return `${normalizedSelectedValues.length} Selected`;
    }, [normalizedSelectedValues, formattedOptions]);

    return (
        <div
            ref={containerRef}
            style={{
                position: "relative",
                display: "flex",
                flexDirection: "column",
                gap: "6px",
                minWidth: 130,
            }}
        >
            <label style={{ fontSize: 12, fontWeight: 700, color: "#2b3b75" }}>
                {label}
            </label>

            <button
                ref={triggerRef}
                type="button"
                aria-haspopup="listbox"
                aria-expanded={isOpen}
                onClick={() => {
                    if (isOpen) {
                        setIsOpen(false);
                    } else {
                        setSearchTerm("");
                        updateMenuPosition();
                        setIsOpen(true);
                    }
                }}
                style={{
                    height: 38,
                    minWidth: 130,
                    width: "100%",
                    padding: "0 12px",
                    borderRadius: 10,
                    border: "1px solid #e0e6ed",
                    background: "#ffffff",
                    color: "#2b3b75",
                    fontSize: 13,
                    fontWeight: 600,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    cursor: "pointer",
                    outline: "none",
                }}
            >
                <span style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    marginRight: 8,
                }}>
                    {displayLabel}
                </span>
                <span style={{ fontSize: 10, color: "#2b3b75" }}>▼</span>
            </button>

            {isOpen && typeof document !== "undefined" && createPortal(
                <div
                    ref={menuRef}
                    role="listbox"
                    aria-multiselectable="true"
                    onMouseDown={(event) => event.stopPropagation()}
                    style={{
                        position: "fixed",
                        ...(menuPosition || { left: 8, top: 8, width: 220, maxHeight: 300 }),
                        background: "#ffffff",
                        border: "1px solid #e2e8f0",
                        borderRadius: 12,
                        boxShadow: "0 12px 30px rgba(15,23,42,0.18)",
                        zIndex: 100000,
                        padding: 8,
                        boxSizing: "border-box",
                        display: "flex",
                        flexDirection: "column",
                    }}
                >
                    <div style={{ position: "relative", marginBottom: 8, flexShrink: 0 }}>
                        <span style={{
                            position: "absolute",
                            left: 10,
                            top: "50%",
                            transform: "translateY(-50%)",
                            color: "#94a3b8",
                            fontSize: 12,
                        }}>🔍</span>
                        <input
                            type="text"
                            placeholder="Search..."
                            value={searchTerm}
                            onChange={(event) => setSearchTerm(event.target.value)}
                            onMouseDown={(event) => event.stopPropagation()}
                            style={{
                                width: "100%",
                                height: 32,
                                paddingLeft: 30,
                                paddingRight: 8,
                                borderRadius: 6,
                                border: "1px solid #e2e8f0",
                                fontSize: 12,
                                outline: "none",
                                boxSizing: "border-box",
                            }}
                        />
                    </div>

                    <div style={{
                        display: "flex",
                        justifyContent: "space-between",
                        padding: "4px 4px 8px",
                        fontSize: 12,
                        fontWeight: 700,
                        flexShrink: 0,
                    }}>
                        <button type="button" onClick={handleSelectAll} style={{
                            border: 0, padding: 0, background: "transparent",
                            color: "#2b3b75", cursor: "pointer", fontWeight: 700,
                        }}>Select All</button>
                        <button type="button" onClick={handleClear} style={{
                            border: 0, padding: 0, background: "transparent",
                            color: "#64748b", cursor: "pointer", fontWeight: 700,
                        }}>Clear</button>
                    </div>

                    <div style={{
                        maxHeight: Math.max(100, (menuPosition?.maxHeight || 300) - 92),
                        overflowY: "auto",
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                        overscrollBehavior: "contain",
                    }}>
                        {!filteredOptions.length ? (
                            <div style={{ fontSize: 12, color: "#94a3b8", padding: "6px 4px" }}>
                                No options
                            </div>
                        ) : filteredOptions.map((opt) => (
                            <label
                                key={opt.id}
                                style={{
                                    display: "flex",
                                    alignItems: "flex-start",
                                    gap: 8,
                                    fontSize: 12,
                                    color: "#2b3b75",
                                    fontWeight: 600,
                                    cursor: "pointer",
                                    padding: "3px 4px",
                                    minWidth: 0,
                                }}
                            >
                                <input
                                    type="checkbox"
                                    checked={normalizedSelectedValues.includes(opt.id)}
                                    onChange={() => handleToggle(opt.id)}
                                    style={{ accentColor: "#5c60f5", cursor: "pointer", marginTop: 1, flexShrink: 0 }}
                                />
                                <span style={{
                                    overflowWrap: "anywhere",
                                    lineHeight: 1.35,
                                    minWidth: 0,
                                }}>{opt.name}</span>
                            </label>
                        ))}
                    </div>
                </div>,
                document.body
            )}
        </div>
    );
};

/* =========================================================
   CATEGORY DETAIL API
   PTD/YTD account expansion uses /api/opex/category-detail.
   Monthly account expansion remains a separate concern and
   must use /api/opex/category-detail-monthly only.
========================================================= */
const getOpexApiBase = () =>
    String(import.meta.env?.VITE_API_BASE_URL || "").replace(/\/+$/, "");

const appendFilterValues = (params, key, values) => {
    const list = normalizeMultiValue(values).filter(
        (value) => value !== "" && value !== "All"
    );
    list.forEach((value) => params.append(key, value));
};

const fetchCategoryDetail = async (category, filters, currency) => {
    const params = new URLSearchParams();
    params.set("category", String(category ?? ""));
    params.set("reporting_currency", String(currency || "AED"));

    const year = filters?.year;
    const period = filters?.period;
    appendFilterValues(params, "year", year);
    appendFilterValues(params, "period_name", period);
    appendFilterValues(params, "legal_group_id", filters?.legal_group);
    appendFilterValues(params, "legal_entity_id", filters?.legal_entity);
    appendFilterValues(params, "parent_division_id", filters?.parent_division);
    appendFilterValues(params, "subdivision_id", filters?.subdivision);

    const token =
        (typeof window !== "undefined" &&
            (window.localStorage?.getItem("finsight_token") ||
                window.localStorage?.getItem("token"))) ||
        "";

    const base = getOpexApiBase();
    const url = `${base}/api/opex/category-detail?${params.toString()}`;
    const response = await fetch(url, {
        method: "GET",
        headers: {
            Accept: "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
    });

    if (!response.ok) {
        const message = await response.text().catch(() => "");
        throw new Error(
            `category-detail request failed (${response.status})${message ? `: ${message}` : ""}`
        );
    }

    return response.json();
};

const normalizeAccountDetailRow = (row) => {
    if (!row || typeof row !== "object") return row;
    // Spread first so all backend target/variance and future fields survive.
    return {
        ...row,
        actual_ptd: getValue(row, ["actual_ptd", "actual_ptd_aed"]),
        target_ptd: getValue(row, ["target_ptd", "target_ptd_aed"]),
        variance_ptd: getValue(row, ["variance_ptd", "variance_ptd_aed"]),
        variance_ptd_pct: getValue(row, ["variance_ptd_pct"]),
        actual_ytd: getValue(row, ["actual_ytd", "actual_ytd_aed"]),
        target_ytd: getValue(row, ["target_ytd", "target_ytd_aed"]),
        variance_ytd: getValue(row, ["variance_ytd", "variance_ytd_aed"]),
        variance_ytd_pct: getValue(row, ["variance_ytd_pct"]),
    };
};

/* =========================================================
   VIEW-ALL FILTER OPTION NORMALIZATION
   Handles common OPEX API response wrappers without changing
   the dashboard's existing filter state.
========================================================= */
const normalizeExpenseFilterOptions = (payload = {}) => {
    let data = payload;
    for (let i = 0; i < 4; i += 1) {
        if (!data || typeof data !== "object" || Array.isArray(data)) break;
        const nested = data.data ?? data.filters ?? data.filter_options ?? data.options;
        if (!nested || nested === data) break;
        data = nested;
    }
    if (Array.isArray(data)) data = {};
    const firstArray = (...values) => values.find(Array.isArray) || [];
    return {
        ...(data && typeof data === "object" ? data : {}),
        years: firstArray(data?.years, data?.fiscal_years, data?.accounting_years, payload?.years, payload?.fiscal_years),
        legal_groups: firstArray(data?.legal_groups, data?.legalGroups, data?.legal_group_options, payload?.legal_groups, payload?.legalGroups, payload?.legal_group_options),
        legal_entities: firstArray(data?.legal_entities, data?.legalEntities, data?.legal_entity_options, payload?.legal_entities, payload?.legalEntities, payload?.legal_entity_options),
        parent_divisions: firstArray(data?.parent_divisions, data?.parentDivisions, data?.parent_division_options, payload?.parent_divisions, payload?.parentDivisions, payload?.parent_division_options),
        subdivisions: firstArray(data?.subdivisions, data?.sub_divisions, data?.subDivisions, data?.subdivision_options, payload?.subdivisions, payload?.sub_divisions, payload?.subDivisions),
        periods: firstArray(data?.periods, data?.period_names, data?.available_periods, payload?.periods, payload?.period_names, payload?.available_periods),
    };
};

const resolveDefaultLegalGroupId = (groups = []) => {
    const list = Array.isArray(groups) ? groups : [];
    const markedDefault = list.find((group) => group && typeof group === "object" && (
        group.is_default === true || group.isDefault === true || group.default === true || group.is_default_group === true
    ));
    const namedFj = list.find((group) => /\bfj\b/i.test(String(getFilterOptionName(group)).trim()));
    const candidate = markedDefault || namedFj;
    return candidate ? String(getFilterOptionId(candidate)) : "";
};

const opexFilterOptionsInFlight = new Map();
const requestOpexFilterOptions = (filters = {}) => {
    const stable = Object.keys(filters || {}).sort().reduce((result, key) => {
        const value = filters[key];
        result[key] = Array.isArray(value) ? value.map(String).sort() : value;
        return result;
    }, {});
    const key = JSON.stringify(stable);
    if (opexFilterOptionsInFlight.has(key)) return opexFilterOptionsInFlight.get(key);
    const request = Promise.resolve(getOpexFilterOptions(filters)).finally(() => {
        if (opexFilterOptionsInFlight.get(key) === request) opexFilterOptionsInFlight.delete(key);
    });
    opexFilterOptionsInFlight.set(key, request);
    return request;
};

/* =========================================================
   EXPENSE CATEGORY DRILL-DOWN MODAL
========================================================= */

export default function ExpenseCategoryDrillDownModal({
    open,
    onClose,
    data = [],
    loading = false,
    activeFilters = {},
    reportingCurrency = "AED",

    /* =====================================================
       FILTER OPTIONS & REFRESH CALLBACKS
    ===================================================== */

    filterOptions = {},
    showLegalGroupFilter = true,
    onApplyFilters,
    onRefresh,
}) {
    /* =====================================================
       EXPANDED CATEGORIES & LOCAL FILTER STATE
    ===================================================== */

    const [isMaximized, setIsMaximized] = useState(false);
    const [expandedCategories, setExpandedCategories] = useState({});
    const [detailData, setDetailData] = useState({});
    const [detailLoading, setDetailLoading] = useState({});
    const detailRequestInFlight = useRef(new Set());

    const [viewAllFilters, setViewAllFilters] = useState({
        year: [],
        legal_group: [],
        legal_entity: [],
        parent_division: [],
        subdivision: [],
        period: [],
    });
    const [viewAllFilterOptions, setViewAllFilterOptions] = useState(() =>
        normalizeExpenseFilterOptions(filterOptions)
    );
    const [viewAllOptionsLoading, setViewAllOptionsLoading] = useState(false);
    const viewAllOptionsRequestRef = useRef(0);
    const showDataEntryInProgress = isOpexDataEntryInProgress(
        viewAllFilters,
        viewAllFilterOptions
    );

    useEffect(() => {
        setViewAllFilterOptions((previous) => ({
            ...normalizeExpenseFilterOptions(filterOptions),
            ...previous,
            legal_groups: normalizeExpenseFilterOptions(filterOptions).legal_groups?.length
                ? normalizeExpenseFilterOptions(filterOptions).legal_groups
                : previous.legal_groups || [],
        }));
    }, [filterOptions]);

    const loadViewAllOptions = async (filters = {}, refreshLevel = "all") => {
        const requestId = ++viewAllOptionsRequestRef.current;
        setViewAllOptionsLoading(true);
        try {
            const response = await requestOpexFilterOptions({
                reporting_currency: activeFilters?.reporting_currency || reportingCurrency || "AED",
                ...(filters.legal_group?.length ? { legal_group_id: filters.legal_group } : {}),
                ...(filters.legal_entity?.length ? { legal_entity_id: filters.legal_entity } : {}),
                ...(filters.parent_division?.length ? { parent_division_id: filters.parent_division } : {}),
                ...(filters.year?.length ? { year: filters.year } : {}),
                ...(filters.period?.length ? { period_name: filters.period } : {}),
            });

            if (requestId !== viewAllOptionsRequestRef.current) return;
            const normalized = normalizeExpenseFilterOptions(response);

            setViewAllFilterOptions((previous) => {
                const next = {
                    ...previous,
                    years: normalized.years?.length ? normalized.years : previous.years || [],
                    periods: normalized.periods?.length ? normalized.periods : previous.periods || [],
                    legal_groups: normalized.legal_groups?.length ? normalized.legal_groups : previous.legal_groups || [],
                };

                // A Legal Group change (or initial load/reset) is the only operation
                // allowed to refresh the Legal Entity list.
                if (refreshLevel === "all" || refreshLevel === "group") {
                    next.legal_entities = normalized.legal_entities || [];
                    next.parent_divisions = normalized.parent_divisions || [];
                    next.subdivisions = normalized.subdivisions || [];
                } else if (refreshLevel === "entity") {
                    // Preserve Legal Entity options while updating dependent divisions.
                    next.legal_entities = previous.legal_entities || [];
                    next.parent_divisions = normalized.parent_divisions || [];
                    next.subdivisions = normalized.subdivisions || [];
                } else if (refreshLevel === "parent") {
                    // Preserve both Legal Entity and Parent Division options.
                    next.legal_entities = previous.legal_entities || [];
                    next.parent_divisions = previous.parent_divisions || [];
                    next.subdivisions = normalized.subdivisions || [];
                }

                return next;
            });
        } catch (error) {
            console.error("Failed to load Expense Category View All filters:", error);
        } finally {
            if (requestId === viewAllOptionsRequestRef.current) {
                setViewAllOptionsLoading(false);
            }
        }
    };

    // View All display-only toggle. Backend/API values remain unchanged.
    const [displayUnit, setDisplayUnit] = useState("AED");

    const formatDisplayNumber = (value) => {
        if (
            value === null ||
            value === undefined ||
            value === "" ||
            value === "-"
        ) {
            return "—";
        }

        const number = Number(value);

        if (!Number.isFinite(number)) {
            return "—";
        }

        const displayValue =
            displayUnit === "AED_MILLIONS"
                ? number / 1000000
                : number;

        // Preserve the API precision for normal AED values as well as
        // million-unit display; formatting is presentation-only.
        const formattedValue = displayValue.toLocaleString("en-US", {
            minimumFractionDigits: 0,
            maximumFractionDigits: 0,
        });

        return displayUnit === "AED_MILLIONS"
            ? `${formattedValue} M`
            : formattedValue;
    };
    const getSelectedFilterValues = (value) => {
        if (
            value === undefined ||
            value === null ||
            value === "" ||
            value === "All"
        ) {
            return [];
        }

        if (Array.isArray(value)) {
            return value.filter(
                (item) =>
                    item !== undefined &&
                    item !== null &&
                    item !== "" &&
                    item !== "All"
            );
        }

        return [value];
    };

    useEffect(() => {
        if (!open) return;

        const initialOptions = normalizeExpenseFilterOptions(filterOptions);
        const defaultGroupId = resolveDefaultLegalGroupId(initialOptions.legal_groups || []);
        const activeGroup = getSelectedFilterValues(activeFilters?.legal_group ?? activeFilters?.legal_group_id);
        const initialGroup = activeGroup.length ? activeGroup.map(String) : (defaultGroupId ? [defaultGroupId] : []);

        setViewAllFilters({
            year: Array.isArray(activeFilters?.year)
                ? activeFilters.year.map((v) => String(v))
                : activeFilters?.year
                    ? [String(activeFilters.year)]
                    : [],

            legal_group: initialGroup,
            legal_entity: Array.isArray(
                activeFilters?.legal_entity
            )
                ? activeFilters.legal_entity.map((v) =>
                    String(v)
                )
                : activeFilters?.legal_entity
                    ? [String(activeFilters.legal_entity)]
                    : [],

            parent_division: Array.isArray(
                activeFilters?.parent_division
            )
                ? activeFilters.parent_division.map(
                    (v) => String(v)
                )
                : activeFilters?.parent_division
                    ? [
                        String(
                            activeFilters.parent_division
                        ),
                    ]
                    : [],

            subdivision: Array.isArray(
                activeFilters?.subdivision
            )
                ? activeFilters.subdivision.map((v) =>
                    String(v)
                )
                : activeFilters?.subdivision
                    ? [String(activeFilters.subdivision)]
                    : [],

            period: Array.isArray(
                activeFilters?.period
            )
                ? activeFilters.period.map((v) =>
                    String(v)
                )
                : activeFilters?.period
                    ? [String(activeFilters.period)]
                    : [],
        });
        void loadViewAllOptions({
            legal_group: initialGroup,
            legal_entity: getSelectedFilterValues(activeFilters?.legal_entity).map(String),
            parent_division: getSelectedFilterValues(activeFilters?.parent_division).map(String),
            year: getSelectedFilterValues(activeFilters?.year).map(String),
            period: getSelectedFilterValues(activeFilters?.period).map(String),
        });
    }, [open]);

    const handleFilterChange = (key, values) => {
        const normalizedValues = Array.isArray(values) ? values.map(String) : [];

        if (key === "legal_group") {
            const next = {
                ...viewAllFilters,
                legal_group: normalizedValues,
                legal_entity: [],
                parent_division: [],
                subdivision: [],
            };
            setViewAllFilters(next);
            setViewAllFilterOptions((previous) => ({
                ...previous,
                legal_entities: [],
                parent_divisions: [],
                subdivisions: [],
            }));
            void loadViewAllOptions(next, "group");
            return;
        }

        if (key === "legal_entity") {
            const next = {
                ...viewAllFilters,
                legal_entity: normalizedValues,
                parent_division: [],
                subdivision: [],
            };
            setViewAllFilters(next);
            setViewAllFilterOptions((previous) => ({
                ...previous,
                parent_divisions: [],
                subdivisions: [],
            }));
            void loadViewAllOptions(next, "entity");
            return;
        }

        if (key === "parent_division") {
            const next = {
                ...viewAllFilters,
                parent_division: normalizedValues,
                subdivision: [],
            };
            setViewAllFilters(next);
            setViewAllFilterOptions((previous) => ({
                ...previous,
                subdivisions: [],
            }));
            void loadViewAllOptions(next, "parent");
            return;
        }

        setViewAllFilters((previous) => ({
            ...previous,
            [key]: normalizedValues,
        }));
    };

    const cleanFilterValues = (values) => {
        if (!Array.isArray(values)) return [];

        return values.filter(
            (value) =>
                value !== undefined &&
                value !== null &&
                value !== "" &&
                value !== "All"
        );
    };

    const handleApplyFilters = async () => {
        if (typeof onApplyFilters !== "function") {
            return;
        }

        const selectedFilters = {
            year: viewAllFilters.year,
            legal_group: viewAllFilters.legal_group,
            legal_entity:
                viewAllFilters.legal_entity,
            parent_division:
                viewAllFilters.parent_division,
            subdivision:
                viewAllFilters.subdivision,
            period: viewAllFilters.period,
        };

        if (
            !Array.isArray(selectedFilters.period) ||
            selectedFilters.period.length === 0
        ) {
            return;
        }

        setExpandedCategories({});
        setDetailData({});
        setDetailLoading({});
        detailRequestInFlight.current.clear();
        await onApplyFilters(selectedFilters);
    };


    const handleResetFilters = async () => {
        /*
         * RESET should return to the default OPEX filter state,
         * NOT the filters that were present when the modal opened.
         *
         * Default:
         * - Year = first/default available year
         * - Period = latest available period
         * - Legal Entity = empty
         * - Parent Division = empty
         * - Sub-Division = empty
         */

        const defaultYear =
            filterOptions?.years?.length > 0
                ? getFilterOptionId(
                    filterOptions.years[0]
                )
                : "";

        const latestPeriod =
            filterOptions?.periods?.length > 0
                ? getFilterOptionId(
                    filterOptions.periods[
                    filterOptions.periods.length - 1
                    ]
                )
                : "";

        const defaultGroupId = resolveDefaultLegalGroupId(viewAllFilterOptions.legal_groups || filterOptions?.legal_groups || []);
        const resetFilters = {
            year: defaultYear
                ? [String(defaultYear)]
                : [],

            legal_group: defaultGroupId ? [String(defaultGroupId)] : [],

            legal_entity: [],

            parent_division: [],

            subdivision: [],

            period: latestPeriod
                ? [String(latestPeriod)]
                : [],
        };

        /*
         * Immediately update dropdowns.
         */
        setViewAllFilters(resetFilters);
        setViewAllFilterOptions((previous) => ({
            ...previous,
            legal_entities: [],
            parent_divisions: [],
            subdivisions: [],
        }));
        void loadViewAllOptions({ legal_group: resetFilters.legal_group });
        setExpandedCategories({});
        setDetailData({});
        setDetailLoading({});
        detailRequestInFlight.current.clear();

        /*
         * Refresh the View All table using
         * the reset/default filters.
         */
        if (
            typeof onApplyFilters === "function"
        ) {
            await onApplyFilters(resetFilters);
        }
    };
    /* =====================================================
       NORMALIZE CATEGORY DATA
    ===================================================== */

    const rows = useMemo(() => {
        if (Array.isArray(data)) {
            return data;
        }

        if (Array.isArray(data?.items)) {
            return data.items;
        }

        if (Array.isArray(data?.categories)) {
            return data.categories;
        }

        if (Array.isArray(data?.data)) {
            return data.data;
        }

        if (Array.isArray(data?.results)) {
            return data.results;
        }

        return [];
    }, [data]);

    /* =====================================================
       CURRENCY
    ===================================================== */

    const currency =
        rows?.[0]?.reporting_currency ||
        activeFilters?.reporting_currency ||
        reportingCurrency ||
        "AED";

    /* =====================================================
       TOTALS
    ===================================================== */

    const totals = useMemo(() => {
        let actualPTD = 0;
        let targetPTD = 0;
        let variancePTD = 0;

        let actualYTD = 0;
        let targetYTD = 0;
        let varianceYTD = 0;

        let hasTargetPTD = false;
        let hasVariancePTD = false;

        let hasTargetYTD = false;
        let hasVarianceYTD = false;

        rows.forEach((row) => {
            const rowActualPTD = getValue(row, [
                "actual_ptd",
                "actual_ptd_aed",
            ]);

            const rowTargetPTD = getValue(row, [
                "target_ptd",
                "target_ptd_aed",
            ]);

            const rowVariancePTD = getValue(row, [
                "variance_ptd",
                "variance_ptd_aed",
            ]);

            const rowActualYTD = getValue(row, [
                "actual_ytd",
                "actual_ytd_aed",
            ]);

            const rowTargetYTD = getValue(row, [
                "target_ytd",
                "target_ytd_aed",
            ]);

            const rowVarianceYTD = getValue(row, [
                "variance_ytd",
                "variance_ytd_aed",
            ]);

            if (hasValue(rowActualPTD)) {
                actualPTD += Number(rowActualPTD) || 0;
            }

            if (hasValue(rowTargetPTD)) {
                targetPTD += Number(rowTargetPTD) || 0;
                hasTargetPTD = true;
            }

            if (hasValue(rowVariancePTD)) {
                variancePTD +=
                    Number(rowVariancePTD) || 0;
                hasVariancePTD = true;
            }

            if (hasValue(rowActualYTD)) {
                actualYTD += Number(rowActualYTD) || 0;
            }

            if (hasValue(rowTargetYTD)) {
                targetYTD += Number(rowTargetYTD) || 0;
                hasTargetYTD = true;
            }

            if (hasValue(rowVarianceYTD)) {
                varianceYTD +=
                    Number(rowVarianceYTD) || 0;
                hasVarianceYTD = true;
            }
        });

        return {
            actualPTD,
            targetPTD: hasTargetPTD
                ? targetPTD
                : null,
            variancePTD: hasVariancePTD
                ? variancePTD
                : null,

            actualYTD,
            targetYTD: hasTargetYTD
                ? targetYTD
                : null,
            varianceYTD: hasVarianceYTD
                ? varianceYTD
                : null,
        };
    }, [rows]);

    /* =====================================================
       TOTAL VARIANCE %
    ===================================================== */

    const totalVariancePTDPercent =
        hasValue(totals.targetPTD) &&
            Number(totals.targetPTD) !== 0 &&
            hasValue(totals.variancePTD)
            ? (Number(totals.variancePTD) /
                Number(totals.targetPTD)) *
            100
            : null;

    const totalVarianceYTDPercent =
        hasValue(totals.targetYTD) &&
            Number(totals.targetYTD) !== 0 &&
            hasValue(totals.varianceYTD)
            ? (Number(totals.varianceYTD) /
                Number(totals.targetYTD)) *
            100
            : null;

    /* =====================================================
       NORMALIZE DETAIL RESPONSE
    ===================================================== */

    const normalizeDetailRows = (response) => {
        if (Array.isArray(response)) {
            return response;
        }

        if (Array.isArray(response?.items)) {
            return response.items;
        }

        if (Array.isArray(response?.data)) {
            return response.data;
        }

        if (Array.isArray(response?.results)) {
            return response.results;
        }

        return [];
    };

    /* =====================================================
       EXPAND CATEGORY
       PTD/YTD account rows are fetched with the modal's local
       filters from /api/opex/category-detail.
    ===================================================== */

    const handleToggleCategory = async (category, row) => {
        if (!category) return;

        if (expandedCategories[category]) {
            setExpandedCategories((previous) => ({
                ...previous,
                [category]: false,
            }));
            return;
        }

        if (detailRequestInFlight.current.has(category)) return;

        // Reuse cached rows only when they were loaded for the current
        // modal filter state. Apply/reset explicitly clears the cache below.
        if (Array.isArray(detailData[category])) {
            setExpandedCategories((previous) => ({
                ...previous,
                [category]: true,
            }));
            return;
        }

        detailRequestInFlight.current.add(category);
        setDetailLoading((previous) => ({ ...previous, [category]: true }));

        try {
            const response = await fetchCategoryDetail(
                category,
                viewAllFilters,
                currency || reportingCurrency || "AED"
            );
            const detailRows = normalizeDetailRows(response)
                .filter((item) => item && typeof item === "object")
                .map(normalizeAccountDetailRow);

            setDetailData((previous) => ({
                ...previous,
                [category]: detailRows,
            }));
            setExpandedCategories((previous) => ({
                ...previous,
                [category]: true,
            }));
        } catch (error) {
            console.error(
                `Failed to load PTD/YTD account details for ${category}:`,
                error
            );
            // Do not substitute derived/category-summary data: it can show
            // incorrect PTD/YTD target and variance values.
            setDetailData((previous) => ({
                ...previous,
                [category]: [],
            }));
            setExpandedCategories((previous) => ({
                ...previous,
                [category]: true,
            }));
        } finally {
            detailRequestInFlight.current.delete(category);
            setDetailLoading((previous) => ({
                ...previous,
                [category]: false,
            }));
        }
    };

    /* =====================================================
       RESET DETAILS WHEN MODAL CLOSES
    ===================================================== */

    const handleClose = () => {
        setExpandedCategories({});
        setDetailData({});
        setDetailLoading({});
        detailRequestInFlight.current.clear();
        onClose?.();
    };

    /* =====================================================
       COMMON EXPORT HANDLER
    ===================================================== */

    const handleExport = async (type) => {
        if (!rows.length) {
            return;
        }

        /* =====================================================
           EXCEL
           Keep the existing frontend CSV export unchanged.
        ===================================================== */
        if (type === "excel") {
            const exportRows = [];

            rows.forEach((row) => {
                const category = getValue(row, [
                    "category",
                    "name",
                ]);

                exportRows.push({
                    "Expense Category": category || "—",
                    "Natural Account": "",
                    "Account Name": "",
                    [`Actual MTD (${currency})`]:
                        getValue(row, [
                            "actual_ptd",
                            "actual_ptd_aed",
                        ]) ?? "",
                    [`Target MTD (${currency})`]:
                        getValue(row, [
                            "target_ptd",
                            "target_ptd_aed",
                        ]) ?? "",
                    [`Variance MTD (${currency})`]:
                        getValue(row, [
                            "variance_ptd",
                            "variance_ptd_aed",
                        ]) ?? "",
                    "Variance MTD %":
                        getValue(row, [
                            "variance_ptd_pct",
                        ]) ?? "",
                    [`Actual YTD (${currency})`]:
                        getValue(row, [
                            "actual_ytd",
                            "actual_ytd_aed",
                        ]) ?? "",
                    [`Target YTD (${currency})`]:
                        getValue(row, [
                            "target_ytd",
                            "target_ytd_aed",
                        ]) ?? "",
                    [`Variance YTD (${currency})`]:
                        getValue(row, [
                            "variance_ytd",
                            "variance_ytd_aed",
                        ]) ?? "",
                    "Variance YTD %":
                        getValue(row, [
                            "variance_ytd_pct",
                        ]) ?? "",
                });

                const accounts =
                    detailData[category] || [];

                accounts.forEach((account) => {
                    exportRows.push({
                        "Expense Category":
                            `${category || "—"} - Natural Account`,
                        "Natural Account":
                            account.account_code || "—",
                        "Account Name":
                            account.account_name || "—",
                        [`Actual MTD (${currency})`]:
                            getValue(account, ["actual_ptd", "actual_ptd_aed"]) ?? "",
                        [`Target MTD (${currency})`]:
                            getValue(account, ["target_ptd", "target_ptd_aed"]) ?? "",
                        [`Variance MTD (${currency})`]:
                            getValue(account, ["variance_ptd", "variance_ptd_aed"]) ?? "",
                        "Variance MTD %":
                            getValue(account, ["variance_ptd_pct"]) ?? "",
                        [`Actual YTD (${currency})`]:
                            getValue(account, ["actual_ytd", "actual_ytd_aed"]) ?? "",
                        [`Target YTD (${currency})`]:
                            getValue(account, ["target_ytd", "target_ytd_aed"]) ?? "",
                        [`Variance YTD (${currency})`]:
                            getValue(account, ["variance_ytd", "variance_ytd_aed"]) ?? "",
                        "Variance YTD %":
                            getValue(account, ["variance_ytd_pct"]) ?? "",
                    });
                });
            });

            if (rows.length > 0) {
                exportRows.push({
                    "Expense Category": "Total",
                    "Natural Account": "",
                    "Account Name": "",
                    [`Actual MTD (${currency})`]: totals.actualPTD ?? "",
                    [`Target MTD (${currency})`]: totals.targetPTD ?? "",
                    [`Variance MTD (${currency})`]: totals.variancePTD ?? "",
                    "Variance MTD %":
                        totalVariancePTDPercent !== null &&
                        totalVariancePTDPercent !== undefined
                            ? Number(totalVariancePTDPercent.toFixed(2))
                            : "",
                    [`Actual YTD (${currency})`]: totals.actualYTD ?? "",
                    [`Target YTD (${currency})`]: totals.targetYTD ?? "",
                    [`Variance YTD (${currency})`]: totals.varianceYTD ?? "",
                    "Variance YTD %":
                        totalVarianceYTDPercent !== null &&
                        totalVarianceYTDPercent !== undefined
                            ? Number(totalVarianceYTDPercent.toFixed(2))
                            : "",
                });
            }

            const headers = [
                "Expense Category",
                "Natural Account",
                "Account Name",
                `Actual MTD (${currency})`,
                `Target MTD (${currency})`,
                `Variance MTD (${currency})`,
                "Variance MTD %",
                `Actual YTD (${currency})`,
                `Target YTD (${currency})`,
                `Variance YTD (${currency})`,
                "Variance YTD %",
            ];

            const csvRows = [
                headers.join(","),
                ...exportRows.map((row) =>
                    headers
                        .map((header) => {
                            const value =
                                row[header] ?? "";

                            return `"${String(value).replace(
                                /"/g,
                                '""'
                            )}"`;
                        })
                        .join(",")
                ),
            ];

            const blob = new Blob(
                [csvRows.join("\n")],
                {
                    type: "text/csv;charset=utf-8;",
                }
            );

            const url =
                URL.createObjectURL(blob);

            const link =
                document.createElement("a");

            link.href = url;
            link.download =
                "expense-category-drill-down.csv";

            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);

            URL.revokeObjectURL(url);
            return;
        }

        /* =====================================================
           PDF
           IMPORTANT:
           Use the backend category-breakdown PDF API directly.
           Do NOT open a print window and do NOT call window.print().

           The filters below are the same filters currently selected
           in this View All modal, including Parent Division.
        ===================================================== */
        if (type === "pdf") {
            const apiFilters = {
                year:
                    viewAllFilters.year?.length
                        ? viewAllFilters.year
                        : undefined,

                legal_group_id:
                    viewAllFilters.legal_group?.length
                        ? viewAllFilters.legal_group
                        : undefined,

                legal_entity_id:
                    viewAllFilters.legal_entity?.length
                        ? viewAllFilters.legal_entity
                        : undefined,

                parent_division_id:
                    viewAllFilters.parent_division?.length
                        ? viewAllFilters.parent_division
                        : undefined,

                subdivision_id:
                    viewAllFilters.subdivision?.length
                        ? viewAllFilters.subdivision
                        : undefined,

                period_name:
                    viewAllFilters.period?.length
                        ? viewAllFilters.period
                        : undefined,

                reporting_currency:
                    currency ||
                    reportingCurrency ||
                    "AED",
            };

            try {
                const response =
                    await exportOpexCategoryBreakdown(
                        apiFilters,
                        "pdf"
                    );

                if (!response) {
                    return;
                }

                const blob =
                    response?.data instanceof Blob
                        ? response.data
                        : response instanceof Blob
                            ? response
                            : new Blob(
                                [response?.data ?? response],
                                {
                                    type: "application/pdf",
                                }
                            );

                const contentDisposition =
                    response?.headers?.["content-disposition"] ||
                    response?.headers?.["Content-Disposition"] ||
                    "";

                const fileNameMatch =
                    contentDisposition.match(
                        /filename\*?=(?:UTF-8''|\")?([^;\"]+)/i
                    );

                const fileName =
                    fileNameMatch?.[1]
                        ? decodeURIComponent(
                            fileNameMatch[1].replace(/\"/g, "").trim()
                        )
                        : "expense-category-drill-down.pdf";

                const url =
                    window.URL.createObjectURL(blob);

                const link =
                    document.createElement("a");

                link.href = url;
                link.download = fileName;
                link.style.display = "none";

                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);

                window.URL.revokeObjectURL(url);
            } catch (error) {
                console.error(
                    "Failed to export Expense Category Drill-Down PDF:",
                    error
                );
            }
        }
    };
    /* =====================================================
       DON'T RENDER
    ===================================================== */

    if (!open) {
        return null;
    }

    /* =====================================================
       SCOPED PAGE EFFECTS / VISUAL POLISH
       These styles only affect this modal.
    ===================================================== */

    const modalEffects = `
        @keyframes expenseDrillDownFadeIn {
            from {
                opacity: 0;
                transform: translateY(10px) scale(0.985);
            }
            to {
                opacity: 1;
                transform: translateY(0) scale(1);
            }
        }

        @keyframes expenseDrillDownCardIn {
            from {
                opacity: 0;
                transform: translateY(6px);
            }
            to {
                opacity: 1;
                transform: translateY(0);
            }
        }

        @keyframes expenseDataEntryDotBlink {
            0%, 100% {
                opacity: 0.35;
                transform: scale(0.78);
                box-shadow: 0 0 0 0 rgba(255, 255, 255, 0.10);
            }
            50% {
                opacity: 1;
                transform: scale(1);
                box-shadow: 0 0 0 4px rgba(255, 255, 255, 0.18);
            }
        }

        .expense-data-entry-progress-banner {
            width: min(408px, 100%);
            height: 32px;
            min-height: 32px;
            margin: 0 auto 16px;
            padding: 0 16px;
            box-sizing: border-box;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 12px;
            border-radius: 9px;
            background: linear-gradient(100deg, #c51f23 0%, #d32226 50%, #c51f23 100%);
            color: #ffffff;
            font-size: 11px;
            font-weight: 800;
            letter-spacing: 0.045em;
            line-height: 1;
            text-align: center;
            white-space: nowrap;
            box-shadow: 0 5px 14px rgba(197, 31, 35, 0.18);
        }

        .expense-data-entry-progress-dot {
            display: inline-block;
            width: 8px;
            height: 8px;
            min-width: 8px;
            border-radius: 50%;
            background: #ffffff;
            animation: expenseDataEntryDotBlink 900ms ease-in-out infinite;
        }

        @media (prefers-reduced-motion: reduce) {
            .expense-data-entry-progress-dot {
                animation: none;
                opacity: 1;
                transform: none;
            }
        }

        .expense-drilldown-modal {
            animation: expenseDrillDownFadeIn 220ms ease-out;
        }

        .expense-drilldown-kpi {
            position: relative;
            overflow: hidden;
            transition:
                transform 180ms ease,
                box-shadow 180ms ease,
                border-color 180ms ease;
            animation: expenseDrillDownCardIn 280ms ease-out both;
        }

        .expense-drilldown-kpi:nth-child(2) {
            animation-delay: 40ms;
        }

        .expense-drilldown-kpi:nth-child(3) {
            animation-delay: 80ms;
        }

        .expense-drilldown-kpi:nth-child(4) {
            animation-delay: 120ms;
        }

        .expense-drilldown-kpi:hover {
            transform: translateY(-6px) scale(1.02);
            box-shadow: 0 18px 36px rgba(15, 23, 42, 0.16);
            border-color: var(--kpi-accent) !important;
        }

        .expense-drilldown-kpi:hover::before {
            width: 6px;
        }

        .expense-drilldown-kpi::before {
            transition: width 180ms ease;
        }

        .expense-drilldown-kpi::before {
            content: "";
            position: absolute;
            inset: 0 auto 0 0;
            width: 4px;
            background: var(--kpi-accent);
        }

        .expense-drilldown-table-wrap {
            box-shadow: 0 4px 18px rgba(15, 23, 42, 0.045);
            transition: box-shadow 180ms ease;
        }

        .expense-drilldown-table-wrap:hover {
            box-shadow: 0 8px 24px rgba(15, 23, 42, 0.07);
        }

        .expense-drilldown-category-row,
        .expense-drilldown-account-row {
            transition: background 160ms ease;
        }

        .expense-drilldown-category-row:hover td {
            background: #f8faff !important;
        }

        .expense-drilldown-account-row:hover td {
            background: #f1f5f9 !important;
        }

        .expense-drilldown-close {
            transition:
                background 160ms ease,
                color 160ms ease,
                transform 160ms ease;
        }

        .expense-drilldown-close:hover {
            background: #f1f5f9 !important;
            color: #1e293b !important;
            transform: rotate(3deg);
        }

        .expense-drilldown-filter-section {
            background:
                linear-gradient(180deg, #ffffff 0%, #fbfcff 100%);
        }
    `;

    /* =====================================================
       RENDER OPTIONS PREPARATION
    ===================================================== */

    const yearOptions = viewAllFilterOptions?.years || filterOptions?.years || filterOptions?.fiscal_years || [];
    const legalGroupOptions = viewAllFilterOptions?.legal_groups || filterOptions?.legal_groups || [];
    const legalEntityOptions = viewAllFilterOptions?.legal_entities || [];
    const parentDivisionOptions = viewAllFilterOptions?.parent_divisions || [];
    const subdivisionOptions = viewAllFilterOptions?.subdivisions || [];
    const periodOptions = viewAllFilterOptions?.periods || filterOptions?.periods || [];

    /* =====================================================
       RENDER
    ===================================================== */

    return (
        <>
            <style>{modalEffects}</style>

            <div
                style={{
                    position: "fixed",
                    inset: 0,
                    zIndex: 1000,
                    background: "rgba(15, 23, 42, 0.45)",
                    display: "flex",
                    alignItems: isMaximized ? "stretch" : "center",
                    justifyContent: "center",
                    padding: isMaximized ? 0 : "20px",
                }}
                onMouseDown={(event) => {
                    if (
                        event.target ===
                        event.currentTarget
                    ) {
                        handleClose();
                    }
                }}
            >
                <div
                    className="expense-drilldown-modal"
                    style={{
                        width: isMaximized ? "100vw" : "100%",
                        maxWidth: isMaximized ? "100vw" : "1400px",
                        height: isMaximized ? "100dvh" : "auto",
                        maxHeight: isMaximized ? "100dvh" : "92vh",
                        background: "#ffffff",
                        borderRadius: isMaximized ? 0 : "10px",
                        boxShadow:
                            "0 20px 50px rgba(15, 23, 42, 0.20)",
                        display: "flex",
                        flexDirection: "column",
                        overflow: "hidden",
                    }}
                >
                    {/* =================================================
                    HEADER
                ================================================= */}

                    <div
                        style={{
                            padding: "20px 22px 16px",
                            borderBottom:
                                "1px solid #e5e7eb",
                            background:
                                "linear-gradient(135deg, #ffffff 0%, #f8faff 100%)",
                            display: "flex",
                            alignItems: "flex-start",
                            justifyContent: "space-between",
                            gap: "16px",
                            flexShrink: 0,
                        }}
                    >
                        <div>
                            <div
                                style={{
                                    fontSize: "18px",
                                    fontWeight: 700,
                                    color: "#111827",
                                    lineHeight: 1.3,
                                }}
                            >
                                Expense Category Drill-Down
                            </div>

                            <div
                                style={{
                                    marginTop: "4px",
                                    fontSize: "12px",
                                    color: "#6b7280",
                                }}
                            >
                                Detailed MTD and YTD expense
                                category analysis   <span style={{ fontWeight: 900 }}>Amounts in {displayUnit === "AED_MILLIONS" ? `${currency} Millions` : currency}</span>
                            </div>
                        </div>

                        {/* Currency / Millions display toggle moved to modal header */}
                        <div
                            style={{
                                display: "inline-flex",
                                alignItems: "center",
                                height: "38px",
                                padding: "3px",
                                border: "1px solid #e0e6ed",
                                borderRadius: "10px",
                                background: "#f8fafc",
                                boxSizing: "border-box",
                                marginLeft: "auto",
                                marginRight: "8px",
                                flexShrink: 0,
                            }}
                        >
                            <button type="button" onClick={() => setDisplayUnit("AED")} style={{ height: "30px", padding: "0 12px", border: "none", borderRadius: "7px", background: displayUnit === "AED" ? "#2563eb" : "transparent", color: displayUnit === "AED" ? "#ffffff" : "#64748b", fontSize: "12px", fontWeight: displayUnit === "AED" ? 700 : 600, cursor: "pointer", boxShadow: displayUnit === "AED" ? "0 2px 6px rgba(37, 99, 235, 0.28)" : "none", outline: "none", transition: "all 160ms ease" }}>{currency}</button>
                            <button type="button" onClick={() => setDisplayUnit("AED_MILLIONS")} style={{ height: "30px", padding: "0 12px", border: "none", borderRadius: "7px", background: displayUnit === "AED_MILLIONS" ? "#2563eb" : "transparent", color: displayUnit === "AED_MILLIONS" ? "#ffffff" : "#64748b", fontSize: "12px", fontWeight: displayUnit === "AED_MILLIONS" ? 700 : 600, cursor: "pointer", boxShadow: displayUnit === "AED_MILLIONS" ? "0 2px 6px rgba(37, 99, 235, 0.28)" : "none", outline: "none", transition: "all 160ms ease" }}>{currency} Millions</button>
                        </div>

                        {/* Maximize / Restore and Close stay on the same row */}
                        <div
                            style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "flex-end",
                                gap: "6px",
                                flexShrink: 0,
                            }}
                        >
                            <button
                                type="button"
                                onClick={() => setIsMaximized((current) => !current)}
                                aria-label={isMaximized ? "Restore modal" : "Maximize modal"}
                                title={isMaximized ? "Restore" : "Maximize"}
                                style={{
                                    width: "32px",
                                    height: "32px",
                                    border: "none",
                                    background: "transparent",
                                    borderRadius: "6px",
                                    cursor: "pointer",
                                    color: "#64748b",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    flexShrink: 0,
                                }}
                            >
                                {isMaximized
                                    ? <Minimize2 size={18} aria-hidden="true" />
                                    : <Maximize2 size={18} aria-hidden="true" />}
                            </button>
                            <button
                                type="button"
                                onClick={handleClose}
                                aria-label="Close"
                                title="Close"
                                style={{
                                    width: "32px",
                                    height: "32px",
                                    border: "none",
                                    background: "transparent",
                                    borderRadius: "6px",
                                    cursor: "pointer",
                                    color: "#64748b",
                                    fontSize: "24px",
                                    lineHeight: "28px",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    flexShrink: 0,
                                }}
                            >
                                ×
                            </button>
                        </div>
                    </div>

                    {/* =================================================
                    INTERACTIVE MULTI-SELECT FILTERS SECTION (REFERENCE IMAGE COMPATIBLE)
                ================================================= */}

                    <div
                        className="expense-drilldown-filter-section"
                        style={{
                            padding: "16px 22px",
                            borderBottom: "1px solid #f1f5f9",
                            display: "flex",
                            alignItems: "flex-end",
                            flexWrap: "wrap",
                            gap: "12px",
                            background: "#ffffff",
                            flexShrink: 0,
                        }}
                    >
                        {/* Year Filter */}
                        <MultiSelectDropdown
                            label="Year"
                            options={yearOptions}
                            selectedValues={viewAllFilters.year}
                            onChange={(vals) => handleFilterChange("year", vals)}
                        />

                        {/* Legal Group Filter: scoped to this modal and RBAC visibility prop */}
                        {showLegalGroupFilter && (
                            <MultiSelectDropdown
                                label="Legal Group"
                                options={legalGroupOptions}
                                selectedValues={viewAllFilters.legal_group}
                                onChange={(vals) => handleFilterChange("legal_group", vals)}
                            />
                        )}

                        {/* Legal Entity Filter */}
                        <MultiSelectDropdown
                            label="Legal Entity"
                            options={legalEntityOptions}
                            selectedValues={viewAllFilters.legal_entity}
                            onChange={(vals) => handleFilterChange("legal_entity", vals)}
                        />

                        {/* Parent Division Filter */}
                        <MultiSelectDropdown
                            label="Parent Division"
                            options={parentDivisionOptions}
                            selectedValues={viewAllFilters.parent_division}
                            onChange={(vals) => handleFilterChange("parent_division", vals)}
                        />

                        {/* Sub-Division Filter */}
                        <MultiSelectDropdown
                            label="Sub-Division"
                            options={subdivisionOptions}
                            selectedValues={viewAllFilters.subdivision}
                            onChange={(vals) => handleFilterChange("subdivision", vals)}
                        />

                        {/* Period Filter */}
                        <MultiSelectDropdown
                            label="Period"
                            options={periodOptions}
                            selectedValues={viewAllFilters.period}
                            onChange={(vals) => handleFilterChange("period", vals)}
                        />

                        {/* Apply / Reset stay immediately after the Period filter */}
                        <div
                            style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "8px",
                                flexShrink: 0,
                            }}
                        >
                            <button
                                type="button"
                                onClick={handleApplyFilters}
                                style={{
                                    height: "38px",
                                    padding: "0 22px",
                                    borderRadius: "10px",
                                    border: "none",
                                    background: "#5c60f5",
                                    color: "#ffffff",
                                    fontSize: "13px",
                                    fontWeight: 700,
                                    cursor: "pointer",
                                    outline: "none",
                                }}
                            >
                                Apply
                            </button>
                            <button
                                type="button"
                                onClick={handleResetFilters}
                                style={{
                                    height: "38px",
                                    padding: "0 18px",
                                    borderRadius: "10px",
                                    border: "1px solid #e0e6ed",
                                    background: "#ffffff",
                                    color: "#2b3b75",
                                    fontSize: "13px",
                                    fontWeight: 700,
                                    cursor: "pointer",
                                    outline: "none",
                                }}
                            >
                                Reset
                            </button>
                        </div>

                        {viewAllOptionsLoading && (
                            <span style={{ fontSize: "11px", color: "#64748b", alignSelf: "center" }}>
                                Loading dependent filters…
                            </span>
                        )}

                        {/* Export controls remain at the end of the filter row */}
                        <div style={{ display: "flex", alignItems: "center", marginLeft: "auto" }}>
                            <ExportButtons
                                endpoint="expense-category-drill-down"
                                exporting={
                                    loading || rows.length === 0 ? "disabled" : false
                                }
                                handleExport={handleExport}
                            />
                        </div>
                    </div>

                    {/* =================================================
                    CONTENT
                ================================================= */}

                    <div
                        style={{
                            flex: 1,
                            minHeight: 0,
                            overflow: "auto",
                            padding: "18px 22px",
                        }}
                    >
                        {loading ? (
                            <div
                                style={{
                                    minHeight: "300px",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    color: "#64748b",
                                    fontSize: "13px",
                                }}
                            >
                                Loading expense category
                                details...
                            </div>
                        ) : rows.length === 0 ? (
                            <div
                                style={{
                                    minHeight: "300px",
                                    display: "flex",
                                    flexDirection: "column",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    color: "#64748b",
                                    fontSize: "13px",
                                    textAlign: "center",
                                }}
                            >
                                <div
                                    style={{
                                        fontSize: "15px",
                                        fontWeight: 600,
                                        color: "#334155",
                                        marginBottom: "5px",
                                    }}
                                >
                                    No expense category data
                                </div>

                                <div>
                                    No records are available
                                    for the selected filters.
                                </div>
                            </div>
                        ) : (
                            <>
                                {showDataEntryInProgress && (
                                    <div
                                        className="expense-data-entry-progress-banner"
                                        role="status"
                                        aria-live="polite"
                                    >
                                        <span className="expense-data-entry-progress-dot" aria-hidden="true" />
                                        <span>DATA ENTRY IS IN PROGRESS</span>
                                        <span className="expense-data-entry-progress-dot" aria-hidden="true" />
                                    </div>
                                )}

                                {/* =================================================
                                SUMMARY CARDS
                            ================================================= */}

                                <div
                                    style={{
                                        display: "grid",
                                        gridTemplateColumns:
                                            "repeat(4, minmax(0, 1fr))",
                                        gap: "10px",
                                        marginBottom: "16px",
                                    }}
                                >
                                    {[
                                        {
                                            label: "MTD Actual",
                                            value: `${currency} ${formatDisplayNumber(
                                                totals.actualPTD
                                            )}`,
                                            accent: "#4f46e5",
                                            soft: "#eef2ff",
                                        },
                                        {
                                            label: "MTD Target",
                                            value: hasValue(
                                                totals.targetPTD
                                            )
                                                ? `${currency} ${formatDisplayNumber(
                                                    totals.targetPTD
                                                )}`
                                                : "—",
                                            accent: "#0891b2",
                                            soft: "#ecfeff",
                                        },
                                        {
                                            label: "YTD Actual",
                                            value: `${currency} ${formatDisplayNumber(
                                                totals.actualYTD
                                            )}`,
                                            accent: "#059669",
                                            soft: "#ecfdf5",
                                        },
                                        {
                                            label: "YTD Target",
                                            value: hasValue(
                                                totals.targetYTD
                                            )
                                                ? `${currency} ${formatDisplayNumber(
                                                    totals.targetYTD
                                                )}`
                                                : "—",
                                            accent: "#d97706",
                                            soft: "#fffbeb",
                                        },
                                    ].map(
                                        (
                                            card
                                        ) => (
                                            <div
                                                key={
                                                    card.label
                                                }
                                                className="expense-drilldown-kpi"
                                                style={{
                                                    "--kpi-accent":
                                                        card.accent,
                                                    border:
                                                        `1px solid ${card.accent}33`,
                                                    borderRadius:
                                                        "12px",
                                                    padding:
                                                        "14px 16px",
                                                    background:
                                                        `linear-gradient(135deg, #ffffff 0%, ${card.soft} 100%)`,
                                                    boxShadow:
                                                        "0 2px 8px rgba(15, 23, 42, 0.04)",
                                                }}
                                            >
                                                <div
                                                    style={{
                                                        display:
                                                            "flex",
                                                        alignItems:
                                                            "center",
                                                        gap:
                                                            "8px",
                                                        fontSize:
                                                            "10px",
                                                        fontWeight:
                                                            700,
                                                        color:
                                                            card.accent,
                                                        textTransform:
                                                            "uppercase",
                                                        letterSpacing:
                                                            "0.05em",
                                                    }}
                                                >
                                                    <span
                                                        style={{
                                                            width:
                                                                "7px",
                                                            height:
                                                                "7px",
                                                            borderRadius:
                                                                "50%",
                                                            background:
                                                                card.accent,
                                                            boxShadow:
                                                                `0 0 0 4px ${card.accent}18`,
                                                            flexShrink:
                                                                0,
                                                        }}
                                                    />
                                                    {card.label}
                                                </div>

                                                <div
                                                    style={{
                                                        marginTop:
                                                            "8px",
                                                        fontSize:
                                                            "18px",
                                                        fontWeight:
                                                            800,
                                                        color:
                                                            "#0f172a",
                                                        letterSpacing:
                                                            "-0.01em",
                                                    }}
                                                >
                                                    {
                                                        card.value
                                                    }
                                                </div>
                                            </div>
                                        )
                                    )}
                                </div>

                                {/* =================================================
                                TABLE
                            ================================================= */}

                                <div
                                    className="expense-drilldown-table-wrap"
                                    style={{
                                        width: "100%",
                                        overflowX: "auto",
                                        overflowY: "visible",
                                        border:
                                            "1px solid #e5e7eb",
                                        borderRadius: "8px",
                                    }}
                                >
                                    <table
                                        style={{
                                            width: "100%",
                                            minWidth:
                                                "1250px",
                                            borderCollapse:
                                                "separate",
                                            borderSpacing:
                                                0,
                                            fontSize:
                                                "14px",
                                        }}
                                    >
                                        <thead>
                                            <tr>
                                                <th
                                                    rowSpan={
                                                        2
                                                    }
                                                    style={{
                                                        position:
                                                            "sticky",
                                                        left: 0,
                                                        zIndex: 4,
                                                        minWidth:
                                                            "300px",
                                                        padding:
                                                            "10px 12px",
                                                        textAlign:
                                                            "left",
                                                        background:
                                                            "#f8fafc",
                                                        borderBottom:
                                                            "1px solid #e5e7eb",
                                                        borderRight:
                                                            "1px solid #e5e7eb",
                                                        color:
                                                            "#475569",
                                                        fontWeight:
                                                            700,
                                                        whiteSpace:
                                                            "nowrap",
                                                    }}
                                                >
                                                    Expense Category
                                                </th>

                                                <th
                                                    colSpan={
                                                        4
                                                    }
                                                    style={{
                                                        padding:
                                                            "9px 12px",
                                                        textAlign:
                                                            "center",
                                                        background:
                                                            "#f8fafc",
                                                        borderBottom:
                                                            "1px solid #e5e7eb",
                                                        borderRight:
                                                            "1px solid #e5e7eb",
                                                        color:
                                                            "#334155",
                                                        fontWeight:
                                                            700,
                                                    }}
                                                >
                                                    MTD
                                                </th>

                                                <th
                                                    colSpan={
                                                        4
                                                    }
                                                    style={{
                                                        padding:
                                                            "9px 12px",
                                                        textAlign:
                                                            "center",
                                                        background:
                                                            "#f8fafc",
                                                        borderBottom:
                                                            "1px solid #e5e7eb",
                                                        color:
                                                            "#334155",
                                                        fontWeight:
                                                            700,
                                                    }}
                                                >
                                                    YTD
                                                </th>
                                            </tr>

                                            <tr>
                                                {[
                                                    "Actual",

                                                    "Target",

                                                    "Variance",

                                                    "Variance %",

                                                    "Actual",

                                                    "Target",

                                                    "Variance",

                                                    "Variance %",
                                                ].map((heading, index) => (
                                                    <th
                                                        key={`${heading}-${index}`}
                                                        style={{
                                                            padding: "9px 12px",
                                                            textAlign: "right",
                                                            background: "#f8fafc",
                                                            borderBottom: "1px solid #e5e7eb",
                                                            borderRight:
                                                                index === 3
                                                                    ? "1px solid #e5e7eb"
                                                                    : "none",
                                                            color: "#64748b",
                                                            fontWeight: 700,
                                                            fontSize: "13px",
                                                            whiteSpace: "nowrap",
                                                        }}
                                                    >
                                                        {heading}
                                                    </th>
                                                ))}
                                            </tr>
                                        </thead>

                                        <tbody>
                                            {rows.map(
                                                (
                                                    row,
                                                    index
                                                ) => {
                                                    const category =
                                                        getValue(
                                                            row,
                                                            [
                                                                "category",
                                                                "name",
                                                            ]
                                                        );

                                                    const actualPTD =
                                                        getValue(
                                                            row,
                                                            [
                                                                "actual_ptd",
                                                                "actual_ptd_aed",
                                                            ]
                                                        );

                                                    const targetPTD =
                                                        getValue(
                                                            row,
                                                            [
                                                                "target_ptd",
                                                                "target_ptd_aed",
                                                            ]
                                                        );

                                                    const variancePTD =
                                                        getValue(
                                                            row,
                                                            [
                                                                "variance_ptd",
                                                                "variance_ptd_aed",
                                                            ]
                                                        );

                                                    const variancePTDPercent =
                                                        getValue(
                                                            row,
                                                            [
                                                                "variance_ptd_pct",
                                                            ]
                                                        );

                                                    const actualYTD =
                                                        getValue(
                                                            row,
                                                            [
                                                                "actual_ytd",
                                                                "actual_ytd_aed",
                                                            ]
                                                        );

                                                    const targetYTD =
                                                        getValue(
                                                            row,
                                                            [
                                                                "target_ytd",
                                                                "target_ytd_aed",
                                                            ]
                                                        );

                                                    const varianceYTD =
                                                        getValue(
                                                            row,
                                                            [
                                                                "variance_ytd",
                                                                "variance_ytd_aed",
                                                            ]
                                                        );

                                                    const varianceYTDPercent =
                                                        getValue(
                                                            row,
                                                            [
                                                                "variance_ytd_pct",
                                                            ]
                                                        );

                                                    const isExpanded =
                                                        !!expandedCategories[
                                                        category
                                                        ];

                                                    const categoryLoading =
                                                        !!detailLoading[
                                                        category
                                                        ];

                                                    const accounts =
                                                        Array.isArray(detailData[category])
                                                            ? detailData[category]
                                                            : [];

                                                    return (
                                                        <React.Fragment
                                                            key={`${category}-${index}`}
                                                        >
                                                            {/* =================================================
                                                            CATEGORY ROW
                                                        ================================================= */}

                                                            <tr className="expense-drilldown-category-row">
                                                                <td
                                                                    style={{
                                                                        position:
                                                                            "sticky",
                                                                        left: 0,
                                                                        zIndex: 2,
                                                                        minWidth:
                                                                            "300px",
                                                                        padding:
                                                                            "10px 12px",
                                                                        background:
                                                                            "#ffffff",
                                                                        borderBottom:
                                                                            "1px solid #f1f5f9",
                                                                        borderRight:
                                                                            "1px solid #e5e7eb",
                                                                        color:
                                                                            "#1e293b",
                                                                        fontWeight:
                                                                            600,
                                                                        whiteSpace:
                                                                            "nowrap",
                                                                    }}
                                                                >
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            handleToggleCategory(
                                                                                category,
                                                                                row
                                                                            )
                                                                        }
                                                                        style={{
                                                                            width:
                                                                                "24px",
                                                                            height:
                                                                                "24px",
                                                                            marginRight:
                                                                                "7px",
                                                                            border:
                                                                                "none",
                                                                            background:
                                                                                "transparent",
                                                                            cursor:
                                                                                "pointer",
                                                                            color:
                                                                                "#64748b",
                                                                            fontSize:
                                                                                "12px",
                                                                            padding:
                                                                                0,
                                                                            verticalAlign:
                                                                                "middle",
                                                                        }}
                                                                        aria-label={
                                                                            isExpanded
                                                                                ? `Collapse ${category}`
                                                                                : `Expand ${category}`
                                                                        }
                                                                    >
                                                                        {isExpanded
                                                                            ? "▼"
                                                                            : "▶"}
                                                                    </button>

                                                                    {String(category || "—").toUpperCase()}
                                                                </td>

                                                                <td
                                                                    style={{
                                                                        padding:
                                                                            "10px 12px",
                                                                        textAlign:
                                                                            "right",
                                                                        borderBottom:
                                                                            "1px solid #f1f5f9",
                                                                        color:
                                                                            "#334155",
                                                                        whiteSpace:
                                                                            "nowrap",
                                                                    }}
                                                                >
                                                                    <span style={{ color: getNumberColor(actualPTD) }}>{formatDisplayNumber(actualPTD)}</span>
                                                                </td>

                                                                <td
                                                                    style={{
                                                                        padding:
                                                                            "10px 12px",
                                                                        textAlign:
                                                                            "right",
                                                                        borderBottom:
                                                                            "1px solid #f1f5f9",
                                                                        color:
                                                                            "#334155",
                                                                        whiteSpace:
                                                                            "nowrap",
                                                                    }}
                                                                >
                                                                    <span style={{ color: getNumberColor(targetPTD) }}>{formatDisplayNumber(targetPTD)}</span>
                                                                </td>

                                                                <td
                                                                    style={{
                                                                        padding:
                                                                            "10px 12px",
                                                                        textAlign:
                                                                            "right",
                                                                        borderBottom:
                                                                            "1px solid #f1f5f9",
                                                                        color:
                                                                            "#334155",
                                                                        whiteSpace:
                                                                            "nowrap",
                                                                    }}
                                                                >
                                                                    <span style={{ color: getVarianceColor(variancePTD) }}>{formatDisplayNumber(variancePTD)}</span>
                                                                </td>

                                                                <td
                                                                    style={{
                                                                        padding:
                                                                            "10px 12px",
                                                                        textAlign:
                                                                            "right",
                                                                        borderBottom:
                                                                            "1px solid #f1f5f9",
                                                                        borderRight:
                                                                            "1px solid #e5e7eb",
                                                                        color:
                                                                            "#334155",
                                                                        whiteSpace:
                                                                            "nowrap",
                                                                    }}
                                                                >
                                                                    <span style={{ color: getVarianceColor(variancePTDPercent) }}>{formatPercentage(variancePTDPercent)}</span>
                                                                </td>

                                                                <td
                                                                    style={{
                                                                        padding:
                                                                            "10px 12px",
                                                                        textAlign:
                                                                            "right",
                                                                        borderBottom:
                                                                            "1px solid #f1f5f9",
                                                                        color:
                                                                            "#334155",
                                                                        whiteSpace:
                                                                            "nowrap",
                                                                    }}
                                                                >
                                                                    <span style={{ color: getNumberColor(actualYTD) }}>{formatDisplayNumber(actualYTD)}</span>
                                                                </td>

                                                                <td
                                                                    style={{
                                                                        padding:
                                                                            "10px 12px",
                                                                        textAlign:
                                                                            "right",
                                                                        borderBottom:
                                                                            "1px solid #f1f5f9",
                                                                        color:
                                                                            "#334155",
                                                                        whiteSpace:
                                                                            "nowrap",
                                                                    }}
                                                                >
                                                                    <span style={{ color: getNumberColor(targetYTD) }}>{formatDisplayNumber(targetYTD)}</span>
                                                                </td>

                                                                <td
                                                                    style={{
                                                                        padding:
                                                                            "10px 12px",
                                                                        textAlign:
                                                                            "right",
                                                                        borderBottom:
                                                                            "1px solid #f1f5f9",
                                                                        color:
                                                                            "#334155",
                                                                        whiteSpace:
                                                                            "nowrap",
                                                                    }}
                                                                >
                                                                    <span style={{ color: getVarianceColor(varianceYTD) }}>{formatDisplayNumber(varianceYTD)}</span>
                                                                </td>

                                                                <td
                                                                    style={{
                                                                        padding:
                                                                            "10px 12px",
                                                                        textAlign:
                                                                            "right",
                                                                        borderBottom:
                                                                            "1px solid #f1f5f9",
                                                                        color:
                                                                            "#334155",
                                                                        whiteSpace:
                                                                            "nowrap",
                                                                    }}
                                                                >
                                                                    <span style={{ color: getVarianceColor(varianceYTDPercent) }}>{formatPercentage(varianceYTDPercent)}</span>
                                                                </td>
                                                            </tr>

                                                            {/* =================================================
                                                            NATURAL ACCOUNT LOADING ROW
                                                        ================================================= */}

                                                            {isExpanded &&
                                                                categoryLoading && (
                                                                    <tr>
                                                                        <td
                                                                            colSpan={
                                                                                9
                                                                            }
                                                                            style={{
                                                                                padding:
                                                                                    "14px 20px",
                                                                                background:
                                                                                    "#f8fafc",
                                                                                borderBottom:
                                                                                    "1px solid #e5e7eb",
                                                                                color:
                                                                                    "#64748b",
                                                                                fontSize:
                                                                                    "12px",
                                                                            }}
                                                                        >
                                                                            Loading natural account details...
                                                                        </td>
                                                                    </tr>
                                                                )}

                                                            {/* =================================================

                                                            {/* =================================================
                                                            EXPANDED NATURAL ACCOUNT TABLE HEADER
                                                            Shown only when a category is expanded.
                                                        ================================================= */}

                                                            {isExpanded &&
                                                                !categoryLoading &&
                                                                accounts.length >
                                                                0 && (
                                                                    <tr className="expense-drilldown-account-header-row">
                                                                        <th
                                                                            style={{
                                                                                position: "sticky",
                                                                                left: 0,
                                                                                zIndex: 2,
                                                                                minWidth: "300px",
                                                                                padding: "9px 12px 9px 45px",
                                                                                textAlign: "left",
                                                                                background: "#f1f5f9",
                                                                                borderBottom: "1px solid #e2e8f0",
                                                                                borderRight: "1px solid #e5e7eb",
                                                                                color: "#475569",
                                                                                fontWeight: 700,
                                                                                fontSize: "12px",
                                                                                whiteSpace: "nowrap",
                                                                            }}
                                                                        >
                                                                            NATURAL ACCOUNT
                                                                        </th>

                                                                        {[
                                                                            "Actual",
                                                                            "Target",
                                                                            "Variance",
                                                                            "Variance %",
                                                                            "Actual",
                                                                            "Target",
                                                                            "Variance",
                                                                            "Variance %",
                                                                        ].map((heading, headerIndex) => (
                                                                            <th
                                                                                key={`expanded-${heading}-${headerIndex}`}
                                                                                style={{
                                                                                    padding: "9px 12px",
                                                                                    textAlign: "right",
                                                                                    background: "#f1f5f9",
                                                                                    borderBottom: "1px solid #e2e8f0",
                                                                                    borderRight:
                                                                                        headerIndex === 3
                                                                                            ? "1px solid #e5e7eb"
                                                                                            : "none",
                                                                                    color: "#64748b",
                                                                                    fontWeight: 700,
                                                                                    fontSize: "12px",
                                                                                    whiteSpace: "nowrap",
                                                                                }}
                                                                            >
                                                                                {heading.toUpperCase()}
                                                                            </th>
                                                                        ))}
                                                                    </tr>
                                                                )}


                                                            {isExpanded &&
                                                                !categoryLoading &&
                                                                accounts.length >
                                                                0 &&
                                                                accounts.map(
                                                                    (
                                                                        account,
                                                                        accountIndex
                                                                    ) => (
                                                                        <tr
                                                                            className="expense-drilldown-account-row"
                                                                            key={`${category}-${account.account_code}-${accountIndex}`}
                                                                        >
                                                                            <td
                                                                                style={{
                                                                                    position:
                                                                                        "sticky",
                                                                                    left: 0,
                                                                                    zIndex: 1,
                                                                                    minWidth:
                                                                                        "300px",
                                                                                    padding:
                                                                                        "9px 12px 9px 45px",
                                                                                    background:
                                                                                        "#f8fafc",
                                                                                    borderBottom:
                                                                                        "1px solid #eef2f7",
                                                                                    borderRight:
                                                                                        "1px solid #e5e7eb",
                                                                                    color:
                                                                                        "#475569",
                                                                                    fontWeight:
                                                                                        500,
                                                                                }}
                                                                            >
                                                                                <div
                                                                                    style={{
                                                                                        fontSize:
                                                                                            "12px",
                                                                                        color:
                                                                                            "#64748b",
                                                                                        fontWeight:
                                                                                            600,
                                                                                    }}
                                                                                >
                                                                                    {account.account_code ||
                                                                                        "—"}
                                                                                </div>

                                                                                <div
                                                                                    style={{
                                                                                        marginTop:
                                                                                            "2px",
                                                                                        fontSize:
                                                                                            "12px",
                                                                                        color:
                                                                                            "#334155",
                                                                                        fontWeight:
                                                                                            500,
                                                                                        whiteSpace:
                                                                                            "normal",
                                                                                        lineHeight:
                                                                                            1.4,
                                                                                    }}
                                                                                >
                                                                                    {getNaturalAccountName(account)}
                                                                                </div>
                                                                            </td>

                                                                            <td
                                                                                style={{
                                                                                    padding:
                                                                                        "9px 12px",
                                                                                    textAlign:
                                                                                        "right",
                                                                                    background:
                                                                                        "#f8fafc",
                                                                                    borderBottom:
                                                                                        "1px solid #eef2f7",
                                                                                    color:
                                                                                        "#475569",
                                                                                    whiteSpace:
                                                                                        "nowrap",
                                                                                }}
                                                                            >
                                                                                <span
                                                                                    style={{
                                                                                        color: getNumberColor(
                                                                                            getValue(account, [
                                                                                                "actual_ptd",
                                                                                                "actual_ptd_aed",
                                                                                            ]),
                                                                                            "#475569"
                                                                                        ),
                                                                                    }}
                                                                                >
                                                                                    {formatDisplayNumber(
                                                                                        getValue(account, [
                                                                                            "actual_ptd",
                                                                                            "actual_ptd_aed",
                                                                                        ])
                                                                                    )}
                                                                                </span>
                                                                            </td>

                                                                            <td
                                                                                style={{
                                                                                    padding:
                                                                                        "9px 12px",
                                                                                    textAlign:
                                                                                        "right",
                                                                                    background:
                                                                                        "#f8fafc",
                                                                                    borderBottom:
                                                                                        "1px solid #eef2f7",
                                                                                    color:
                                                                                        "#94a3b8",
                                                                                }}
                                                                            >
                                                                                <span style={{ color: getNumberColor(getValue(account, ["target_ptd", "target_ptd_aed"]), "#475569") }}>
                                                                                    {formatDisplayNumber(getValue(account, ["target_ptd", "target_ptd_aed"]))}
                                                                                </span>
                                                                            </td>

                                                                            <td
                                                                                style={{
                                                                                    padding:
                                                                                        "9px 12px",
                                                                                    textAlign:
                                                                                        "right",
                                                                                    background:
                                                                                        "#f8fafc",
                                                                                    borderBottom:
                                                                                        "1px solid #eef2f7",
                                                                                    color:
                                                                                        "#94a3b8",
                                                                                }}
                                                                            >
                                                                                <span style={{ color: getVarianceColor(getValue(account, ["variance_ptd", "variance_ptd_aed"]), "#475569") }}>
                                                                                    {formatDisplayNumber(getValue(account, ["variance_ptd", "variance_ptd_aed"]))}
                                                                                </span>
                                                                            </td>

                                                                            <td
                                                                                style={{
                                                                                    padding:
                                                                                        "9px 12px",
                                                                                    textAlign:
                                                                                        "right",
                                                                                    background:
                                                                                        "#f8fafc",
                                                                                    borderBottom:
                                                                                        "1px solid #eef2f7",
                                                                                    borderRight:
                                                                                        "1px solid #e5e7eb",
                                                                                    color:
                                                                                        "#94a3b8",
                                                                                }}
                                                                            >
                                                                                <span style={{ color: getVarianceColor(getValue(account, ["variance_ptd_pct"]), "#475569") }}>
                                                                                    {formatPercentage(getValue(account, ["variance_ptd_pct"]))}
                                                                                </span>
                                                                            </td>

                                                                            <td
                                                                                style={{
                                                                                    padding:
                                                                                        "9px 12px",
                                                                                    textAlign:
                                                                                        "right",
                                                                                    background:
                                                                                        "#f8fafc",
                                                                                    borderBottom:
                                                                                        "1px solid #eef2f7",
                                                                                    color:
                                                                                        "#475569",
                                                                                    whiteSpace:
                                                                                        "nowrap",
                                                                                }}
                                                                            >
                                                                                <span
                                                                                    style={{
                                                                                        color: getNumberColor(
                                                                                            getValue(account, [
                                                                                                "actual_ytd",
                                                                                                "actual_ytd_aed",
                                                                                            ]),
                                                                                            "#475569"
                                                                                        ),
                                                                                    }}
                                                                                >
                                                                                    {formatDisplayNumber(
                                                                                        getValue(account, [
                                                                                            "actual_ytd",
                                                                                            "actual_ytd_aed",
                                                                                        ])
                                                                                    )}
                                                                                </span>
                                                                            </td>

                                                                            <td
                                                                                style={{
                                                                                    padding:
                                                                                        "9px 12px",
                                                                                    textAlign:
                                                                                        "right",
                                                                                    background:
                                                                                        "#f8fafc",
                                                                                    borderBottom:
                                                                                        "1px solid #eef2f7",
                                                                                    color:
                                                                                        "#94a3b8",
                                                                                }}
                                                                            >
                                                                                <span style={{ color: getNumberColor(getValue(account, ["target_ytd", "target_ytd_aed"]), "#475569") }}>
                                                                                    {formatDisplayNumber(getValue(account, ["target_ytd", "target_ytd_aed"]))}
                                                                                </span>
                                                                            </td>

                                                                            <td
                                                                                style={{
                                                                                    padding:
                                                                                        "9px 12px",
                                                                                    textAlign:
                                                                                        "right",
                                                                                    background:
                                                                                        "#f8fafc",
                                                                                    borderBottom:
                                                                                        "1px solid #eef2f7",
                                                                                    color:
                                                                                        "#94a3b8",
                                                                                }}
                                                                            >
                                                                                <span style={{ color: getVarianceColor(getValue(account, ["variance_ytd", "variance_ytd_aed"]), "#475569") }}>
                                                                                    {formatDisplayNumber(getValue(account, ["variance_ytd", "variance_ytd_aed"]))}
                                                                                </span>
                                                                            </td>

                                                                            <td
                                                                                style={{
                                                                                    padding:
                                                                                        "9px 12px",
                                                                                    textAlign:
                                                                                        "right",
                                                                                    background:
                                                                                        "#f8fafc",
                                                                                    borderBottom:
                                                                                        "1px solid #e5e7eb",
                                                                                    color:
                                                                                        "#94a3b8",
                                                                                }}
                                                                            >
                                                                                <span style={{ color: getVarianceColor(getValue(account, ["variance_ytd_pct"]), "#475569") }}>
                                                                                    {formatPercentage(getValue(account, ["variance_ytd_pct"]))}
                                                                                </span>
                                                                            </td>
                                                                        </tr>
                                                                    )
                                                                )}

                                                            {/* =================================================
                                                            NO ACCOUNT DATA
                                                        ================================================= */}

                                                            {isExpanded &&
                                                                !categoryLoading &&
                                                                accounts.length ===
                                                                0 && (
                                                                    <tr>
                                                                        <td
                                                                            colSpan={
                                                                                9
                                                                            }
                                                                            style={{
                                                                                padding:
                                                                                    "12px 20px 12px 45px",
                                                                                background:
                                                                                    "#f8fafc",
                                                                                borderBottom:
                                                                                    "1px solid #e5e7eb",
                                                                                color:
                                                                                    "#64748b",
                                                                                fontSize:
                                                                                    "11px",
                                                                            }}
                                                                        >
                                                                            No natural account details available for{" "}
                                                                            <strong>
                                                                                {String(category || "—").toUpperCase()}
                                                                            </strong>
                                                                            .
                                                                        </td>
                                                                    </tr>
                                                                )}
                                                        </React.Fragment>
                                                    );
                                                }
                                            )}

                                            {/* =================================================
                                            TOTAL ROW
                                        ================================================= */}

                                            <tr>
                                                <td
                                                    style={{
                                                        position:
                                                            "sticky",
                                                        left: 0,
                                                        zIndex: 3,
                                                        padding:
                                                            "11px 12px",
                                                        background:
                                                            "#f8fafc",
                                                        borderTop:
                                                            "1px solid #cbd5e1",
                                                        borderRight:
                                                            "1px solid #e5e7eb",
                                                        color:
                                                            "#0f172a",
                                                        fontWeight:
                                                            700,
                                                        whiteSpace:
                                                            "nowrap",
                                                    }}
                                                >
                                                    Total
                                                </td>

                                                <td
                                                    style={{
                                                        padding:
                                                            "11px 12px",
                                                        textAlign:
                                                            "right",
                                                        background:
                                                            "#f8fafc",
                                                        borderTop:
                                                            "1px solid #cbd5e1",
                                                        color:
                                                            "#0f172a",
                                                        fontWeight:
                                                            700,
                                                    }}
                                                >
                                                    <span style={{ color: getNumberColor(totals.actualPTD, "#0f172a") }}>{formatDisplayNumber(totals.actualPTD)}</span>
                                                </td>

                                                <td
                                                    style={{
                                                        padding:
                                                            "11px 12px",
                                                        textAlign:
                                                            "right",
                                                        background:
                                                            "#f8fafc",
                                                        borderTop:
                                                            "1px solid #cbd5e1",
                                                        color:
                                                            "#0f172a",
                                                        fontWeight:
                                                            700,
                                                    }}
                                                >
                                                    <span style={{ color: getNumberColor(totals.targetPTD, "#0f172a") }}>{formatDisplayNumber(totals.targetPTD)}</span>
                                                </td>

                                                <td
                                                    style={{
                                                        padding:
                                                            "11px 12px",
                                                        textAlign:
                                                            "right",
                                                        background:
                                                            "#f8fafc",
                                                        borderTop:
                                                            "1px solid #cbd5e1",
                                                        color:
                                                            "#0f172a",
                                                        fontWeight:
                                                            700,
                                                    }}
                                                >
                                                    <span style={{ color: getVarianceColor(totals.variancePTD, "#0f172a") }}>{formatDisplayNumber(totals.variancePTD)}</span>
                                                </td>

                                                <td
                                                    style={{
                                                        padding:
                                                            "11px 12px",
                                                        textAlign:
                                                            "right",
                                                        background:
                                                            "#f8fafc",
                                                        borderTop:
                                                            "1px solid #cbd5e1",
                                                        borderRight:
                                                            "1px solid #e5e7eb",
                                                        color:
                                                            "#0f172a",
                                                        fontWeight:
                                                            700,
                                                    }}
                                                >
                                                    <span style={{ color: getVarianceColor(totalVariancePTDPercent, "#0f172a") }}>{formatPercentage(totalVariancePTDPercent)}</span>
                                                </td>

                                                <td
                                                    style={{
                                                        padding:
                                                            "11px 12px",
                                                        textAlign:
                                                            "right",
                                                        background:
                                                            "#f8fafc",
                                                        borderTop:
                                                            "1px solid #cbd5e1",
                                                        color:
                                                            "#0f172a",
                                                        fontWeight:
                                                            700,
                                                    }}
                                                >
                                                    <span style={{ color: getNumberColor(totals.actualYTD, "#0f172a") }}>{formatDisplayNumber(totals.actualYTD)}</span>
                                                </td>

                                                <td
                                                    style={{
                                                        padding:
                                                            "11px 12px",
                                                        textAlign:
                                                            "right",
                                                        background:
                                                            "#f8fafc",
                                                        borderTop:
                                                            "1px solid #cbd5e1",
                                                        color:
                                                            "#0f172a",
                                                        fontWeight:
                                                            700,
                                                    }}
                                                >
                                                    <span style={{ color: getNumberColor(totals.targetYTD, "#0f172a") }}>{formatDisplayNumber(totals.targetYTD)}</span>
                                                </td>

                                                <td
                                                    style={{
                                                        padding:
                                                            "11px 12px",
                                                        textAlign:
                                                            "right",
                                                        background:
                                                            "#f8fafc",
                                                        borderTop:
                                                            "1px solid #cbd5e1",
                                                        color:
                                                            "#0f172a",
                                                        fontWeight:
                                                            700,
                                                    }}
                                                >
                                                    <span style={{ color: getVarianceColor(totals.varianceYTD, "#0f172a") }}>{formatDisplayNumber(totals.varianceYTD)}</span>
                                                </td>

                                                <td
                                                    style={{
                                                        padding:
                                                            "11px 12px",
                                                        textAlign:
                                                            "right",
                                                        background:
                                                            "#f8fafc",
                                                        borderTop:
                                                            "1px solid #cbd5e1",
                                                        color:
                                                            "#0f172a",
                                                        fontWeight:
                                                            700,
                                                    }}
                                                >
                                                    <span style={{ color: getVarianceColor(totalVarianceYTDPercent, "#0f172a") }}>{formatPercentage(totalVarianceYTDPercent)}</span>
                                                </td>
                                            </tr>
                                        </tbody>
                                    </table>
                                </div>
                            </>
                        )}
                    </div>

                    {/* =================================================
                    FOOTER
                ================================================= */}

                    <div
                        style={{
                            padding: "12px 22px",
                            borderTop:
                                "1px solid #e5e7eb",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "flex-end",
                            background: "#ffffff",
                            flexShrink: 0,
                        }}
                    >
                        <button
                            type="button"
                            onClick={handleClose}
                            style={{
                                padding: "8px 18px",
                                borderRadius: "6px",
                                border:
                                    "1px solid #d1d5db",
                                background: "#ffffff",
                                color: "#374151",
                                fontSize: "12px",
                                fontWeight: 600,
                                cursor: "pointer",
                            }}
                        >
                            Close
                        </button>
                    </div>
                </div>
            </div>
        </>
    );
}