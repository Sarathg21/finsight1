
import React, { useMemo, useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Maximize2, Minimize2 } from "lucide-react";
import ExportButtons from "../Common/ExportButtons";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { getOpexFilterOptions } from "../../api/opexApi";

const FINSIGHT_LOGO_PATH = "/images/FinSightLogo.jpeg";

// Deduplicate concurrent identical filter-option requests made by this modal.
// The cache is intentionally in-flight-only: later filter changes can fetch fresh options.
const opexFilterOptionsInFlight = new Map();
// Keep successful option responses briefly so reopening the modal or revisiting
// the same hierarchy does not wait for the same backend request again.
const opexFilterOptionsCache = new Map();
const OPEX_FILTER_OPTIONS_CACHE_TTL_MS = 60_000;
const requestOpexFilterOptionsOnce = (filters = {}) => {
    const stableFilters = Object.keys(filters)
        .sort()
        .reduce((result, key) => {
            const value = filters[key];
            if (value !== undefined && value !== null && value !== "" &&
                !(Array.isArray(value) && value.length === 0)) {
                result[key] = Array.isArray(value)
                    ? value.map(String).sort()
                    : String(value);
            }
            return result;
        }, {});
    const key = JSON.stringify(stableFilters);
    const cached = opexFilterOptionsCache.get(key);
    if (cached && Date.now() - cached.timestamp < OPEX_FILTER_OPTIONS_CACHE_TTL_MS) {
        return Promise.resolve(cached.value);
    }
    if (opexFilterOptionsInFlight.has(key)) {
        return opexFilterOptionsInFlight.get(key);
    }
    const request = getOpexFilterOptions(stableFilters)
        .then((value) => {
            opexFilterOptionsCache.set(key, { value, timestamp: Date.now() });
            return value;
        })
        .finally(() => {
            opexFilterOptionsInFlight.delete(key);
        });
    opexFilterOptionsInFlight.set(key, request);
    return request;
};

const normalizeModalFilterOptions = (response = {}) => {
    // The API client may return the payload directly, Axios `data`, or a
    // wrapped `{ data: { filters: ... } }` / `{ filter_options: ... }` shape.
    // Unwrap known envelopes without assuming one backend response format.
    let payload = response;
    for (let depth = 0; depth < 4; depth += 1) {
        if (!payload || typeof payload !== "object" || Array.isArray(payload)) break;
        const next = payload.filters ?? payload.filter_options ?? payload.filterOptions ?? payload.data;
        if (!next || next === payload || typeof next !== "object" || Array.isArray(next)) break;
        payload = next;
    }
    const arrayFrom = (...keys) => {
        for (const key of keys) if (Array.isArray(payload?.[key])) return payload[key];
        return [];
    };
    return {
        ...payload,
        legal_groups: arrayFrom("legal_groups", "legalGroups", "legal_group_options"),
        legal_entities: arrayFrom("legal_entities", "legalEntities", "legal_entity_options"),
        parent_divisions: arrayFrom("parent_divisions", "parentDivisions", "parent_division_options"),
        subdivisions: arrayFrom("subdivisions", "sub_divisions", "subDivisions", "subdivision_options"),
        years: arrayFrom("years", "fiscal_years", "accounting_years"),
        periods: arrayFrom("periods", "period_options", "period_names"),
        default_legal_group_id: payload?.default_legal_group_id ?? payload?.defaultLegalGroupId,
        default_legal_group: payload?.default_legal_group ?? payload?.defaultLegalGroup,
    };
};

const getBackendDefaultLegalGroupId = (options = {}) => {
    const groups = options.legal_groups || [];
    const explicit = options.default_legal_group_id ??
        options.defaultLegalGroupId ?? options.default_legal_group?.id ??
        options.default_legal_group?.value ?? options.default_legal_group;
    if (explicit !== undefined && explicit !== null && explicit !== "" && typeof explicit !== "object") {
        return String(explicit);
    }
    const markedDefault = groups.find((group) =>
        group?.is_default === true || group?.isDefault === true || group?.default === true
    );
    if (markedDefault) return String(getOptionId(markedDefault));
    const fjGroup = groups.find((group) => {
        const name = String(group?.name ?? group?.label ?? group?.legal_group_name ?? group?.code ?? "").trim().toUpperCase();
        return name === "FJ GROUP" || name === "FJ" || name.includes("FJ GROUP");
    });
    return fjGroup ? String(getOptionId(fjGroup)) : "";
};

/* =========================================================
   FORMAT AMOUNT
========================================================= */

const formatAmount = (value) => {
    if (
        value === null ||
        value === undefined ||
        value === "" ||
        value === "-"
    ) {
        return "—";
    }

    const number = Number(value);

    if (Number.isNaN(number)) {
        return "—";
    }

    return new Intl.NumberFormat("en-US", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
    }).format(number);
};

/* =========================================================
   FORMAT AMOUNT BY VIEW ALL UNIT
   Display-only. The underlying API values are unchanged.
========================================================= */

const formatAmountByViewUnit = (value, unit = "AED") => {
    if (!hasValue(value)) {
        return "—";
    }

    const number = Number(value);

    if (Number.isNaN(number)) {
        return "—";
    }

    if (unit === "AED MILLIONS") {
        return new Intl.NumberFormat("en-US", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        }).format(number / 1000000);
    }

    return formatAmount(number);
};

const getViewUnitLabel = (unit = "AED", currency = "AED") =>
    unit === "AED MILLIONS" ? `${currency} Millions` : currency;


/* =========================================================
   CHECK NEGATIVE VALUE
========================================================= */

const isNegativeValue = (value) => {
    if (!hasValue(value)) {
        return false;
    }

    const number = Number(value);
    return !Number.isNaN(number) && number < 0;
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

    if (Number.isNaN(number)) {
        return "—";
    }

    return `${number.toFixed(2)}%`;
};


/* =========================================================
   CHECK VALUE
========================================================= */

const hasValue = (value) => {
    return !(
        value === null ||
        value === undefined ||
        value === "" ||
        value === "-"
    );
};


/* =========================================================
   CHECK "ALL" / EMPTY VALUE
========================================================= */

const isEmptyOrAll = (value) => {
    if (
        value === null ||
        value === undefined ||
        value === ""
    ) {
        return true;
    }

    if (Array.isArray(value)) {
        return (
            value.length === 0 ||
            value.every((item) =>
                isEmptyOrAll(item)
            )
        );
    }

    const text = String(value)
        .trim()
        .toLowerCase();

    return (
        text === "" ||
        text === "all" ||
        text === "all values" ||
        text === "all value" ||
        text === "all options" ||
        text === "-" ||
        text === "*"
    );
};


/* =========================================================
   CHECK "ALL" VALUE
========================================================= */

const isAllValue = (value) => {
    if (value === null || value === undefined) {
        return true;
    }

    if (typeof value === "string") {
        const normalized = value.trim().toLowerCase();

        return (
            normalized === "" ||
            normalized === "all" ||
            normalized === "all values" ||
            normalized === "all options" ||
            normalized === "-"
        );
    }

    return false;
};


/* =========================================================
   GET DISPLAY NAME FROM FILTER OBJECT
========================================================= */

const getFilterObjectDisplayValue = (value) => {
    if (value === null || value === undefined) {
        return null;
    }

    /* -------------------------------------------------------
       ARRAY
    ------------------------------------------------------- */

    if (Array.isArray(value)) {
        const values = value
            .map((item) =>
                getFilterObjectDisplayValue(item)
            )
            .filter(
                (item) =>
                    item !== null &&
                    item !== undefined &&
                    item !== ""
            );

        if (!values.length) {
            return null;
        }

        return values.join(", ");
    }


    /* -------------------------------------------------------
       OBJECT
    ------------------------------------------------------- */

    if (typeof value === "object") {

        /*
         * Prefer human-readable fields.
         * IDs / codes are deliberately lower priority.
         */

        const displayKeys = [
            "name",
            "label",
            "display_name",
            "displayName",
            "description",
            "title",
            "text",
            "period_name",
            "value",
        ];

        for (const key of displayKeys) {
            const displayValue = value?.[key];

            if (
                hasValue(displayValue) &&
                !isAllValue(displayValue)
            ) {
                return String(displayValue);
            }
        }


        /*
         * If the object itself only contains an ID/code,
         * don't show the internal identifier.
         */

        const codeKeys = [
            "id",
            "code",
            "key",
            "uuid",
            "value_id",
            "value_code",
        ];

        const hasOnlyCodeValue = codeKeys.some(
            (key) =>
                hasValue(value?.[key]) &&
                !hasValue(
                    value?.name ||
                    value?.label ||
                    value?.display_name ||
                    value?.displayName
                )
        );

        if (hasOnlyCodeValue) {
            return null;
        }

        return null;
    }


    /* -------------------------------------------------------
       STRING / NUMBER
    ------------------------------------------------------- */

    if (isAllValue(value)) {
        return null;
    }

    return String(value);
};


/* =========================================================
   GET OPTION DISPLAY NAME
========================================================= */

