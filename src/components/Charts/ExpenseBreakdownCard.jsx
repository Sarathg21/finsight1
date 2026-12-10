
import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Sector } from 'recharts';
import { fetchPLStatement } from '../../services/plApi';

const RAW_COLORS = {
  'Employee Cost': '#6366F1',
  'Sales & Marketing': '#10B981',
  'Admin Expenses': '#F59E0B',
  'Finance Cost': '#0EA5E9',
  'Depreciation': '#A855F7',
  'Others': '#EF4444',
};

const FALLBACK_COLORS = [
  '#6366F1', '#10B981', '#F59E0B',
  '#0EA5E9', '#A855F7', '#EF4444'
];

const getColor = (name, index) =>
  RAW_COLORS[name] || FALLBACK_COLORS[index % FALLBACK_COLORS.length];

/* ---------------------------------------------
   Numeric helpers
--------------------------------------------- */

const toNumberOrNull = (value) => {
  if (
    value === null ||
    value === undefined ||
    (typeof value === 'string' && value.trim() === '')
  ) {
    return null;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const getFirstValidValue = (...values) => {
  for (const value of values) {
    const number = toNumberOrNull(value);
    if (number !== null) return number;
  }

  return null;
};

// Prefer selected-currency fields.
// Fall back to AED fields only when selected-currency fields
// are not available.
const getCurrencyAmount = (row, baseField, selectedCurrency) => {
  const normalizedCurrency = String(selectedCurrency || 'AED').toLowerCase();

  const currencyField = `${baseField}_${normalizedCurrency}`;
  const aedField = `${baseField}_aed`;

  const selectedValue = toNumberOrNull(row?.[currencyField]);

  if (selectedValue !== null) {
    return {
      value: selectedValue,
      currency: selectedCurrency,
      source: currencyField,
    };
  }

  // Generic fields are treated as selected-currency values.
  const genericValue = toNumberOrNull(row?.[baseField]);

  if (genericValue !== null) {
    return {
      value: genericValue,
      currency: selectedCurrency,
      source: baseField,
    };
  }

  const aedValue = toNumberOrNull(row?.[aedField]);

  if (aedValue !== null) {
    return {
      value: aedValue,
      currency: 'AED',
      source: aedField,
    };
  }

  return {
    value: null,
    currency: selectedCurrency,
    source: null,
  };
};

/* ---------------------------------------------
   Active donut shape
--------------------------------------------- */

const renderActiveShape = (props) => {
  const {
    cx, cy, innerRadius, outerRadius,
    startAngle, endAngle, fill
  } = props;

  return (
    <g>
      <Sector
        cx={cx}
        cy={cy}
        innerRadius={innerRadius}
        outerRadius={outerRadius + 4}
        startAngle={startAngle}
        endAngle={endAngle}
        fill={fill}
        style={{
          filter: `drop-shadow(0 4px 12px ${fill}66)`,
          transition: 'all 0.3s ease',
        }}
      />
    </g>
  );
};

/* ---------------------------------------------
   Donut tooltip
--------------------------------------------- */

const GlassTooltip = ({ active, payload, currency }) => {
  if (!active || !payload?.length) return null;

  const data = payload[0].payload;

  const fmtVal = data.amount === null
    ? '—'
    : new Intl.NumberFormat('en-US', {
      maximumFractionDigits: 0,
    }).format(data.amount);

  return (
    <div style={{
      background: 'rgba(255, 255, 255, 0.82)',
      backdropFilter: 'blur(16px)',
      WebkitBackdropFilter: 'blur(16px)',
      border: '1px solid rgba(255, 255, 255, 0.35)',
      borderRadius: 18,
      padding: '20px 22px',
      boxShadow: '0 12px 40px rgba(15, 23, 42, 0.12)',
      fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
      pointerEvents: 'none',
      zIndex: 1000,
      minWidth: 280,
      maxWidth: 320,
    }}>
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        marginBottom: 16,
      }}>
        <div style={{
          width: 14,
          height: 14,
          borderRadius: 4,
          background: data.fill,
          flexShrink: 0,
        }} />

        <span style={{
          fontSize: 18,
          fontWeight: 700,
          color: '#0f172a',
        }}>
          {data.name}
        </span>
      </div>

      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        marginBottom: 14,
      }}>
        <span style={{ fontSize: 13, color: '#64748b' }}>
          Amount
        </span>

        <span style={{
          fontSize: 16,
          fontWeight: 700,
          color: '#0f172a',
        }}>
          {data.currency || currency} {fmtVal}
        </span>
      </div>

      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
      }}>
        <span style={{ fontSize: 13, color: '#64748b' }}>
          Share
        </span>

        <span style={{
          fontSize: 16,
          fontWeight: 700,
          color: data.fill,
        }}>
          {data.calculatedPct === null
            ? '—'
            : `${data.calculatedPct}%`}
        </span>
      </div>
    </div>
  );
};

