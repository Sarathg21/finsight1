
// import React, { useEffect, useRef, useState } from "react";
// import { createPortal } from "react-dom";
// import {
//     LineChart,
//     Target,
//     TrendingUp,
//     Percent,
//     BarChart3,
// } from "lucide-react";

// /* =========================================================
//    ANIMATED NUMBER
// ========================================================= */
// const AnimatedNumber = ({ value, formatter, duration = 900 }) => {
//     const [displayValue, setDisplayValue] = useState(0);
//     const animationFrameRef = useRef(null);
//     const previousValueRef = useRef(null);

//     useEffect(() => {
//         if (value === null || value === undefined || value === "") {
//             setDisplayValue(null);
//             previousValueRef.current = null;
//             return undefined;
//         }

//         const numericValue = Number(value);
//         if (!Number.isFinite(numericValue)) {
//             setDisplayValue(null);
//             previousValueRef.current = null;
//             return undefined;
//         }

//         if (animationFrameRef.current !== null) {
//             cancelAnimationFrame(animationFrameRef.current);
//         }

//         const startValue =
//             previousValueRef.current !== null &&
//                 Number.isFinite(Number(previousValueRef.current))
//                 ? Number(previousValueRef.current)
//                 : 0;
//         const startTime = performance.now();

//         const animate = (currentTime) => {
//             const progress = Math.min((currentTime - startTime) / duration, 1);
//             const easedProgress = 1 - Math.pow(1 - progress, 3);
//             const currentValue =
//                 startValue + (numericValue - startValue) * easedProgress;

//             setDisplayValue(currentValue);

//             if (progress < 1) {
//                 animationFrameRef.current = requestAnimationFrame(animate);
//             } else {
//                 setDisplayValue(numericValue);
//                 previousValueRef.current = numericValue;
//                 animationFrameRef.current = null;
//             }
//         };

//         animationFrameRef.current = requestAnimationFrame(animate);

//         return () => {
//             if (animationFrameRef.current !== null) {
//                 cancelAnimationFrame(animationFrameRef.current);
//                 animationFrameRef.current = null;
//             }
//         };
//     }, [value, duration]);

//     if (displayValue === null || displayValue === undefined) {
//         return <>—</>;
//     }

//     return <>{formatter(displayValue)}</>;
// };

// /* =========================================================
//    FORMATTERS
//    Currency inputs are expected to be raw amounts; display in millions.
// ========================================================= */
// const formatCurrency = (value, currency = "AED") => {
//     if (value === null || value === undefined || value === "") return "—";

//     const number = Number(value);
//     if (!Number.isFinite(number)) return "—";

//     return `${currency} ${(number / 1000000).toLocaleString("en-US", {
//         minimumFractionDigits: 2,
//         maximumFractionDigits: 2,
//     })}M`;
// };

// const formatCompactTarget = (value) => {
//     if (value === null || value === undefined || value === "") return "—";
//     const number = Number(value);
//     if (!Number.isFinite(number)) return "—";
//     return `${(number / 1000000).toLocaleString("en-US", {
//         minimumFractionDigits: 2,
//         maximumFractionDigits: 2,
//     })}M`;
// };

// const formatPercentage = (value, fractionDigits = 1) => {
//     if (value === null || value === undefined || value === "") return "—";

//     const number = Number(value);
//     if (!Number.isFinite(number)) return "—";

//     // Values from the OPEX API are already percentages; never multiply by 100.
//     return `${number.toFixed(fractionDigits)}%`;
// };

// /*
//  * The backend status is the source of truth for OPEX ratio availability.
//  * A missing status or an explicit unavailable status must not show a stale/
//  * placeholder numeric value. A numeric zero remains a valid available value.
//  */
// const isOpexRatioStatusAvailable = (status) => {
//     if (status === null || status === undefined || String(status).trim() === "") {
//         return false;
//     }

//     const normalizedStatus = String(status)
//         .trim()
//         .toUpperCase()
//         .replace(/[\s-]+/g, "_");

//     const unavailableStatuses = new Set([
//         "UNAVAILABLE",
//         "NOT_AVAILABLE",
//         "N/A",
//         "NA",
//         "MISSING",
//         "NO_DATA",
//         "NO_DATA_AVAILABLE",
//         "NOT_APPLICABLE",
//         "FALSE",
//     ]);

//     return !unavailableStatuses.has(normalizedStatus);
// };

// /* Backend percentage is displayed directly; no variance is calculated here. */
// const formatVariance = (value) => {
//     if (value === null || value === undefined || value === "") return "—";

//     const number = Number(value);
//     if (!Number.isFinite(number)) return "—";

//     const arrow = number < 0 ? "▼" : "▲";
//     return `${arrow} ${Math.abs(number).toFixed(2)}%`;
// };

// const formatRawValue = (value) => {
//     if (value === null || value === undefined || value === "") return "—";

//     const number = Number(value);
//     if (!Number.isFinite(number)) return String(value);

//     return number.toLocaleString("en-US", { maximumFractionDigits: 2 });
// };

// /* API status is authoritative. Sign is only the fallback. */
// const getVarianceStatusColor = (varianceStatus, varianceValue) => {
//     const status = String(varianceStatus ?? "").trim().toUpperCase();

//     if (status === "FAVOURABLE") return "#16A34A";
//     if (status === "UNFAVOURABLE") return "#DC2626";

//     if (varianceValue === null || varianceValue === undefined || varianceValue === "") {
//         return "#64748B";
//     }

//     const numericVariance = Number(varianceValue);
//     if (!Number.isFinite(numericVariance)) return "#64748B";
//     if (numericVariance < 0) return "#16A34A";
//     if (numericVariance > 0) return "#DC2626";

//     return "#64748B";
// };

// /* =========================================================
//    KPI CARD
// ========================================================= */
// function OpexKpiCard({
//     title,
//     value,
//     Icon,
//     iconColor,
//     iconBackground,
//     titleColor,
//     titleBackground,
//     showUnfavorable = false,
//     isPercentage = false,
//     percentageDecimals = 1,
//     reportingCurrency = "AED",
//     targetValue = null,
//     varianceValue = null,
//     varianceStatus = null,
//     showTargetVarianceRow = true,
//     showTooltip = true,
//     tooltipValueOnly = false,
// }) {
//     const [isHovered, setIsHovered] = useState(false);
//     const cardRef = useRef(null);
//     const tooltipRef = useRef(null);
//     const [tooltipPosition, setTooltipPosition] = useState({ bottom: 0, left: 0 });

//     const hasTarget =
//         targetValue !== null && targetValue !== undefined && targetValue !== "";
//     const hasVariance =
//         varianceValue !== null && varianceValue !== undefined && varianceValue !== "";

//     const varianceColor = getVarianceStatusColor(varianceStatus, varianceValue);
//     const normalizedStatus = String(varianceStatus ?? "").trim().toUpperCase();
//     const statusIndicatorColor =
//         normalizedStatus === "FAVOURABLE"
//             ? "#22C55E"
//             : normalizedStatus === "UNFAVOURABLE"
//                 ? "#EF4444"
//                 : varianceColor;

//     const modernCurrentValue = isPercentage
//         ? formatPercentage(value, percentageDecimals)
//         : formatCurrency(value, reportingCurrency);
//     const modernTargetValue = hasTarget
//         ? (isPercentage
//             ? formatPercentage(targetValue, percentageDecimals)
//             : formatCurrency(targetValue, reportingCurrency))
//         : "—";
//     const modernVarianceValue = hasVariance
//         ? formatVariance(varianceValue)
//         : "—";

//     const updateTooltipPosition = () => {
//         if (!cardRef.current) return;

//         const rect = cardRef.current.getBoundingClientRect();
//         const tooltipWidth = 255;
//         const horizontalPadding = 12;
//         const halfWidth = tooltipWidth / 2;
//         const left = Math.max(
//             horizontalPadding + halfWidth,
//             Math.min(
//                 rect.left + rect.width / 2,
//                 window.innerWidth - horizontalPadding - halfWidth
//             )
//         );