const getOptionDisplayName = (option) => {
    if (
        option === null ||
        option === undefined
    ) {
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


/* =========================================================
   GET OPTION ID / VALUE
========================================================= */

const getOptionId = (option) => {
    if (
        option === null ||
        option === undefined
    ) {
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
        option.name ??
        ""
    );
};



/* =========================================================
   OPEX VIEW ALL - DATA ENTRY STATUS
   Display-only logic based on the Year and Period selected
   inside this View All modal. No API/filter values are changed.
========================================================= */
const OPEX_MONTH_INDEX = {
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

const getOpexSelectedLabels = (values, options = []) => {
    const selected = Array.isArray(values) ? values : (values == null || values === "" ? [] : [values]);
    return selected.map((value) => {
        if (value && typeof value === "object") {
            return String(getOptionDisplayName(value) || getOptionId(value) || "").trim();
        }
        const raw = String(value).trim();
        const match = (Array.isArray(options) ? options : []).find(
            (option) => String(getOptionId(option)).trim() === raw
        );
        return String(match ? getOptionDisplayName(match) : raw).trim();
    }).filter(Boolean);
};

const getOpexMonthIndex = (periodLabel) => {
    const value = String(periodLabel ?? "").trim().toLowerCase();
    if (!value) return -1;

    const namedMonth = Object.keys(OPEX_MONTH_INDEX).find((month) =>
        new RegExp(`(^|[^a-z])${month}([^a-z]|$)`, "i").test(value)
    );
    if (namedMonth) return OPEX_MONTH_INDEX[namedMonth];

    // Supports month numbers (1-12), including numeric option IDs.
    const numeric = value.match(/^(?:0?([1-9])|1([0-2]))$/);
    if (numeric) return Number(numeric[1] || `1${numeric[2]}`) - 1;

    // Supports values such as 2026-10 or 2026/10.
    const yearMonth = value.match(/\b\d{4}[-/](0?[1-9]|1[0-2])\b/);
    if (yearMonth) return Number(yearMonth[1]) - 1;

    return -1;
};

const getOpexYearNumber = (yearLabel) => {
    const match = String(yearLabel ?? "").match(/\b(19|20|21)\d{2}\b/);
    return match ? Number(match[0]) : null;
};

const isOpexDataEntryInProgress = (selectedFilters, filterOptions = {}, now = new Date()) => {
    const years = getOpexSelectedLabels(
        selectedFilters?.year,
        filterOptions?.years || filterOptions?.fiscal_years || []
    ).map(getOpexYearNumber).filter(Number.isFinite);

    const periods = getOpexSelectedLabels(
        selectedFilters?.period,
        filterOptions?.periods || []
    ).map((label) => ({ label, month: getOpexMonthIndex(label) }))
        .filter((item) => item.month >= 0);

    if (!years.length || !periods.length) return false;

    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return years.some((year) => periods.some(({ month }) => {
        const reportingMonthStart = new Date(year, month, 1);
        // The status remains visible through the 9th of the next month.
        // It disappears at the start of the 10th.
        const statusEndExclusive = new Date(year, month + 1, 10);
        return today >= reportingMonthStart && today < statusEndExclusive;
    }));
};


/* =========================================================
   FIND SELECTED VALUE DISPLAY NAME
========================================================= */

const findFilterOptionName = (
    selectedValue,
    options = []
) => {
    if (
        selectedValue === null ||
        selectedValue === undefined ||
        selectedValue === ""
    ) {
        return "";
    }


    /* -------------------------------------------------------
       ARRAY
    ------------------------------------------------------- */

    if (Array.isArray(selectedValue)) {
        const names = selectedValue
            .filter(
                (value) =>
                    !isEmptyOrAll(value)
            )
            .map((value) =>
                findFilterOptionName(
                    value,
                    options
                )
            )
            .filter(Boolean);

        return [
            ...new Set(names),
        ].join(", ");
    }


    /* -------------------------------------------------------
       OBJECT
    ------------------------------------------------------- */

    /*
     * If the selected value itself is an object,
     * use its human-readable name.
     */

    if (
        typeof selectedValue === "object"
    ) {
        return getOptionDisplayName(
            selectedValue
        );
    }


    /* -------------------------------------------------------
       STRING / NUMBER
    ------------------------------------------------------- */

    const selectedText = String(
        selectedValue
    ).trim();

    if (
        !selectedText ||
        isEmptyOrAll(selectedText)
    ) {
        return "";
    }


    /*
     * Find the selected ID/code in the
     * corresponding filter options.
     */

    const matchedOption =
        Array.isArray(options)
            ? options.find((option) => {

                const optionId =
                    String(
                        getOptionId(
                            option
                        )
                    ).trim();

                return (
                    optionId ===
                    selectedText
                );
            })
            : null;


    if (matchedOption) {
        return getOptionDisplayName(
            matchedOption
        );
    }


    /*
     * If backend/filter already supplied
     * a display value, keep it.
     */

    return selectedText;
};


/* =========================================================
   GET SELECTED FILTER DISPLAY VALUE
========================================================= */

const getSelectedFilterValue = (
    activeFilters,
    key,
    aliases = []
) => {

    /*
     * First check the requested key.
     */

    const directValue =
        activeFilters?.[key];

    const directDisplay =
        getFilterObjectDisplayValue(
            directValue
        );

    if (directDisplay) {
        return directDisplay;
    }


    /*
     * Then check possible name/label fields.
     *
     * Example:
     * legal_group
     * legal_group_name
     * legal_group_label
     */

    const possibleKeys = [
        ...aliases,

        `${key}_name`,
        `${key}_label`,
        `${key}_display_name`,
        `${key}_displayName`,
        `${key}Name`,
        `${key}Label`,
    ];


    for (const possibleKey of possibleKeys) {

        const value =
            activeFilters?.[possibleKey];

        const displayValue =
            getFilterObjectDisplayValue(
                value
            );

        if (displayValue) {
            return displayValue;
        }
    }


    return null;
};


/* =========================================================
   GET FILTER DISPLAY VALUE FROM OPTIONS
========================================================= */

const getFilterDisplayValue = (
    filters,
    filterOptions,
    filterKey
) => {

    const selectedValue =
        filters?.[filterKey];


    if (isEmptyOrAll(selectedValue)) {
        return "";
    }


    const optionMap = {

        legal_group:
            filterOptions?.legal_groups || [],

        legal_entity:
            filterOptions?.legal_entities || [],

        parent_division:
            filterOptions?.parent_divisions || [],

        subdivision:
            filterOptions?.subdivisions || [],

        period:
            filterOptions?.periods || [],

        year:
            filterOptions?.years ||
            filterOptions?.fiscal_years ||
            [],
    };


    return findFilterOptionName(
        selectedValue,
        optionMap[filterKey] || []
    );
};


/* =========================================================
   FILTER CHIP
========================================================= */

const FilterChip = ({
    label,
    value,
}) => {

    const displayValue =
        getFilterObjectDisplayValue(
            value
        );


    /*
     * Do not show:
     * - null
     * - undefined
     * - empty
     * - "-"
     * - All
     */

    if (!displayValue) {
        return null;
    }


    return (
        <div className="finsight-detail-filter-chip">

            <span className="finsight-detail-filter-chip-label">
                {label}:
            </span>

            <span>
                {displayValue}
            </span>

        </div>
    );
};


/* =========================================================
   MULTI SELECT FILTER
========================================================= */
/* =========================================================
   CUSTOM MULTI-SELECT DROPDOWN
   STYLE COPIED FROM ExpenseCategoryDrillDownModal.jsx
========================================================= */

const MultiSelectDropdown = ({
    label,
    options = [],
    selectedValues = [],
    onChange,
}) => {
    const [isOpen, setIsOpen] = useState(false);
    const [searchTerm, setSearchTerm] = useState("");
    const [menuPosition, setMenuPosition] = useState({
        top: 0,
        left: 0,
        width: 260,
        maxHeight: 360,
        optionsMaxHeight: 240,
    });

    // The menu is rendered in document.body, so keep separate refs for
    // the trigger and the portaled menu. This prevents option clicks from
    // being mistaken for outside clicks (the cause of multi-select closing).
    const containerRef = useRef(null);
    const triggerRef = useRef(null);
    const menuRef = useRef(null);

    /* ---------------------------------------------------------
       FORMAT OPTIONS
    --------------------------------------------------------- */
    const formattedOptions = useMemo(() => {
        return (Array.isArray(options) ? options : []).map((option) => ({
            id: String(getOptionId(option)),
            name: String(getOptionDisplayName(option)),
        })).filter((option) => option.id !== "");
    }, [options]);

    /* ---------------------------------------------------------
       NORMALIZE SELECTED VALUES
    --------------------------------------------------------- */
    const normalizedSelectedValues = useMemo(() => {
        if (!Array.isArray(selectedValues)) return [];

        return [...new Set(selectedValues.map((value) => {
            if (value && typeof value === "object") {
                return String(getOptionId(value));
            }
            return String(value);
        }).filter(Boolean))];
    }, [selectedValues]);

    /* ---------------------------------------------------------
       SEARCH
    --------------------------------------------------------- */
    const filteredOptions = useMemo(() => {
        const keyword = searchTerm.trim().toLowerCase();
        if (!keyword) return formattedOptions;

        return formattedOptions.filter((option) =>
            option.name.toLowerCase().includes(keyword) ||
            option.id.toLowerCase().includes(keyword)
        );
    }, [formattedOptions, searchTerm]);

    /* ---------------------------------------------------------
       POSITION MENU IN THE VIEWPORT
    --------------------------------------------------------- */
    const updateMenuPosition = () => {
        const trigger = triggerRef.current;
        if (!trigger) return;

        const rect = trigger.getBoundingClientRect();
        const viewportWidth = document.documentElement.clientWidth;
        const viewportHeight = window.innerHeight;
        const edge = 8;
        const gap = 6;

        const width = Math.min(260, Math.max(220, viewportWidth - edge * 2));
        const left = Math.max(
            edge,
            Math.min(rect.left, viewportWidth - width - edge)
        );

        const availableBelow = Math.max(80, viewportHeight - rect.bottom - gap - edge);
        const availableAbove = Math.max(80, rect.top - gap - edge);
        const preferredHeight = Math.min(420, Math.max(180, 112 + filteredOptions.length * 34));

        const openBelow =
            availableBelow >= Math.min(preferredHeight, 220) ||
            availableBelow >= availableAbove;

        const available = openBelow ? availableBelow : availableAbove;
        const maxHeight = Math.max(120, Math.min(520, available));
        const top = openBelow
            ? Math.min(rect.bottom + gap, viewportHeight - maxHeight - edge)
            : Math.max(edge, rect.top - maxHeight - gap);

        setMenuPosition({
            top,
            left,
            width,
            maxHeight,
            optionsMaxHeight: Math.max(64, maxHeight - 112),
        });
    };

    /* ---------------------------------------------------------
       OPEN/CLOSE + OUTSIDE CLICK
       Do not close when clicking anywhere inside the portal.
    --------------------------------------------------------- */
    useEffect(() => {
        if (!isOpen) return undefined;

        const handlePointerDown = (event) => {
            const target = event.target;
            const path = typeof event.composedPath === "function" ? event.composedPath() : [];
            const clickedTrigger = Boolean(triggerRef.current && (triggerRef.current.contains(target) || path.includes(triggerRef.current)));
            const clickedMenu = Boolean(menuRef.current && (menuRef.current.contains(target) || path.includes(menuRef.current)));

            if (!clickedTrigger && !clickedMenu) {
                setIsOpen(false);
                setSearchTerm("");
            }
        };

        const handleKeyDown = (event) => {
            if (event.key === "Escape") {
                setIsOpen(false);
                setSearchTerm("");
            }
        };

        // Capture-phase listener is safe because both portal and trigger
        // are explicitly checked before deciding that a click is outside.
        document.addEventListener("pointerdown", handlePointerDown, true);
        document.addEventListener("keydown", handleKeyDown);

        updateMenuPosition();
        window.addEventListener("resize", updateMenuPosition);
        window.addEventListener("scroll", updateMenuPosition, true);

        return () => {
            document.removeEventListener("pointerdown", handlePointerDown, true);
            document.removeEventListener("keydown", handleKeyDown);
            window.removeEventListener("resize", updateMenuPosition);
            window.removeEventListener("scroll", updateMenuPosition, true);
        };
    }, [isOpen, filteredOptions.length, normalizedSelectedValues.length]);

    /* ---------------------------------------------------------
       TOGGLE OPTION
       Keep menu open after each selection so multiple values can
       be selected consecutively.
    --------------------------------------------------------- */
    const handleToggle = (id) => {
        const normalizedId = String(id);
        const nextValues = normalizedSelectedValues.includes(normalizedId)
            ? normalizedSelectedValues.filter((value) => value !== normalizedId)
            : [...normalizedSelectedValues, normalizedId];

        onChange(nextValues);
    };

    /* ---------------------------------------------------------
       SELECT ALL / CLEAR
    --------------------------------------------------------- */
    const handleSelectAll = () => {
        // Select all currently available options, not only search results.
        onChange(formattedOptions.map((option) => option.id));
    };

    const handleClear = () => {
        onChange([]);
    };

    /* ---------------------------------------------------------
       DISPLAY LABEL
    --------------------------------------------------------- */
    const displayLabel = useMemo(() => {
        if (normalizedSelectedValues.length === 0) return "Select";

        if (normalizedSelectedValues.length === 1) {
            const found = formattedOptions.find(
                (option) => option.id === normalizedSelectedValues[0]
            );
            return found ? found.name : "1 Selected";
        }

        return `${normalizedSelectedValues.length} Selected`;
    }, [normalizedSelectedValues, formattedOptions]);

    const dropdownMenu = isOpen && typeof document !== "undefined"
        ? createPortal(
            <div
                ref={menuRef}
                role="dialog"
                aria-label={`${label} options`}
                onMouseDown={(event) => event.stopPropagation()}
                onClick={(event) => event.stopPropagation()}
                style={{
                    position: "fixed",
                    top: `${menuPosition.top}px`,
                    left: `${menuPosition.left}px`,
                    width: `${menuPosition.width}px`,
                    maxHeight: `${menuPosition.maxHeight}px`,
                    boxSizing: "border-box",
                    display: "flex",
                    flexDirection: "column",
                    background: "#ffffff",
                    border: "1px solid #dbe3ef",
                    borderRadius: "12px",
                    boxShadow: "0 12px 32px rgba(15, 23, 42, 0.20)",
                    zIndex: 2147483000,
                    padding: "8px",
                    overflow: "hidden",
                    pointerEvents: "auto",
                }}
            >
                {/* SEARCH */}
                <div style={{ position: "relative", marginBottom: "8px", flex: "0 0 auto" }}>
                    <span
                        aria-hidden="true"
                        style={{
                            position: "absolute",
                            left: "10px",
                            top: "50%",
                            transform: "translateY(-50%)",
                            color: "#64748b",
                            fontSize: "12px",
                        }}
                    >
                        🔍
                    </span>
                    <input
                        type="text"
                        placeholder="Search..."
                        value={searchTerm}
                        onChange={(event) => setSearchTerm(event.target.value)}
                        onMouseDown={(event) => event.stopPropagation()}
                        style={{
                            width: "100%",
                            height: "34px",
                            paddingLeft: "30px",
                            paddingRight: "8px",
                            borderRadius: "7px",
                            border: "1px solid #dbe3ef",
                            fontSize: "12px",
                            outline: "none",
                            boxSizing: "border-box",
                        }}
                    />
                </div>

                {/* SELECT ALL / CLEAR */}
                <div
                    style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "4px 4px 9px",
                        marginBottom: "4px",
                        borderBottom: "1px solid #edf1f6",
                        fontSize: "12px",
                        fontWeight: 700,
                        flex: "0 0 auto",
                    }}
                >
                    <button
                        type="button"
                        onClick={handleSelectAll}
                        style={{
                            border: 0,
                            background: "transparent",
                            padding: 0,
                            color: "#2b3b75",
                            cursor: "pointer",
                            fontSize: "12px",
                            fontWeight: 700,
                        }}
                    >
                        Select All
                    </button>
                    <button
                        type="button"
                        onClick={handleClear}
                        style={{
                            border: 0,
                            background: "transparent",
                            padding: 0,
                            color: "#64748b",
                            cursor: "pointer",
                            fontSize: "12px",
                            fontWeight: 700,
                        }}
                    >
                        Clear
                    </button>
                </div>

                {/* OPTIONS */}
                <div
                    style={{
                        minHeight: 0,
                        maxHeight: `${menuPosition.optionsMaxHeight}px`,
                        overflowY: "auto",
                        overflowX: "hidden",
                        display: "flex",
                        flexDirection: "column",
                        gap: "3px",
                        overscrollBehavior: "contain",
                        WebkitOverflowScrolling: "touch",
                    }}
                >
                    {filteredOptions.length === 0 ? (
                        <div style={{ fontSize: "12px", color: "#94a3b8", padding: "8px 4px" }}>
                            No options
                        </div>
                    ) : (
                        filteredOptions.map((option) => {
                            const isChecked = normalizedSelectedValues.includes(option.id);

                            return (
                                <label
                                    key={option.id}
                                    style={{
                                        display: "flex",
                                        alignItems: "flex-start",
                                        gap: "8px",
                                        fontSize: "12px",
                                        color: "#2b3b75",
                                        fontWeight: 500,
                                        cursor: "pointer",
                                        padding: "6px 4px",
                                        borderRadius: "6px",
                                        lineHeight: 1.4,
                                        whiteSpace: "normal",
                                        overflowWrap: "anywhere",
                                        flex: "0 0 auto",
                                    }}
                                >
                                    <input
                                        type="checkbox"
                                        checked={isChecked}
                                        onChange={() => handleToggle(option.id)}
                                        onClick={(event) => event.stopPropagation()}
                                        style={{
                                            accentColor: "#5c60f5",
                                            cursor: "pointer",
                                            margin: "2px 0 0",
                                            flex: "0 0 auto",
                                        }}
                                    />
                                    <span style={{ minWidth: 0, whiteSpace: "normal", overflowWrap: "anywhere" }}>
                                        {option.name}
                                    </span>
                                </label>
                            );
                        })
                    )}
                </div>
            </div>,
            document.body
        )
        : null;

    return (
        <div
            ref={containerRef}
            style={{
                position: "relative",
                display: "flex",
                flexDirection: "column",
                gap: "6px",
                minWidth: 0,
            }}
        >
            <label style={{ fontSize: "12px", fontWeight: 700, color: "#2b3b75" }}>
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
                        setSearchTerm("");
                    } else {
                        setSearchTerm("");
                        setIsOpen(true);
                    }
                }}
                style={{
                    height: "38px",
                    minWidth: "130px",
                    width: "100%",
                    padding: "0 12px",
                    borderRadius: "10px",
                    border: isOpen ? "1px solid #8b9cf8" : "1px solid #e0e6ed",
                    background: "#f4f6fc",
                    color: "#2b3b75",
                    fontSize: "13px",
                    fontWeight: 600,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    cursor: "pointer",
                    outline: "none",
                    boxSizing: "border-box",
                }}
            >
                <span
                    style={{
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        marginRight: "8px",
                    }}
                >
                    {displayLabel}
                </span>
                <span style={{ fontSize: "10px", color: "#2b3b75", flex: "0 0 auto" }}>
                    ▼
                </span>
            </button>

            {dropdownMenu}
        </div>
    );
};


/* =========================================================
   GET ROW VALUE
========================================================= */