/* ---------------------------------------------
   Budget variance tooltip
--------------------------------------------- */

const VarianceTooltip = ({ item, currency, children }) => {
  const [open, setOpen] = useState(false);

  const formatAmount = (value) => {
    if (value === null || value === undefined) return '—';

    const number = toNumberOrNull(value);
    if (number === null) return '—';

    return `${item?.currency || currency} ${new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(number)}`;
  };

  const target = toNumberOrNull(item?.budget);

  const targetIsImmaterial =
    target !== null && Math.abs(target) < 1000;

  const variancePct = toNumberOrNull(item?.variancePct);

  const variancePctText = targetIsImmaterial
    ? 'N/M (target is immaterial)'
    : variancePct !== null
      ? `${variancePct.toFixed(2)}%`
      : '—';

  return (
    <span
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
      }}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}

      {open && (
        <span
          role="tooltip"
          style={{
            position: 'absolute',
            right: 0,
            bottom: 'calc(100% + 8px)',
            width: 250,
            padding: '10px 12px',
            borderRadius: 9,
            background: '#0f172a',
            color: '#fff',
            boxShadow: '0 10px 28px rgba(15, 23, 42, 0.22)',
            zIndex: 2000,
            pointerEvents: 'none',
            fontSize: '0.65rem',
            lineHeight: 1.45,
          }}
        >
          <div style={{
            fontWeight: 800,
            marginBottom: 7,
          }}>
            {item?.label || 'Variance Details'}
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'auto 1fr',
            columnGap: 12,
            rowGap: 4,
          }}>
            <span>Actual</span>
            <span style={{ textAlign: 'right' }}>
              {formatAmount(item?.actual)}
            </span>

            <span>Target</span>
            <span style={{ textAlign: 'right' }}>
              {formatAmount(item?.budget)}
            </span>

            <span>Variance</span>
            <span style={{ textAlign: 'right' }}>
              {formatAmount(item?.variance)}
            </span>

            <span>Variance %</span>
            <span style={{ textAlign: 'right' }}>
              {variancePctText}
            </span>
          </div>

          {targetIsImmaterial && (
            <div style={{
              marginTop: 7,
              color: '#fbbf24',
              fontSize: '0.6rem',
            }}>
              Percentage is shown as N/M because the target is below{' '}
              {item?.currency || currency} 1,000.
            </div>
          )}
        </span>
      )}
    </span>
  );
};

/* ---------------------------------------------
   Main component
--------------------------------------------- */

