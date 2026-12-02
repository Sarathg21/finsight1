import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export function exportTrendToExcel(trendRows, currency) {
  if (!trendRows || !trendRows.length) return;
  const wsData = [
    ['Balance Sheet 6-Month Trend Analysis'],
    ['Generated: ' + new Date().toLocaleDateString(), 'Currency: ' + currency],
    [],
    [
      'Period',
      'Total Assets (' + currency + ')',
      'Assets MoM %',
      'Total Liabilities (' + currency + ')',
      'Liabilities MoM %',
      'Total Equity (' + currency + ')',
      'Equity MoM %',
      'Liability-to-Equity Ratio',
      'Debt-to-Equity Ratio'
    ],
    ...trendRows.map(r => [
      r.period,
      r.totalAssets,
      r.assetsMoMPct != null ? (r.assetsMoMPct >= 0 ? '+' : '') + r.assetsMoMPct.toFixed(2) + '%' : '-',
      r.totalLiabilities,
      r.liabMoMPct != null ? (r.liabMoMPct >= 0 ? '+' : '') + r.liabMoMPct.toFixed(2) + '%' : '-',
      r.totalEquity,
      r.equityMoMPct != null ? (r.equityMoMPct >= 0 ? '+' : '') + r.equityMoMPct.toFixed(2) + '%' : '-',
      r.liabilityToEquity != null ? r.liabilityToEquity.toFixed(2) : '-',
      r.debtToEquity != null ? r.debtToEquity.toFixed(2) : '-',
    ])
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  XLSX.utils.book_append_sheet(wb, ws, 'BS_Trend');
  XLSX.writeFile(wb, 'Balance_Sheet_Trend_' + currency + '.xlsx');
}

export function exportTrendToPDF(trendRows, currency) {
  if (!trendRows || !trendRows.length) return;
  const doc = new jsPDF({ orientation: 'landscape' });
  doc.setFontSize(14);
  doc.text('Balance Sheet 6-Month Trend Analysis', 14, 15);
  doc.setFontSize(10);
  doc.text('Currency: ' + currency + ' | Periods: ' + (trendRows[0]?.period || '') + ' to ' + (trendRows[trendRows.length - 1]?.period || ''), 14, 22);

  const tableHead = [[
    'Period',
    'Total Assets (' + currency + ')',
    'Assets MoM %',
    'Total Liabilities (' + currency + ')',
    'Liab MoM %',
    'Total Equity (' + currency + ')',
    'Equity MoM %',
    'Liab/Equity'
  ]];

  const tableBody = trendRows.map(r => [
    r.period,
    r.totalAssets.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    r.assetsMoMPct != null ? (r.assetsMoMPct >= 0 ? '+' : '') + r.assetsMoMPct.toFixed(2) + '%' : '-',
    r.totalLiabilities.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    r.liabMoMPct != null ? (r.liabMoMPct >= 0 ? '+' : '') + r.liabMoMPct.toFixed(2) + '%' : '-',
    r.totalEquity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    r.equityMoMPct != null ? (r.equityMoMPct >= 0 ? '+' : '') + r.equityMoMPct.toFixed(2) + '%' : '-',
    r.liabilityToEquity != null ? r.liabilityToEquity.toFixed(2) + 'x' : '-',
  ]);

  autoTable(doc, {
    startY: 28,
    head: tableHead,
    body: tableBody,
    theme: 'striped',
    headStyles: { fillColor: [30, 58, 138] },
    styles: { fontSize: 9 },
  });

  doc.save('Balance_Sheet_Trend_' + currency + '.pdf');
}

export function normalizeComposition(data, periodLabel = '') {
  if (!data) return null;
  if (data.assets && data.liabEquity) return data; // already normalized

  const totAssets = data.totalAssets?.current ?? data.totalAssets ?? 0;
  const ncAssets = data.nonCurrentAssets?.totalCurrent ?? data.nonCurrentAssets ?? 0;
  const cAssets = data.currentAssets?.totalCurrent ?? data.currentAssets ?? 0;
  const ncPct = totAssets ? ((ncAssets / totAssets) * 100).toFixed(1) : '0.0';
  const cPct = totAssets ? ((cAssets / totAssets) * 100).toFixed(1) : '0.0';

  const totEqLiab = data.totalEqLiab?.current ?? data.totalEqLiab ?? 0;
  const eqAmt = data.equity?.totalCurrent ?? data.equity ?? 0;
  const ncLiab = data.nonCurrentLiab?.totalCurrent ?? data.nonCurrentLiab ?? 0;
  const cLiab = data.currentLiab?.totalCurrent ?? data.currentLiab ?? 0;
  const eqPct = totEqLiab ? ((eqAmt / totEqLiab) * 100).toFixed(1) : '0.0';
  const ncLiabPct = totEqLiab ? ((ncLiab / totEqLiab) * 100).toFixed(1) : '0.0';
  const cLiabPct = totEqLiab ? ((cLiab / totEqLiab) * 100).toFixed(1) : '0.0';

  return {
    period: periodLabel || data.period || '',
    assets: {
      total: totAssets,
      nonCurrent: { amount: ncAssets, pct: ncPct },
      current: { amount: cAssets, pct: cPct },
    },
    liabEquity: {
      total: totEqLiab,
      equity: { amount: eqAmt, pct: eqPct },
      nonCurrentLiab: { amount: ncLiab, pct: ncLiabPct },
      currentLiab: { amount: cLiab, pct: cLiabPct },
    }
  };
}

export function exportCompositionToExcel(compositionInput, currency, appliedFilters = {}) {
  const composition = normalizeComposition(compositionInput, appliedFilters?.period);
  if (!composition) return;
  const wsData = [
    ['Balance Sheet Composition Analysis'],
    ['Period: ' + (composition.period || ''), 'Currency: ' + currency],
    [],
    ['=== ASSET COMPOSITION ==='],
    ['Component', 'Amount (' + currency + ')', '% Share of Total Assets'],
    ['Non-current Assets', composition.assets.nonCurrent.amount, composition.assets.nonCurrent.pct + '%'],
    ['Current Assets', composition.assets.current.amount, composition.assets.current.pct + '%'],
    ['TOTAL ASSETS', composition.assets.total, '100.0%'],
    [],
    ['=== LIABILITIES & EQUITY COMPOSITION ==='],
    ['Component', 'Amount (' + currency + ')', '% Share of Total Liabilities & Equity'],
    ['Equity', composition.liabEquity.equity.amount, composition.liabEquity.equity.pct + '%'],
    ['Non-current Liabilities', composition.liabEquity.nonCurrentLiab.amount, composition.liabEquity.nonCurrentLiab.pct + '%'],
    ['Current Liabilities', composition.liabEquity.currentLiab.amount, composition.liabEquity.currentLiab.pct + '%'],
    ['TOTAL LIABILITIES & EQUITY', composition.liabEquity.total, '100.0%'],
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  XLSX.utils.book_append_sheet(wb, ws, 'BS_Composition');
  XLSX.writeFile(wb, 'Balance_Sheet_Composition_' + currency + '.xlsx');
}

export function exportCompositionToPDF(compositionInput, currency, appliedFilters = {}) {
  const composition = normalizeComposition(compositionInput, appliedFilters?.period);
  if (!composition) return;
  const doc = new jsPDF({ orientation: 'portrait' });
  doc.setFontSize(14);
  doc.text('Balance Sheet Composition Analysis', 14, 15);
  doc.setFontSize(10);
  doc.text('Period: ' + (composition.period || '') + ' | Currency: ' + currency, 14, 22);

  doc.setFontSize(11);
  doc.text('1. Asset Composition', 14, 30);
  autoTable(doc, {
    startY: 34,
    head: [['Component', 'Amount (' + currency + ')', '% Share of Total Assets']],
    body: [
      ['Non-current Assets', composition.assets.nonCurrent.amount.toLocaleString('en-US', { minimumFractionDigits: 2 }), composition.assets.nonCurrent.pct + '%'],
      ['Current Assets', composition.assets.current.amount.toLocaleString('en-US', { minimumFractionDigits: 2 }), composition.assets.current.pct + '%'],
      ['TOTAL ASSETS', composition.assets.total.toLocaleString('en-US', { minimumFractionDigits: 2 }), '100.0%'],
    ],
    theme: 'striped',
    headStyles: { fillColor: [37, 99, 235] },
  });

  const finalY = (doc.lastAutoTable?.finalY || 60) + 12;
  doc.setFontSize(11);
  doc.text('2. Liabilities & Equity Composition', 14, finalY);
  autoTable(doc, {
    startY: finalY + 4,
    head: [['Component', 'Amount (' + currency + ')', '% Share of Total Liabilities & Equity']],
    body: [
      ['Equity', composition.liabEquity.equity.amount.toLocaleString('en-US', { minimumFractionDigits: 2 }), composition.liabEquity.equity.pct + '%'],
      ['Non-current Liabilities', composition.liabEquity.nonCurrentLiab.amount.toLocaleString('en-US', { minimumFractionDigits: 2 }), composition.liabEquity.nonCurrentLiab.pct + '%'],
      ['Current Liabilities', composition.liabEquity.currentLiab.amount.toLocaleString('en-US', { minimumFractionDigits: 2 }), composition.liabEquity.currentLiab.pct + '%'],
      ['TOTAL LIABILITIES & EQUITY', composition.liabEquity.total.toLocaleString('en-US', { minimumFractionDigits: 2 }), '100.0%'],
    ],
    theme: 'striped',
    headStyles: { fillColor: [16, 185, 129] },
  });

  doc.save('Balance_Sheet_Composition_' + currency + '.pdf');
}

export function exportStatementToExcel(statementData, currency = 'AED', metadata = {}) {
  if (!statementData) return;
  const unit = metadata.unit || 'aed'; // 'aed' | 'millions'
  const isMillions = unit === 'millions';
  const divisor = isMillions ? 1_000_000 : 1;
  const currLabel = isMillions ? `${currency} Millions` : currency;

  const hasCompare = Boolean(metadata.comparePeriod || (statementData.totalAssets?.compare != null && statementData.totalAssets?.compare !== 0));
  const curPeriod = metadata.period || 'Current';
  const cmpPeriod = metadata.comparePeriod || 'Prior';

  const scaleVal = v => v != null ? Number(v) / divisor : null;

  const wsData = [
    ['FinSight — Detailed Balance Sheet Statement'],
    ['Period: ' + curPeriod, hasCompare ? 'Compared with: ' + cmpPeriod : '', 'Currency: ' + currLabel],
    ['Generated: ' + new Date().toLocaleString()],
    [],
  ];

  const headers = hasCompare
    ? ['Account Code', 'Particulars / Account Name', `As on ${curPeriod} (${currLabel})`, `As on ${cmpPeriod} (${currLabel})`, `Variance (${currLabel})`, 'Variance %']
    : ['Account Code', 'Particulars / Account Name', `As on ${curPeriod} (${currLabel})`];

  wsData.push(headers);

  const addSubSection = (title, subData) => {
    wsData.push([title, '', ...Array(headers.length - 2).fill('')]);
    (subData?.rows || []).forEach(r => {
      if (hasCompare) {
        wsData.push([
          r.code, r.name,
          scaleVal(r.current), scaleVal(r.compare), scaleVal(r.variance),
          r.variancePct != null ? (r.variancePct >= 0 ? '+' : '') + r.variancePct.toFixed(2) + '%' : '-'
        ]);
      } else {
        wsData.push([r.code, r.name, scaleVal(r.current)]);
      }
    });
    if (hasCompare) {
      wsData.push(['', `Total ${title.replace(/^[I|V|X]+\.\s*/, '')}`,
        scaleVal(subData?.totalCurrent), scaleVal(subData?.totalCompare), scaleVal(subData?.totalVariance),
        subData?.totalVariancePct != null ? (subData.totalVariancePct >= 0 ? '+' : '') + subData.totalVariancePct.toFixed(2) + '%' : '-'
      ]);
    } else {
      wsData.push(['', `Total ${title.replace(/^[I|V|X]+\.\s*/, '')}`, scaleVal(subData?.totalCurrent)]);
    }
    wsData.push([]);
  };

  wsData.push(['=== 1. ASSETS ===', '', ...Array(headers.length - 2).fill('')]);
  addSubSection('I. CURRENT ASSETS', statementData.currentAssets);
  addSubSection('II. NON-CURRENT ASSETS', statementData.nonCurrentAssets);
  if (hasCompare) {
    wsData.push(['', 'TOTAL ASSETS', scaleVal(statementData.totalAssets?.current), scaleVal(statementData.totalAssets?.compare), scaleVal(statementData.totalAssets?.variance),
      statementData.totalAssets?.variancePct != null ? (statementData.totalAssets.variancePct >= 0 ? '+' : '') + statementData.totalAssets.variancePct.toFixed(2) + '%' : '-']);
  } else {
    wsData.push(['', 'TOTAL ASSETS', scaleVal(statementData.totalAssets?.current)]);
  }
  wsData.push([]);

  wsData.push(['=== 2. EQUITY & LIABILITIES ===', '', ...Array(headers.length - 2).fill('')]);
  addSubSection('I. CURRENT LIABILITIES', statementData.currentLiab);
  addSubSection('II. NON-CURRENT LIABILITIES', statementData.nonCurrentLiab);
  if (hasCompare) {
    wsData.push(['', 'TOTAL LIABILITIES', scaleVal(statementData.totalLiab?.current), scaleVal(statementData.totalLiab?.compare), scaleVal(statementData.totalLiab?.variance),
      statementData.totalLiab?.variancePct != null ? (statementData.totalLiab.variancePct >= 0 ? '+' : '') + statementData.totalLiab.variancePct.toFixed(2) + '%' : '-']);
  } else {
    wsData.push(['', 'TOTAL LIABILITIES', scaleVal(statementData.totalLiab?.current)]);
  }
  wsData.push([]);

  addSubSection('III. EQUITY', statementData.equity);
  if (hasCompare) {
    wsData.push(['', 'TOTAL EQUITY', scaleVal(statementData.equity?.totalCurrent), scaleVal(statementData.equity?.totalCompare), scaleVal(statementData.equity?.totalVariance),
      statementData.equity?.totalVariancePct != null ? (statementData.equity.totalVariancePct >= 0 ? '+' : '') + statementData.equity.totalVariancePct.toFixed(2) + '%' : '-']);
    wsData.push(['', 'TOTAL EQUITY & LIABILITIES', scaleVal(statementData.totalEqLiab?.current), scaleVal(statementData.totalEqLiab?.compare), scaleVal(statementData.totalEqLiab?.variance),
      statementData.totalEqLiab?.variancePct != null ? (statementData.totalEqLiab.variancePct >= 0 ? '+' : '') + statementData.totalEqLiab.variancePct.toFixed(2) + '%' : '-']);
  } else {
    wsData.push(['', 'TOTAL EQUITY', scaleVal(statementData.equity?.totalCurrent)]);
    wsData.push(['', 'TOTAL EQUITY & LIABILITIES', scaleVal(statementData.totalEqLiab?.current)]);
  }

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  ws['!cols'] = [{ wch: 16 }, { wch: 40 }, { wch: 22 }, { wch: 22 }, { wch: 22 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Balance_Sheet_Statement');
  XLSX.writeFile(wb, `Balance_Sheet_Statement_${currLabel.replace(' ', '_')}_${curPeriod}.xlsx`);
}

export function exportStatementToPDF(statementData, currency = 'AED', metadata = {}) {
  if (!statementData) return;
  const unit = metadata.unit || 'aed';
  const isMillions = unit === 'millions';
  const divisor = isMillions ? 1_000_000 : 1;
  const currLabel = isMillions ? `${currency} Millions` : currency;

  const hasCompare = Boolean(metadata.comparePeriod || (statementData.totalAssets?.compare != null && statementData.totalAssets?.compare !== 0));
  const curPeriod = metadata.period || 'Current';
  const cmpPeriod = metadata.comparePeriod || 'Prior';

  const doc = new jsPDF({ orientation: hasCompare ? 'landscape' : 'portrait' });
  doc.setFontSize(14);
  doc.text('FinSight — Balance Sheet Statement', 14, 15);
  doc.setFontSize(9);
  doc.text(
    `Period: ${curPeriod}${hasCompare ? ` | Compared with: ${cmpPeriod}` : ''} | Currency: ${currLabel} | Generated: ${new Date().toLocaleDateString()}`,
    14, 22
  );

  const head = hasCompare
    ? [['Code', 'Particulars / Account', `As on ${curPeriod}`, `As on ${cmpPeriod}`, `Variance (${currLabel})`, 'Variance %']]
    : [['Code', 'Particulars / Account', `As on ${curPeriod} (${currLabel})`]];

  const body = [];
  const fmt = n => n != null ? (isMillions ? (Number(n) / divisor).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : Math.round(Number(n)).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })) : '—';
  const fmtPct = n => n != null ? `${Number(n) >= 0 ? '+' : ''}${Number(n).toFixed(2)}%` : '—';

  const pushSectionHeader = title => {
    body.push([{ content: title, colSpan: head[0].length, styles: { fillColor: [241, 245, 249], fontStyle: 'bold', textColor: [30, 41, 59] } }]);
  };

  const pushSubSection = (title, subData) => {
    pushSectionHeader(title);
    (subData?.rows || []).forEach(r => {
      if (hasCompare) {
        body.push([r.code, r.name, fmt(r.current), fmt(r.compare), fmt(r.variance), fmtPct(r.variancePct)]);
      } else {
        body.push([r.code, r.name, fmt(r.current)]);
      }
    });
    if (hasCompare) {
      body.push(['', `Total ${title.replace(/^[I|V|X]+\.\s*/, '')}`, fmt(subData?.totalCurrent), fmt(subData?.totalCompare), fmt(subData?.totalVariance), fmtPct(subData?.totalVariancePct)]);
    } else {
      body.push(['', `Total ${title.replace(/^[I|V|X]+\.\s*/, '')}`, fmt(subData?.totalCurrent)]);
    }
  };

  body.push([{ content: '1. ASSETS', colSpan: head[0].length, styles: { fillColor: [37, 99, 235], textColor: 255, fontStyle: 'bold' } }]);
  pushSubSection('I. CURRENT ASSETS', statementData.currentAssets);
  pushSubSection('II. NON-CURRENT ASSETS', statementData.nonCurrentAssets);
  if (hasCompare) {
    body.push([{ content: 'TOTAL ASSETS', colSpan: 2, styles: { fontStyle: 'bold', textColor: [37, 99, 235] } }, fmt(statementData.totalAssets?.current), fmt(statementData.totalAssets?.compare), fmt(statementData.totalAssets?.variance), fmtPct(statementData.totalAssets?.variancePct)]);
  } else {
    body.push([{ content: 'TOTAL ASSETS', colSpan: 2, styles: { fontStyle: 'bold', textColor: [37, 99, 235] } }, fmt(statementData.totalAssets?.current)]);
  }

  body.push([{ content: '2. EQUITY & LIABILITIES', colSpan: head[0].length, styles: { fillColor: [16, 185, 129], textColor: 255, fontStyle: 'bold' } }]);
  pushSubSection('I. CURRENT LIABILITIES', statementData.currentLiab);
  pushSubSection('II. NON-CURRENT LIABILITIES', statementData.nonCurrentLiab);
  if (hasCompare) {
    body.push([{ content: 'TOTAL LIABILITIES', colSpan: 2, styles: { fontStyle: 'bold', textColor: [234, 88, 12] } }, fmt(statementData.totalLiab?.current), fmt(statementData.totalLiab?.compare), fmt(statementData.totalLiab?.variance), fmtPct(statementData.totalLiab?.variancePct)]);
  } else {
    body.push([{ content: 'TOTAL LIABILITIES', colSpan: 2, styles: { fontStyle: 'bold', textColor: [234, 88, 12] } }, fmt(statementData.totalLiab?.current)]);
  }

  pushSubSection('III. EQUITY', statementData.equity);
  if (hasCompare) {
    body.push([{ content: 'TOTAL EQUITY', colSpan: 2, styles: { fontStyle: 'bold', textColor: [21, 128, 61] } }, fmt(statementData.equity?.totalCurrent), fmt(statementData.equity?.totalCompare), fmt(statementData.equity?.totalVariance), fmtPct(statementData.equity?.totalVariancePct)]);
    body.push([{ content: 'TOTAL EQUITY & LIABILITIES', colSpan: 2, styles: { fontStyle: 'bold', textColor: [21, 128, 61], fillColor: [240, 253, 244] } }, fmt(statementData.totalEqLiab?.current), fmt(statementData.totalEqLiab?.compare), fmt(statementData.totalEqLiab?.variance), fmtPct(statementData.totalEqLiab?.variancePct)]);
  } else {
    body.push([{ content: 'TOTAL EQUITY', colSpan: 2, styles: { fontStyle: 'bold', textColor: [21, 128, 61] } }, fmt(statementData.equity?.totalCurrent)]);
    body.push([{ content: 'TOTAL EQUITY & LIABILITIES', colSpan: 2, styles: { fontStyle: 'bold', textColor: [21, 128, 61], fillColor: [240, 253, 244] } }, fmt(statementData.totalEqLiab?.current)]);
  }

  autoTable(doc, {
    startY: 28, head, body, theme: 'plain',
    styles: { fontSize: 8, cellPadding: 2 },
    columnStyles: hasCompare ? { 0: { cellWidth: 26 }, 1: { cellWidth: 70 }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } }
      : { 0: { cellWidth: 32 }, 1: { cellWidth: 100 }, 2: { halign: 'right' } }
  });

  doc.save(`Balance_Sheet_Statement_${currLabel.replace(' ', '_')}_${curPeriod}.pdf`);
}

export function exportSubDivisionToExcel(subdivData, currency = 'AED', metadata = {}) {
  const rows = Array.isArray(subdivData) ? subdivData : (subdivData?.data || []);
  if (!rows || !rows.length) return;

  const unit = metadata.unit || 'aed';
  const isMillions = unit === 'millions';
  const divisor = isMillions ? 1_000_000 : 1;
  const currLabel = isMillions ? `${currency} Millions` : currency;
  const curPeriod = metadata.period || 'Current';

  const wsData = [
    ['FinSight — Balance Sheet by Sub-Division'],
    ['Period: ' + curPeriod, 'Currency: ' + currLabel],
    ['Generated: ' + new Date().toLocaleString()],
    [],
    ['Sub-Division Name', 'Sub-Division Code', 'Legal Entity', 'Parent Division', `Net Balance (${currLabel})`],
    ...rows.map(r => [
      r.sub_division_name || '—',
      r.sub_division_code || '—',
      r.legal_entity_name || '—',
      r.parent_division_name || '—',
      (r.grand_total ?? r.balance_amount ?? 0) / divisor,
    ])
  ];

  const total = rows.reduce((sum, r) => sum + (Number(r.grand_total ?? r.balance_amount ?? 0) || 0), 0);
  wsData.push([]);
  wsData.push(['TOTAL', '', '', '', total / divisor]);

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  ws['!cols'] = [{ wch: 32 }, { wch: 18 }, { wch: 28 }, { wch: 24 }, { wch: 22 }];
  XLSX.utils.book_append_sheet(wb, ws, 'BS_Subdivision');
  XLSX.writeFile(wb, `Balance_Sheet_SubDivision_${currLabel.replace(' ', '_')}_${curPeriod}.xlsx`);
}

export function exportSubDivisionToPDF(subdivData, currency = 'AED', metadata = {}) {
  const rows = Array.isArray(subdivData) ? subdivData : (subdivData?.data || []);
  if (!rows || !rows.length) return;

  const unit = metadata.unit || 'aed';
  const isMillions = unit === 'millions';
  const divisor = isMillions ? 1_000_000 : 1;
  const currLabel = isMillions ? `${currency} Millions` : currency;

  const curPeriod = metadata.period || 'Current';
  const doc = new jsPDF({ orientation: 'portrait' });

  doc.setFontSize(14);
  doc.text('FinSight — Balance Sheet by Sub-Division', 14, 15);
  doc.setFontSize(9);
  doc.text(
    `Period: ${curPeriod} | Currency: ${currLabel} | Total Sub-Divisions: ${rows.length} | Generated: ${new Date().toLocaleDateString()}`,
    14, 22
  );

  const fmt = n => n != null ? (isMillions ? (Number(n) / divisor).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : Math.round(Number(n)).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })) : '—';

  const tableHead = [['Sub-Division Name', 'Code', 'Legal Entity', 'Parent Division', `Net Balance (${currLabel})`]];
  const tableBody = rows.map(r => [
    r.sub_division_name || '—',
    r.sub_division_code || '—',
    r.legal_entity_name || '—',
    r.parent_division_name || '—',
    fmt(r.grand_total ?? r.balance_amount ?? 0),
  ]);

  const total = rows.reduce((sum, r) => sum + (Number(r.grand_total ?? r.balance_amount ?? 0) || 0), 0);
  tableBody.push([
    { content: 'TOTAL', colSpan: 4, styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
    { content: fmt(total), styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } }
  ]);

  autoTable(doc, {
    startY: 28,
    head: tableHead,
    body: tableBody,
    theme: 'striped',
    headStyles: { fillColor: [30, 58, 138] },
    styles: { fontSize: 8, cellPadding: 2.5 },
    columnStyles: {
      0: { cellWidth: 44 },
      1: { cellWidth: 20 },
      2: { cellWidth: 40 },
      3: { cellWidth: 38 },
      4: { halign: 'right' },
    }
  });

  doc.save(`Balance_Sheet_SubDivision_${currLabel.replace(' ', '_')}_${curPeriod}.pdf`);
}