//         setTooltipPosition({
//             bottom: Math.max(12, window.innerHeight - rect.top + 10),
//             left,
//         });
//     };

//     useEffect(() => {
//         if (!isHovered) return undefined;

//         updateTooltipPosition();

//         const handlePositionUpdate = () => updateTooltipPosition();
//         window.addEventListener("resize", handlePositionUpdate);
//         window.addEventListener("scroll", handlePositionUpdate, true);

//         return () => {
//             window.removeEventListener("resize", handlePositionUpdate);
//             window.removeEventListener("scroll", handlePositionUpdate, true);
//         };
//     }, [isHovered]);

//     return (
//         <>
//             <div
//                 ref={cardRef}
//                 onMouseEnter={() => {
//                     if (!showTooltip) return;
//                     updateTooltipPosition();
//                     setIsHovered(true);
//                 }}
//                 onMouseLeave={() => setIsHovered(false)}
//                 style={{
//                     flex: "1 1 0",
//                     minWidth: 0,
//                     height: 94,
//                     minWidth: 0,
//                     background: iconBackground,
//                     border: `1px solid ${isHovered ? `${iconColor}35` : "transparent"}`,
//                     borderRadius: 12,
//                     boxSizing: "border-box",
//                     padding: "10px 11px",
//                     display: "flex",
//                     alignItems: "center",
//                     overflow: "visible",
//                     transform: isHovered ? "translateY(-3px)" : "translateY(0)",
//                     boxShadow: isHovered
//                         ? `0 10px 24px ${iconColor}25`
//                         : "0 2px 8px rgba(15, 23, 42, 0.05)",
//                     transition: "transform 220ms ease, box-shadow 220ms ease, border-color 220ms ease",
//                     position: "relative",
//                     zIndex: isHovered ? 20 : 1,
//                     cursor: "default",
//                 }}
//             >
//                 <div
//                     style={{
//                         width: 38,
//                         height: 38,
//                         minWidth: 38,
//                         borderRadius: "50%",
//                         background: iconBackground,
//                         display: "flex",
//                         alignItems: "center",
//                         justifyContent: "center",
//                         marginRight: 9,
//                         boxSizing: "border-box",
//                         color: iconColor,
//                     }}
//                 >
//                     <Icon size={21} strokeWidth={2.35} color={iconColor} />
//                 </div>

//                 <div
//                     style={{
//                         minWidth: 0,
//                         flex: 1,
//                         display: "flex",
//                         flexDirection: "column",
//                         justifyContent: "center",
//                         overflow: "hidden",
//                     }}
//                 >
//                     <div
//                         title={title}
//                         style={{
//                             color: titleColor,
//                             fontSize: 11.5,
//                             lineHeight: "14px",
//                             fontWeight: 700,
//                             whiteSpace: "nowrap",
//                             overflow: "hidden",
//                             textOverflow: "ellipsis",
//                             marginBottom: 2,
//                         }}
//                     >
//                         {title}
//                     </div>

//                     <div
//                         title={isPercentage ? formatPercentage(value, percentageDecimals) : formatCurrency(value, reportingCurrency)}
//                         style={{
//                             fontSize: 17,
//                             lineHeight: "21px",
//                             fontWeight: 800,
//                             color: "#0F172A",
//                             whiteSpace: "nowrap",
//                             overflow: "hidden",
//                             textOverflow: "ellipsis",
//                             letterSpacing: "-0.25px",
//                         }}
//                     >
//                         <AnimatedNumber
//                             value={value}
//                             formatter={
//                                 isPercentage
//                                     ? (animatedValue) => formatPercentage(animatedValue, percentageDecimals)
//                                     : (animatedValue) => formatCurrency(animatedValue, reportingCurrency)
//                             }
//                         />
//                     </div>

//                     {/* Target/variance strip is optional for target-only KPI cards. */}
//                     {showTargetVarianceRow && (
//                         <div
//                             style={{
//                                 display: "flex",
//                                 alignItems: "center",
//                                 gap: 5,
//                                 marginTop: 3,
//                                 padding: "3px 5px",
//                                 borderRadius: 5,
//                                 background: "rgba(255,255,255,0.68)",
//                                 fontSize: 9.5,
//                                 lineHeight: "12px",
//                                 fontWeight: 600,
//                                 width: "100%",
//                                 minWidth: 0,
//                                 maxWidth: "100%",
//                                 boxSizing: "border-box",
//                                 overflow: "hidden",
//                             }}
//                         >
//                             <span
//                                 title={hasTarget
//                                     ? `Target: ${isPercentage
//                                         ? formatPercentage(targetValue, percentageDecimals)
//                                         : formatCurrency(targetValue, reportingCurrency)}`
//                                     : "Target: —"}
//                                 style={{
//                                     color: "#64748B",
//                                     flex: "1 1 auto",
//                                     minWidth: 0,
//                                     overflow: "hidden",
//                                     textOverflow: "ellipsis",
//                                     whiteSpace: "nowrap",
//                                     fontSize: 9.5,
//                                     fontWeight: 600,
//                                 }}
//                             >
//                                 Target: {hasTarget
//                                     ? (isPercentage
//                                         ? formatPercentage(targetValue, percentageDecimals)
//                                         : formatCompactTarget(targetValue))
//                                     : "—"}
//                             </span>

//                             <span
//                                 title={hasVariance ? `Variance: ${formatVariance(varianceValue)}` : "Variance: —"}
//                                 style={{
//                                     color: varianceColor,
//                                     fontWeight: 700,
//                                     flex: "0 0 auto",
//                                     whiteSpace: "nowrap",
//                                     fontSize: 9.5,
//                                 }}
//                             >
//                                 {formatVariance(varianceValue)}
//                             </span>
//                         </div>
//                     )}

//                     {showUnfavorable && (
//                         <div
//                             style={{
//                                 marginTop: 2,
//                                 fontSize: 9,
//                                 lineHeight: "11px",
//                                 fontWeight: 600,
//                                 color: varianceColor,
//                                 whiteSpace: "nowrap",
//                             }}
//                         >
//                             Unfavorable
//                         </div>
//                     )}
//                 </div>
//             </div>

//             {showTooltip && typeof document !== "undefined" &&
//                 createPortal(
//                     <div
//                         ref={tooltipRef}
//                         style={{
//                             position: "fixed",
//                             bottom: tooltipPosition.bottom,
//                             left: tooltipPosition.left,
//                             transform: isHovered
//                                 ? "translate(-50%, 0)"
//                                 : "translate(-50%, 8px)",
//                             width: 255,
//                             maxWidth: "calc(100vw - 24px)",
//                             padding: 14,
//                             borderRadius: 13,
//                             background: "linear-gradient(145deg, rgba(15, 23, 42, 0.98), rgba(30, 41, 59, 0.98))",
//                             border: "1px solid rgba(255, 255, 255, 0.10)",
//                             boxShadow: "0 20px 45px rgba(15, 23, 42, 0.32), 0 5px 15px rgba(15, 23, 42, 0.18)",
//                             backdropFilter: "blur(12px)",
//                             WebkitBackdropFilter: "blur(12px)",
//                             color: "#FFFFFF",
//                             opacity: isHovered ? 1 : 0,
//                             visibility: isHovered ? "visible" : "hidden",
//                             pointerEvents: "none",
//                             transition: "opacity 180ms ease, transform 180ms ease, visibility 180ms ease",
//                             zIndex: 100000,
//                             boxSizing: "border-box",
//                             fontFamily: "inherit",
//                         }}
//                     >
//                         <div
//                             style={{
//                                 position: "absolute",
//                                 top: 0,
//                                 left: 16,
//                                 right: 16,
//                                 height: 2,
//                                 borderRadius: "0 0 4px 4px",
//                                 background: `linear-gradient(90deg, ${iconColor}, ${statusIndicatorColor})`,
//                             }}
//                         />