const getRowValue = (
    row,
    keys = []
) => {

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
   GET ACTUAL VS TARGET VARIANCE
========================================================= */

const getActualVsTargetVariance = (row) => {
    return getRowValue(
        row,
        [
            "variance_ptd",
            "variance_ptd_aed",
            "variance",
        ]
    );
};


/* =========================================================
   GET ACTUAL VS TARGET VARIANCE %
========================================================= */

const getActualVsTargetVariancePercentage = (row) => {
    return getRowValue(
        row,
        [
            "variance_ptd_pct",
            "variance_pct",
        ]
    );
};


/* =========================================================
   FORMAT KPI AMOUNT IN MILLIONS
========================================================= */

const formatMillion = (value) => {
    if (!hasValue(value)) {
        return "—";
    }

    const number = Number(value);

    if (Number.isNaN(number)) {
        return "—";
    }

    return `${(number / 1000000).toFixed(2)}M`;
};


/* =========================================================
   ACTUAL VS TARGET KPI CARDS
   These cards are rendered ONLY in Actual vs Target.
========================================================= */

const ActualVsTargetKpiCards = ({
    currency,
    unit = "AED",
    totalActual,
    actualValuesExist,
    totalTarget,
    targetValuesExist,
}) => {
    return (
        <div className="finsight-kpi-strip finsight-kpi-strip-actual-target">

            <div className="finsight-kpi-card finsight-kpi-card-actual">
                <div className="finsight-kpi-card-label">
                    <span className="finsight-kpi-card-dot finsight-kpi-card-dot-actual" />
                    <span>Total Actual MTD</span>
                </div>

                <div className="finsight-kpi-card-value">
                    {actualValuesExist
                        ? unit === "AED MILLIONS"
                            ? `${currency} ${formatAmountByViewUnit(totalActual, unit)}M`
                            : `${currency} ${formatAmountByViewUnit(totalActual, unit)}`
                        : "—"}
                </div>
            </div>

            <div className="finsight-kpi-card finsight-kpi-card-target">
                <div className="finsight-kpi-card-label">
                    <span className="finsight-kpi-card-dot finsight-kpi-card-dot-target" />
                    <span>Total Target MTD</span>
                </div>

                <div className="finsight-kpi-card-value">
                    {targetValuesExist
                        ? unit === "AED MILLIONS"
                            ? `${currency} ${formatAmountByViewUnit(totalTarget, unit)}M`
                            : `${currency} ${formatAmountByViewUnit(totalTarget, unit)}`
                        : "—"}
                </div>
            </div>

        </div>
    );
};


/* =========================================================
   ACTUAL VS TARGET TABLE
========================================================= */

const ActualVsTargetTable = ({
    rows,
    currency,
    unit = "AED",
}) => {

    const actualValuesExist =
        rows.some((row) =>
            hasValue(
                getRowValue(
                    row,
                    [
                        "actual_ptd",
                        "actual_ptd_aed",
                        "actual",
                    ]
                )
            )
        );


    const totalActual =
        rows.reduce(
            (sum, row) => {

                const value =
                    getRowValue(
                        row,
                        [
                            "actual_ptd",
                            "actual_ptd_aed",
                            "actual",
                        ]
                    );

                if (!hasValue(value)) {
                    return sum;
                }

                const number =
                    Number(value);

                return Number.isNaN(number)
                    ? sum
                    : sum + number;

            },
            0
        );


    const targetValuesExist =
        rows.some(
            (row) => {

                const value =
                    getRowValue(
                        row,
                        [
                            "target_ptd",
                            "target_ptd_aed",
                            "target",
                        ]
                    );

                return hasValue(value);
            }
        );


    const totalTarget =
        rows.reduce(
            (sum, row) => {

                const value =
                    getRowValue(
                        row,
                        [
                            "target_ptd",
                            "target_ptd_aed",
                            "target",
                        ]
                    );

                if (!hasValue(value)) {
                    return sum;
                }

                const number =
                    Number(value);

                return Number.isNaN(number)
                    ? sum
                    : sum + number;

            },
            0
        );


    /* =======================================================
       TOTAL VARIANCE MTD
    ======================================================= */

    const varianceValuesExist =
        rows.some((row) =>
            hasValue(
                getActualVsTargetVariance(row)
            )
        );


    const totalVariance =
        rows.reduce(
            (sum, row) => {

                const value =
                    getActualVsTargetVariance(row);

                if (!hasValue(value)) {
                    return sum;
                }

                const number =
                    Number(value);

                return Number.isNaN(number)
                    ? sum
                    : sum + number;

            },
            0
        );


    /* =======================================================
       TOTAL VARIANCE %
       
       Total variance % is calculated from
       total variance / total target * 100.
    ======================================================= */

    const totalVariancePercentage =
        varianceValuesExist &&
            targetValuesExist &&
            totalTarget !== 0
            ? (totalVariance / totalTarget) * 100
            : null;


    return (
        <div className="finsight-detail-table-wrapper">

            <ActualVsTargetKpiCards
                currency={currency}
                unit={unit}
                totalActual={totalActual}
                actualValuesExist={actualValuesExist}
                totalTarget={totalTarget}
                targetValuesExist={targetValuesExist}
            />

            <table className="finsight-detail-table finsight-actual-vs-target-table">

                <thead>
                    <tr>

                        <th className="text-left">
                            Expense Category
                        </th>

                        <th className="text-right">
                            Actual MTD ({getViewUnitLabel(unit, currency)})
                        </th>

                        <th className="text-right">
                            Target MTD ({getViewUnitLabel(unit, currency)})
                        </th>

                        <th className="text-right">
                            Variance MTD ({getViewUnitLabel(unit, currency)})
                        </th>

                        <th className="text-right">
                            Variance MTD %
                        </th>

                    </tr>
                </thead>


                <tbody>

                    {rows.map(
                        (
                            row,
                            index
                        ) => {

                            const category =
                                getRowValue(
                                    row,
                                    [
                                        "category",
                                        "name",
                                    ]
                                );


                            const actual =
                                getRowValue(
                                    row,
                                    [
                                        "actual_ptd",
                                        "actual_ptd_aed",
                                        "actual",
                                    ]
                                );


                            const target =
                                getRowValue(
                                    row,
                                    [
                                        "target_ptd",
                                        "target_ptd_aed",
                                        "target",
                                    ]
                                );


                            /* =================================================
                               NEW: VARIANCE MTD
                            ================================================= */

                            const variance =
                                getActualVsTargetVariance(
                                    row
                                );


                            /* =================================================
                               NEW: VARIANCE MTD %
                            ================================================= */

                            const variancePct =
                                getActualVsTargetVariancePercentage(
                                    row
                                );


                            return (
                                <tr
                                    key={
                                        `${category || "row"}-${index}`
                                    }
                                >

                                    <td>
                                        {category || "—"}
                                    </td>


                                    <td
                                        className={`text-right ${isNegativeValue(actual)
                                            ? "finsight-negative-value"
                                            : ""
                                            }`}
                                    >
                                        {hasValue(actual)
                                            ? formatAmountByViewUnit(actual, unit)
                                            : "—"}
                                    </td>


                                    <td
                                        className={`text-right ${isNegativeValue(target)
                                            ? "finsight-negative-value"
                                            : ""
                                            }`}
                                    >
                                        {hasValue(target)
                                            ? formatAmountByViewUnit(target, unit)
                                            : "—"}
                                    </td>


                                    {/* =================================================
                     NEW: VARIANCE MTD COLUMN
                  ================================================= */}

                                    <td
                                        className={`text-right ${isNegativeValue(variance)
                                            ? "finsight-negative-value"
                                            : ""
                                            }`}
                                    >
                                        {hasValue(variance)
                                            ? formatAmountByViewUnit(variance, unit)
                                            : "—"}
                                    </td>


                                    {/* =================================================
                     NEW: VARIANCE MTD % COLUMN
                  ================================================= */}

                                    <td
                                        className={`text-right ${isNegativeValue(variancePct)
                                            ? "finsight-negative-value"
                                            : ""
                                            }`}
                                    >
                                        {hasValue(variancePct)
                                            ? formatPercentage(
                                                variancePct
                                            )
                                            : "—"}
                                    </td>

                                </tr>
                            );
                        }
                    )}

                </tbody>


                <tfoot>
                    <tr>

                        <td>
                            Total
                        </td>

                        <td
                            className={`text-right ${isNegativeValue(totalActual)
                                ? "finsight-negative-value"
                                : ""
                                }`}
                        >
                            {formatAmountByViewUnit(totalActual, unit)}
                        </td>

                        <td
                            className={`text-right ${isNegativeValue(totalTarget)
                                ? "finsight-negative-value"
                                : ""
                                }`}
                        >
                            {targetValuesExist
                                ? formatAmountByViewUnit(totalTarget, unit)
                                : "—"}
                        </td>


                        {/* =================================================
               NEW: TOTAL VARIANCE MTD
            ================================================= */}

                        <td
                            className={`text-right ${isNegativeValue(totalVariance)
                                ? "finsight-negative-value"
                                : ""
                                }`}
                        >
                            {varianceValuesExist
                                ? formatAmountByViewUnit(totalVariance, unit)
                                : "—"}
                        </td>


                        {/* =================================================
               NEW: TOTAL VARIANCE MTD %
            ================================================= */}

                        <td
                            className={`text-right ${isNegativeValue(totalVariancePercentage)
                                ? "finsight-negative-value"
                                : ""
                                }`}
                        >
                            {hasValue(
                                totalVariancePercentage
                            )
                                ? formatPercentage(
                                    totalVariancePercentage
                                )
                                : "—"}
                        </td>

                    </tr>
                </tfoot>

            </table>

        </div>
    );
};


/* =========================================================
   GENERIC TABLE
========================================================= */

const GenericTable = ({
    rows,
    currency,
    unit = "AED",
    categoryLabel,
    firstMetricLabel,
    secondMetricLabel,
    firstMetricType,
    secondMetricType,
    firstMetricKeys,
    secondMetricKeys,
    categoryKeys,
    totalLabel,
}) => {

    const totalAmount =
        rows.reduce(
            (sum, row) => {

                const value =
                    getRowValue(
                        row,
                        firstMetricKeys
                    );

                const number =
                    Number(value);

                return Number.isNaN(number)
                    ? sum
                    : sum + number;

            },
            0
        );


    const totalPercentage =
        rows.reduce(
            (sum, row) => {

                const value =
                    getRowValue(
                        row,
                        secondMetricKeys
                    );

                const number =
                    Number(value);

                return Number.isNaN(number)
                    ? sum
                    : sum + number;

            },
            0
        );


    const formatFirstMetric = (row) => {

        const value =
            getRowValue(
                row,
                firstMetricKeys
            );


        if (
            firstMetricType ===
            "amount"
        ) {
            return (
                <span
                    className={
                        isNegativeValue(value)
                            ? "finsight-negative-value"
                            : ""
                    }
                >
                    {formatAmountByViewUnit(value, unit)}
                </span>
            );
        }


        if (
            firstMetricType ===
            "percentage"
        ) {
            return formatPercentage(value);
        }


        if (!hasValue(value)) {
            return "—";
        }


        return value;
    };


    const formatSecondMetric = (row) => {

        const value =
            getRowValue(
                row,
                secondMetricKeys
            );


        if (
            secondMetricType ===
            "amount"
        ) {
            return (
                <span
                    className={
                        isNegativeValue(value)
                            ? "finsight-negative-value"
                            : ""
                    }
                >
                    {formatAmountByViewUnit(value, unit)}
                </span>
            );
        }


        if (
            secondMetricType ===
            "percentage"
        ) {
            return formatPercentage(value);
        }


        if (!hasValue(value)) {
            return "—";
        }


        return value;
    };


    return (
        <div className="finsight-detail-table-wrapper">

            <table className="finsight-detail-table">

                <thead>
                    <tr>

                        <th className="text-left">
                            {categoryLabel}
                        </th>

                        <th className="text-right">

                            {firstMetricLabel}

                            {firstMetricType ===
                                "amount"
                                ? ` (${getViewUnitLabel(unit, currency)})`
                                : ""}

                        </th>

                        <th className="text-right">
                            {secondMetricLabel}
                        </th>

                    </tr>
                </thead>


                <tbody>

                    {rows.map(
                        (
                            row,
                            index
                        ) => {

                            const category =
                                getRowValue(
                                    row,
                                    categoryKeys
                                );


                            return (
                                <tr
                                    key={
                                        `${category || "row"}-${index}`
                                    }
                                >

                                    <td>
                                        {category || "—"}
                                    </td>

                                    <td className="text-right">
                                        {formatFirstMetric(
                                            row
                                        )}
                                    </td>

                                    <td className="text-right">
                                        {formatSecondMetric(
                                            row
                                        )}
                                    </td>

                                </tr>
                            );
                        }
                    )}

                </tbody>


                <tfoot>
                    <tr>

                        <td>
                            {totalLabel}
                        </td>


                        <td className="text-right">

                            {getViewUnitLabel(unit, currency)}{" "}

                            {formatAmountByViewUnit(
                                totalAmount,
                                unit
                            )}

                        </td>


                        <td className="text-right">

                            {formatPercentage(
                                totalPercentage
                            )}

                        </td>

                    </tr>
                </tfoot>

            </table>

        </div>
    );
};


/* =========================================================
   MAIN COMPONENT
========================================================= */

export default function OperatingAnalysisViewAllModal({

    open,

    onClose,

    data = [],

    loading = false,

    activeFilters = {}, onApplyFilters,

    /*
     * Backend export handlers supplied by OperatingAnalysis.
     * These are the canonical API functions for the View All
     * Actual vs Target and OPEX Composition exports.
     */
    onExportExcel,
    onExportPdf,
    exporting: parentExporting = "",

    /*
     * IMPORTANT:
     * filterOptions contains the human-readable
     * names corresponding to active filter IDs.
     *
     * This is display-only and does not modify
     * activeFilters or API filters.
     */
    filterOptions = {},
    showLegalGroupFilter = true,
    showLegalEntityFilter = true,

    reportingCurrency = "AED",


    /* =====================================================
       COMMON CONFIGURATION
    ===================================================== */

    title = "Detailed View",

    subtitle = "",

    categoryLabel = "Category",

    firstMetricLabel = "Amount",

    secondMetricLabel = "Percentage",

    firstMetricType = "amount",

    secondMetricType = "percentage",

    firstMetricKeys = [
        "amount",
        "amount_aed",
    ],

    secondMetricKeys = [
        "percentage",
    ],

    categoryKeys = [
        "category",
        "name",
    ],

    totalLabel = "Total",


    /* =====================================================
       VIEW TYPE
    ===================================================== */

    viewAllType = "",

}) {

    /* =====================================================
       ALL HOOKS MUST BE BEFORE EARLY RETURN
    ===================================================== */

    const [searchTerm, setSearchTerm] =
        useState("");

    // Viewport sizing is local UI state only; it does not reload the page
    // or alter filters, data requests, exports, or permission checks.
    const [isMaximized, setIsMaximized] = useState(false);

    /* =====================================================
       VIEW ALL UNIT TOGGLE
       Only used by Actual vs Target and OPEX Composition.
       Display-only; does not modify API values or filters.
    ===================================================== */

    const [viewAllUnit, setViewAllUnit] =
        useState("AED");


    const [exporting, setExporting] = useState("");

    const [viewAllFilters, setViewAllFilters] = useState({
        year: [], legal_group: [], legal_entity: [],
        parent_division: [], subdivision: [], period: [],
    });
    const [viewAllFilterOptions, setViewAllFilterOptions] = useState(() => normalizeModalFilterOptions(filterOptions));
    const [viewAllOptionsLoading, setViewAllOptionsLoading] = useState(false);

    // Re-evaluates immediately when the View All Year or Period selection changes.
    // The banner is display-only and does not affect Apply, Reset, API calls or exports.
    const showDataEntryInProgress = isOpexDataEntryInProgress(
        viewAllFilters,
        viewAllFilterOptions
    );
    const viewAllRequestSequenceRef = useRef(0);
    const initialViewAllFiltersRef = useRef(null);

    // Keep modal option state independent from the main dashboard's options.
    useEffect(() => {
        setViewAllFilterOptions((previous) => ({
            ...previous,
            years: filterOptions?.years || filterOptions?.fiscal_years || previous.years || [],
            periods: filterOptions?.periods || previous.periods || [],
            legal_groups: filterOptions?.legal_groups || previous.legal_groups || [],
            default_legal_group_id: filterOptions?.default_legal_group_id ?? previous.default_legal_group_id,
            default_legal_group: filterOptions?.default_legal_group ?? previous.default_legal_group,
            default_reporting_currency: filterOptions?.default_reporting_currency || previous.default_reporting_currency || "AED",
        }));
    }, [filterOptions]);

    const fetchViewAllCascadeOptions = async (filters, sequence, changedFilterKey = "") => {
        const requestFilters = {
            legal_group_id: filters.legal_group || [],
            legal_entity_id: filters.legal_entity || [],
            parent_division_id: filters.parent_division || [],
            reporting_currency: activeFilters?.reporting_currency || reportingCurrency || "AED",
            year: filters.year || undefined,
            period_name: filters.period || undefined,
        };
        setViewAllOptionsLoading(true);
        try {
            const response = await requestOpexFilterOptionsOnce(requestFilters);
            if (sequence !== viewAllRequestSequenceRef.current || !open) return;
            const scoped = normalizeModalFilterOptions(response);
            setViewAllFilterOptions((previous) => ({
                ...previous,
                // Keep the list the user is currently selecting from stable.
                // A cascade response for a selected Legal Entity must update
                // Parent Divisions, not replace the Legal Entity options with
                // a narrowed response. The same rule applies to Parent Division.
                legal_groups: changedFilterKey === "legal_group"
                    ? previous.legal_groups
                    : (scoped.legal_groups.length ? scoped.legal_groups : previous.legal_groups),
                legal_entities: changedFilterKey === "legal_entity" || changedFilterKey === "parent_division"
                    ? previous.legal_entities
                    : scoped.legal_entities,
                parent_divisions: changedFilterKey === "parent_division"
                    ? previous.parent_divisions
                    : scoped.parent_divisions,
                subdivisions: scoped.subdivisions,
                years: scoped.years?.length ? scoped.years : previous.years,
                periods: scoped.periods?.length ? scoped.periods : previous.periods,
                default_legal_group_id: scoped.default_legal_group_id ?? previous.default_legal_group_id,
                default_legal_group: scoped.default_legal_group ?? previous.default_legal_group,
            }));
        } catch (error) {
            console.error("Failed to load View All OPEX cascade options:", error);
            if (sequence === viewAllRequestSequenceRef.current) {
                setViewAllFilterOptions((previous) => ({
                    ...previous,
                    legal_entities: [],
                    parent_divisions: [],
                    subdivisions: [],
                }));
            }
        } finally {
            // Always clear the indicator for the latest request. A failed API
            // request must not leave the modal stuck on “Loading dependent filters…”.
            if (sequence === viewAllRequestSequenceRef.current) setViewAllOptionsLoading(false);
        }
    };

    useEffect(() => {
        if (!open) return;
        const baseOptions = normalizeModalFilterOptions(filterOptions);
        const backendDefaultGroupId = getBackendDefaultLegalGroupId({ ...baseOptions, ...filterOptions });
        const activeGroup = activeFilters?.legal_group ?? activeFilters?.legal_group_id;
        const activeGroupValues = Array.isArray(activeGroup) ? activeGroup.map((value) => String(getOptionId(value))) : activeGroup ? [String(getOptionId(activeGroup))] : [];
        const selectedGroup = activeGroupValues.length ? activeGroupValues : (backendDefaultGroupId ? [backendDefaultGroupId] : []);
        const initialFilters = {
            year: activeFilters?.year ? (Array.isArray(activeFilters.year) ? [...activeFilters.year] : [activeFilters.year]) : [],
            legal_group: selectedGroup,
            legal_entity: activeFilters?.legal_entity ? (Array.isArray(activeFilters.legal_entity) ? [...activeFilters.legal_entity] : [activeFilters.legal_entity]) : [],
            parent_division: activeFilters?.parent_division ? (Array.isArray(activeFilters.parent_division) ? [...activeFilters.parent_division] : [activeFilters.parent_division]) : [],
            subdivision: activeFilters?.subdivision ? (Array.isArray(activeFilters.subdivision) ? [...activeFilters.subdivision] : [activeFilters.subdivision]) : [],
            period: activeFilters?.period ? (Array.isArray(activeFilters.period) ? [...activeFilters.period] : [activeFilters.period]) : [],
        };
        initialViewAllFiltersRef.current = {
            ...initialFilters,
            legal_group: backendDefaultGroupId ? [backendDefaultGroupId] : [...selectedGroup],
            legal_entity: [], parent_division: [], subdivision: [],
        };
        setViewAllFilters(initialFilters);
        const sequence = ++viewAllRequestSequenceRef.current;
        // Keep already-loaded options visible while refreshing. The response below
        // replaces these lists with the selected group's scoped options; this avoids
        // blank dropdowns during network latency without changing filter semantics.
        setViewAllFilterOptions((previous) => ({
            ...previous,
            ...baseOptions,
            legal_entities: previous.legal_entities?.length ? previous.legal_entities : (baseOptions.legal_entities || []),
            parent_divisions: previous.parent_divisions?.length ? previous.parent_divisions : (baseOptions.parent_divisions || []),
            subdivisions: previous.subdivisions?.length ? previous.subdivisions : (baseOptions.subdivisions || []),
        }));
        if (selectedGroup.length) {
            void fetchViewAllCascadeOptions({ ...initialFilters, legal_entity: [], parent_division: [], subdivision: [] }, sequence);
        } else {
            setViewAllFilterOptions((previous) => ({ ...previous, ...baseOptions }));
        }
        // Deliberately runs when modal opens or its active filter context changes, not on each render.
    }, [open]);

    const handleViewAllFilterChange = (key, values) => {
        const nextValues = Array.isArray(values) ? values : [];
        const next = { ...viewAllFilters, [key]: nextValues };
        if (key === "legal_group") {
            next.legal_entity = []; next.parent_division = []; next.subdivision = [];
            setViewAllFilters(next);
            setViewAllFilterOptions((previous) => ({ ...previous, legal_entities: [], parent_divisions: [], subdivisions: [] }));
            const sequence = ++viewAllRequestSequenceRef.current;
            if (nextValues.length) void fetchViewAllCascadeOptions(next, sequence, "legal_group");
            return;
        }
        if (key === "legal_entity") {
            next.parent_division = []; next.subdivision = [];
            setViewAllFilters(next);
            setViewAllFilterOptions((previous) => ({ ...previous, parent_divisions: [], subdivisions: [] }));
            const sequence = ++viewAllRequestSequenceRef.current;
            if (nextValues.length) void fetchViewAllCascadeOptions(next, sequence, "legal_entity");
            else if (next.legal_group.length) void fetchViewAllCascadeOptions({ ...next, legal_entity: [] }, sequence, "legal_entity");
            return;
        }
        if (key === "parent_division") {
            next.subdivision = [];
            setViewAllFilters(next);
            setViewAllFilterOptions((previous) => ({ ...previous, subdivisions: [] }));
            const sequence = ++viewAllRequestSequenceRef.current;
            if (nextValues.length) void fetchViewAllCascadeOptions(next, sequence, "parent_division");
            else if (next.legal_group.length) void fetchViewAllCascadeOptions({ ...next, parent_division: [] }, sequence, "parent_division");
            return;
        }
        setViewAllFilters(next);
    };


    /* =====================================================
       NORMALIZE DATA
    ===================================================== */

    const rows =
        Array.isArray(data)
            ? data
            : Array.isArray(data?.items)
                ? data.items
                : Array.isArray(data?.data)
                    ? data.data
                    : Array.isArray(data?.results)
                        ? data.results
                        : [];


    /* =====================================================
       SEARCH FILTER
    ===================================================== */

    const filteredRows =
        useMemo(() => {

            const search =
                searchTerm
                    .trim()
                    .toLowerCase();


            if (!search) {
                return rows;
            }


            return rows.filter((row) => {

                if (!row) {
                    return false;
                }


                return Object.values(row).some(
                    (value) =>
                        String(value ?? "")
                            .toLowerCase()
                            .includes(search)
                );

            });

        }, [rows, searchTerm]);


    /* =====================================================
       CURRENCY
    ===================================================== */

    const currency =
        String(
            activeFilters?.reporting_currency ||
            reportingCurrency ||
            rows?.[0]?.reporting_currency ||
            "AED"
        ).toUpperCase();


    /* =====================================================
       VIEW TYPE
    ===================================================== */

    const isActualVsTarget =
        viewAllType ===
        "actual-vs-target";


    const isExpenseCategory =
        viewAllType ===
        "expense-category";


    /* =====================================================
       GENERIC TOTAL
    ===================================================== */

    const genericTotalAmount =
        filteredRows.reduce(
            (sum, row) => {

                const value =
                    getRowValue(
                        row,
                        firstMetricKeys
                    );

                const number =
                    Number(value);

                return Number.isNaN(number)
                    ? sum
                    : sum + number;

            },
            0
        );

    /* =====================================================
       BACKEND EXPORT API
  
       Integration specification:
         GET /api/opex/{report_name}/export
  
       Actual vs Target       -> category-comparison
       OPEX Composition       -> composition
       Expense Category Drill -> category-breakdown
  
       These mappings are used only by the corresponding View All
       report. Every other View All type keeps its existing export.
    ===================================================== */

    const isOpexComposition =
        viewAllType === "composition" ||
        viewAllType === "opex-composition";


    const showAmountUnitToggle =
        isActualVsTarget || isOpexComposition;

    const isExpenseCategoryDrillDown =
        viewAllType === "expense-category";

    const exportApiReportName =
        isActualVsTarget
            ? "category-comparison"
            : isOpexComposition
                ? "composition"
                : isExpenseCategoryDrillDown
                    ? "category-breakdown"
                    : null;

    const normalizeExportValue = (value, key) => {
        if (value === null || value === undefined || value === "") {
            return value;
        }

        if (Array.isArray(value)) {
            return value
                .map((item) => normalizeExportValue(item, key))
                .filter(
                    (item) =>
                        item !== null &&
                        item !== undefined &&
                        item !== ""
                );
        }

        if (typeof value === "object") {
            if (key === "period_name") {
                return (
                    value.period_name ??
                    value.name ??
                    value.label ??
                    value.display_name ??
                    value.displayName ??
                    value.value ??
                    value.code ??
                    value.id ??
                    ""
                );
            }

            return (
                value.value ??
                value.id ??
                value.code ??
                value.legal_entity_id ??
                value.parent_division_id ??
                value.subdivision_id ??
                value.name ??
                ""
            );
        }

        return value;
    };

    const appendExportParam = (params, key, value) => {
        const normalized = normalizeExportValue(value, key);

        if (
            normalized === null ||
            normalized === undefined ||
            normalized === ""
        ) {
            return;
        }

        if (Array.isArray(normalized)) {
            normalized
                .filter(
                    (item) =>
                        item !== null &&
                        item !== undefined &&
                        item !== ""
                )
                .forEach((item) => {
                    params.append(key, String(item));
                });
            return;
        }

        params.append(key, String(normalized));
    };

    const buildExportApiUrl = (type) => {
        if (!exportApiReportName) {
            return null;
        }

        // The API specification uses "excel" (not "xlsx") and "pdf".
        const format = type === "excel" ? "excel" : "pdf";
        const params = new URLSearchParams();

        // Export the currently applied filters.
        appendExportParam(params, "year", activeFilters?.year);
        appendExportParam(params, "legal_entity", activeFilters?.legal_entity);
        appendExportParam(params, "parent_division", activeFilters?.parent_division);
        appendExportParam(params, "subdivision", activeFilters?.subdivision);

        appendExportParam(
            params,
            "period_name",
            activeFilters?.period_name ?? activeFilters?.period
        );

        appendExportParam(
            params,
            "reporting_currency",
            activeFilters?.reporting_currency ?? currency
        );

        appendExportParam(params, "format", format);

        return `/api/opex/${exportApiReportName}/export?${params.toString()}`;
    };

    const getExportFilename = (contentDisposition) => {
        if (!contentDisposition) {
            return null;
        }

        const utf8Match = contentDisposition.match(
            /filename\*=(?:UTF-8'')?([^;]+)/i
        );

        if (utf8Match?.[1]) {
            return decodeURIComponent(
                utf8Match[1].trim().replace(/^"|"$/g, "")
            );
        }

        const filenameMatch = contentDisposition.match(
            /filename=([^;]+)/i
        );

        return filenameMatch?.[1]
            ? filenameMatch[1].trim().replace(/^"|"$/g, "")
            : null;
    };

    const downloadExportBlob = (blob, filename) => {
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = objectUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    };

    const exportViaApi = async (type) => {
        const url = buildExportApiUrl(type);

        if (!url) {
            return false;
        }

        const format = type === "excel" ? "excel" : "pdf";


        const token =
            localStorage.getItem("finsight_token") ||
            localStorage.getItem("token");

        const response = await fetch(url, {
            method: "GET",
            credentials: "include",
            headers: {
                ...(token
                    ? { Authorization: `Bearer ${token}` }
                    : {}),
                Accept:
                    format === "pdf"
                        ? "application/pdf, application/json"
                        : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/vnd.ms-excel, application/json, application/octet-stream",
            },
        });


        if (!response.ok) {
            let message = `Export failed (${response.status})`;

            try {
                const errorText = await response.text();
                if (errorText) {
                    message = errorText;
                }
            } catch {
                // Keep HTTP status message.
            }

            throw new Error(message);
        }

        const contentType =
            response.headers.get("content-type") || "";

        // Support either a direct file response or a JSON download descriptor.
        if (contentType.includes("application/json")) {
            const payload = await response.json();
            const downloadUrl =
                payload?.download_url ??
                payload?.downloadUrl ??
                payload?.url ??
                payload?.file_url ??
                payload?.fileUrl;

            if (!downloadUrl) {
                throw new Error(
                    payload?.message ||
                    "The export API did not return a downloadable file."
                );
            }

            const fileResponse = await fetch(downloadUrl, {
                credentials: "include",
            });

            if (!fileResponse.ok) {
                throw new Error(
                    `Unable to download exported file (${fileResponse.status}).`
                );
            }

            const fileBlob = await fileResponse.blob();
            const fallbackExtension =
                format === "pdf" ? "pdf" : "xlsx";
            const fallbackName =
                `${title.replace(/[^a-z0-9]/gi, "_").toLowerCase()}_details.${fallbackExtension}`;

            downloadExportBlob(
                fileBlob,
                payload?.filename || payload?.file_name || fallbackName
            );

            return true;
        }

        const blob = await response.blob();
        const filename =
            getExportFilename(
                response.headers.get("content-disposition") || ""
            ) ||
            `${title.replace(/[^a-z0-9]/gi, "_").toLowerCase()}_details.${format === "pdf" ? "pdf" : "xlsx"}`;

        downloadExportBlob(blob, filename);
        return true;
    };

    const handleExport = async (type) => {
        try {
            /*
             * Use the existing backend export functions passed from
             * OperatingAnalysis first. Those functions already own the
             * exact endpoint/filter contract from opexApi.js.
             *
             * This is intentionally limited to Actual vs Target and
             * OPEX Composition so no other View All export changes.
             */
            if (isActualVsTarget || isOpexComposition) {
                setExporting(type);

                if (type === "excel" && typeof onExportExcel === "function") {
                    await onExportExcel();
                    return;
                }

                if (type === "pdf" && typeof onExportPdf === "function") {
                    await onExportPdf();
                    return;
                }
            }

            /*
             * Expense Category Drill Down uses the category-breakdown
             * export endpoint when this modal is used for that report.
             */
            if (exportApiReportName) {
                setExporting(type);
                await exportViaApi(type);
                return;
            }

            // Existing export behavior for all other View All types.
            setExporting(type);

            if (type === "excel") {
                await exportToExcel();
            } else if (type === "pdf") {
                await exportToPDF();
            }
        } catch (error) {
            console.error("OPEX export failed:", error);
            window.alert(
                error?.message ||
                "Unable to export the report. Please try again."
            );
        } finally {
            setExporting("");
        }
    };



    /* =====================================================
       ACTUAL VS TARGET TOTAL
    ===================================================== */

    const actualVsTargetTotal =
        filteredRows.reduce(
            (sum, row) => {

                const value =
                    getRowValue(
                        row,
                        [
                            "actual_ptd",
                            "actual_ptd_aed",
                            "actual",
                        ]
                    );


                if (!hasValue(value)) {
                    return sum;
                }


                const number =
                    Number(value);


                return Number.isNaN(number)
                    ? sum
                    : sum + number;

            },
            0
        );


    const summaryTotal =
        isActualVsTarget
            ? actualVsTargetTotal
            : genericTotalAmount;


    /* =====================================================
       GENERIC TOTAL PERCENTAGE
    ===================================================== */

    const totalPercentage =
        filteredRows.reduce(
            (sum, row) => {

                const value =
                    getRowValue(
                        row,
                        secondMetricKeys
                    );

                const number =
                    Number(value);

                return Number.isNaN(number)
                    ? sum
                    : sum + number;

            },
            0
        );


    /* =====================================================
       FILTER DISPLAY VALUES
  
       IMPORTANT:
       These values are ONLY for displaying the selected
       filter names in the chips.
  
       They do NOT modify API/data filtering.
    ===================================================== */

    const selectedYear =
        getFilterDisplayValue(
            activeFilters,
            filterOptions,
            "year"
        );


    const selectedPeriod =
        getFilterDisplayValue(
            activeFilters,
            filterOptions,
            "period"
        );


    const selectedCurrency =
        currency;


    const selectedLegalGroup =
        getFilterDisplayValue(
            activeFilters,
            filterOptions,
            "legal_group"
        );


    const selectedLegalEntity =
        getFilterDisplayValue(
            activeFilters,
            filterOptions,
            "legal_entity"
        );


    const selectedParentDivision =
        getFilterDisplayValue(
            activeFilters,
            filterOptions,
            "parent_division"
        );


    const selectedSubdivision =
        getFilterDisplayValue(
            activeFilters,
            filterOptions,
            "subdivision"
        );

    const handleApplyViewAllFilters = () => {
        if (typeof onApplyFilters !== "function") {
            return;
        }

        onApplyFilters(viewAllFilters);
    };

    const handleViewAllReset = async () => {
        const defaults = initialViewAllFiltersRef.current || {};
        const resetFilters = {
            year: [...(defaults.year || [])],
            legal_group: [...(defaults.legal_group || [])],
            legal_entity: [], parent_division: [], subdivision: [],
            period: [...(defaults.period || [])],
        };
        setViewAllFilters(resetFilters);
        setViewAllFilterOptions((previous) => ({ ...previous, legal_entities: [], parent_divisions: [], subdivisions: [] }));
        const sequence = ++viewAllRequestSequenceRef.current;
        if (resetFilters.legal_group.length) {
            await fetchViewAllCascadeOptions(resetFilters, sequence);
        }
        if (typeof onApplyFilters === "function") await onApplyFilters(resetFilters);
    };


    /* =====================================================
       EXCEL EXPORT
    ===================================================== */

    const exportToExcel = () => {

        if (!filteredRows.length) {
            return;
        }


        let headers = [];
        let tableRows = [];


        if (isActualVsTarget) {

            headers = [
                "Expense Category",
                `Actual MTD (${currency})`,
                `Target MTD (${currency})`,
                `Variance MTD (${currency})`,
                "Variance MTD %",
            ];


            /* ===================================================
               ACTUAL VS TARGET TOTAL VARIANCE
            =================================================== */

            const excelVarianceValuesExist =
                filteredRows.some((row) =>
                    hasValue(
                        getActualVsTargetVariance(row)
                    )
                );


            const excelTotalVariance =
                filteredRows.reduce(
                    (sum, row) => {

                        const value =
                            getActualVsTargetVariance(
                                row
                            );

                        if (!hasValue(value)) {
                            return sum;
                        }

                        const number =
                            Number(value);

                        return Number.isNaN(number)
                            ? sum
                            : sum + number;

                    },
                    0
                );


            const excelTargetValuesExist =
                filteredRows.some((row) =>
                    hasValue(
                        getRowValue(
                            row,
                            [
                                "target_ptd",
                                "target_ptd_aed",
                                "target",
                            ]
                        )
                    )
                );


            const excelTotalTarget =
                filteredRows.reduce(
                    (sum, row) => {

                        const value =
                            getRowValue(
                                row,
                                [
                                    "target_ptd_aed",
                                    "target_ptd",
                                    "target",
                                ]
                            );

                        if (!hasValue(value)) {
                            return sum;
                        }

                        const number =
                            Number(value);

                        return Number.isNaN(number)
                            ? sum
                            : sum + number;

                    },
                    0
                );


            const excelTotalVariancePercentage =
                excelVarianceValuesExist &&
                    excelTargetValuesExist &&
                    excelTotalTarget !== 0
                    ? (
                        excelTotalVariance /
                        excelTotalTarget
                    ) * 100
                    : null;


            tableRows =
                filteredRows.map((row) => {

                    const category =
                        getRowValue(
                            row,
                            [
                                "category",
                                "name",
                            ]
                        );


                    const actual =
                        getRowValue(
                            row,
                            [
                                "actual_ptd_aed",
                                "actual_ptd",
                                "actual",
                            ]
                        );


                    const target =
                        getRowValue(
                            row,
                            [
                                "target_ptd",
                                "target_ptd_aed",
                                "target",
                            ]
                        );


                    const variance =
                        getActualVsTargetVariance(
                            row
                        );


                    const variancePct =
                        getActualVsTargetVariancePercentage(
                            row
                        );


                    return [
                        category || "—",

                        hasValue(actual)
                            ? `${currency} ${formatAmount(actual)}`
                            : "—",

                        hasValue(target)
                            ? `${currency} ${formatAmount(target)}`
                            : "—",

                        hasValue(variance)
                            ? `${currency} ${formatAmount(variance)}`
                            : "—",

                        hasValue(variancePct)
                            ? formatPercentage(
                                variancePct
                            )
                            : "—",
                    ];
                });


            tableRows.push([
                "Total",

                `${currency} ${formatAmount(
                    actualVsTargetTotal
                )}`,

                excelTargetValuesExist
                    ? `${currency} ${formatAmount(
                        excelTotalTarget
                    )}`
                    : "—",

                excelVarianceValuesExist
                    ? `${currency} ${formatAmount(
                        excelTotalVariance
                    )}`
                    : "—",

                hasValue(
                    excelTotalVariancePercentage
                )
                    ? formatPercentage(
                        excelTotalVariancePercentage
                    )
                    : "—",
            ]);

        } else {

            headers = [
                categoryLabel,

                `${firstMetricLabel}${firstMetricType === "amount"
                    ? ` (${currency})`
                    : ""
                }`,

                secondMetricLabel,
            ];


            tableRows =
                filteredRows.map((row) => {

                    const category =
                        getRowValue(
                            row,
                            categoryKeys
                        );


                    const firstValue =
                        getRowValue(
                            row,
                            firstMetricKeys
                        );


                    const secondValue =
                        getRowValue(
                            row,
                            secondMetricKeys
                        );


                    let formattedFirst = "—";
                    let formattedSecond = "—";


                    if (
                        firstMetricType ===
                        "amount"
                    ) {

                        formattedFirst =
                            formatAmount(
                                firstValue
                            );

                    } else if (
                        firstMetricType ===
                        "percentage"
                    ) {

                        formattedFirst =
                            formatPercentage(
                                firstValue
                            );

                    } else if (
                        hasValue(firstValue)
                    ) {

                        formattedFirst =
                            firstValue;
                    }


                    if (
                        secondMetricType ===
                        "amount"
                    ) {

                        formattedSecond =
                            formatAmount(
                                secondValue
                            );

                    } else if (
                        secondMetricType ===
                        "percentage"
                    ) {

                        formattedSecond =
                            formatPercentage(
                                secondValue
                            );

                    } else if (
                        hasValue(secondValue)
                    ) {

                        formattedSecond =
                            secondValue;
                    }


                    return [
                        category || "—",

                        firstMetricType ===
                            "amount"
                            ? `${currency} ${formattedFirst}`
                            : formattedFirst,

                        formattedSecond,
                    ];
                });


            tableRows.push([
                totalLabel,

                `${currency} ${formatAmount(
                    genericTotalAmount
                )}`,

                formatPercentage(
                    totalPercentage
                ),
            ]);
        }


        const escapeExcelValue = (value) => {

            const stringValue =
                String(value ?? "");


            return `"${stringValue.replace(
                /"/g,
                '""'
            )}"`;
        };


        const excelContent = [

            headers
                .map(escapeExcelValue)
                .join("\t"),

            ...tableRows.map(
                (row) =>
                    row
                        .map(escapeExcelValue)
                        .join("\t")
            ),

        ].join("\n");


        const blob =
            new Blob(
                [
                    "\uFEFF" +
                    excelContent,
                ],
                {
                    type:
                        "application/vnd.ms-excel;charset=utf-8;",
                }
            );


        const url =
            URL.createObjectURL(blob);


        const link =
            document.createElement("a");


        link.href = url;


        link.download =
            `${title
                .replace(/[^a-z0-9]/gi, "_")
                .toLowerCase()}_details.xls`;


        document.body.appendChild(link);

        link.click();

        document.body.removeChild(link);

        URL.revokeObjectURL(url);
    };


    /* =====================================================
       PDF EXPORT
    ===================================================== */

    /* =====================================================
      PDF EXPORT - DIRECT DOWNLOAD
   ===================================================== */

    const exportToPDF = async () => {
        if (!filteredRows.length) {
            return;
        }

        try {
            const doc = new jsPDF({
                orientation: "landscape",
                unit: "mm",
                format: "a4",
            });

            /* =====================================================
               FINSIGHT LOGO
               PDF ONLY - DOES NOT AFFECT UI/API
            ===================================================== */

            try {
                const logoResponse = await fetch(FINSIGHT_LOGO_PATH);

                if (logoResponse.ok) {
                    const logoBlob = await logoResponse.blob();

                    const logoDataUrl = await new Promise((resolve, reject) => {
                        const reader = new FileReader();

                        reader.onloadend = () => resolve(reader.result);
                        reader.onerror = reject;

                        reader.readAsDataURL(logoBlob);
                    });

                    doc.addImage(
                        logoDataUrl,
                        "PNG",
                        14,
                        7,
                        42,
                        12
                    );
                }
            } catch (logoError) {
                console.warn(
                    "FinSight logo could not be loaded for PDF:",
                    logoError
                );
            }

            /* =====================================================
               TITLE
            ===================================================== */

            doc.setFont("helvetica", "bold");
            doc.setFontSize(16);
            doc.setTextColor(16, 42, 67);

            doc.text(
                String(title || "Detailed View"),
                14,
                25
            );

            let currentY = 32;

            /* =====================================================
               SUBTITLE
            ===================================================== */

            if (subtitle) {
                doc.setFont("helvetica", "normal");
                doc.setFontSize(9);
                doc.setTextColor(100, 116, 139);

                doc.text(
                    String(subtitle),
                    14,
                    currentY
                );

                currentY += 6;
            }

            /* =====================================================
               FILTERS
               Uses DISPLAY VALUES
            ===================================================== */

            const filterEntries = [
                ["Year", selectedYear],
                ["Period", selectedPeriod],
                ["Currency", selectedCurrency],
                ["Legal Group", selectedLegalGroup],
                ["Legal Entity", selectedLegalEntity],
                ["Parent Division", selectedParentDivision],
                ["Subdivision", selectedSubdivision],
            ].filter(
                ([, value]) =>
                    value !== null &&
                    value !== undefined &&
                    value !== ""
            );

            if (filterEntries.length > 0) {
                doc.setFont("helvetica", "normal");
                doc.setFontSize(8);
                doc.setTextColor(71, 85, 105);

                const filterText = filterEntries
                    .map(
                        ([label, value]) =>
                            `${label}: ${value}`
                    )
                    .join("   |   ");

                const filterLines = doc.splitTextToSize(
                    filterText,
                    268
                );

                doc.text(
                    filterLines,
                    14,
                    currentY
                );

                currentY +=
                    filterLines.length * 4 + 4;
            }

            /* =====================================================
               TABLE HEADERS + ROWS
            ===================================================== */

            let headers = [];
            let tableRows = [];

            /* =====================================================
               ACTUAL VS TARGET
            ===================================================== */

            if (isActualVsTarget) {
                headers = [
                    "Expense Category",
                    `Actual MTD (${currency})`,
                    `Target MTD (${currency})`,
                    `Variance MTD (${currency})`,
                    "Variance MTD %",
                ];


                /* ===================================================
                   PDF TOTAL VARIANCE
                =================================================== */

                const pdfVarianceValuesExist =
                    filteredRows.some((row) =>
                        hasValue(
                            getActualVsTargetVariance(row)
                        )
                    );


                const pdfTotalVariance =
                    filteredRows.reduce(
                        (sum, row) => {

                            const value =
                                getActualVsTargetVariance(
                                    row
                                );

                            if (!hasValue(value)) {
                                return sum;
                            }

                            const number =
                                Number(value);

                            return Number.isNaN(number)
                                ? sum
                                : sum + number;

                        },
                        0
                    );


                const pdfTargetValuesExist =
                    filteredRows.some((row) =>
                        hasValue(
                            getRowValue(
                                row,
                                [
                                    "target_ptd_aed",
                                    "target_ptd",
                                    "target",
                                ]
                            )
                        )
                    );


                const pdfTotalTarget =
                    filteredRows.reduce(
                        (sum, row) => {

                            const value =
                                getRowValue(
                                    row,
                                    [
                                        "target_ptd",
                                        "target_ptd_aed",
                                        "target",
                                    ]
                                );

                            if (!hasValue(value)) {
                                return sum;
                            }

                            const number =
                                Number(value);

                            return Number.isNaN(number)
                                ? sum
                                : sum + number;

                        },
                        0
                    );


                const pdfTotalVariancePercentage =
                    pdfVarianceValuesExist &&
                        pdfTargetValuesExist &&
                        pdfTotalTarget !== 0
                        ? (
                            pdfTotalVariance /
                            pdfTotalTarget
                        ) * 100
                        : null;


                tableRows = filteredRows.map((row) => {
                    const category = getRowValue(
                        row,
                        [
                            "category",
                            "name",
                        ]
                    );

                    const actual = getRowValue(
                        row,
                        [
                            "actual_ptd",
                            "actual_ptd_aed",
                            "actual",
                        ]
                    );

                    const target = getRowValue(
                        row,
                        [
                            "target_ptd",
                            "target_ptd_aed",
                            "target",
                        ]
                    );


                    const variance =
                        getActualVsTargetVariance(
                            row
                        );


                    const variancePct =
                        getActualVsTargetVariancePercentage(
                            row
                        );


                    return [
                        category || "—",

                        hasValue(actual)
                            ? `${currency} ${formatAmount(actual)}`
                            : "—",

                        hasValue(target)
                            ? `${currency} ${formatAmount(target)}`
                            : "—",

                        hasValue(variance)
                            ? `${currency} ${formatAmount(variance)}`
                            : "—",

                        hasValue(variancePct)
                            ? formatPercentage(
                                variancePct
                            )
                            : "—",
                    ];
                });

                /* TOTAL ROW */

                tableRows.push([
                    "Total",

                    `${currency} ${formatAmount(
                        actualVsTargetTotal
                    )}`,

                    pdfTargetValuesExist
                        ? `${currency} ${formatAmount(
                            pdfTotalTarget
                        )}`
                        : "—",

                    pdfVarianceValuesExist
                        ? `${currency} ${formatAmount(
                            pdfTotalVariance
                        )}`
                        : "—",

                    hasValue(
                        pdfTotalVariancePercentage
                    )
                        ? formatPercentage(
                            pdfTotalVariancePercentage
                        )
                        : "—",
                ]);
            }

            /* =====================================================
               OTHER VIEW ALL TYPES
            ===================================================== */

            else {
                headers = [
                    categoryLabel,

                    `${firstMetricLabel}${firstMetricType === "amount"
                        ? ` (${currency})`
                        : ""
                    }`,

                    secondMetricLabel,
                ];

                tableRows = filteredRows.map((row) => {
                    const category = getRowValue(
                        row,
                        categoryKeys
                    );

                    const firstValue = getRowValue(
                        row,
                        firstMetricKeys
                    );

                    const secondValue = getRowValue(
                        row,
                        secondMetricKeys
                    );

                    let formattedFirst = "—";
                    let formattedSecond = "—";

                    /* FIRST METRIC */

                    if (
                        firstMetricType === "amount"
                    ) {
                        formattedFirst = hasValue(firstValue)
                            ? `${currency} ${formatAmount(
                                firstValue
                            )}`
                            : "—";
                    }

                    else if (
                        firstMetricType === "percentage"
                    ) {
                        formattedFirst = hasValue(firstValue)
                            ? formatPercentage(firstValue)
                            : "—";
                    }

                    else if (
                        hasValue(firstValue)
                    ) {
                        formattedFirst = String(
                            firstValue
                        );
                    }

                    /* SECOND METRIC */

                    if (
                        secondMetricType === "amount"
                    ) {
                        formattedSecond = hasValue(
                            secondValue
                        )
                            ? `${currency} ${formatAmount(
                                secondValue
                            )}`
                            : "—";
                    }

                    else if (
                        secondMetricType === "percentage"
                    ) {
                        formattedSecond = hasValue(
                            secondValue
                        )
                            ? formatPercentage(
                                secondValue
                            )
                            : "—";
                    }

                    else if (
                        hasValue(secondValue)
                    ) {
                        formattedSecond = String(
                            secondValue
                        );
                    }

                    return [
                        category || "—",
                        formattedFirst,
                        formattedSecond,
                    ];
                });

                /* TOTAL ROW */

                tableRows.push([
                    totalLabel,

                    `${currency} ${formatAmount(
                        genericTotalAmount
                    )}`,

                    formatPercentage(
                        totalPercentage
                    ),
                ]);
            }

            /* =====================================================
               CREATE PDF TABLE
            ===================================================== */

            autoTable(doc, {
                startY: currentY + 4,

                head: [headers],

                body: tableRows,

                theme: "grid",

                styles: {
                    font: "helvetica",
                    fontSize: 8,
                    cellPadding: 3,
                    textColor: [51, 65, 85],
                    lineColor: [226, 232, 240],
                    lineWidth: 0.2,
                },

                headStyles: {
                    fillColor: [241, 245, 249],
                    textColor: [18, 58, 105],
                    fontStyle: "bold",
                    fontSize: 8,
                    halign: "left",
                },

                bodyStyles: {
                    fontSize: 8,
                },

                alternateRowStyles: {
                    fillColor: [248, 250, 252],
                },

                columnStyles: {
                    0: {
                        halign: "left",
                    },

                    1: {
                        halign: "right",
                    },

                    2: {
                        halign: "right",
                    },

                    /* =================================================
                       NEW: VARIANCE COLUMNS
                    ================================================= */

                    3: {
                        halign: "right",
                    },

                    4: {
                        halign: "right",
                    },
                },

                didParseCell: (data) => {
                    const totalRowIndex =
                        tableRows.length - 1;

                    if (
                        data.section === "body" &&
                        data.row.index === totalRowIndex
                    ) {
                        data.cell.styles.fontStyle =
                            "bold";

                        data.cell.styles.fillColor = [
                            226,
                            232,
                            240,
                        ];

                        data.cell.styles.textColor = [
                            15,
                            23,
                            42,
                        ];
                    }
                },
            });

            /* =====================================================
               RECORD COUNT
            ===================================================== */

            const finalY =
                doc.lastAutoTable?.finalY ||
                currentY + 20;

            doc.setFont("helvetica", "normal");
            doc.setFontSize(8);
            doc.setTextColor(100, 116, 139);

            doc.text(
                `${filteredRows.length} ${filteredRows.length === 1
                    ? "record"
                    : "records"
                }`,
                14,
                finalY + 8
            );

            /* =====================================================
               FILE NAME
            ===================================================== */

            const safeTitle = String(
                title || "detailed-view"
            )
                .replace(/[^a-z0-9]+/gi, "_")
                .replace(/^_+|_+$/g, "")
                .toLowerCase();

            /* =====================================================
               DIRECT PDF DOWNLOAD
            ===================================================== */

            doc.save(
                `${safeTitle}.pdf`
            );

        } catch (error) {
            console.error("PDF export failed:", error);
            alert(`PDF export failed: ${error?.message || error}`);
        }

    };


    /* =====================================================
       EARLY RETURN
    ===================================================== */

    if (!open) {
        return null;
    }


    /* =====================================================
       MODAL
    ===================================================== */

    return (
        <>
            <style>{`
        .finsight-modal-backdrop {
          position: fixed;
          inset: 0;
          z-index: 1000;
          background: rgba(15, 23, 42, 0.45);
          backdrop-filter: blur(4px);
          display: flex;
          align-items: flex-start;
          justify-content: center;
          padding: 20px 16px 28px;
          overflow-y: auto;
          box-sizing: border-box;
        }

        .finsight-modal-container {
          width: 100%;
          max-width: 1300px;
          max-height: calc(100vh - 40px);
          background: #ffffff;
          border-radius: 12px;
          display: flex;
          flex-direction: column;
          box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04);
          overflow: hidden;
          border: 1px solid #e2e8f0;
          margin-top: 0;
          flex-shrink: 0;
        }

                .finsight-detail-backdrop {
                    position: fixed;
                    inset: 0;
                    z-index: 1000;
                    background:
                        rgba(15, 23, 42, 0.42);
                    backdrop-filter:
                        blur(5px);
                    -webkit-backdrop-filter:
                        blur(5px);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    padding: 28px;
                    box-sizing: border-box;
                }


          .finsight-detail-modal {
                 width: 100%;
                 max-width: 1520px;
                 height:
                     min(92vh, 850px);
                 min-height: 520px;
                 background: #ffffff;
                 border-radius: 14px;
                 overflow: hidden;
                 display: flex;
                 flex-direction: column;
                 box-sizing: border-box;
                 border:
                     1px solid #e1e7ee;
                 box-shadow:
                     0 24px 60px
                     rgba(15, 23, 42, 0.24);
             }

                .finsight-detail-backdrop-maximized {
                    padding: 0 !important;
                    align-items: stretch !important;
                    justify-content: stretch !important;
                }

                .finsight-detail-modal-maximized {
                    width: 100vw !important;
                    max-width: none !important;
                    height: 100dvh !important;
                    min-height: 0 !important;
                    border-radius: 0 !important;
                    border: 0 !important;
                }

                .finsight-detail-header-actions {
                    display: flex;
                    align-items: center;
                    justify-content: flex-end;
                    gap: 8px;
                    flex: 0 0 auto;
                    margin-left: auto;
                }

                .finsight-detail-window-toggle {
                    width: 34px;
                    height: 34px;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    border: 1px solid #e2e8f0;
                    border-radius: 8px;
                    background: #ffffff;
                    color: #334155;
                    cursor: pointer;
                    flex: 0 0 auto;
                    transition: background 0.15s ease, border-color 0.15s ease;
                }

                .finsight-detail-window-toggle:hover {
                    background: #f1f5f9;
                    border-color: #cbd5e1;
                }

                .finsight-detail-header-actions .finsight-detail-close {
                    position: static;
                    flex: 0 0 auto;
                }

                .finsight-detail-header {
                    min-height: 68px;
                    padding:
                        14px 20px 13px;
                    box-sizing: border-box;
                    display: flex;
                    align-items: flex-start;
                    justify-content: space-between;
                    gap: 20px;
                    border-bottom:
                        1px solid #e7edf3;
                    flex-shrink: 0;
                }


                .finsight-detail-title {
                    color: #102a43;
                    font-size: 15px;
                    line-height: 20px;
                    font-weight: 700;
                    letter-spacing:
                        -0.05px;
                }


                .finsight-detail-subtitle {
                    margin-top: 2px;
                    color: #55708d;
                    font-size: 11px;
                    line-height: 16px;
                }


                .finsight-detail-close {
                    width: 30px;
                    height: 30px;
                    padding: 0;
                    border: 0;
                    background:
                        transparent;
                    color: #718096;
                    border-radius: 6px;
                    cursor: pointer;
                    font-size: 22px;
                    line-height: 30px;
                    font-weight: 300;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                    transition:
                        background 0.15s ease,
                        color 0.15s ease;
                }


                .finsight-detail-close:hover {
                    background:
                        #f1f5f9;
                    color:
                        #334155;
                }


             /* =========================================================
   TOOLBAR
========================================================= */

.finsight-detail-toolbar {
    padding: 12px 20px;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 10px;
    background: #f8fafc;
    border-bottom: 1px solid #e5ebf2;
    flex-shrink: 0;
}

/* =========================================================
   FILTER ROW
========================================================= */

.finsight-detail-toolbar-left {
    width: 100%;
    min-width: 0;
}

.finsight-view-filters {
    width: 100%;
    display: flex;
    align-items: flex-end;
    flex-wrap: wrap;
    gap: 10px;
}

/* Individual filter */

.finsight-view-filter {
    position: relative;
    width: 165px;
    min-width: 150px;
}

.finsight-view-filter-label {
    display: block;
    margin-bottom: 5px;
    color: #64748b;
    font-size: 10px;
    line-height: 14px;
    font-weight: 600;
}

/* Dropdown button */

.finsight-view-filter-button {
    width: 100%;
    height: 34px;
    padding: 0 10px;

    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;

    border: 1px solid #d5dee8;
    border-radius: 6px;

    background: #ffffff;
    color: #334155;

    font-size: 11px;
    line-height: 16px;

    cursor: pointer;
    box-sizing: border-box;
}

.finsight-view-filter-button:hover {
    border-color: #b8c7d6;
}

.finsight-view-filter-button:focus {
    outline: none;
    border-color: #9db7d2;
    box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.08);
}

/* Dropdown */

.finsight-view-filter-menu {
    position: absolute;
    top: calc(100% + 5px);
    left: 0;

    z-index: 1100;

    width: 240px;

    background: #ffffff;

    border: 1px solid #d5dee8;
    border-radius: 7px;

    box-shadow:
        0 10px 30px rgba(15, 23, 42, 0.15);

    overflow: hidden;
}

.finsight-view-filter-search {
    width: 100%;
    height: 34px;

    padding: 0 10px;

    border: 0;
    border-bottom: 1px solid #e5ebf2;

    outline: none;

    color: #334155;
    background: #ffffff;

    font-size: 11px;

    box-sizing: border-box;
}

.finsight-view-filter-options {
    max-height: 220px;
    overflow-y: auto;
}

.finsight-view-filter-option {
    min-height: 32px;

    padding: 6px 10px;

    display: flex;
    align-items: center;
    gap: 7px;

    cursor: pointer;

    color: #334155;
    font-size: 11px;

    box-sizing: border-box;
}

.finsight-view-filter-option:hover {
    background: #f8fafc;
}

.finsight-view-filter-option input {
    margin: 0;
    flex-shrink: 0;
}

.finsight-view-filter-empty {
    padding: 12px;

    color: #94a3b8;
    font-size: 11px;
    text-align: center;
}

/* =========================================================
   FILTER ACTIONS
========================================================= */

.finsight-view-filter-actions {
    display: flex;
    align-items: flex-end;
    gap: 7px;

    height: 53px;
    flex-shrink: 0;
}

.finsight-view-filter-reset,
.finsight-view-filter-apply {
    height: 34px;

    padding: 0 14px;

    border-radius: 6px;

    font-size: 11px;
    font-weight: 600;

    cursor: pointer;
    box-sizing: border-box;
}

.finsight-view-filter-reset {
    border: 1px solid #d5dee8;
    background: #ffffff;
    color: #475569;
}

.finsight-view-filter-reset:hover {
    background: #f1f5f9;
}

.finsight-view-filter-apply {
    background: #2563EB;
    color: #FFFFFF;
    border: 1px solid #2563EB;
}

.finsight-view-filter-apply:hover {
    background: #1D4ED8;
}

/* =========================================================
   ACTION ROW
========================================================= */

.finsight-detail-toolbar-right {
    width: 100%;

    display: flex;
    align-items: center;
    justify-content: flex-end;

    gap: 7px;

    min-width: 0;
}

/* Search */

.finsight-detail-search {
    position: relative;

    width: 260px;
    height: 34px;

    flex-shrink: 0;
}

.finsight-detail-search-icon {
    position: absolute;

    left: 10px;
    top: 50%;

    transform: translateY(-50%);

    color: #94a3b8;

    font-size: 13px;
    line-height: 1;

    pointer-events: none;
}

.finsight-detail-search-input {
    width: 100%;
    height: 34px;

    padding: 0 10px 0 30px;

    border: 1px solid #d5dee8;
    border-radius: 6px;

    outline: none;

    background: #ffffff;
    color: #334155;

    font-size: 11px;

    box-sizing: border-box;
}

.finsight-detail-search-input::placeholder {
    color: #94a3b8;
}

.finsight-detail-search-input:focus {
    border-color: #9db7d2;

    box-shadow:
        0 0 0 2px rgba(59, 130, 246, 0.08);
}

/* Export buttons */

.finsight-detail-export-button {
    height: 34px;

    padding: 0 12px;

    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;

    border: 1px solid #d5dee8;
    border-radius: 6px;

    background: #ffffff;
    color: #475569;

    font-size: 11px;
    line-height: 16px;
    font-weight: 600;

    cursor: pointer;
    white-space: nowrap;

    box-sizing: border-box;
}

.finsight-detail-export-button:hover {
    background: #f1f5f9;
    border-color: #c5d1dd;
    color: #26384d;
}

.finsight-detail-export-button:disabled {
    opacity: 0.45;
    cursor: not-allowed;
}

/* Record count */

.finsight-detail-records {
    margin-left: 4px;

    white-space: nowrap;

    color: #8aa0b7;

    font-size: 11px;
}

                .finsight-detail-filters {
                    display: flex;
                    align-items: center;
                    flex-wrap: wrap;
                    gap: 5px;
                    min-width: 0;
                }


                .finsight-detail-filter-chip {
                    min-height: 32px;
                    padding:
                        0 10px;
                    box-sizing: border-box;
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    white-space: nowrap;
                    background:
                        #ffffff;
                    border:
                        1px solid #d9e2eb;
                    border-radius:
                        6px;
                    color:
                        #475569;
                    font-size:
                        11px;
                    line-height:
                        16px;
                }


                .finsight-detail-filter-chip-label {
                    color:
                        #64748b;
                    font-weight:
                        600;
                }


                .finsight-detail-toolbar-right {
                    display: flex;
                    align-items: center;
                    justify-content: flex-end;
                    gap: 6px;
                    flex-shrink: 0;
                }


                .finsight-detail-search {
                    position: relative;
                    width: 190px;
                    height: 32px;
                    flex-shrink: 0;
                }


                .finsight-detail-search-icon {
                    position: absolute;
                    left: 9px;
                    top: 50%;
                    transform:
                        translateY(-50%);
                    color:
                        #94a3b8;
                    font-size: 14px;
                    line-height: 1;
                    pointer-events: none;
                }


                .finsight-detail-search-input {
                    width: 100%;
                    height: 32px;
                    padding:
                        0 10px 0 29px;
                    border:
                        1px solid #d5dee8;
                    border-radius:
                        6px;
                    outline: none;
                    background:
                        #ffffff;
                    color:
                        #334155;
                    font-size:
                        11px;
                    box-sizing:
                        border-box;
                    transition:
                        border-color 0.15s ease,
                        box-shadow 0.15s ease;
                }


                .finsight-detail-search-input::placeholder {
                    color:
                        #94a3b8;
                }


                .finsight-detail-search-input:focus {
                    border-color:
                        #9db7d2;
                    box-shadow:
                        0 0 0 2px
                        rgba(59, 130, 246, 0.08);
                }


                .finsight-detail-export-button {
                    height: 32px;
                    padding:
                        0 10px;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    gap: 5px;
                    border:
                        1px solid #d5dee8;
                    border-radius:
                        6px;
                    background:
                        #ffffff;
                    color:
                        #475569;
                    font-size:
                        11px;
                    line-height:
                        16px;
                    font-weight:
                        600;
                    cursor:
                        pointer;
                    white-space:
                        nowrap;
                    transition:
                        background 0.15s ease,
                        border-color 0.15s ease,
                        color 0.15s ease;
                }


                .finsight-detail-export-button:hover {
                    background:
                        #f1f5f9;
                    border-color:
                        #c5d1dd;
                    color:
                        #26384d;
                }


                .finsight-detail-export-button:disabled {
                    opacity:
                        0.45;
                    cursor:
                        not-allowed;
                }


                .finsight-detail-export-icon {
                    font-size:
                        13px;
                    line-height:
                        1;
                }


                .finsight-detail-records {
                    margin-left: 3px;
                    white-space: nowrap;
                    color:
                        #8aa0b7;
                    font-size:
                        11px;
                }


                .finsight-detail-content {
                    flex: 1;
                    min-height: 0;
                    overflow: hidden;
                    padding:
                        0 16px 8px;
                    background:
                        #ffffff;
                    box-sizing:
                        border-box;
                }


                .finsight-detail-table-scroll {
                    width: 100%;
                    height: 100%;
                    overflow:
                        auto;
                    scrollbar-width:
                        thin;
                    scrollbar-color:
                        #cbd5e1 transparent;
                }


                .finsight-detail-table-scroll::-webkit-scrollbar {
                    width: 8px;
                    height: 8px;
                }


                .finsight-detail-table-scroll::-webkit-scrollbar-track {
                    background:
                        transparent;
                }


                .finsight-detail-table-scroll::-webkit-scrollbar-thumb {
                    background:
                        #cbd5e1;
                    border-radius:
                        8px;
                }


                .finsight-detail-table-scroll::-webkit-scrollbar-thumb:hover {
                    background:
                        #94a3b8;
                }


                .finsight-detail-table-wrapper {
                    width: 100%;
                    min-width: 100%;
                    overflow: hidden;
                    border:
                        1px solid #dce4ec;
                    border-top: 0;
                    box-sizing: border-box;
                }


                .finsight-detail-table {
                    width: 100%;
                    min-width: 720px;
                    border-collapse:
                        separate;
                    border-spacing: 0;
                    font-family:
                        inherit;
                    table-layout:
                        auto;
                }


                /* =====================================================
                   KPI CARDS
                   Used only by Actual vs Target.
                ===================================================== */

                .finsight-kpi-strip {
                    width: 100%;
                    display: grid;
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                    gap: 12px;
                    padding: 12px;
                    background: #ffffff;
                    border-bottom: 1px solid #e2e8f0;
                    box-sizing: border-box;
                }

                .finsight-kpi-card {
                    min-height: 80px;
                    padding: 12px 16px 12px 14px;
                    border-radius: 11px;
                    box-sizing: border-box;
                    display: flex;
                    flex-direction: column;
                    justify-content: center;
                    position: relative;
                    overflow: hidden;
                    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
                }

                .finsight-kpi-card-actual {
                    background: #f4f4ff;
                    border: 1px solid #cfd0ff;
                    border-left: 4px solid #5757f5;
                }

                .finsight-kpi-card-target {
                    background: #effcff;
                    border: 1px solid #bdebf2;
                    border-left: 4px solid #0ea5b7;
                }

                .finsight-kpi-card-label {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    color: #5f6f89;
                    font-size: 10px;
                    line-height: 14px;
                    font-weight: 800;
                    letter-spacing: 0.35px;
                    text-transform: uppercase;
                }

                .finsight-kpi-card-dot {
                    width: 8px;
                    height: 8px;
                    min-width: 8px;
                    border-radius: 50%;
                    display: inline-block;
                }

                .finsight-kpi-card-dot-actual {
                    background: #5757f5;
                    box-shadow: 0 0 0 4px rgba(87, 87, 245, 0.10);
                }

                .finsight-kpi-card-dot-target {
                    background: #0ea5b7;
                    box-shadow: 0 0 0 4px rgba(14, 165, 183, 0.10);
                }

                .finsight-kpi-card-value {
                    margin-top: 6px;
                    color: #172033;
                    font-size: 20px;
                    line-height: 25px;
                    font-weight: 800;
                    letter-spacing: -0.25px;
                    white-space: nowrap;
                }

                @media (max-width: 700px) {
                    .finsight-kpi-strip-actual-target {
                        grid-template-columns: 1fr;
                    }
                }


                /* =====================================================
                   ACTUAL VS TARGET TABLE
                   Only affects the Actual vs Target View All.
                ===================================================== */

                .finsight-actual-vs-target-table {
                    min-width: 980px;
                }


                .finsight-detail-table thead th {
                    position: sticky;
                    top: 0;
                    z-index: 3;
                    padding:
                        10px 9px;
                    background:
                        #f1f5f9;
                    color:
                        #123a69;
                    border-bottom:
                        1px solid #cbd7e4;
                    border-right:
                        1px solid #d5dee8;
                    font-size:
                        11px;
                    line-height:
                        16px;
                    font-weight:
                        700;
                    letter-spacing:
                        0.35px;
                    text-transform:
                        uppercase;
                    white-space:
                        nowrap;
                    box-sizing:
                        border-box;
                }


                .finsight-detail-table thead th:first-child {
                    padding-left:
                        9px;
                }


                .finsight-detail-table thead th:last-child {
                    border-right:
                        0;
                }


                .finsight-detail-table tbody td {
                    padding:
                        8px 9px;
                    color:
                        #334155;
                    border-bottom:
                        1px solid #edf1f5;
                    border-right:
                        1px solid #edf1f5;
                    font-size:
                        12px;
                    line-height:
                        17px;
                    white-space:
                        nowrap;
                    box-sizing:
                        border-box;
                }


                .finsight-detail-table tbody tr:nth-child(even) td {
                    background:
                        #f8fafc;
                }


                .finsight-detail-table tbody tr:hover td {
                    background:
                        #f2f6fa;
                }


                .finsight-detail-table tbody td:first-child {
                    color:
                        #26384d;
                    font-weight:
                        600;
                }


                .finsight-detail-table tbody td:last-child {
                    border-right:
                        0;
                }


                .finsight-detail-table tfoot td {
                    position: sticky;
                    bottom: 0;
                    z-index: 2;
                    padding:
                        9px;
                    background:
                        #f3f6f9;
                    color:
                        #1e2f43;
                    border-top:
                        1px solid #d3dde7;
                    border-right:
                        1px solid #dfe6ed;
                    font-size:
                        12px;
                    line-height:
                        17px;
                    font-weight:
                        700;
                    white-space:
                        nowrap;
                    box-sizing:
                        border-box;
                }


                .finsight-detail-table tfoot td:last-child {
                    border-right:
                        0;
                }


                .finsight-detail-table .text-left {
                    text-align:
                        left;
                }


                .finsight-detail-table .text-right {
                    text-align:
                        right;
                }


                .finsight-detail-loading {
                    min-height:
                        280px;
                    height:
                        100%;
                    display:
                        flex;
                    align-items:
                        center;
                    justify-content:
                        center;
                    color:
                        #64748b;
                    font-size:
                        13px;
                }


                .finsight-detail-empty {
                    min-height:
                        280px;
                    height:
                        100%;
                    display:
                        flex;
                    flex-direction:
                        column;
                    align-items:
                        center;
                    justify-content:
                        center;
                    color:
                        #64748b;
                    text-align:
                        center;
                }


                .finsight-detail-empty-title {
                    color:
                        #334155;
                    font-size:
                        14px;
                    font-weight:
                        600;
                }


                .finsight-detail-empty-message {
                    margin-top:
                        5px;
                    font-size:
                        12px;
                }


                .finsight-detail-footer {
                    min-height:
                        64px;
                    padding:
                        12px 20px;
                    box-sizing:
                        border-box;
                    display:
                        flex;
                    align-items:
                        center;
                    justify-content:
                        flex-end;
                    background:
                        #ffffff;
                    border-top:
                        1px solid #e5ebf2;
                    flex-shrink:
                        0;
                }


                .finsight-detail-footer-button {
                    min-width:
                        70px;
                    height:
                        31px;
                    padding:
                        0 16px;
                    border:
                        1px solid #d4dce5;
                    border-radius:
                        7px;
                    background:
                        #f1f5f9;
                    color:
                        #41566d;
                    font-size:
                        12px;
                    font-weight:
                        600;
                    cursor:
                        pointer;
                    transition:
                        background 0.15s ease;
                }


                .finsight-detail-footer-button:hover {
                    background:
                        #e8eef5;
                }

                /* Negative financial values */
                .finsight-negative-value {
                    color: #dc2626 !important;
                }


                @media (max-width: 1100px) {

                    .finsight-detail-toolbar {
                        align-items:
                            flex-start;
                    }

                    .finsight-detail-toolbar-right {
                        width:
                            100%;
                        justify-content:
                            flex-start;
                    }

                    .finsight-detail-records {
                        margin-left:
                            auto;
                    }

                }


                @media (max-width: 900px) {

                    .finsight-detail-backdrop {
                        padding:
                            14px;
                    }

                    .finsight-detail-modal {
                        height:
                            calc(100vh - 28px);
                        min-height:
                            420px;
                        border-radius:
                            10px;
                    }

                    .finsight-detail-toolbar {
                        align-items:
                            flex-start;
                    }

                    .finsight-detail-toolbar-left {
                        width:
                            100%;
                    }

                    .finsight-detail-toolbar-right {
                        width:
                            100%;
                        justify-content:
                            flex-start;
                    }

                    .finsight-detail-search {
                        flex:
                            1 1 180px;
                    }

                    .finsight-detail-records {
                        margin-left:
                            3px;
                    }

                }


                @media (max-width: 600px) {

                    .finsight-kpi-strip {
                        grid-template-columns: 1fr;
                    }

                    .finsight-kpi-card-value {
                        font-size: 18px;
                    }

                    .finsight-detail-search {
                        width:
                            100%;
                    }

                    .finsight-detail-export-button {
                        flex:
                            1 1 auto;
                    }

                }


                @keyframes opexDataEntryPulse {
                    0%, 100% {
                        opacity: 1;
                        box-shadow: 0 5px 16px rgba(185, 28, 28, 0.18);
                        transform: translateY(0);
                    }
                    50% {
                        opacity: 0.78;
                        box-shadow: 0 7px 22px rgba(185, 28, 28, 0.32);
                        transform: translateY(-1px);
                    }
                }

                .opex-data-entry-progress-banner {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 11px;
                    width: 408px;
                    max-width: calc(100% - 40px);
                    height: 32px;
                    min-height: 32px;
                    margin: 12px auto 0;
                    padding: 0 16px;
                    box-sizing: border-box;
                    border: 1px solid rgba(185, 28, 28, 0.35);
                    border-radius: 10px;
                    background: linear-gradient(105deg, #b91c1c 0%, #c52222 48%, #b91c1c 100%);
                    color: #ffffff;
                    font-size: 13px;
                    font-weight: 800;
                    letter-spacing: 0.35px;
                    line-height: 1;
                    text-align: center;
                    white-space: nowrap;
                    animation: opexDataEntryPulse 1.35s ease-in-out infinite;
                }

                .opex-data-entry-progress-dot {
                    width: 8px;
                    height: 8px;
                    flex: 0 0 8px;
                    border-radius: 50%;
                    background: #ffffff;
                    box-shadow: 0 0 0 4px rgba(255, 255, 255, 0.18);
                    animation: opexDataEntryDot 0.9s ease-in-out infinite;
                }

                @keyframes opexDataEntryDot {
                    0%, 100% { opacity: 1; transform: scale(1); }
                    50% { opacity: 0.45; transform: scale(0.78); }
                }

                @media (prefers-reduced-motion: reduce) {
                    .opex-data-entry-progress-banner,
                    .opex-data-entry-progress-dot {
                        animation: none !important;
                    }
                }

            `}</style>


            {/* =====================================================
                BACKDROP
            ===================================================== */}

            <div
                className={`finsight-detail-backdrop${isMaximized ? " finsight-detail-backdrop-maximized" : ""}`}
                onClick={(event) => {

                    if (
                        event.target ===
                        event.currentTarget
                    ) {
                        onClose();
                    }

                }}
            >


                {/* =================================================
                    MODAL
                ================================================= */}

                <div className={`finsight-detail-modal${isMaximized ? " finsight-detail-modal-maximized" : ""}`}>


                    {/* =================================================
                        HEADER
                    ================================================= */}

                    <div className="finsight-detail-header">

                        <div>

                            <div className="finsight-detail-title">
                                {title}
                            </div>


                            <div className="finsight-detail-subtitle">
                                {subtitle || `Amounts in ${currency}`}
                            </div>

                        </div>


                        <div className="finsight-detail-header-actions">
                            <button
                                type="button"
                                className="finsight-detail-window-toggle"
                                onClick={() => setIsMaximized((previous) => !previous)}
                                aria-label={isMaximized ? "Restore centered modal" : "Maximize modal"}
                                title={isMaximized ? "Restore" : "Maximize"}
                            >
                                {isMaximized
                                    ? <Minimize2 size={18} aria-hidden="true" />
                                    : <Maximize2 size={18} aria-hidden="true" />}
                            </button>

                            <button
                                type="button"
                                className="finsight-detail-close"
                                onClick={onClose}
                                aria-label="Close"
                                title="Close"
                            >
                                ×
                            </button>
                        </div>

                    </div>


                    <div className="finsight-detail-toolbar">

                        {/* =====================================================
        FILTER ROW
    ===================================================== */}

                        <div
                            style={{
                                padding: "16px 22px",
                                borderBottom:
                                    "1px solid #f1f5f9",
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
                                options={
                                    viewAllFilterOptions?.years ||
                                    viewAllFilterOptions?.fiscal_years ||
                                    []
                                }
                                selectedValues={
                                    viewAllFilters.year
                                }
                                onChange={(values) =>
                                    setViewAllFilters(
                                        (previous) => ({
                                            ...previous,
                                            year: values,
                                        })
                                    )
                                }
                            />

                            {/* Legal Group Filter */}
                            {showLegalGroupFilter && (
                                <MultiSelectDropdown
                                    label="Legal Group"
                                    options={viewAllFilterOptions?.legal_groups || filterOptions?.legal_groups || []}
                                    selectedValues={viewAllFilters.legal_group}
                                    onChange={(values) => handleViewAllFilterChange("legal_group", values)}
                                />
                            )}

                            {/* Legal Entity Filter */}
                            {showLegalEntityFilter && (
                                <MultiSelectDropdown
                                    label="Legal Entity"
                                    options={viewAllFilterOptions?.legal_entities || []}
                                    selectedValues={viewAllFilters.legal_entity}
                                    onChange={(values) => handleViewAllFilterChange("legal_entity", values)}
                                />
                            )}

                            {/* Parent Division Filter */}

                            <MultiSelectDropdown
                                label="Parent Division"
                                options={
                                    viewAllFilterOptions?.parent_divisions ||
                                    []
                                }
                                selectedValues={viewAllFilters.parent_division}
                                onChange={(values) => handleViewAllFilterChange("parent_division", values)}
                            />

                            {/* Sub-Division Filter */}

                            <MultiSelectDropdown
                                label="Sub-Division"
                                options={
                                    viewAllFilterOptions?.subdivisions ||
                                    []
                                }
                                selectedValues={viewAllFilters.subdivision}
                                onChange={(values) => handleViewAllFilterChange("subdivision", values)}
                            />

                            {/* Period Filter */}

                            <MultiSelectDropdown
                                label="Period"
                                options={
                                    viewAllFilterOptions?.periods ||
                                    []
                                }
                                selectedValues={
                                    viewAllFilters.period
                                }
                                onChange={(values) =>
                                    setViewAllFilters(
                                        (previous) => ({
                                            ...previous,
                                            period: values,
                                        })
                                    )
                                }
                            />

                            {viewAllOptionsLoading && (
                                <span style={{ fontSize: "11px", color: "#64748b", paddingBottom: "10px" }} aria-live="polite">
                                    Loading dependent filters…
                                </span>
                            )}

                            {/* Apply / Reset / Export */}

                            <div
                                style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "8px",
                                    marginLeft: "auto",
                                }}
                            >
                                <button
                                    type="button"
                                    onClick={handleApplyViewAllFilters}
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
                                    onClick={handleViewAllReset}
                                    style={{
                                        height: "38px",
                                        padding: "0 18px",
                                        borderRadius: "10px",
                                        border:
                                            "1px solid #e0e6ed",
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
                        </div>



                        {showAmountUnitToggle && (
                            <div
                                style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "flex-end",
                                    gap: "4px",
                                    padding: "0 22px 10px",
                                    background: "#ffffff",
                                }}
                            >
                                {["AED", "AED MILLIONS"].map((unit) => (
                                    <button
                                        key={unit}
                                        type="button"
                                        onClick={() => setViewAllUnit(unit)}
                                        style={{
                                            height: "32px",
                                            padding: "0 12px",
                                            borderRadius: "7px",
                                            border:
                                                viewAllUnit === unit
                                                    ? "1px solid #5c60f5"
                                                    : "1px solid #e0e6ed",
                                            background:
                                                viewAllUnit === unit
                                                    ? "#5c60f5"
                                                    : "#ffffff",
                                            color:
                                                viewAllUnit === unit
                                                    ? "#ffffff"
                                                    : "#2b3b75",
                                            fontSize: "12px",
                                            fontWeight: 700,
                                            cursor: "pointer",
                                            outline: "none",
                                        }}
                                    >
                                        {unit === "AED MILLIONS"
                                            ? `${currency} Millions`
                                            : currency}
                                    </button>
                                ))}
                            </div>
                        )}

                        {/* =====================================================
        SEARCH + EXPORT ROW
    ===================================================== */}

                        <div className="finsight-detail-toolbar-right">

                            {/* SEARCH */}

                            <div className="finsight-detail-search">

                                <span
                                    className="finsight-detail-search-icon"
                                    aria-hidden="true"
                                >
                                    🔍
                                </span>

                                <input
                                    type="text"
                                    className="finsight-detail-search-input"
                                    value={searchTerm}
                                    onChange={(event) =>
                                        setSearchTerm(event.target.value)
                                    }
                                    placeholder="Search..."
                                    aria-label="Search detailed data"
                                />

                            </div>


                            <ExportButtons
                                endpoint={`view-all-${viewAllType}`}
                                exporting={parentExporting || exporting}
                                handleExport={handleExport}
                            />


                            {/* RECORD COUNT */}

                            <div className="finsight-detail-records">

                                {filteredRows.length}{" "}

                                {filteredRows.length === 1
                                    ? "record"
                                    : "records"}

                            </div>

                        </div>

                    </div>


                    {showDataEntryInProgress && (
                        <div
                            className="opex-data-entry-progress-banner"
                            role="status"
                            aria-live="polite"
                        >
                            <span className="opex-data-entry-progress-dot" aria-hidden="true" />
                            <span>DATA ENTRY IS IN PROGRESS</span>
                            <span className="opex-data-entry-progress-dot" aria-hidden="true" />
                        </div>
                    )}

                    {/* =================================================
                        CONTENT
                    ================================================= */}

                    <div className="finsight-detail-content">

                        {loading ? (

                            <div className="finsight-detail-loading">
                                Loading detailed data...
                            </div>

                        ) : filteredRows.length === 0 ? (

                            <div className="finsight-detail-empty">

                                <div className="finsight-detail-empty-title">

                                    {searchTerm.trim()
                                        ? "No matching records"
                                        : "No data available"}

                                </div>


                                <div className="finsight-detail-empty-message">

                                    {searchTerm.trim()
                                        ? "Try changing your search."
                                        : "Try changing the selected filters."}

                                </div>

                            </div>

                        ) : (

                            <div className="finsight-detail-table-scroll">

                                {isActualVsTarget ? (

                                    <ActualVsTargetTable
                                        rows={filteredRows}
                                        currency={currency}
                                        unit={viewAllUnit}
                                    />

                                ) : (

                                    <GenericTable
                                        rows={filteredRows}
                                        currency={currency}
                                        unit={viewAllUnit}
                                        categoryLabel={
                                            categoryLabel
                                        }
                                        firstMetricLabel={
                                            firstMetricLabel
                                        }
                                        secondMetricLabel={
                                            secondMetricLabel
                                        }
                                        firstMetricType={
                                            firstMetricType
                                        }
                                        secondMetricType={
                                            secondMetricType
                                        }
                                        firstMetricKeys={
                                            firstMetricKeys
                                        }
                                        secondMetricKeys={
                                            secondMetricKeys
                                        }
                                        categoryKeys={
                                            categoryKeys
                                        }
                                        totalLabel={
                                            totalLabel
                                        }
                                    />

                                )}

                            </div>

                        )}

                    </div>


                    {/* =================================================
                        FOOTER
                    ================================================= */}

                    <div className="finsight-detail-footer">

                        <button
                            type="button"
                            className="finsight-detail-footer-button"
                            onClick={onClose}
                        >
                            Close
                        </button>

                    </div>

                </div>

            </div>

        </>
    );
}