export default function ExpenseBreakdownCard({
  data = [],
  loading = false,
  currency = 'AED',
  error,
  onRetry,
  menuItems,
  KebabMenu,
  ErrorBanner,
  Skeleton,
  filters,
}) {
  const [hiddenSegments, setHiddenSegments] = useState(new Set());
  const [hoveredSegment, setHoveredSegment] = useState(null);
  const [budgetRows, setBudgetRows] = useState([]);
  const [budgetLoading, setBudgetLoading] = useState(false);
  const [budgetError, setBudgetError] = useState(null);

  const toggleSegment = useCallback((name) => {
    setHiddenSegments(prev => {
      const next = new Set(prev);

      if (next.has(name)) next.delete(name);
      else next.add(name);

      return next;
    });
  }, []);

  /* ---------------------------------------------
     Budget API integration
  --------------------------------------------- */

  useEffect(() => {
    let cancelled = false;

    const loadBudgetStatus = async () => {
      setBudgetLoading(true);
      setBudgetError(null);

      try {
        const periodName =
          filters?.period_name ??
          filters?.periodName ??
          filters?.selected_period_name ??
          filters?.selectedPeriodName ??
          null;

        if (!periodName) {
          throw new Error('period_name is required for P&L statement');
        }

        const statementFilters = {
          ...(filters || {}),
          period_name: periodName,
        };

        const response = await fetchPLStatement(statementFilters);

        const rows = Array.isArray(response)
          ? response
          : Array.isArray(response?.data)
            ? response.data
            : Array.isArray(response?.rows)
              ? response.rows
              : [];

        if (!cancelled) setBudgetRows(rows);

      } catch (err) {
        if (!cancelled) {
          setBudgetRows([]);
          setBudgetError(
            err?.message || 'Unable to load budget utilization data'
          );
        }
      } finally {
        if (!cancelled) setBudgetLoading(false);
      }
    };

    loadBudgetStatus();

    return () => {
      cancelled = true;
    };
  }, [JSON.stringify(filters || {})]);

  const normalizeLabel = useCallback((value) => {
    return String(value ?? '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
  }, []);

  /* ---------------------------------------------
     Budget utilization calculations
  --------------------------------------------- */

  const budgetUtilizationRows = useMemo(() => {
    const mappings = [
      {
        label: 'Employee Cost',
        sources: ['Employee Cost', 'Personnel Expenses'],
      },
      {
        label: 'Sales & Marketing',
        sources: ['Sales & Distribution Expenses'],
      },
      {
        label: 'Admin Expenses',
        sources: ['General Administrative Expenses'],
      },
    ];

    const findRow = (sources) => {
      const sourceLabels = sources.map(normalizeLabel);

      return budgetRows.find(row => {
        const candidates = [
          row?.particulars,
          row?.name,
          row?.label,
          row?.account_name,
          row?.category,
        ];

        return candidates.some(value =>
          sourceLabels.includes(normalizeLabel(value))
        );
      }) || null;
    };

    return mappings.map(mapping => {
      const row = findRow(mapping.sources);

      // Selected-currency fields first, AED fallback second.
      const actualField = getCurrencyAmount(
        row,
        'current_ytd',
        currency
      );

      const budgetField = getCurrencyAmount(
        row,
        'target_ytd',
        currency
      );

      const amountCurrency =
        actualField.source
          ? actualField.currency
          : budgetField.currency;

      const actual = actualField.value;
      const budget = budgetField.value;

      // Preserve actual zero values.
      const variance = actual !== null && budget !== null
        ? budget - actual
        : null;

      // Use backend variance percentage when available.
      const variancePct = getFirstValidValue(
        row?.variance_pct_ytd_vs_target
      );

      const utilizationPct =
        actual !== null && budget !== null && budget !== 0
          ? (actual / budget) * 100
          : null;

      return {
        label: mapping.label,
        sources: mapping.sources,
        actual,
        budget,
        variance,
        variancePct,
        utilizationPct,
        currency: amountCurrency,
      };
    });
  }, [budgetRows, normalizeLabel, currency]);

  /* ---------------------------------------------
     Formatting
  --------------------------------------------- */

  const formatMoneyMillions = useCallback((value, itemCurrency = currency) => {
    const number = toNumberOrNull(value);

    if (number === null) return '—';

    return `${itemCurrency} ${(number / 1000000).toFixed(2)}M`;
  }, [currency]);

  const formatPercent = useCallback((value) => {
    const number = toNumberOrNull(value);

    if (number === null) return '—';

    return `${number.toFixed(2)}%`;
  }, []);

  const formatVariancePercent = useCallback((item) => {
    const target = toNumberOrNull(item?.budget);

    if (target !== null && Math.abs(target) < 1000) {
      return 'N/M';
    }

    const pct = toNumberOrNull(item?.variancePct);

    return pct === null
      ? '—'
      : formatPercent(Math.abs(pct));
  }, [formatPercent]);

  /* ---------------------------------------------
     Donut chart data
  --------------------------------------------- */

  const visibleData = useMemo(() => {
    const validData = data.map((item, index) => ({
      ...item,
      amount: toNumberOrNull(item.amount),
      fill: getColor(item.name, index),
    }));

    const visible = validData.filter(
      item => !hiddenSegments.has(item.name)
    );

    // Only genuine numeric amounts contribute to the total.
    const availableAmounts = visible
      .map(item => item.amount)
      .filter(value => value !== null);

    const total = availableAmounts.reduce(
      (sum, amount) => sum + amount,
      0
    );

    return visible.map(item => {
      const pct =
        item.amount !== null && total > 0
          ? (item.amount / total) * 100
          : null;

      return {
        ...item,
        calculatedPct: pct === null ? null : pct.toFixed(1),
        currency,
      };
    });
  }, [data, hiddenSegments, currency]);

  const visibleTotal = useMemo(() => {
    const amounts = visibleData
      .map(item => item.amount)
      .filter(value => value !== null);

    if (!amounts.length) return null;

    return amounts.reduce((sum, value) => sum + value, 0);
  }, [visibleData]);

  const largestDriver = useMemo(() => {
    const validItems = visibleData.filter(
      item => item.amount !== null
    );

    if (!validItems.length) return null;

    return validItems.reduce((largest, item) => (
      !largest || item.amount > largest.amount
        ? item
        : largest
    ), null);
  }, [visibleData]);

  const activeIndex = useMemo(() => {
    if (!hoveredSegment) return -1;

    return visibleData.findIndex(
      item => item.name === hoveredSegment
    );
  }, [hoveredSegment, visibleData]);

  /* ---------------------------------------------
     Render
  --------------------------------------------- */

  return (
    <div
      className="card"
      style={{
        padding: '20px 22px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        height: '100%',
        minHeight: 460,
      }}
    >
      {/* Header */}

      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 12,
      }}>
        <div style={{
          fontWeight: 700,
          fontSize: '0.85rem',
          color: '#0f172a',
          letterSpacing: '-0.01em',
        }}>
          Expense Breakdown (MTD)
        </div>

        {KebabMenu && menuItems && (
          <KebabMenu id="menu-expense" items={menuItems} />
        )}
      </div>

      {/* Content */}

      <div style={{
        position: 'relative',
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
      }}>
        {error ? (() => {
          const errText = typeof error === 'string'
            ? error
            : typeof error === 'object' && error !== null
              ? error.message || error.msg || JSON.stringify(error)
              : String(error);

          return ErrorBanner
            ? <ErrorBanner message={errText} onRetry={onRetry} />
            : <div style={{ color: 'red', fontSize: '0.8rem' }}>{errText}</div>;
        })() : loading ? (
          <div style={{
            display: 'flex',
            gap: 20,
            alignItems: 'center',
            padding: '10px 0',
          }}>
            {Skeleton && <Skeleton h={150} w={150} radius={999} />}

            <div style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}>
              {Skeleton && [...Array(6)].map((_, i) => (
                <Skeleton key={i} h={12} />
              ))}
            </div>
          </div>
        ) : (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 24,
            flexWrap: 'wrap',
            flex: 1,
          }}>
            {/* Donut Chart */}

            <div style={{
              position: 'relative',
              flex: '1 1 100%',
              height: 240,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
              <div style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                pointerEvents: 'none',
                zIndex: 1,
              }}>
                <div style={{
                  fontSize: '0.55rem',
                  color: '#64748b',
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  marginBottom: 2,
                }}>
                  Total Expenses
                </div>

                <div style={{
                  fontSize: '0.75rem',
                  fontWeight: 800,
                  color: '#0f172a',
                }}>
                  {visibleTotal === null
                    ? '—'
                    : `${currency} ${visibleTotal.toLocaleString('en-US', {
                      maximumFractionDigits: 0,
                    })}`}
                </div>
              </div>

              <ResponsiveContainer width="100%" height="100%" style={{ zIndex: 10 }}>
                <PieChart>
                  <Pie
                    data={visibleData.filter(
                      item => item.amount !== null && item.amount > 0
                    )}
                    cx="50%"
                    cy="50%"
                    innerRadius={78}
                    outerRadius={105}
                    dataKey="amount"
                    nameKey="name"
                    startAngle={90}
                    endAngle={-270}
                    stroke="none"
                    activeIndex={activeIndex}
                    activeShape={renderActiveShape}
                    animationDuration={1000}
                    animationEasing="ease-out"
                    onMouseEnter={(_, index) => {
                      const chartData = visibleData.filter(
                        item => item.amount !== null && item.amount > 0
                      );
                      setHoveredSegment(chartData[index]?.name || null);
                    }}
                    onMouseLeave={() => setHoveredSegment(null)}
                  >
                    {visibleData
                      .filter(item => item.amount !== null && item.amount > 0)
                      .map((entry, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={entry.fill}
                          opacity={
                            hoveredSegment && hoveredSegment !== entry.name
                              ? 0.4
                              : 1
                          }
                          style={{ transition: 'opacity 0.25s ease' }}
                        />
                      ))}
                  </Pie>

                  <Tooltip
                    content={<GlassTooltip currency={currency} />}
                    cursor={false}
                    isAnimationActive={false}
                    allowEscapeViewBox={{ x: false, y: true }}
                    offset={20}
                    wrapperStyle={{ zIndex: 1000, outline: 'none' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            {/* Interactive Legend */}

            <div style={{
              flex: '1 1 100%',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              overflowY: 'visible',
            }}>
              {data.map((item, index) => {
                const isHidden = hiddenSegments.has(item.name);
                const isHovered = hoveredSegment === item.name;

                const vItem = visibleData.find(
                  value => value.name === item.name
                );

                const displayPct = isHidden
                  ? '0.0'
                  : vItem?.calculatedPct ?? '—';

                const fill = getColor(item.name, index);

                return (
                  <div
                    key={item.name}
                    onClick={() => toggleSegment(item.name)}
                    onMouseEnter={() => setHoveredSegment(item.name)}
                    onMouseLeave={() => setHoveredSegment(null)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: 'pointer',
                      padding: '4px 6px',
                      borderRadius: 6,
                      background: isHovered
                        ? 'rgba(241, 245, 249, 0.6)'
                        : 'transparent',
                      opacity: isHidden ? 0.38 : 1,
                      transition: 'all 0.2s ease',
                    }}
                  >
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                    }}>
                      <span style={{
                        width: 10,
                        height: 10,
                        borderRadius: 3,
                        background: isHidden ? '#cbd5e1' : fill,
                        flexShrink: 0,
                      }} />

                      <span style={{
                        fontSize: '0.68rem',
                        color: isHidden ? '#94a3b8' : '#334155',
                        fontWeight: isHovered ? 700 : 600,
                        textDecoration: isHidden ? 'line-through' : 'none',
                      }}>
                        {item.name}
                      </span>
                    </div>

                    <span style={{
                      fontSize: '0.7rem',
                      fontWeight: 800,
                      color: isHidden ? '#94a3b8' : '#0f172a',
                      fontVariantNumeric: 'tabular-nums',
                    }}>
                      {displayPct}%
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Key Expense Highlights */}

      {!loading && !error && data.length > 0 && (
        <div style={{
          marginTop: 24,
          display: 'grid',
          gridTemplateColumns: 'repeat(2, 1fr)',
          gap: 12,
        }}>
          <div style={{
            background: '#f8fafc',
            borderRadius: 12,
            padding: '12px 14px',
            border: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
          }}>
            <span style={{
              fontSize: '0.65rem',
              fontWeight: 700,
              color: '#64748b',
              textTransform: 'uppercase',
              marginBottom: 4,
            }}>
              Largest Driver
            </span>

            <span style={{
              fontSize: '0.85rem',
              fontWeight: 800,
              color: '#0f172a',
            }}>
              {largestDriver?.name || '—'}
            </span>

            <span style={{
              fontSize: '0.65rem',
              fontWeight: 600,
              color: '#6366f1',
              marginTop: 2,
            }}>
              {largestDriver?.calculatedPct ?? '—'}% of Total
            </span>
          </div>

          {/* Budget Status */}

          <div style={{
            background: '#f8fafc',
            borderRadius: 12,
            padding: '12px 14px',
            border: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
          }}>
            <span style={{
              fontSize: '0.65rem',
              fontWeight: 700,
              color: '#64748b',
              textTransform: 'uppercase',
              marginBottom: 4,
            }}>
              Budget Status
            </span>

            {(() => {
              const overBudgetItems = budgetUtilizationRows.filter(
                item => item.variancePct !== null && item.variancePct < 0
              );

              const underBudgetItems = budgetUtilizationRows.filter(
                item => item.variancePct !== null && item.variancePct > 0
              );

              const neutralItems = budgetUtilizationRows.filter(
                item => item.variancePct !== null && item.variancePct === 0
              );

              const renderItems = (items) => (
                <span style={{
                  fontSize: '0.65rem',
                  fontWeight: 600,
                  color: '#64748b',
                  marginTop: 2,
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 4,
                }}>
                  {items.map((item, index) => (
                    <React.Fragment key={item.label}>
                      {index > 0 && ', '}

                      <VarianceTooltip item={item} currency={currency}>
                        <span style={{ cursor: 'help' }}>
                          {item.label} ({formatVariancePercent(item)})
                        </span>
                      </VarianceTooltip>
                    </React.Fragment>
                  ))}
                </span>
              );

              if (overBudgetItems.length > 0) {
                return (
                  <>
                    <span style={{
                      fontSize: '0.85rem',
                      fontWeight: 800,
                      color: '#ef4444',
                    }}>
                      {overBudgetItems.length} {overBudgetItems.length === 1 ? 'Category' : 'Categories'} Over
                    </span>
                    {renderItems(overBudgetItems)}
                  </>
                );
              }

              if (underBudgetItems.length > 0) {
                return (
                  <>
                    <span style={{
                      fontSize: '0.85rem',
                      fontWeight: 800,
                      color: '#059669',
                    }}>
                      {underBudgetItems.length} {underBudgetItems.length === 1 ? 'Category' : 'Categories'} Under
                    </span>
                    {renderItems(underBudgetItems)}
                  </>
                );
              }

              if (neutralItems.length > 0) {
                return (
                  <>
                    <span style={{
                      fontSize: '0.85rem',
                      fontWeight: 800,
                      color: '#64748b',
                    }}>
                      On Budget
                    </span>
                    {renderItems(neutralItems)}
                  </>
                );
              }

              return (
                <>
                  <span style={{
                    fontSize: '0.85rem',
                    fontWeight: 800,
                    color: '#64748b',
                  }}>
                    —
                  </span>
                  <span style={{
                    fontSize: '0.65rem',
                    color: '#64748b',
                    marginTop: 2,
                  }}>
                    Budget status unavailable
                  </span>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Budget Utilization Status */}

      {!loading && !error && (
        <div style={{
          marginTop: 'auto',
          paddingTop: 20,
        }}>
          <div style={{
            height: 1,
            background: '#f1f5f9',
            marginBottom: 20,
          }} />

          <div style={{
            fontWeight: 700,
            fontSize: '0.75rem',
            color: '#64748b',
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            marginBottom: 14,
          }}>
            Budget Utilization Status
          </div>

          {budgetError && !budgetLoading ? (
            <div style={{
              fontSize: '0.68rem',
              color: '#b91c1c',
              padding: '8px 10px',
              background: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: 8,
            }}>
              {budgetError}
            </div>
          ) : budgetLoading ? (
            <div style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}>
              {[...Array(3)].map((_, index) => (
                <div key={index}>
                  <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginBottom: 6,
                  }}>
                    <span style={{
                      fontSize: '0.7rem',
                      fontWeight: 700,
                      color: '#334155',
                    }}>
                      Loading...
                    </span>
                    <span style={{
                      fontSize: '0.65rem',
                      color: '#94a3b8',
                    }}>
                      — / —
                    </span>
                  </div>

                  <div style={{
                    height: 6,
                    borderRadius: 3,
                    background: '#f1f5f9',
                  }} />
                </div>
              ))}
            </div>
          ) : (
            <div style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}>
              {budgetUtilizationRows.map(item => {
                const isOverBudget =
                  item.variancePct !== null && item.variancePct < 0;

                const isUnderBudget =
                  item.variancePct !== null && item.variancePct > 0;

                const isOnBudget =
                  item.variancePct !== null && item.variancePct === 0;

                const statusColor = isOverBudget
                  ? '#ef4444'
                  : isUnderBudget
                    ? '#059669'
                    : '#64748b';

                const statusBackground = isOverBudget
                  ? '#fef2f2'
                  : isUnderBudget
                    ? '#ecfdf5'
                    : '#f8fafc';

                const utilizationBarColor =
                  RAW_COLORS[item.label] || '#94a3b8';

                const utilizationWidth =
                  item.utilizationPct === null
                    ? 0
                    : Math.min(
                      Math.max(item.utilizationPct, 0),
                      100
                    );

                return (
                  <div key={item.label}>
                    <div style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 6,
                    }}>
                      <span style={{
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        color: '#334155',
                      }}>
                        {item.label}
                      </span>

                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                        justifyContent: 'flex-end',
                      }}>
                        <span style={{
                          fontSize: '0.65rem',
                          fontWeight: 600,
                          color: '#64748b',
                        }}>
                          {formatMoneyMillions(item.actual, item.currency)}
                          {' / '}
                          {formatMoneyMillions(item.budget, item.currency)}
                          {' Budgeted'}
                        </span>

                        {item.variance !== null && item.variancePct !== null && (
                          <VarianceTooltip item={item} currency={currency}>
                            <span style={{
                              fontSize: '0.65rem',
                              fontWeight: 700,
                              color: statusColor,
                              background: statusBackground,
                              padding: '2px 8px',
                              borderRadius: 6,
                              cursor: 'help',
                            }}>
                              {isOverBudget
                                ? `Over Budget by ${formatVariancePercent(item)}`
                                : isUnderBudget
                                  ? `Under Budget by ${formatVariancePercent(item)}`
                                  : isOnBudget
                                    ? 'On Budget'
                                    : '—'}
                            </span>
                          </VarianceTooltip>
                        )}
                      </div>
                    </div>

                    <div style={{
                      height: 6,
                      borderRadius: 3,
                      background: '#f1f5f9',
                      overflow: 'hidden',
                    }}>
                      <div style={{
                        height: '100%',
                        width: `${utilizationWidth}%`,
                        background: utilizationBarColor,
                        borderRadius: 3,
                        transition: 'width 1.2s ease-out',
                      }} />
                    </div>

                    <div style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      marginTop: 4,
                    }}>
                      <span style={{
                        fontSize: '0.58rem',
                        color: '#94a3b8',
                      }}>
                        Utilization
                      </span>

                      <span style={{
                        fontSize: '0.6rem',
                        fontWeight: 700,
                        color: statusColor,
                      }}>
                        {formatPercent(item.utilizationPct)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