//                         <div
//                             style={{
//                                 display: "flex",
//                                 alignItems: "center",
//                                 gap: 9,
//                                 marginBottom: 11,
//                                 paddingTop: 2,
//                             }}
//                         >
//                             <div
//                                 style={{
//                                     width: 28,
//                                     height: 28,
//                                     minWidth: 28,
//                                     borderRadius: 8,
//                                     display: "flex",
//                                     alignItems: "center",
//                                     justifyContent: "center",
//                                     background: `${iconColor}20`,
//                                     border: `1px solid ${iconColor}35`,
//                                     color: iconColor,
//                                 }}
//                             >
//                                 <Icon size={15} strokeWidth={2.3} color={iconColor} />
//                             </div>

//                             <div style={{ minWidth: 0, flex: 1 }}>
//                                 <div
//                                     style={{
//                                         fontSize: 11.5,
//                                         lineHeight: "15px",
//                                         fontWeight: 800,
//                                         color: "#FFFFFF",
//                                         whiteSpace: "nowrap",
//                                         overflow: "hidden",
//                                         textOverflow: "ellipsis",
//                                     }}
//                                 >
//                                     {title}
//                                 </div>
//                             </div>

//                             <div
//                                 style={{
//                                     width: 8,
//                                     height: 8,
//                                     minWidth: 8,
//                                     borderRadius: "50%",
//                                     background: statusIndicatorColor,
//                                     boxShadow: `0 0 0 4px ${statusIndicatorColor}20`,
//                                 }}
//                             />
//                         </div>

//                         <div
//                             style={{
//                                 padding: "10px 11px",
//                                 marginBottom: 8,
//                                 borderRadius: 9,
//                                 background: "rgba(255, 255, 255, 0.07)",
//                                 border: "1px solid rgba(255, 255, 255, 0.07)",
//                             }}
//                         >
//                             <div
//                                 style={{
//                                     fontSize: 8.5,
//                                     fontWeight: 700,
//                                     color: "#94A3B8",
//                                     textTransform: "uppercase",
//                                     letterSpacing: "0.5px",
//                                     marginBottom: 3,
//                                 }}
//                             >
//                                 Current Value
//                             </div>
//                             <div
//                                 style={{
//                                     fontSize: 17,
//                                     lineHeight: "21px",
//                                     fontWeight: 800,
//                                     color: "#FFFFFF",
//                                     letterSpacing: "-0.3px",
//                                     overflowWrap: "anywhere",
//                                 }}
//                             >
//                                 {modernCurrentValue}
//                             </div>
//                         </div>

//                         {!tooltipValueOnly && (
//                             <div
//                                 style={{
//                                     display: "grid",
//                                     gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)",
//                                     gap: 7,
//                                     marginBottom: 8,
//                                 }}
//                             >
//                                 <div
//                                     style={{
//                                         padding: "8px 9px",
//                                         borderRadius: 8,
//                                         background: "rgba(255, 255, 255, 0.045)",
//                                         border: "1px solid rgba(255, 255, 255, 0.055)",
//                                         minWidth: 0,
//                                     }}
//                                 >
//                                     <div
//                                         style={{
//                                             fontSize: 8,
//                                             fontWeight: 700,
//                                             color: "#94A3B8",
//                                             textTransform: "uppercase",
//                                             letterSpacing: "0.4px",
//                                             marginBottom: 4,
//                                         }}
//                                     >
//                                         Target
//                                     </div>
//                                     <div
//                                         title={modernTargetValue}
//                                         style={{
//                                             fontSize: 10.5,
//                                             fontWeight: 700,
//                                             color: "#E2E8F0",
//                                             whiteSpace: "normal",
//                                             overflowWrap: "anywhere",
//                                         }}
//                                     >
//                                         {modernTargetValue}
//                                     </div>
//                                 </div>

//                                 <div
//                                     style={{
//                                         padding: "8px 9px",
//                                         borderRadius: 8,
//                                         background: `${varianceColor}12`,
//                                         border: `1px solid ${varianceColor}25`,
//                                         minWidth: 0,
//                                     }}
//                                 >
//                                     <div
//                                         style={{
//                                             fontSize: 8,
//                                             fontWeight: 700,
//                                             color: "#94A3B8",
//                                             textTransform: "uppercase",
//                                             letterSpacing: "0.4px",
//                                             marginBottom: 4,
//                                         }}
//                                     >
//                                         Variance
//                                     </div>
//                                     <div
//                                         style={{
//                                             fontSize: 10.5,
//                                             fontWeight: 800,
//                                             color: varianceColor,
//                                             whiteSpace: "nowrap",
//                                         }}
//                                     >
//                                         {modernVarianceValue}
//                                     </div>
//                                 </div>
//                             </div>
//                         )}
//                     </div>,
//                     document.body
//                 )}
//         </>
//     );
// }

// /* =========================================================
//    MAIN COMPONENT
// ========================================================= */
// export default function OperatingExpenseSummary({
//     data = {},
//     reportingCurrency = "AED",
// }) {
//     const kpiData = {
//         actualPTD:
//             data.actual_ptd ??
//             data.actual_ptd_aed ??
//             data.actualPTD ??
//             null,

//         targetPTD:
//             data.target_ptd ??
//             data.target_ptd_aed ??
//             data.targetPTD ??
//             null,

//         variancePTD:
//             data.variance_ptd ??
//             data.variance_ptd_aed ??
//             data.variancePTD ??
//             null,

//         /* API percentage is used directly; no frontend calculation. */
//         variancePTDPercent:
//             data.variance_ptd_pct ??
//             data.variancePTDPercent ??
//             null,

//         variancePTDStatus:
//             data.variance_ptd_status ??
//             data.variancePTDStatus ??
//             null,

//         actualYTD:
//             data.actual_ytd ??
//             data.actual_ytd_aed ??
//             data.actualYTD ??
//             null,

//         targetYTD:
//             data.target_ytd ??
//             data.target_ytd_aed ??
//             data.targetYTD ??
//             null,

//         varianceYTD:
//             data.variance_ytd ??
//             data.variance_ytd_aed ??
//             data.varianceYTD ??
//             null,

//         /* API percentage is used directly; no frontend calculation. */
//         varianceYTDPercent:
//             data.variance_ytd_pct ??
//             data.varianceYTDPercent ??
//             null,

//         varianceYTDStatus:
//             data.variance_ytd_status ??
//             data.varianceYTDStatus ??
//             null,

//         // The API values are already percentages. Status controls availability.
//         // Nullish coalescing preserves 0.00% as a valid value.
//         actualOpexRatioYTDStatus:
//             data.actual_opex_ratio_ytd_status ??
//             data.actualOpexRatioYTDStatus ?? null,
//         actualOpexRatioYTD:
//             isOpexRatioStatusAvailable(
//                 data.actual_opex_ratio_ytd_status ?? data.actualOpexRatioYTDStatus
//             )
//                 ? (data.actual_opex_ratio_ytd_pct ?? data.actualOpexRatioYTD ?? null)
//                 : null,
//         targetOpexRatioYTDStatus:
//             data.target_opex_ratio_ytd_status ??
//             data.targetOpexRatioYTDStatus ?? null,
//         targetOpexRatioYTD:
//             isOpexRatioStatusAvailable(
//                 data.target_opex_ratio_ytd_status ?? data.targetOpexRatioYTDStatus
//             )
//                 ? (data.target_opex_ratio_ytd_pct ?? data.targetOpexRatioYTD ?? null)
//                 : null,
//     };