export function exportDrilldownToExcel(drilldownData, currency = 'AED', metadata = {}) {
  const rows = drilldownData?.data || [];
  if (!rows || !rows.length) return;

  const account = drilldownData?.account_name || (rows[0] && rows[0].account_name) || 'Drilldown';
  const curPeriod = drilldownData?.period_name || metadata.period || 'Current';
  const computedRowSum = rows.reduce((sum, r) => sum + (Number(r.balance_amount) || 0), 0);
  const total = drilldownData?.frontPageBalance !== undefined && drilldownData?.frontPageBalance !== null
    ? Number(drilldownData.frontPageBalance)
    : (drilldownData?.consolidated_balance ?? computedRowSum);

  const hasSubDivision = rows.some(r => r.sub_division_name);
  const hasLegalEntity = rows.some(r => r.legal_entity_name || r.legal_entity || r.entity_name || r.entity) || hasSubDivision;
  // DR/CR column always shown (derived from signed balance, not account normal nature)
  const hasDrCr = rows.length > 0;
  const hasLedger = rows.some(r => r.ledger_code && r.ledger_code !== '—');

  // Build headers
  const headers = ['Account', 'Code'];
  if (hasLegalEntity) headers.push('Legal Entity');
  if (hasSubDivision) headers.push('Sub-Division');
  if (hasLedger) headers.push('Ledger');
  if (hasDrCr) headers.push('DR/CR');
  headers.push(`Balance Amount (${currency})`, '% of Total');

  const wsData = [
    [`FinSight — Balance Sheet Drilldown: ${account}`],
    [`Period: ${curPeriod}`, `Currency: ${currency}`, `Total: ${Math.round(Math.abs(total)).toLocaleString('en-US')}`],
    [`Generated: ${new Date().toLocaleString()}`],
    [],
    headers,
  ];

  rows.forEach(r => {
    const amt = Number(r.balance_amount) || 0;
    const isOpposing = r.is_opposing !== undefined
      ? r.is_opposing
      : (total !== 0 ? (total > 0 ? amt < 0 : amt > 0) : amt < 0);
    // DR/CR derived from signed balance_amount (not account normal nature)
    const displayDrCr = amt >= 0 ? 'DR' : 'CR';
    const pctVal = Math.abs(r.abs_pct_of_total ?? (total !== 0 ? Math.round((Math.abs(amt) / Math.abs(total)) * 100 * 10) / 10 : 0));
    const finalAmt = isOpposing ? -Math.abs(amt) : Math.abs(amt);

    const rowCells = [
      r.account_name || r.sub_division_name || '—',
      r.account_code || r.sub_division_code || '—',
    ];
    if (hasLegalEntity) rowCells.push(r.legal_entity_name || r.legal_entity || r.entity_name || r.entity || '—');
    if (hasSubDivision) rowCells.push(r.sub_division_name || '—');
    if (hasLedger) rowCells.push(r.ledger_code || '—');
    if (hasDrCr) rowCells.push(displayDrCr);
    rowCells.push(finalAmt);
    rowCells.push(`${pctVal.toFixed(1)}%`);

    wsData.push(rowCells);
  });

  // Total row
  const totalRow = ['TOTAL', ''];
  if (hasLegalEntity) totalRow.push('');
  if (hasSubDivision) totalRow.push('');
  if (hasLedger) totalRow.push('');
  if (hasDrCr) totalRow.push('');
  totalRow.push(Math.abs(total));
  totalRow.push('100.0%');
  wsData.push([]);
  wsData.push(totalRow);

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(wsData);

  // Column widths
  const colWidths = [{ wch: 32 }, { wch: 14 }];
  if (hasLegalEntity) colWidths.push({ wch: 36 });
  if (hasSubDivision) colWidths.push({ wch: 24 });
  if (hasLedger) colWidths.push({ wch: 14 });
  if (hasDrCr) colWidths.push({ wch: 10 });
  colWidths.push({ wch: 20 }, { wch: 14 });
  ws['!cols'] = colWidths;

  const safeAcc = account.replace(/[/\\?%*:|"<> ]/g, '_').slice(0, 25);
  XLSX.utils.book_append_sheet(wb, ws, 'Drilldown');
  XLSX.writeFile(wb, `Balance_Sheet_Drilldown_${safeAcc}_${curPeriod}.xlsx`);
}

export function exportDrilldownToPDF(drilldownData, currency = 'AED', metadata = {}) {
  const rows = drilldownData?.data || [];
  if (!rows || !rows.length) return;

  const account = drilldownData?.account_name || (rows[0] && rows[0].account_name) || 'Drilldown';
  const curPeriod = drilldownData?.period_name || metadata.period || 'Current';
  const computedRowSum = rows.reduce((sum, r) => sum + (Number(r.balance_amount) || 0), 0);
  const total = drilldownData?.frontPageBalance !== undefined && drilldownData?.frontPageBalance !== null
    ? Number(drilldownData.frontPageBalance)
    : (drilldownData?.consolidated_balance ?? computedRowSum);

  const hasSubDivision = rows.some(r => r.sub_division_name);
  const hasLegalEntity = rows.some(r => r.legal_entity_name || r.legal_entity || r.entity_name || r.entity) || hasSubDivision;
  // DR/CR column always shown (derived from signed balance, not account normal nature)
  const hasDrCr = rows.length > 0;
  const hasLedger = rows.some(r => r.ledger_code && r.ledger_code !== '—');

  const doc = new jsPDF({ orientation: hasSubDivision ? 'landscape' : 'portrait' });
  doc.setFontSize(13);
  doc.text(`FinSight — Balance Sheet Drilldown: ${account}`, 14, 15);
  doc.setFontSize(8.5);
  doc.text(
    `Period: ${curPeriod} | Currency: ${currency} | Total: ${Math.round(Math.abs(total)).toLocaleString('en-US')} | Generated: ${new Date().toLocaleDateString()}`,
    14, 22
  );

  const headers = ['Account', 'Code'];
  if (hasLegalEntity) headers.push('Legal Entity');
  if (hasSubDivision) headers.push('Sub-Division');
  if (hasLedger) headers.push('Ledger');
  if (hasDrCr) headers.push('DR/CR');
  headers.push(`Balance (${currency})`, '% Total');

  const tableBody = rows.map(r => {
    const amt = Number(r.balance_amount) || 0;
    const isOpposing = r.is_opposing !== undefined
      ? r.is_opposing
      : (total !== 0 ? (total > 0 ? amt < 0 : amt > 0) : amt < 0);
    // DR/CR derived from signed balance_amount (not account normal nature)
    const displayDrCr = amt >= 0 ? 'DR' : 'CR';
    const pctVal = Math.abs(r.abs_pct_of_total ?? (total !== 0 ? Math.round((Math.abs(amt) / Math.abs(total)) * 100 * 10) / 10 : 0));
    const finalAmt = isOpposing ? -Math.abs(amt) : Math.abs(amt);

    const rowCells = [
      r.account_name || r.sub_division_name || '—',
      r.account_code || r.sub_division_code || '—',
    ];
    if (hasLegalEntity) rowCells.push(r.legal_entity_name || r.legal_entity || r.entity_name || r.entity || '—');
    if (hasSubDivision) rowCells.push(r.sub_division_name || '—');
    if (hasLedger) rowCells.push(r.ledger_code || '—');
    if (hasDrCr) rowCells.push(displayDrCr);
    rowCells.push(Math.round(finalAmt).toLocaleString('en-US'));
    rowCells.push(`${pctVal.toFixed(1)}%`);
    return rowCells;
  });

  const colSpanBeforeTotal = 2 + (hasLegalEntity ? 1 : 0) + (hasSubDivision ? 1 : 0) + (hasLedger ? 1 : 0) + (hasDrCr ? 1 : 0);
  tableBody.push([
    { content: 'TOTAL', colSpan: colSpanBeforeTotal, styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
    { content: Math.round(Math.abs(total)).toLocaleString('en-US'), styles: { fontStyle: 'bold', halign: 'right', fillColor: [241, 245, 249] } },
    { content: '100.0%', styles: { fontStyle: 'bold', halign: 'right', fillColor: [241, 245, 249] } },
  ]);

  autoTable(doc, {
    startY: 27,
    head: [headers],
    body: tableBody,
    theme: 'striped',
    headStyles: { fillColor: [30, 58, 138] },
    styles: { fontSize: 7.5, cellPadding: 2 },
  });

  const safeAcc = account.replace(/[/\\?%*:|"<> ]/g, '_').slice(0, 25);
  doc.save(`Balance_Sheet_Drilldown_${safeAcc}_${curPeriod}.pdf`);
}

export function exportMoMToExcel(momData, currency = 'AED', metadata = {}) {
  const { months = [], sections = [] } = momData || {};
  if (!months.length || !sections.length) return;

  const unit = metadata.unit || 'aed';
  const divisor = unit === 'millions' ? 1_000_000 : unit === 'thousands' ? 1_000 : 1;
  const currLabel = unit === 'millions' ? `${currency} (Millions)` : unit === 'thousands' ? `${currency} (Thousands)` : currency;
  const scaleVal = v => {
    const n = Number(v) || 0;
    return divisor === 1 ? Math.round(n) : Number((n / divisor).toFixed(2));
  };
  const year = metadata.year || '';

  const headerRow = ['Particulars / Account'];
  months.forEach(m => {
    headerRow.push(`${m} (${currLabel})`);
    headerRow.push(`${m} MoM %`);
  });

  const wsData = [
    ['FinSight — Balance Sheet Month-on-Month Statement'],
    [`Year: ${year || 'All'} | Currency: ${currLabel} | Generated: ${new Date().toLocaleDateString()}`],
    [],
    headerRow,
  ];

  sections.forEach(sec => {
    const secRow = [sec.name];
    sec.monthly.forEach((v, i) => {
      secRow.push(scaleVal(v));
      secRow.push(sec.momPct?.[i] != null ? `${sec.momPct[i] > 0 ? '+' : ''}${sec.momPct[i]}%` : '—');
    });
    wsData.push(secRow);

    (sec.subSections || []).forEach(sub => {
      const subRow = [`  ${sub.name}`];
      sub.monthly.forEach((v, i) => {
        subRow.push(scaleVal(v));
        subRow.push(sub.momPct?.[i] != null ? `${sub.momPct[i] > 0 ? '+' : ''}${sub.momPct[i]}%` : '—');
      });
      wsData.push(subRow);

      (sub.accounts || []).forEach(acc => {
        const accRow = [`    ${acc.account_name}`];
        acc.monthly.forEach((v, i) => {
          accRow.push(scaleVal(v));
          accRow.push(acc.momPct?.[i] != null ? `${acc.momPct[i] > 0 ? '+' : ''}${acc.momPct[i]}%` : '—');
        });
        wsData.push(accRow);
      });
    });
    wsData.push([]);
  });

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  ws['!cols'] = [{ wch: 42 }, ...months.flatMap(() => [{ wch: 16 }, { wch: 10 }])];
  XLSX.utils.book_append_sheet(wb, ws, 'BS_Month_on_Month');
  XLSX.writeFile(wb, `Balance_Sheet_MoM_${year || 'Report'}_${currency}.xlsx`);
}

export function exportMoMToPDF(momData, currency = 'AED', metadata = {}) {
  const { months = [], sections = [] } = momData || {};
  if (!months.length || !sections.length) return;

  const unit = metadata.unit || 'aed';
  const divisor = unit === 'millions' ? 1_000_000 : unit === 'thousands' ? 1_000 : 1;
  const currLabel = unit === 'millions' ? `${currency} (M)` : unit === 'thousands' ? `${currency} (K)` : currency;
  const year = metadata.year || '';

  const fmtCell = v => {
    const n = Number(v) || 0;
    if (n === 0) return '—';
    const scaled = n / divisor;
    return divisor === 1
      ? Math.round(scaled).toLocaleString('en-US')
      : scaled.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const doc = new jsPDF({ orientation: 'landscape', format: 'a3' });
  doc.setFontSize(13);
  doc.text(`FinSight — Balance Sheet Month-on-Month (${year})`, 14, 15);
  doc.setFontSize(8.5);
  doc.text(`Currency: ${currLabel} | Months: ${months[0]} to ${months[months.length - 1]} | Generated: ${new Date().toLocaleDateString()}`, 14, 21);

  const head = [['Account / Section', ...months]];
  const body = [];

  sections.forEach(sec => {
    body.push([
      { content: sec.name, styles: { fontStyle: 'bold', fillColor: [232, 238, 255], textColor: [30, 41, 59] } },
      ...sec.monthly.map(v => ({ content: fmtCell(v), styles: { fontStyle: 'bold', halign: 'right', fillColor: [232, 238, 255] } })),
    ]);

    (sec.subSections || []).forEach(sub => {
      body.push([
        { content: `  ${sub.name}`, styles: { fontStyle: 'bold', fillColor: [248, 250, 252], textColor: [51, 65, 85] } },
        ...sub.monthly.map(v => ({ content: fmtCell(v), styles: { fontStyle: 'bold', halign: 'right', fillColor: [248, 250, 252] } })),
      ]);

      (sub.accounts || []).forEach(acc => {
        body.push([
          { content: `    ${acc.account_name}`, styles: { textColor: [71, 85, 105] } },
          ...acc.monthly.map(v => ({ content: fmtCell(v), styles: { halign: 'right' } })),
        ]);
      });
    });
  });

  autoTable(doc, {
    startY: 26,
    head,
    body,
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], fontSize: 7.5 },
    styles: { fontSize: 7, cellPadding: 2 },
    columnStyles: { 0: { cellWidth: 65 } },
  });

  doc.save(`Balance_Sheet_MoM_${year || 'Report'}_${currency}.pdf`);
}
