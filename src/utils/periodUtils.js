/**
 * Period & Closed-Month Resolution Helpers
 * ----------------------------------------
 * Dynamically resolves period strings ("Nov-26", "Dec-26", "2026-12", etc.),
 * selects the latest closed period based on backend `data_as_of` / calendar date
 * (without hardcoding any month or year), and builds dropdown month options
 * matching the periods returned by the backend.
 */

export const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function getMonthLastDayIso(yearNum, monthNum) {
  const lastDay = new Date(yearNum, monthNum, 0).getDate();
  return `${yearNum}-${String(monthNum).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

export function formatLocalDateIso(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getReferenceDateIso(options = {}, now = new Date()) {
  const raw = options?.data_as_of ?? options?.dataAsOf ?? options?.as_of_date ?? options?.asOfDate;
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw.trim())) {
    return raw.trim().slice(0, 10);
  }
  return formatLocalDateIso(now);
}

function extractRawPeriodString(rawPeriod) {
  if (rawPeriod === null || rawPeriod === undefined) return '';
  if (typeof rawPeriod === 'object') {
    return String(
      rawPeriod.period_name ??
      rawPeriod.periodName ??
      rawPeriod.value ??
      rawPeriod.name ??
      rawPeriod.label ??
      ''
    ).trim();
  }
  return String(rawPeriod).trim();
}

/**
 * Parses a period token ("Dec-26", "Nov 2026", "2026-12", "2026-12-31", "12")
 * into normalized year/month/date metadata. Returns null for YTD/FY or unparseable strings.
 */
export function parsePeriodOption(rawPeriod, fallbackYear = null) {
  const s = extractRawPeriodString(rawPeriod);
  if (!s) return null;
  const upper = s.toUpperCase();
  if (upper === 'YTD' || upper === 'FY' || upper === 'FULL YEAR') return null;

  let yearNum = null;
  let monthNum = null;

  // YYYY-MM-DD or YYYY-MM or YYYY/MM
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2}))?$/);
  if (isoMatch) {
    yearNum = parseInt(isoMatch[1], 10);
    monthNum = parseInt(isoMatch[2], 10);
  } else if (/^\d{1,2}$/.test(s)) {
    // Plain month number "01".."12"
    monthNum = parseInt(s, 10);
    yearNum = fallbackYear ? parseInt(String(fallbackYear), 10) : new Date().getFullYear();
  } else {
    const parts = s.split(/[\s\-_/]+/).filter(Boolean);
    let mIdx = MONTHS_SHORT.findIndex((m) => parts[0] && parts[0].toLowerCase().startsWith(m.toLowerCase()));
    let rawYr = parts[1];
    if (mIdx === -1 && parts[1]) {
      mIdx = MONTHS_SHORT.findIndex((m) => parts[1].toLowerCase().startsWith(m.toLowerCase()));
      rawYr = parts[0];
    }
    if (mIdx !== -1) {
      monthNum = mIdx + 1;
      if (rawYr && /^\d{2,4}$/.test(rawYr)) {
        yearNum = rawYr.length === 2 ? parseInt(`20${rawYr}`, 10) : parseInt(rawYr, 10);
      } else {
        yearNum = fallbackYear ? parseInt(String(fallbackYear), 10) : new Date().getFullYear();
      }
    }
  }

  if (!yearNum || !monthNum || monthNum < 1 || monthNum > 12 || isNaN(yearNum) || isNaN(monthNum)) {
    return null;
  }

  const year = String(yearNum);
  const yr2 = year.slice(-2);
  const monthValue = String(monthNum).padStart(2, '0');
  const monthCode = MONTHS_SHORT[monthNum - 1];

  return {
    raw: s,
    yearNum,
    year,
    yr2,
    monthNum,
    monthValue,
    monthCode,
    label: `${monthCode}-${yr2}`,
    asOfDate: getMonthLastDayIso(yearNum, monthNum),
  };
}

/**
 * Resolves the present calendar month period dynamically (`now`'s year and month),
 * matching an existing entry in `options.periods` when available or synthesizing
 * normalized metadata for the present month (without falling back to a closed prior month).
 */
export function getCurrentPeriodInfo(options = {}, now = new Date()) {
  const presentY = now.getFullYear();
  const presentM = now.getMonth() + 1;
  const presentAsOf = getMonthLastDayIso(presentY, presentM);

  const rawPeriods = Array.isArray(options?.periods) ? options.periods : [];
  for (const item of rawPeriods) {
    const parsed = parsePeriodOption(item, presentY);
    if (parsed && parsed.yearNum === presentY && parsed.monthNum === presentM) {
      return parsed;
    }
  }

  const yrStr = String(presentY);
  const moCode = MONTHS_SHORT[presentM - 1];
  return {
    raw: `${moCode}-${yrStr.slice(-2)}`,
    yearNum: presentY,
    year: yrStr,
    yr2: yrStr.slice(-2),
    monthNum: presentM,
    monthValue: String(presentM).padStart(2, '0'),
    monthCode: moCode,
    label: `${moCode}-${yrStr.slice(-2)}`,
    asOfDate: presentAsOf,
  };
}

/**
 * Resolves the latest closed period dynamically from backend filter options
 * (`periods`, `data_as_of`, optional `default_period`/`latest_closed_period`).
 *
 * A period is treated as closed when its month-end date <= referenceDate
 * (backend `data_as_of`, or current local date if `data_as_of` is absent).
 * This avoids defaulting to a newly opened/incomplete month (such as Dec-26 when
 * `data_as_of` is 2026-12-01), while automatically advancing once that month closes.
 */
export function getLatestClosedPeriodInfo(options = {}, now = new Date()) {
  const explicitDefault =
    options?.default_period ??
    options?.defaultPeriod ??
    options?.latest_closed_period ??
    options?.latestClosedPeriod;
  if (explicitDefault) {
    const parsedExplicit = parsePeriodOption(explicitDefault);
    if (parsedExplicit) return parsedExplicit;
  }

  const refDate = getReferenceDateIso(options, now);
  const rawPeriods = Array.isArray(options?.periods) ? options.periods : [];
  const parsedMap = new Map();

  for (const item of rawPeriods) {
    const parsed = parsePeriodOption(item);
    if (parsed && !parsedMap.has(parsed.asOfDate)) {
      parsedMap.set(parsed.asOfDate, parsed);
    }
  }

  const sorted = Array.from(parsedMap.values()).sort((a, b) => a.asOfDate.localeCompare(b.asOfDate));

  if (sorted.length > 0) {
    const closed = sorted.filter((p) => p.asOfDate <= refDate);
    if (closed.length > 0) {
      return closed[closed.length - 1];
    }
    return sorted[sorted.length - 1];
  }

  // Dynamic fallback when periods array is unavailable: latest closed calendar month relative to refDate.
  const [refY, refM] = refDate.split('-').map((n) => parseInt(n, 10));
  const currentMonthEnd = getMonthLastDayIso(refY, refM);
  let targetY = refY;
  let targetM = refM;
  if (refDate < currentMonthEnd) {
    if (targetM === 1) {
      targetY -= 1;
      targetM = 12;
    } else {
      targetM -= 1;
    }
  }
  const yrStr = String(targetY);
  const moCode = MONTHS_SHORT[targetM - 1];
  return {
    raw: `${moCode}-${yrStr.slice(-2)}`,
    yearNum: targetY,
    year: yrStr,
    yr2: yrStr.slice(-2),
    monthNum: targetM,
    monthValue: String(targetM).padStart(2, '0'),
    monthCode: moCode,
    label: `${moCode}-${yrStr.slice(-2)}`,
    asOfDate: getMonthLastDayIso(targetY, targetM),
  };
}

/**
 * Builds the descending month options array (`[{ value: "12", label: "Dec-26" }, ...]`)
 * for the Period `<select>` dropdown. Dynamically mirrors backend `periods` for the
 * selected year when available, falling back to all 12 months for historical/unlisted years.
 */
export function buildPeriodDropdownMonths(periods = [], selectedYear = null, now = new Date()) {
  const curYear = now.getFullYear();
  const curMonth = now.getMonth() + 1;
  const yrNum = selectedYear ? parseInt(String(selectedYear), 10) : curYear;
  const effectiveYrNum = isNaN(yrNum) ? curYear : yrNum;
  const yrStr = String(effectiveYrNum);
  const yr2 = yrStr.slice(-2);

  if (Array.isArray(periods) && periods.length > 0) {
    const byMonth = new Map();
    for (const item of periods) {
      const parsed = parsePeriodOption(item, yrStr);
      if (parsed && parsed.year === yrStr && !byMonth.has(parsed.monthNum)) {
        byMonth.set(parsed.monthNum, {
          value: parsed.monthValue,
          label: parsed.label,
          monthNum: parsed.monthNum,
        });
      }
    }
    if (byMonth.size > 0) {
      if (effectiveYrNum === curYear && !byMonth.has(curMonth)) {
        byMonth.set(curMonth, {
          value: String(curMonth).padStart(2, '0'),
          label: `${MONTHS_SHORT[curMonth - 1]}-${yr2}`,
          monthNum: curMonth,
        });
      }
      return Array.from(byMonth.values())
        .sort((a, b) => b.monthNum - a.monthNum)
        .map(({ value, label }) => ({ value, label }));
    }
  }

  return Array.from({ length: 12 }, (_, idx) => {
    const monthNum = 12 - idx;
    return {
      value: String(monthNum).padStart(2, '0'),
      label: `${MONTHS_SHORT[monthNum - 1]}-${yr2}`,
    };
  });
}

/**
 * Resolves the effective YTD `as_of_date` for a given year without hardcoding a month.
 */
export function getYtdAsOfDateForYear(year, options = {}, now = new Date()) {
  const yrStr = String(year);
  const currentInfo = getCurrentPeriodInfo(options, now);
  if (yrStr === currentInfo.year) {
    return currentInfo.asOfDate;
  }
  const refDate = getReferenceDateIso(options, now);
  const rawPeriods = Array.isArray(options?.periods) ? options.periods : [];
  const yearClosed = rawPeriods
    .map((p) => parsePeriodOption(p, yrStr))
    .filter((p) => p && p.year === yrStr && p.asOfDate <= refDate)
    .sort((a, b) => a.asOfDate.localeCompare(b.asOfDate));
  if (yearClosed.length > 0) {
    return yearClosed[yearClosed.length - 1].asOfDate;
  }
  return `${yrStr}-12-31`;
}