//     return (
//         <>
//             <style>{`
//           @media (max-width: 1180px) { .opex-summary-kpi-grid { grid-template-columns: repeat(3, minmax(0, 1fr)) !important; } }
//           @media (max-width: 760px) { .opex-summary-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; } }
//           @media (max-width: 480px) { .opex-summary-kpi-grid { grid-template-columns: minmax(0, 1fr) !important; } }
//         `}</style>
//             <div
//                 style={{
//                     width: "100%",
//                     background: "#F8FAFC",
//                     border: "none",
//                     borderRadius: 10,
//                     boxSizing: "border-box",
//                     overflow: "visible",
//                 }}
//             >
//                 <div
//                     style={{
//                         minHeight: 38,
//                         display: "flex",
//                         alignItems: "center",
//                         justifyContent: "space-between",
//                         padding: "0 9px",
//                         boxSizing: "border-box",
//                         background: "#F8FAFC",
//                     }}
//                 >
//                     <h3
//                         style={{
//                             margin: 0,
//                             fontSize: 13,
//                             lineHeight: "15px",
//                             fontWeight: 700,
//                             color: "#0F172A",
//                             whiteSpace: "nowrap",
//                         }}
//                     >
//                         Operating Expense Summary
//                     </h3>
//                 </div>


//                 <div
//                     className="opex-summary-kpi-grid"
//                     style={{
//                         width: "100%",
//                         display: "grid",
//                         gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
//                         alignItems: "stretch",
//                         gap: 9,
//                         padding: 7,
//                         boxSizing: "border-box",
//                         overflow: "visible",
//                         background: "#F8FAFC",
//                     }}
//                 >
//                     {/* Row 1 — Actual PTD, Actual YTD, Variance PTD,
//         Variance PTD %, Actual OPEX Ratio YTD */}
//                     <OpexKpiCard
//                         title="Actual PTD"
//                         value={kpiData.actualPTD}
//                         Icon={LineChart}
//                         iconColor="#2563EB"
//                         iconBackground="#EFF6FF"
//                         titleColor="#2563EB"
//                         titleBackground="#EFF4FF"
//                         reportingCurrency={reportingCurrency}
//                         targetValue={kpiData.targetPTD}
//                         varianceValue={kpiData.variancePTDPercent}
//                         varianceStatus={kpiData.variancePTDStatus}
//                     />

//                     <OpexKpiCard
//                         title="Actual YTD"
//                         value={kpiData.actualYTD}
//                         Icon={BarChart3}
//                         iconColor="#0891B2"
//                         iconBackground="#ECFEFF"
//                         titleColor="#0891B2"
//                         titleBackground="#EFFBFC"
//                         reportingCurrency={reportingCurrency}
//                         targetValue={kpiData.targetYTD}
//                         varianceValue={kpiData.varianceYTDPercent}
//                         varianceStatus={kpiData.varianceYTDStatus}
//                     />

//                     <OpexKpiCard
//                         title="Variance PTD"
//                         value={kpiData.variancePTD}
//                         Icon={TrendingUp}
//                         iconColor="#F97316"
//                         iconBackground="#FFF7ED"
//                         titleColor="#EA580C"
//                         titleBackground="#FFF6E9"
//                         reportingCurrency={reportingCurrency}
//                         targetValue={kpiData.targetPTD}
//                         varianceValue={kpiData.variancePTDPercent}
//                         varianceStatus={kpiData.variancePTDStatus}
//                     />

//                     <OpexKpiCard
//                         title="Variance PTD %"
//                         value={kpiData.variancePTDPercent}
//                         Icon={Percent}
//                         iconColor="#DB2777"
//                         iconBackground="#FDF2F8"
//                         titleColor="#DB2777"
//                         titleBackground="#FFF1F5"
//                         isPercentage
//                         reportingCurrency={reportingCurrency}
//                         targetValue={null}
//                         varianceValue={kpiData.variancePTDPercent}
//                         varianceStatus={kpiData.variancePTDStatus}
//                     />

//                     <OpexKpiCard
//                         title="Actual OPEX Ratio YTD"
//                         value={kpiData.actualOpexRatioYTD}
//                         Icon={BarChart3}
//                         iconColor="#6D28D9"
//                         iconBackground="#F5F3FF"
//                         titleColor="#6D28D9"
//                         titleBackground="#F5F3FF"
//                         isPercentage
//                         percentageDecimals={2}
//                         reportingCurrency={reportingCurrency}
//                         targetValue={kpiData.targetOpexRatioYTD}
//                         varianceStatus={kpiData.actualOpexRatioYTDStatus}
//                     />

//                     {/* Target-only cards: intentionally hide the lower Target/Variance strip
//         and the custom hover tooltip on these three cards only. */}
//                     {/* Row 2 — Target PTD, Target YTD, Variance YTD,
//         Variance YTD %, Target OPEX Ratio YTD */}
//                     <OpexKpiCard
//                         title="Target PTD"
//                         value={kpiData.targetPTD}
//                         Icon={Target}
//                         iconColor="#16A34A"
//                         iconBackground="#ECFDF3"
//                         titleColor="#16A34A"
//                         titleBackground="#F0FBF3"
//                         reportingCurrency={reportingCurrency}
//                         targetValue={kpiData.targetPTD}
//                         varianceValue={kpiData.variancePTDPercent}
//                         varianceStatus={kpiData.variancePTDStatus}
//                         showTargetVarianceRow={false}
//                         tooltipValueOnly={true}
//                     />

//                     <OpexKpiCard
//                         title="Target YTD"
//                         value={kpiData.targetYTD}
//                         Icon={Target}
//                         iconColor="#7C3AED"
//                         iconBackground="#F5F3FF"
//                         titleColor="#7C3AED"
//                         titleBackground="#F5F3FF"
//                         reportingCurrency={reportingCurrency}
//                         targetValue={kpiData.targetYTD}
//                         varianceValue={kpiData.varianceYTDPercent}
//                         varianceStatus={kpiData.varianceYTDStatus}
//                         showTargetVarianceRow={false}
//                         tooltipValueOnly={true}
//                     />

//                     <OpexKpiCard
//                         title="Variance YTD"
//                         value={kpiData.varianceYTD}
//                         Icon={TrendingUp}
//                         iconColor="#F97316"
//                         iconBackground="#FFF7ED"
//                         titleColor="#EA580C"
//                         titleBackground="#FFF6E9"
//                         reportingCurrency={reportingCurrency}
//                         targetValue={kpiData.targetYTD}
//                         varianceValue={kpiData.varianceYTDPercent}
//                         varianceStatus={kpiData.varianceYTDStatus}
//                     />

//                     <OpexKpiCard
//                         title="Variance YTD %"
//                         value={kpiData.varianceYTDPercent}
//                         Icon={Percent}
//                         iconColor="#DB2777"
//                         iconBackground="#FDF2F8"
//                         titleColor="#DB2777"
//                         titleBackground="#FFF1F5"
//                         isPercentage
//                         reportingCurrency={reportingCurrency}
//                         targetValue={null}
//                         varianceValue={kpiData.varianceYTDPercent}
//                         varianceStatus={kpiData.varianceYTDStatus}
//                     />

//                     <OpexKpiCard
//                         title="Target OPEX Ratio YTD"
//                         value={kpiData.targetOpexRatioYTD}
//                         Icon={BarChart3}
//                         iconColor="#7C3AED"
//                         iconBackground="#F5F3FF"
//                         titleColor="#7C3AED"
//                         titleBackground="#F5F3FF"
//                         isPercentage
//                         percentageDecimals={2}
//                         reportingCurrency={reportingCurrency}
//                         targetValue={kpiData.targetOpexRatioYTD}
//                         varianceStatus={kpiData.targetOpexRatioYTDStatus}
//                         showTargetVarianceRow={false}
//                         tooltipValueOnly={true}
//                     />
//                 </div>

//             </div>
//         </>
//     );
// }




import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
    LineChart,
    Target,
    TrendingUp,
    Percent,
    BarChart3,
} from "lucide-react";

/* =========================================================
   ANIMATED NUMBER
========================================================= */
const AnimatedNumber = ({ value, formatter, duration = 900 }) => {
    const [displayValue, setDisplayValue] = useState(0);
    const animationFrameRef = useRef(null);
    const previousValueRef = useRef(null);

    useEffect(() => {
        if (value === null || value === undefined || value === "") {
            setDisplayValue(null);
            previousValueRef.current = null;
            return undefined;
        }

        const numericValue = Number(value);
        if (!Number.isFinite(numericValue)) {
            setDisplayValue(null);
            previousValueRef.current = null;
            return undefined;
        }

        if (animationFrameRef.current !== null) {
            cancelAnimationFrame(animationFrameRef.current);
        }

        const startValue =
            previousValueRef.current !== null &&
                Number.isFinite(Number(previousValueRef.current))
                ? Number(previousValueRef.current)
                : 0;
        const startTime = performance.now();

        const animate = (currentTime) => {
            const progress = Math.min((currentTime - startTime) / duration, 1);
            const easedProgress = 1 - Math.pow(1 - progress, 3);
            const currentValue =
                startValue + (numericValue - startValue) * easedProgress;

            setDisplayValue(currentValue);

            if (progress < 1) {
                animationFrameRef.current = requestAnimationFrame(animate);
            } else {
                setDisplayValue(numericValue);
                previousValueRef.current = numericValue;
                animationFrameRef.current = null;
            }
        };

        animationFrameRef.current = requestAnimationFrame(animate);

        return () => {
            if (animationFrameRef.current !== null) {
                cancelAnimationFrame(animationFrameRef.current);
                animationFrameRef.current = null;
            }
        };
    }, [value, duration]);

    if (displayValue === null || displayValue === undefined) {
        return <>—</>;
    }

    return <>{formatter(displayValue)}</>;
};

/* =========================================================
   FORMATTERS
   Currency inputs are expected to be raw amounts; display in millions.
========================================================= */
const formatCurrency = (value, currency = "AED") => {
    if (value === null || value === undefined || value === "") return "—";

    const number = Number(value);
    if (!Number.isFinite(number)) return "—";

    return `${currency} ${(number / 1000000).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}M`;
};

const formatCompactTarget = (value) => {
    if (value === null || value === undefined || value === "") return "—";
    const number = Number(value);
    if (!Number.isFinite(number)) return "—";
    return `${(number / 1000000).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}M`;
};

const formatPercentage = (value, fractionDigits = 1) => {
    if (value === null || value === undefined || value === "") return "—";

    const number = Number(value);
    if (!Number.isFinite(number)) return "—";

    // Values from the OPEX API are already percentages; never multiply by 100.
    return `${number.toFixed(fractionDigits)}%`;
};

/*
 * The backend status is the source of truth for OPEX ratio availability.
 * A missing status or an explicit unavailable status must not show a stale/
 * placeholder numeric value. A numeric zero remains a valid available value.
 */
const isOpexRatioStatusAvailable = (status) => {
    if (status === null || status === undefined || String(status).trim() === "") {
        return false;
    }

    const normalizedStatus = String(status)
        .trim()
        .toUpperCase()
        .replace(/[\s-]+/g, "_");

    const unavailableStatuses = new Set([
        "UNAVAILABLE",
        "NOT_AVAILABLE",
        "N/A",
        "NA",
        "MISSING",
        "NO_DATA",
        "NO_DATA_AVAILABLE",
        "NOT_APPLICABLE",
        "FALSE",
    ]);

    return !unavailableStatuses.has(normalizedStatus);
};

/* Backend percentage is displayed directly; no variance is calculated here. */
const formatVariance = (value) => {
    if (value === null || value === undefined || value === "") return "—";

    const number = Number(value);
    if (!Number.isFinite(number)) return "—";

    const arrow = number < 0 ? "▼" : "▲";
    return `${arrow} ${Math.abs(number).toFixed(2)}%`;
};

const formatRawValue = (value) => {
    if (value === null || value === undefined || value === "") return "—";

    const number = Number(value);
    if (!Number.isFinite(number)) return String(value);

    return number.toLocaleString("en-US", { maximumFractionDigits: 2 });
};

/* API status is authoritative. Sign is only the fallback. */
const getVarianceStatusColor = (varianceStatus, varianceValue) => {
    const status = String(varianceStatus ?? "").trim().toUpperCase();

    if (status === "FAVOURABLE") return "#16A34A";
    if (status === "UNFAVOURABLE") return "#DC2626";

    if (varianceValue === null || varianceValue === undefined || varianceValue === "") {
        return "#64748B";
    }

    const numericVariance = Number(varianceValue);
    if (!Number.isFinite(numericVariance)) return "#64748B";
    if (numericVariance < 0) return "#16A34A";
    if (numericVariance > 0) return "#DC2626";

    return "#64748B";
};

/* =========================================================
   DATA ENTRY IN-PROGRESS BANNER
   Visible for the selected reporting month through the 9th
   of the following month; hidden from the 10th onward.
========================================================= */
const getOperatingPeriodMonth = (period) => {
    if (period === null || period === undefined || period === "") return -1;
    const value = String(period).trim();
    const match = value.match(/^([A-Za-z]{3,})/);
    if (!match) return -1;
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
        "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return months.findIndex((month) =>
        month.toLowerCase() === match[1].slice(0, 3).toLowerCase()
    );
};

const isOperatingDataEntryInProgress = (period, year, now = new Date()) => {
    const monthIndex = getOperatingPeriodMonth(period);
    const reportingYear = Number(year);
    if (monthIndex < 0 || !Number.isInteger(reportingYear) ||
        reportingYear < 1000 || reportingYear > 9999) return false;

    const showFrom = new Date(reportingYear, monthIndex, 1, 0, 0, 0, 0);
    const hideFrom = new Date(reportingYear, monthIndex + 1, 10, 0, 0, 0, 0);
    return now >= showFrom && now < hideFrom;
};

function DataEntryProgressBanner({ period, year }) {
    const [now, setNow] = useState(() => new Date());

    // Re-check periodically so the banner disappears at midnight on the 10th
    // even if the dashboard remains open.
    useEffect(() => {
        const timer = window.setInterval(() => setNow(new Date()), 30 * 1000);
        return () => window.clearInterval(timer);
    }, []);

    if (!isOperatingDataEntryInProgress(period, year, now)) return null;

    return (
        <div
            className="opex-data-entry-banner"
            role="status"
            aria-live="polite"
            aria-label={`Data entry is in progress for ${period} ${year}`}
        >
            <span className="opex-data-entry-dot" aria-hidden="true" />
            <span>DATA ENTRY IS IN PROGRESS</span>
            <span className="opex-data-entry-dot" aria-hidden="true" />
        </div>
    );
}

/* =========================================================
   KPI CARD
========================================================= */
function OpexKpiCard({
    title,
    value,
    Icon,
    iconColor,
    iconBackground,
    titleColor,
    titleBackground,
    showUnfavorable = false,
    isPercentage = false,
    percentageDecimals = 1,
    reportingCurrency = "AED",
    targetValue = null,
    varianceValue = null,
    varianceStatus = null,
    showTargetVarianceRow = true,
    showTooltip = true,
    tooltipValueOnly = false,
}) {
    const [isHovered, setIsHovered] = useState(false);
    const cardRef = useRef(null);
    const tooltipRef = useRef(null);
    const [tooltipPosition, setTooltipPosition] = useState({ bottom: 0, left: 0 });

    const hasTarget =
        targetValue !== null && targetValue !== undefined && targetValue !== "";
    const hasVariance =
        varianceValue !== null && varianceValue !== undefined && varianceValue !== "";

    const varianceColor = getVarianceStatusColor(varianceStatus, varianceValue);
    const normalizedStatus = String(varianceStatus ?? "").trim().toUpperCase();
    const statusIndicatorColor =
        normalizedStatus === "FAVOURABLE"
            ? "#22C55E"
            : normalizedStatus === "UNFAVOURABLE"
                ? "#EF4444"
                : varianceColor;

    const modernCurrentValue = isPercentage
        ? formatPercentage(value, percentageDecimals)
        : formatCurrency(value, reportingCurrency);
    const modernTargetValue = hasTarget
        ? (isPercentage
            ? formatPercentage(targetValue, percentageDecimals)
            : formatCurrency(targetValue, reportingCurrency))
        : "—";
    const modernVarianceValue = hasVariance
        ? formatVariance(varianceValue)
        : "—";

    const updateTooltipPosition = () => {
        if (!cardRef.current) return;

        const rect = cardRef.current.getBoundingClientRect();
        const tooltipWidth = 255;
        const horizontalPadding = 12;
        const halfWidth = tooltipWidth / 2;
        const left = Math.max(
            horizontalPadding + halfWidth,
            Math.min(
                rect.left + rect.width / 2,
                window.innerWidth - horizontalPadding - halfWidth
            )
        );

        setTooltipPosition({
            bottom: Math.max(12, window.innerHeight - rect.top + 10),
            left,
        });
    };

    useEffect(() => {
        if (!isHovered) return undefined;

        updateTooltipPosition();

        const handlePositionUpdate = () => updateTooltipPosition();
        window.addEventListener("resize", handlePositionUpdate);
        window.addEventListener("scroll", handlePositionUpdate, true);

        return () => {
            window.removeEventListener("resize", handlePositionUpdate);
            window.removeEventListener("scroll", handlePositionUpdate, true);
        };
    }, [isHovered]);

    return (
        <>
            <div
                ref={cardRef}
                onMouseEnter={() => {
                    if (!showTooltip) return;
                    updateTooltipPosition();
                    setIsHovered(true);
                }}
                onMouseLeave={() => setIsHovered(false)}
                style={{
                    flex: "1 1 0",
                    minWidth: 0,
                    height: 94,
                    background: iconBackground,
                    border: `1px solid ${isHovered ? `${iconColor}35` : "transparent"}`,
                    borderRadius: 12,
                    boxSizing: "border-box",
                    padding: "10px 11px",
                    display: "flex",
                    alignItems: "center",
                    overflow: "visible",
                    transform: isHovered ? "translateY(-3px)" : "translateY(0)",
                    boxShadow: isHovered
                        ? `0 10px 24px ${iconColor}25`
                        : "0 2px 8px rgba(15, 23, 42, 0.05)",
                    transition: "transform 220ms ease, box-shadow 220ms ease, border-color 220ms ease",
                    position: "relative",
                    zIndex: isHovered ? 20 : 1,
                    cursor: "default",
                }}
            >
                <div
                    style={{
                        width: 38,
                        height: 38,
                        minWidth: 38,
                        borderRadius: "50%",
                        background: iconBackground,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        marginRight: 9,
                        boxSizing: "border-box",
                        color: iconColor,
                    }}
                >
                    <Icon size={21} strokeWidth={2.35} color={iconColor} />
                </div>

                <div
                    style={{
                        minWidth: 0,
                        flex: 1,
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "center",
                        overflow: "hidden",
                    }}
                >
                    <div
                        title={title}
                        style={{
                            color: titleColor,
                            fontSize: 11.5,
                            lineHeight: "14px",
                            fontWeight: 700,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            marginBottom: 2,
                        }}
                    >
                        {title}
                    </div>

                    <div
                        title={isPercentage ? formatPercentage(value, percentageDecimals) : formatCurrency(value, reportingCurrency)}
                        style={{
                            fontSize: 17,
                            lineHeight: "21px",
                            fontWeight: 800,
                            color: "#0F172A",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            letterSpacing: "-0.25px",
                        }}
                    >
                        <AnimatedNumber
                            value={value}
                            formatter={
                                isPercentage
                                    ? (animatedValue) => formatPercentage(animatedValue, percentageDecimals)
                                    : (animatedValue) => formatCurrency(animatedValue, reportingCurrency)
                            }
                        />
                    </div>

                    {/* Target/variance strip is optional for target-only KPI cards. */}
                    {showTargetVarianceRow && (
                        <div
                            style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 5,
                                marginTop: 3,
                                padding: "3px 5px",
                                borderRadius: 5,
                                background: "rgba(255,255,255,0.68)",
                                fontSize: 9.5,
                                lineHeight: "12px",
                                fontWeight: 600,
                                width: "100%",
                                minWidth: 0,
                                maxWidth: "100%",
                                boxSizing: "border-box",
                                overflow: "hidden",
                            }}
                        >
                            <span
                                title={hasTarget
                                    ? `Target: ${isPercentage
                                        ? formatPercentage(targetValue, percentageDecimals)
                                        : formatCurrency(targetValue, reportingCurrency)}`
                                    : "Target: —"}
                                style={{
                                    color: "#64748B",
                                    flex: "1 1 auto",
                                    minWidth: 0,
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                    whiteSpace: "nowrap",
                                    fontSize: 9.5,
                                    fontWeight: 600,
                                }}
                            >
                                Target: {hasTarget
                                    ? (isPercentage
                                        ? formatPercentage(targetValue, percentageDecimals)
                                        : formatCompactTarget(targetValue))
                                    : "—"}
                            </span>

                            <span
                                title={hasVariance ? `Variance: ${formatVariance(varianceValue)}` : "Variance: —"}
                                style={{
                                    color: varianceColor,
                                    fontWeight: 700,
                                    flex: "0 0 auto",
                                    whiteSpace: "nowrap",
                                    fontSize: 9.5,
                                }}
                            >
                                {formatVariance(varianceValue)}
                            </span>
                        </div>
                    )}

                    {showUnfavorable && (
                        <div
                            style={{
                                marginTop: 2,
                                fontSize: 9,
                                lineHeight: "11px",
                                fontWeight: 600,
                                color: varianceColor,
                                whiteSpace: "nowrap",
                            }}
                        >
                            Unfavorable
                        </div>
                    )}
                </div>
            </div>

            {showTooltip && typeof document !== "undefined" &&
                createPortal(
                    <div
                        ref={tooltipRef}
                        style={{
                            position: "fixed",
                            bottom: tooltipPosition.bottom,
                            left: tooltipPosition.left,
                            transform: isHovered
                                ? "translate(-50%, 0)"
                                : "translate(-50%, 8px)",
                            width: 255,
                            maxWidth: "calc(100vw - 24px)",
                            padding: 14,
                            borderRadius: 13,
                            background: "linear-gradient(145deg, rgba(15, 23, 42, 0.98), rgba(30, 41, 59, 0.98))",
                            border: "1px solid rgba(255, 255, 255, 0.10)",
                            boxShadow: "0 20px 45px rgba(15, 23, 42, 0.32), 0 5px 15px rgba(15, 23, 42, 0.18)",
                            backdropFilter: "blur(12px)",
                            WebkitBackdropFilter: "blur(12px)",
                            color: "#FFFFFF",
                            opacity: isHovered ? 1 : 0,
                            visibility: isHovered ? "visible" : "hidden",
                            pointerEvents: "none",
                            transition: "opacity 180ms ease, transform 180ms ease, visibility 180ms ease",
                            zIndex: 100000,
                            boxSizing: "border-box",
                            fontFamily: "inherit",
                        }}
                    >
                        <div
                            style={{
                                position: "absolute",
                                top: 0,
                                left: 16,
                                right: 16,
                                height: 2,
                                borderRadius: "0 0 4px 4px",
                                background: `linear-gradient(90deg, ${iconColor}, ${statusIndicatorColor})`,
                            }}
                        />

                        <div
                            style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 9,
                                marginBottom: 11,
                                paddingTop: 2,
                            }}
                        >
                            <div
                                style={{
                                    width: 28,
                                    height: 28,
                                    minWidth: 28,
                                    borderRadius: 8,
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    background: `${iconColor}20`,
                                    border: `1px solid ${iconColor}35`,
                                    color: iconColor,
                                }}
                            >
                                <Icon size={15} strokeWidth={2.3} color={iconColor} />
                            </div>

                            <div style={{ minWidth: 0, flex: 1 }}>
                                <div
                                    style={{
                                        fontSize: 11.5,
                                        lineHeight: "15px",
                                        fontWeight: 800,
                                        color: "#FFFFFF",
                                        whiteSpace: "nowrap",
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                    }}
                                >
                                    {title}
                                </div>
                            </div>

                            <div
                                style={{
                                    width: 8,
                                    height: 8,
                                    minWidth: 8,
                                    borderRadius: "50%",
                                    background: statusIndicatorColor,
                                    boxShadow: `0 0 0 4px ${statusIndicatorColor}20`,
                                }}
                            />
                        </div>

                        <div
                            style={{
                                padding: "10px 11px",
                                marginBottom: 8,
                                borderRadius: 9,
                                background: "rgba(255, 255, 255, 0.07)",
                                border: "1px solid rgba(255, 255, 255, 0.07)",
                            }}
                        >
                            <div
                                style={{
                                    fontSize: 8.5,
                                    fontWeight: 700,
                                    color: "#94A3B8",
                                    textTransform: "uppercase",
                                    letterSpacing: "0.5px",
                                    marginBottom: 3,
                                }}
                            >
                                Current Value
                            </div>
                            <div
                                style={{
                                    fontSize: 17,
                                    lineHeight: "21px",
                                    fontWeight: 800,
                                    color: "#FFFFFF",
                                    letterSpacing: "-0.3px",
                                    overflowWrap: "anywhere",
                                }}
                            >
                                {modernCurrentValue}
                            </div>
                        </div>

                        {!tooltipValueOnly && (
                            <div
                                style={{
                                    display: "grid",
                                    gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)",
                                    gap: 7,
                                    marginBottom: 8,
                                }}
                            >
                                <div
                                    style={{
                                        padding: "8px 9px",
                                        borderRadius: 8,
                                        background: "rgba(255, 255, 255, 0.045)",
                                        border: "1px solid rgba(255, 255, 255, 0.055)",
                                        minWidth: 0,
                                    }}
                                >
                                    <div
                                        style={{
                                            fontSize: 8,
                                            fontWeight: 700,
                                            color: "#94A3B8",
                                            textTransform: "uppercase",
                                            letterSpacing: "0.4px",
                                            marginBottom: 4,
                                        }}
                                    >
                                        Target
                                    </div>
                                    <div
                                        title={modernTargetValue}
                                        style={{
                                            fontSize: 10.5,
                                            fontWeight: 700,
                                            color: "#E2E8F0",
                                            whiteSpace: "normal",
                                            overflowWrap: "anywhere",
                                        }}
                                    >
                                        {modernTargetValue}
                                    </div>
                                </div>

                                <div
                                    style={{
                                        padding: "8px 9px",
                                        borderRadius: 8,
                                        background: `${varianceColor}12`,
                                        border: `1px solid ${varianceColor}25`,
                                        minWidth: 0,
                                    }}
                                >
                                    <div
                                        style={{
                                            fontSize: 8,
                                            fontWeight: 700,
                                            color: "#94A3B8",
                                            textTransform: "uppercase",
                                            letterSpacing: "0.4px",
                                            marginBottom: 4,
                                        }}
                                    >
                                        Variance
                                    </div>
                                    <div
                                        style={{
                                            fontSize: 10.5,
                                            fontWeight: 800,
                                            color: varianceColor,
                                            whiteSpace: "nowrap",
                                        }}
                                    >
                                        {modernVarianceValue}
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>,
                    document.body
                )}
        </>
    );
}

/* =========================================================
   MAIN COMPONENT
========================================================= */
export default function OperatingExpenseSummary({
    data = {},
    reportingCurrency = "AED",
    selectedPeriod = null,
    selectedYear = null,
    // Aliases allow existing parent components to pass period/year directly.
    period = null,
    year = null,
}) {
    const bannerPeriod =
        selectedPeriod ??
        period ??
        data.selected_period ??
        data.reporting_period ??
        data.period ??
        null;
    const bannerYear =
        selectedYear ??
        year ??
        data.selected_year ??
        data.reporting_year ??
        data.year ??
        null;

    const kpiData = {
        actualPTD:
            data.actual_ptd ??
            data.actual_ptd_aed ??
            data.actualPTD ??
            null,

        targetPTD:
            data.target_ptd ??
            data.target_ptd_aed ??
            data.targetPTD ??
            null,

        variancePTD:
            data.variance_ptd ??
            data.variance_ptd_aed ??
            data.variancePTD ??
            null,

        /* API percentage is used directly; no frontend calculation. */
        variancePTDPercent:
            data.variance_ptd_pct ??
            data.variancePTDPercent ??
            null,

        variancePTDStatus:
            data.variance_ptd_status ??
            data.variancePTDStatus ??
            null,

        actualYTD:
            data.actual_ytd ??
            data.actual_ytd_aed ??
            data.actualYTD ??
            null,

        targetYTD:
            data.target_ytd ??
            data.target_ytd_aed ??
            data.targetYTD ??
            null,

        varianceYTD:
            data.variance_ytd ??
            data.variance_ytd_aed ??
            data.varianceYTD ??
            null,

        /* API percentage is used directly; no frontend calculation. */
        varianceYTDPercent:
            data.variance_ytd_pct ??
            data.varianceYTDPercent ??
            null,

        varianceYTDStatus:
            data.variance_ytd_status ??
            data.varianceYTDStatus ??
            null,

        // The API values are already percentages. Status controls availability.
        // Nullish coalescing preserves 0.00% as a valid value.
        actualOpexRatioYTDStatus:
            data.actual_opex_ratio_ytd_status ??
            data.actualOpexRatioYTDStatus ?? null,
        actualOpexRatioYTD:
            isOpexRatioStatusAvailable(
                data.actual_opex_ratio_ytd_status ?? data.actualOpexRatioYTDStatus
            )
                ? (data.actual_opex_ratio_ytd_pct ?? data.actualOpexRatioYTD ?? null)
                : null,
        targetOpexRatioYTDStatus:
            data.target_opex_ratio_ytd_status ??
            data.targetOpexRatioYTDStatus ?? null,
        targetOpexRatioYTD:
            isOpexRatioStatusAvailable(
                data.target_opex_ratio_ytd_status ?? data.targetOpexRatioYTDStatus
            )
                ? (data.target_opex_ratio_ytd_pct ?? data.targetOpexRatioYTD ?? null)
                : null,
    };

    return (
        <>
            <style>{`
          @keyframes opexDataEntryPulse {
            0%, 100% { opacity: .45; transform: scale(.82); box-shadow: 0 0 0 0 rgba(255,255,255,.25); }
            50% { opacity: 1; transform: scale(1); box-shadow: 0 0 0 5px rgba(255,255,255,.12); }
          }
          @keyframes opexDataEntryGlow {
            0%, 100% { box-shadow: 0 5px 16px rgba(185,28,28,.20), inset 0 1px 0 rgba(255,255,255,.16); }
            50% { box-shadow: 0 7px 23px rgba(185,28,28,.34), inset 0 1px 0 rgba(255,255,255,.22); }
          }
          .opex-data-entry-banner {
            width: min(410px, 100%);
            min-height: 34px;
            margin: 4px auto 11px;
            padding: 8px 16px;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 11px;
            border: 1px solid rgba(185,28,28,.18);
            border-radius: 10px;
            background: linear-gradient(105deg, #b91c1c 0%, #dc2626 48%, #b91c1c 100%);
            color: #fff;
            font-size: 11px;
            line-height: 1.2;
            font-weight: 900;
            letter-spacing: .075em;
            text-align: center;
            text-shadow: 0 1px 1px rgba(80,0,0,.18);
            animation: opexDataEntryGlow 1.8s ease-in-out infinite;
          }
          .opex-data-entry-dot {
            display: inline-block;
            width: 8px;
            height: 8px;
            flex: 0 0 8px;
            border-radius: 50%;
            background: #fecaca;
            box-shadow: 0 0 8px rgba(255,255,255,.75);
            animation: opexDataEntryPulse .95s ease-in-out infinite;
          }
          @media (max-width: 1180px) { .opex-summary-kpi-grid { grid-template-columns: repeat(3, minmax(0, 1fr)) !important; } }
          @media (max-width: 760px) { .opex-summary-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; } }
          @media (max-width: 480px) { .opex-summary-kpi-grid { grid-template-columns: minmax(0, 1fr) !important; } }
        `}</style>
            <div
                style={{
                    width: "100%",
                    background: "#F8FAFC",
                    border: "none",
                    borderRadius: 10,
                    boxSizing: "border-box",
                    overflow: "visible",
                }}
            >
                <div
                    style={{
                        minHeight: 38,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "0 9px",
                        boxSizing: "border-box",
                        background: "#F8FAFC",
                    }}
                >
                    <h3
                        style={{
                            margin: 0,
                            fontSize: 13,
                            lineHeight: "15px",
                            fontWeight: 700,
                            color: "#0F172A",
                            whiteSpace: "nowrap",
                        }}
                    >
                        Operating Expense Summary
                    </h3>
                </div>


                <DataEntryProgressBanner period={bannerPeriod} year={bannerYear} />

                <div
                    className="opex-summary-kpi-grid"
                    style={{
                        width: "100%",
                        display: "grid",
                        gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
                        alignItems: "stretch",
                        gap: 9,
                        padding: 7,
                        boxSizing: "border-box",
                        overflow: "visible",
                        background: "#F8FAFC",
                    }}
                >
                    {/* Row 1 — Actual PTD, Actual YTD, Variance PTD,
        Variance PTD %, Actual OPEX Ratio YTD */}
                    <OpexKpiCard
                        title="Actual PTD"
                        value={kpiData.actualPTD}
                        Icon={LineChart}
                        iconColor="#2563EB"
                        iconBackground="#EFF6FF"
                        titleColor="#2563EB"
                        titleBackground="#EFF4FF"
                        reportingCurrency={reportingCurrency}
                        targetValue={kpiData.targetPTD}
                        varianceValue={kpiData.variancePTDPercent}
                        varianceStatus={kpiData.variancePTDStatus}
                    />

                    <OpexKpiCard
                        title="Actual YTD"
                        value={kpiData.actualYTD}
                        Icon={BarChart3}
                        iconColor="#0891B2"
                        iconBackground="#ECFEFF"
                        titleColor="#0891B2"
                        titleBackground="#EFFBFC"
                        reportingCurrency={reportingCurrency}
                        targetValue={kpiData.targetYTD}
                        varianceValue={kpiData.varianceYTDPercent}
                        varianceStatus={kpiData.varianceYTDStatus}
                    />

                    <OpexKpiCard
                        title="Variance PTD"
                        value={kpiData.variancePTD}
                        Icon={TrendingUp}
                        iconColor="#F97316"
                        iconBackground="#FFF7ED"
                        titleColor="#EA580C"
                        titleBackground="#FFF6E9"
                        reportingCurrency={reportingCurrency}
                        targetValue={kpiData.targetPTD}
                        varianceValue={kpiData.variancePTDPercent}
                        varianceStatus={kpiData.variancePTDStatus}
                    />

                    <OpexKpiCard
                        title="Variance PTD %"
                        value={kpiData.variancePTDPercent}
                        Icon={Percent}
                        iconColor="#DB2777"
                        iconBackground="#FDF2F8"
                        titleColor="#DB2777"
                        titleBackground="#FFF1F5"
                        isPercentage
                        reportingCurrency={reportingCurrency}
                        targetValue={null}
                        varianceValue={kpiData.variancePTDPercent}
                        varianceStatus={kpiData.variancePTDStatus}
                    />

                    <OpexKpiCard
                        title="Actual OPEX Ratio YTD"
                        value={kpiData.actualOpexRatioYTD}
                        Icon={BarChart3}
                        iconColor="#6D28D9"
                        iconBackground="#F5F3FF"
                        titleColor="#6D28D9"
                        titleBackground="#F5F3FF"
                        isPercentage
                        percentageDecimals={2}
                        reportingCurrency={reportingCurrency}
                        targetValue={kpiData.targetOpexRatioYTD}
                        varianceStatus={kpiData.actualOpexRatioYTDStatus}
                    />

                    {/* Target-only cards: intentionally hide the lower Target/Variance strip
        and the custom hover tooltip on these three cards only. */}
                    {/* Row 2 — Target PTD, Target YTD, Variance YTD,
        Variance YTD %, Target OPEX Ratio YTD */}
                    <OpexKpiCard
                        title="Target PTD"
                        value={kpiData.targetPTD}
                        Icon={Target}
                        iconColor="#16A34A"
                        iconBackground="#ECFDF3"
                        titleColor="#16A34A"
                        titleBackground="#F0FBF3"
                        reportingCurrency={reportingCurrency}
                        targetValue={kpiData.targetPTD}
                        varianceValue={kpiData.variancePTDPercent}
                        varianceStatus={kpiData.variancePTDStatus}
                        showTargetVarianceRow={false}
                        tooltipValueOnly={true}
                    />

                    <OpexKpiCard
                        title="Target YTD"
                        value={kpiData.targetYTD}
                        Icon={Target}
                        iconColor="#7C3AED"
                        iconBackground="#F5F3FF"
                        titleColor="#7C3AED"
                        titleBackground="#F5F3FF"
                        reportingCurrency={reportingCurrency}
                        targetValue={kpiData.targetYTD}
                        varianceValue={kpiData.varianceYTDPercent}
                        varianceStatus={kpiData.varianceYTDStatus}
                        showTargetVarianceRow={false}
                        tooltipValueOnly={true}
                    />

                    <OpexKpiCard
                        title="Variance YTD"
                        value={kpiData.varianceYTD}
                        Icon={TrendingUp}
                        iconColor="#F97316"
                        iconBackground="#FFF7ED"
                        titleColor="#EA580C"
                        titleBackground="#FFF6E9"
                        reportingCurrency={reportingCurrency}
                        targetValue={kpiData.targetYTD}
                        varianceValue={kpiData.varianceYTDPercent}
                        varianceStatus={kpiData.varianceYTDStatus}
                    />

                    <OpexKpiCard
                        title="Variance YTD %"
                        value={kpiData.varianceYTDPercent}
                        Icon={Percent}
                        iconColor="#DB2777"
                        iconBackground="#FDF2F8"
                        titleColor="#DB2777"
                        titleBackground="#FFF1F5"
                        isPercentage
                        reportingCurrency={reportingCurrency}
                        targetValue={null}
                        varianceValue={kpiData.varianceYTDPercent}
                        varianceStatus={kpiData.varianceYTDStatus}
                    />

                    <OpexKpiCard
                        title="Target OPEX Ratio YTD"
                        value={kpiData.targetOpexRatioYTD}
                        Icon={BarChart3}
                        iconColor="#7C3AED"
                        iconBackground="#F5F3FF"
                        titleColor="#7C3AED"
                        titleBackground="#F5F3FF"
                        isPercentage
                        percentageDecimals={2}
                        reportingCurrency={reportingCurrency}
                        targetValue={kpiData.targetOpexRatioYTD}
                        varianceStatus={kpiData.targetOpexRatioYTDStatus}
                        showTargetVarianceRow={false}
                        tooltipValueOnly={true}
                    />
                </div>

            </div>
        </>
    );
}
