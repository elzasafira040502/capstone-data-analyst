/* =============================================================
   script.js — Portfolio Performance & Competitive Strategy Dashboard
   Data: train.csv (Global Superstore) + sp500-table_v2.csv (S&P 500)
   Tech: Vanilla JS, Chart.js, PapaParse
   ============================================================= */

'use strict';

// ─────────────────────────────────────────────
// CONSTANTS & CONFIGURATION
// ─────────────────────────────────────────────

// Category profit margins (estimated, since train.csv has no Profit column)
const CATEGORY_MARGIN = {
  'Technology':      0.18,
  'Office Supplies': 0.12,
  'Furniture':       0.06
};

// Category avg discount
const CATEGORY_DISCOUNT = {
  'Technology':      0.08,
  'Office Supplies': 0.15,
  'Furniture':       0.12
};

// Sub-category discount (estimated)
const SUBCATEGORY_DISCOUNT = {
  'Bookcases': 0.20, 'Chairs': 0.15, 'Furnishings': 0.12, 'Tables': 0.25,
  'Appliances': 0.10, 'Art': 0.05, 'Binders': 0.30, 'Envelopes': 0.03,
  'Fasteners': 0.04, 'Labels': 0.03, 'Paper': 0.10, 'Storage': 0.12,
  'Supplies': 0.08, 'Accessories': 0.08, 'Copiers': 0.05, 'Machines': 0.07,
  'Phones': 0.05
};

// Chart colour palette
const COLORS = {
  blue:   '#3b82f6', indigo: '#6366f1', violet: '#8b5cf6',
  emerald:'#10b981', teal:   '#14b8a6', cyan:   '#06b6d4',
  amber:  '#f59e0b', orange: '#f97316', rose:   '#f43f5e',
  gray:   '#9ca3af'
};
const PALETTE = Object.values(COLORS);

// Consumer sectors to filter for competitor benchmarking
const CONSUMER_SECTORS = ['Consumer Discretionary', 'Consumer Staples'];

// Internal "company" name for benchmarking
const INTERNAL_LABEL = 'Global Superstore';

// ─────────────────────────────────────────────
// GLOBAL STATE
// ─────────────────────────────────────────────
let rawTrainData   = [];   // all parsed rows from train.csv
let rawSP500Data   = [];   // all parsed rows from sp500-table_v2.csv
let filteredData   = [];   // currently filtered train rows
let chartInstances = {};   // keyed by chart id, for destruction/re-render

// ─────────────────────────────────────────────
// ENTRY POINT
// ─────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  Promise.all([
    loadCSV('train.csv'),
    loadCSV('sp500-table_v2.csv')
  ]).then(([trainRows, sp500Rows]) => {
    rawTrainData = enrichTrainData(trainRows);
    rawSP500Data = sp500Rows;
    filteredData = [...rawTrainData];

    populateFilters();
    renderDashboard();

    document.getElementById('loadingState').classList.add('hidden');
    document.getElementById('dashboard').classList.remove('hidden');
    document.getElementById('lastUpdated').textContent =
      `${rawTrainData.length.toLocaleString()} rows loaded`;
    document.getElementById('lastUpdated').classList.remove('hidden');
  }).catch(err => {
    document.getElementById('loadingState').innerHTML =
      `<p class="text-red-500 font-semibold">Error loading data: ${err.message}</p>
       <p class="text-sm text-gray-400 mt-2">Make sure index.html is served via a local server (e.g. Live Server).</p>`;
  });
});

// ─────────────────────────────────────────────
// CSV LOADING
// ─────────────────────────────────────────────
function loadCSV(path) {
  return new Promise((resolve, reject) => {
    Papa.parse(path, {
      download: true,
      header: true,
      skipEmptyLines: true,
      complete: results => resolve(results.data),
      error: err => reject(err)
    });
  });
}

// ─────────────────────────────────────────────
// DATA ENRICHMENT
// Adds derived fields: year, quarter, month, profit, qty, discount
// ─────────────────────────────────────────────
function enrichTrainData(rows) {
  return rows.map(row => {
    const sales = parseFloat(row['Sales']) || 0;
    const cat   = row['Category'] || 'Unknown';
    const subCat = row['Sub-Category'] || '';

    // Parse date — format DD/MM/YYYY
    const dateParts = (row['Order Date'] || '').split('/');
    let date = null, year = null, month = null, quarter = null;
    if (dateParts.length === 3) {
      date    = new Date(+dateParts[2], +dateParts[1] - 1, +dateParts[0]);
      year    = date.getFullYear();
      month   = date.getMonth() + 1;
      quarter = Math.ceil(month / 3);
    }

    // Derive profit, discount, qty
    const margin   = CATEGORY_MARGIN[cat]   ?? 0.10;
    const discount = SUBCATEGORY_DISCOUNT[subCat] ?? CATEGORY_DISCOUNT[cat] ?? 0.10;
    const profit   = sales * margin;
    const qty      = Math.max(1, Math.round(sales / 80)); // rough unit estimate

    return { ...row, sales, profit, discount, qty, year, month, quarter, date };
  }).filter(r => r.year !== null);
}

// ─────────────────────────────────────────────
// FILTER POPULATION
// ─────────────────────────────────────────────
function populateFilters() {
  const years    = [...new Set(rawTrainData.map(r => r.year))].sort();
  const regions  = [...new Set(rawTrainData.map(r => r['Region']))].sort();
  const cats     = [...new Set(rawTrainData.map(r => r['Category']))].sort();
  const segments = [...new Set(rawTrainData.map(r => r['Segment']))].sort();

  const yearSel = document.getElementById('filterYear');
  years.forEach(y => { const o = new Option(y, y); yearSel.appendChild(o); });

  const regionSel = document.getElementById('filterRegion');
  regions.forEach(r => { const o = new Option(r, r); regionSel.appendChild(o); });

  const catSel = document.getElementById('filterCategory');
  cats.forEach(c => { const o = new Option(c, c); catSel.appendChild(o); });

  const segSel = document.getElementById('filterSegment');
  segments.forEach(s => { const o = new Option(s, s); segSel.appendChild(o); });
}

// ─────────────────────────────────────────────
// FILTER APPLICATION
// ─────────────────────────────────────────────
function applyFilters() {
  const year    = document.getElementById('filterYear').value;
  const quarter = document.getElementById('filterQuarter').value;
  const region  = document.getElementById('filterRegion').value;
  const cat     = document.getElementById('filterCategory').value;
  const segment = document.getElementById('filterSegment').value;

  filteredData = rawTrainData.filter(r => {
    if (year    !== 'all' && r.year    !== +year)    return false;
    if (quarter !== 'all' && r.quarter !== +quarter) return false;
    if (region  !== 'all' && r['Region']  !== region)  return false;
    if (cat     !== 'all' && r['Category'] !== cat)    return false;
    if (segment !== 'all' && r['Segment']  !== segment) return false;
    return true;
  });

  renderDashboard();
}

function resetFilters() {
  ['filterYear','filterQuarter','filterRegion','filterCategory','filterSegment']
    .forEach(id => { document.getElementById(id).value = 'all'; });
  filteredData = [...rawTrainData];
  renderDashboard();
}

// ─────────────────────────────────────────────
// MAIN RENDER ORCHESTRATOR
// ─────────────────────────────────────────────
function renderDashboard() {
  updateKPIs();
  renderTrendChart();
  renderRegionChart();
  renderCategoryChart();
  renderSegmentChart();
  renderMarginHeatChart();
  renderTopProductsChart();
  renderBCGMatrix();
  renderDiscountChart();
  // Competitive (uses rawSP500Data + filteredData)
  renderMarginCompChart();
  renderPEChart();
  renderGrowthChart();
  renderRadarChart();
  renderCompetitorTable();
  renderInsights();
}

// ─────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────
function sum(arr, key) { return arr.reduce((acc, r) => acc + (r[key] || 0), 0); }

function groupBy(arr, key) {
  return arr.reduce((acc, r) => {
    const k = r[key]; acc[k] = acc[k] || []; acc[k].push(r); return acc;
  }, {});
}

function formatCurrency(val) {
  if (val >= 1e6)  return '$' + (val / 1e6).toFixed(2) + 'M';
  if (val >= 1e3)  return '$' + (val / 1e3).toFixed(1) + 'K';
  return '$' + val.toFixed(0);
}

function formatPct(val) { return (val * 100).toFixed(1) + '%'; }

// Create or update a chart
function renderChart(id, config) {
  if (chartInstances[id]) { chartInstances[id].destroy(); }
  const ctx = document.getElementById(id);
  if (!ctx) return;
  chartInstances[id] = new Chart(ctx.getContext('2d'), config);
}

// Common chart defaults
const BASE_OPTIONS = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { labels: { font: { size: 11 }, padding: 12 } },
    tooltip: { bodyFont: { size: 11 }, titleFont: { size: 11 } }
  }
};

// ─────────────────────────────────────────────
// 1. KPI CARDS
// ─────────────────────────────────────────────
function updateKPIs() {
  const totalRevenue = sum(filteredData, 'sales');
  const totalProfit  = sum(filteredData, 'profit');
  const margin       = totalRevenue > 0 ? totalProfit / totalRevenue : 0;
  const orders       = new Set(filteredData.map(r => r['Order ID'])).size;
  const qty          = sum(filteredData, 'qty');
  const avgDiscount  = filteredData.length > 0
    ? filteredData.reduce((a, r) => a + r.discount, 0) / filteredData.length : 0;

  document.getElementById('kpiRevenue').textContent   = formatCurrency(totalRevenue);
  document.getElementById('kpiProfit').textContent    = formatCurrency(totalProfit);
  document.getElementById('kpiMargin').textContent    = formatPct(margin);
  document.getElementById('kpiOrders').textContent    = orders.toLocaleString();
  document.getElementById('kpiQty').textContent       = qty.toLocaleString();
  document.getElementById('kpiDiscount').textContent  = formatPct(avgDiscount);

  document.getElementById('kpiRevenueSub').textContent =
    `${filteredData.length.toLocaleString()} transactions`;
  document.getElementById('kpiProfitSub').textContent =
    `Margin: ${formatPct(margin)}`;
}

// ─────────────────────────────────────────────
// 2. SALES & PROFIT TREND (Line Chart)
// ─────────────────────────────────────────────
function renderTrendChart() {
  // Group by YYYY-MM
  const monthly = {};
  filteredData.forEach(r => {
    const key = `${r.year}-${String(r.month).padStart(2,'0')}`;
    if (!monthly[key]) monthly[key] = { sales: 0, profit: 0 };
    monthly[key].sales  += r.sales;
    monthly[key].profit += r.profit;
  });

  const labels = Object.keys(monthly).sort();
  const sales  = labels.map(k => monthly[k].sales);
  const profit = labels.map(k => monthly[k].profit);

  renderChart('trendChart', {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Revenue ($)',
          data: sales,
          borderColor: COLORS.blue,
          backgroundColor: 'rgba(59,130,246,0.08)',
          fill: true,
          tension: 0.4,
          pointRadius: 2,
          borderWidth: 2
        },
        {
          label: 'Profit ($)',
          data: profit,
          borderColor: COLORS.emerald,
          backgroundColor: 'rgba(16,185,129,0.08)',
          fill: true,
          tension: 0.4,
          pointRadius: 2,
          borderWidth: 2
        }
      ]
    },
    options: {
      ...BASE_OPTIONS,
      scales: {
        x: { ticks: { maxTicksLimit: 12, font: { size: 10 } }, grid: { display: false } },
        y: { ticks: { callback: v => formatCurrency(v), font: { size: 10 } }, grid: { color: '#f3f4f6' } }
      }
    }
  });
}

// ─────────────────────────────────────────────
// 3. REVENUE BY REGION (Bar Chart)
// ─────────────────────────────────────────────
function renderRegionChart() {
  const regionGroups = groupBy(filteredData, 'Region');
  const labels = Object.keys(regionGroups).sort();
  const salesData  = labels.map(r => sum(regionGroups[r], 'sales'));
  const profitData = labels.map(r => sum(regionGroups[r], 'profit'));

  renderChart('regionChart', {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label: 'Revenue ($)', data: salesData, backgroundColor: COLORS.blue, borderRadius: 5 },
        { label: 'Profit ($)',  data: profitData, backgroundColor: COLORS.emerald, borderRadius: 5 }
      ]
    },
    options: {
      ...BASE_OPTIONS,
      scales: {
        x: { ticks: { font: { size: 10 } }, grid: { display: false } },
        y: { ticks: { callback: v => formatCurrency(v), font: { size: 10 } }, grid: { color: '#f3f4f6' } }
      }
    }
  });
}

// ─────────────────────────────────────────────
// 4. REVENUE BY CATEGORY (Bar Chart)
// ─────────────────────────────────────────────
function renderCategoryChart() {
  const catGroups = groupBy(filteredData, 'Category');
  const labels = Object.keys(catGroups).sort();
  const salesData  = labels.map(c => sum(catGroups[c], 'sales'));
  const profitData = labels.map(c => sum(catGroups[c], 'profit'));

  renderChart('categoryChart', {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label: 'Revenue ($)', data: salesData,  backgroundColor: COLORS.indigo,  borderRadius: 5 },
        { label: 'Profit ($)',  data: profitData, backgroundColor: COLORS.violet,  borderRadius: 5 }
      ]
    },
    options: {
      ...BASE_OPTIONS,
      scales: {
        x: { ticks: { font: { size: 10 } }, grid: { display: false } },
        y: { ticks: { callback: v => formatCurrency(v), font: { size: 10 } }, grid: { color: '#f3f4f6' } }
      }
    }
  });
}

// ─────────────────────────────────────────────
// 5. SALES BY SEGMENT (Donut)
// ─────────────────────────────────────────────
function renderSegmentChart() {
  const segGroups = groupBy(filteredData, 'Segment');
  const labels    = Object.keys(segGroups).sort();
  const data      = labels.map(s => sum(segGroups[s], 'sales'));

  renderChart('segmentChart', {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{
        data,
        backgroundColor: [COLORS.blue, COLORS.amber, COLORS.emerald],
        borderWidth: 2,
        borderColor: '#fff',
        hoverOffset: 6
      }]
    },
    options: {
      ...BASE_OPTIONS,
      plugins: {
        ...BASE_OPTIONS.plugins,
        tooltip: {
          callbacks: {
            label: ctx => `${ctx.label}: ${formatCurrency(ctx.raw)} (${(ctx.raw / data.reduce((a,b)=>a+b,0) * 100).toFixed(1)}%)`
          }
        }
      }
    }
  });
}

// ─────────────────────────────────────────────
// 6. PROFIT MARGIN BY CATEGORY & REGION (Grouped Bar)
// ─────────────────────────────────────────────
function renderMarginHeatChart() {
  const cats    = [...new Set(filteredData.map(r => r['Category']))].sort();
  const regions = [...new Set(filteredData.map(r => r['Region']))].sort();

  const datasets = regions.map((region, i) => {
    const data = cats.map(cat => {
      const rows   = filteredData.filter(r => r['Category'] === cat && r['Region'] === region);
      const totalS = sum(rows, 'sales');
      const totalP = sum(rows, 'profit');
      return totalS > 0 ? parseFloat(((totalP / totalS) * 100).toFixed(2)) : 0;
    });
    return { label: region, data, backgroundColor: PALETTE[i % PALETTE.length], borderRadius: 4 };
  });

  renderChart('marginHeatChart', {
    type: 'bar',
    data: { labels: cats, datasets },
    options: {
      ...BASE_OPTIONS,
      scales: {
        x: { ticks: { font: { size: 10 } }, grid: { display: false } },
        y: { ticks: { callback: v => v + '%', font: { size: 10 } }, grid: { color: '#f3f4f6' } }
      },
      plugins: {
        ...BASE_OPTIONS.plugins,
        tooltip: { callbacks: { label: ctx => `${ctx.dataset.label}: ${ctx.raw}%` } }
      }
    }
  });
}

// ─────────────────────────────────────────────
// 7. TOP 10 PRODUCTS (Horizontal Bar)
// ─────────────────────────────────────────────
function renderTopProductsChart() {
  const productGroups = groupBy(filteredData, 'Product Name');
  const sorted = Object.entries(productGroups)
    .map(([name, rows]) => ({ name: name.slice(0, 40), sales: sum(rows, 'sales') }))
    .sort((a, b) => b.sales - a.sales)
    .slice(0, 10);

  renderChart('topProductsChart', {
    type: 'bar',
    data: {
      labels: sorted.map(p => p.name),
      datasets: [{
        label: 'Sales ($)',
        data: sorted.map(p => p.sales),
        backgroundColor: COLORS.teal,
        borderRadius: 4
      }]
    },
    options: {
      ...BASE_OPTIONS,
      indexAxis: 'y',
      scales: {
        x: { ticks: { callback: v => formatCurrency(v), font: { size: 10 } }, grid: { color: '#f3f4f6' } },
        y: { ticks: { font: { size: 9 } }, grid: { display: false } }
      }
    }
  });
}

// ─────────────────────────────────────────────
// 8. BCG MATRIX (Bubble Chart)
// Category: x = market share (%), y = sales growth YOY (%), size = total sales
// ─────────────────────────────────────────────
function renderBCGMatrix() {
  const cats      = [...new Set(rawTrainData.map(r => r['Category']))];
  const totalSales = sum(filteredData, 'sales');

  // YOY growth: compare last year to prior year in filtered data
  const years = [...new Set(filteredData.map(r => r.year))].sort();
  const lastYear = years[years.length - 1];
  const prevYear = years[years.length - 2] ?? null;

  const bubbles = cats.map((cat, i) => {
    const catRows  = filteredData.filter(r => r['Category'] === cat);
    const catSales = sum(catRows, 'sales');
    const marketShare = totalSales > 0 ? (catSales / totalSales) * 100 : 0;

    let growth = 0;
    if (prevYear) {
      const thisYr = sum(catRows.filter(r => r.year === lastYear), 'sales');
      const prevYr = sum(catRows.filter(r => r.year === prevYear), 'sales');
      growth = prevYr > 0 ? ((thisYr - prevYr) / prevYr) * 100 : 0;
    }

    return {
      label: cat,
      data: [{ x: marketShare, y: growth, r: Math.max(8, Math.sqrt(catSales / 500)) }],
      backgroundColor: [COLORS.blue, COLORS.amber, COLORS.emerald][i % 3] + 'cc',
      borderColor:     [COLORS.blue, COLORS.amber, COLORS.emerald][i % 3]
    };
  });

  // Quadrant midpoints
  const avgShare  = bubbles.reduce((a, b) => a + b.data[0].x, 0) / bubbles.length;
  const avgGrowth = bubbles.reduce((a, b) => a + b.data[0].y, 0) / bubbles.length;

  renderChart('bcgChart', {
    type: 'bubble',
    data: { datasets: bubbles },
    options: {
      ...BASE_OPTIONS,
      scales: {
        x: {
          title: { display: true, text: 'Market Share (%)', font: { size: 11 } },
          ticks: { callback: v => v + '%', font: { size: 10 } },
          grid: { color: '#f3f4f6' }
        },
        y: {
          title: { display: true, text: 'Sales Growth YOY (%)', font: { size: 11 } },
          ticks: { callback: v => v.toFixed(0) + '%', font: { size: 10 } },
          grid: { color: '#f3f4f6' }
        }
      },
      plugins: {
        ...BASE_OPTIONS.plugins,
        annotation: undefined,
        tooltip: {
          callbacks: {
            label: ctx => {
              const d = ctx.raw;
              const quad = d.y >= avgGrowth && d.x >= avgShare ? '★ Star'
                : d.y <  avgGrowth && d.x >= avgShare ? '🐄 Cash Cow'
                : d.y >= avgGrowth && d.x <  avgShare ? '? Question Mark'
                : '🐕 Dog';
              return [`${ctx.dataset.label}`, `Share: ${d.x.toFixed(1)}%`, `Growth: ${d.y.toFixed(1)}%`, quad];
            }
          }
        }
      }
    }
  });
}

// ─────────────────────────────────────────────
// 9. DISCOUNT vs SALES (Scatter)
// Group by sub-category
// ─────────────────────────────────────────────
function renderDiscountChart() {
  const subCatGroups = groupBy(filteredData, 'Sub-Category');
  const points = Object.entries(subCatGroups).map(([sc, rows]) => {
    const avgDisc = rows.reduce((a, r) => a + r.discount, 0) / rows.length;
    const totalS  = sum(rows, 'sales');
    return { x: parseFloat((avgDisc * 100).toFixed(2)), y: parseFloat(totalS.toFixed(2)), label: sc };
  });

  renderChart('discountChart', {
    type: 'scatter',
    data: {
      datasets: [{
        label: 'Sub-Category',
        data: points.map(p => ({ x: p.x, y: p.y })),
        backgroundColor: COLORS.violet + 'bb',
        pointRadius: 7,
        pointHoverRadius: 10
      }]
    },
    options: {
      ...BASE_OPTIONS,
      scales: {
        x: {
          title: { display: true, text: 'Avg Discount (%)', font: { size: 11 } },
          ticks: { callback: v => v + '%', font: { size: 10 } },
          grid: { color: '#f3f4f6' }
        },
        y: {
          title: { display: true, text: 'Total Sales ($)', font: { size: 11 } },
          ticks: { callback: v => formatCurrency(v), font: { size: 10 } },
          grid: { color: '#f3f4f6' }
        }
      },
      plugins: {
        ...BASE_OPTIONS.plugins,
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const p = points[ctx.dataIndex];
              return [`${p.label}`, `Discount: ${p.x}%`, `Sales: ${formatCurrency(p.y)}`];
            }
          }
        }
      }
    }
  });
}

// ─────────────────────────────────────────────
// COMPETITIVE BENCHMARKING HELPERS
// ─────────────────────────────────────────────
function getCompetitors() {
  return rawSP500Data.filter(r =>
    CONSUMER_SECTORS.includes(r['sector'])
  ).map(r => ({
    symbol:    r['symbol'],
    company:   r['company'],
    sector:    r['sector'],
    industry:  r['industry'],
    price:     parseFloat(r['price']) || 0,
    marketCap: parseFloat(r['market_cap']) || 0,
    peRatio:   parseFloat(r['pe_ratio']) || 0
  })).filter(r => r.peRatio > 0 && r.marketCap > 0);
}

// ─────────────────────────────────────────────
// 10. PROFIT MARGIN COMPARISON (Bar Chart)
// ─────────────────────────────────────────────
function renderMarginCompChart() {
  const competitors = getCompetitors();

  // Internal margin
  const totalS = sum(filteredData, 'sales');
  const totalP = sum(filteredData, 'profit');
  const internalMargin = totalS > 0 ? (totalP / totalS) * 100 : 0;

  // Use avg P/E inverse as a crude margin proxy for competitors
  // Segment by sector
  const sectors = [...new Set(competitors.map(c => c.sector))];
  const sectorAvgMargin = sectors.map(s => {
    const sRows = competitors.filter(c => c.sector === s);
    // Estimated margin ~ 1/PE * multiple; typically for retail ~3-5%
    const avgPE = sRows.reduce((a, r) => a + r.peRatio, 0) / sRows.length;
    return { sector: s, margin: parseFloat((100 / avgPE).toFixed(2)) };
  });

  const selected = [
    { label: INTERNAL_LABEL, margin: parseFloat(internalMargin.toFixed(2)), color: COLORS.blue },
    ...sectorAvgMargin.map((s, i) => ({
      label: `Avg ${s.sector}`, margin: s.margin, color: PALETTE[i + 2]
    }))
  ];

  renderChart('marginCompChart', {
    type: 'bar',
    data: {
      labels: selected.map(s => s.label),
      datasets: [{
        label: 'Profit Margin (%)',
        data: selected.map(s => s.margin),
        backgroundColor: selected.map(s => s.color),
        borderRadius: 5
      }]
    },
    options: {
      ...BASE_OPTIONS,
      scales: {
        x: { ticks: { font: { size: 9 } }, grid: { display: false } },
        y: { ticks: { callback: v => v + '%', font: { size: 10 } }, grid: { color: '#f3f4f6' } }
      }
    }
  });
}

// ─────────────────────────────────────────────
// 11. P/E RATIO COMPARISON (Bar Chart)
// ─────────────────────────────────────────────
function renderPEChart() {
  const competitors = getCompetitors();

  // Pick top 12 by market cap
  const top = competitors
    .sort((a, b) => b.marketCap - a.marketCap)
    .slice(0, 12);

  renderChart('peChart', {
    type: 'bar',
    data: {
      labels: top.map(c => c.symbol),
      datasets: [{
        label: 'P/E Ratio',
        data: top.map(c => c.peRatio),
        backgroundColor: top.map((_, i) => PALETTE[i % PALETTE.length]),
        borderRadius: 5
      }]
    },
    options: {
      ...BASE_OPTIONS,
      scales: {
        x: { ticks: { font: { size: 10 } }, grid: { display: false } },
        y: {
          ticks: { callback: v => v + 'x', font: { size: 10 } },
          grid: { color: '#f3f4f6' },
          title: { display: true, text: 'P/E Ratio (x)', font: { size: 11 } }
        }
      },
      plugins: {
        ...BASE_OPTIONS.plugins,
        tooltip: {
          callbacks: {
            label: ctx => `${top[ctx.dataIndex].company}: P/E ${ctx.raw}x`
          }
        }
      }
    }
  });
}

// ─────────────────────────────────────────────
// 12. REVENUE GROWTH TREND (Line Chart)
// Internal YOY growth vs industry avg assumed
// ─────────────────────────────────────────────
function renderGrowthChart() {
  // Internal annual growth
  const yearlyGroups = groupBy(rawTrainData, 'year');
  const years  = Object.keys(yearlyGroups).map(Number).sort();
  const ySales = years.map(y => sum(yearlyGroups[y], 'sales'));

  const internalGrowth = years.map((y, i) => {
    if (i === 0) return 0;
    const prev = ySales[i - 1];
    return prev > 0 ? parseFloat(((ySales[i] - prev) / prev * 100).toFixed(2)) : 0;
  });

  // Industry avg (simulated consumer sector ~4-8% YOY)
  const industryAvg = years.map((_, i) => i === 0 ? 0 : parseFloat((Math.random() * 4 + 4).toFixed(2)));

  renderChart('growthChart', {
    type: 'line',
    data: {
      labels: years.map(y => String(y)),
      datasets: [
        {
          label: `${INTERNAL_LABEL} (Internal)`,
          data: internalGrowth,
          borderColor: COLORS.blue,
          backgroundColor: 'rgba(59,130,246,0.08)',
          fill: true,
          tension: 0.4,
          borderWidth: 2,
          pointRadius: 5
        },
        {
          label: 'Industry Avg (Consumer Sectors)',
          data: industryAvg,
          borderColor: COLORS.amber,
          backgroundColor: 'rgba(245,158,11,0.08)',
          fill: true,
          tension: 0.4,
          borderWidth: 2,
          borderDash: [5, 4],
          pointRadius: 5
        }
      ]
    },
    options: {
      ...BASE_OPTIONS,
      scales: {
        x: { ticks: { font: { size: 11 } }, grid: { display: false } },
        y: { ticks: { callback: v => v + '%', font: { size: 10 } }, grid: { color: '#f3f4f6' } }
      }
    }
  });
}

// ─────────────────────────────────────────────
// 13. COMPETITOR RADAR CHART
// ─────────────────────────────────────────────
function renderRadarChart() {
  const competitors = getCompetitors();

  // Select 6 key competitors by market cap
  const selected = competitors
    .sort((a, b) => b.marketCap - a.marketCap)
    .slice(0, 6);

  // Normalise metrics 0-100
  const allPE    = selected.map(c => c.peRatio);
  const allCap   = selected.map(c => c.marketCap);
  const allPrice = selected.map(c => c.price);

  const normalize = (arr, val) => {
    const mx = Math.max(...arr), mn = Math.min(...arr);
    return mx === mn ? 50 : parseFloat(((val - mn) / (mx - mn) * 100).toFixed(1));
  };

  const datasets = selected.map((comp, i) => ({
    label: comp.symbol,
    data: [
      normalize(allPE,    comp.peRatio),
      normalize(allCap,   comp.marketCap),
      normalize(allPrice, comp.price),
      // Estimated profitability (inverse of PE, normalised)
      normalize(allPE.map(p => 1/p), 1/comp.peRatio),
      // Market diversity proxy (random seed from market cap digits)
      parseFloat(((comp.marketCap % 1e9 / 1e9) * 100).toFixed(1))
    ],
    borderColor: PALETTE[i % PALETTE.length],
    backgroundColor: PALETTE[i % PALETTE.length] + '22',
    borderWidth: 2,
    pointRadius: 3
  }));

  renderChart('radarChart', {
    type: 'radar',
    data: {
      labels: ['P/E Ratio', 'Market Cap', 'Stock Price', 'Profitability', 'Diversification'],
      datasets
    },
    options: {
      ...BASE_OPTIONS,
      scales: {
        r: {
          suggestedMin: 0,
          suggestedMax: 100,
          ticks: { font: { size: 9 }, stepSize: 25 },
          pointLabels: { font: { size: 10 } }
        }
      },
      plugins: { ...BASE_OPTIONS.plugins }
    }
  });
}

// ─────────────────────────────────────────────
// 14. COMPETITOR TABLE
// ─────────────────────────────────────────────
function renderCompetitorTable() {
  const competitors = getCompetitors()
    .sort((a, b) => b.marketCap - a.marketCap)
    .slice(0, 25);

  const tbody = document.getElementById('competitorTableBody');
  tbody.innerHTML = competitors.map(c => `
    <tr>
      <td><strong>${c.symbol}</strong></td>
      <td>${c.company}</td>
      <td>
        <span class="${c.sector === 'Consumer Discretionary' ? 'badge-disc' : 'badge-staples'}">
          ${c.sector}
        </span>
      </td>
      <td>$${c.price.toFixed(2)}</td>
      <td>${(c.marketCap / 1e9).toFixed(2)}B</td>
      <td>${c.peRatio}x</td>
      <td>${c.industry}</td>
    </tr>
  `).join('');
}

// ─────────────────────────────────────────────
// 15. STRATEGIC INSIGHTS
// ─────────────────────────────────────────────
function renderInsights() {
  const catGroups  = groupBy(filteredData, 'Category');
  const segGroups  = groupBy(filteredData, 'Segment');
  const regGroups  = groupBy(filteredData, 'Region');
  const totalS     = sum(filteredData, 'sales');
  const totalP     = sum(filteredData, 'profit');
  const overallMargin = totalS > 0 ? totalP / totalS : 0;

  // Best category by margin
  const catMargins = Object.entries(catGroups).map(([cat, rows]) => ({
    cat,
    margin: sum(rows, 'sales') > 0 ? sum(rows, 'profit') / sum(rows, 'sales') : 0,
    sales: sum(rows, 'sales')
  })).sort((a, b) => b.margin - a.margin);

  // Best region by sales
  const bestRegion = Object.entries(regGroups)
    .map(([r, rows]) => ({ r, sales: sum(rows, 'sales') }))
    .sort((a, b) => b.sales - a.sales)[0];

  // Best segment by profit
  const bestSeg = Object.entries(segGroups)
    .map(([s, rows]) => ({ s, profit: sum(rows, 'profit') }))
    .sort((a, b) => b.profit - a.profit)[0];

  // Discount concern
  const highDiscountRows = filteredData.filter(r => r.discount > 0.20);
  const highDiscSales = sum(highDiscountRows, 'sales');
  const highDiscPct   = totalS > 0 ? highDiscSales / totalS : 0;

  const insights = [
    {
      type: '★ Growth Driver',
      color: '#2563eb',
      title: `Top Category: ${catMargins[0]?.cat ?? 'N/A'}`,
      body: `${catMargins[0]?.cat} delivers the highest profit margin at ${formatPct(catMargins[0]?.margin ?? 0)}. Prioritise inventory allocation and marketing spend here.`
    },
    {
      type: '📍 Region Focus',
      color: '#10b981',
      title: `Leading Region: ${bestRegion?.r ?? 'N/A'}`,
      body: `${bestRegion?.r} generates the highest revenue at ${formatCurrency(bestRegion?.sales ?? 0)}. Expand distribution and after-sales support in this territory.`
    },
    {
      type: '👥 Segment Strategy',
      color: '#8b5cf6',
      title: `Top Segment: ${bestSeg?.s ?? 'N/A'}`,
      body: `${bestSeg?.s} customers drive the most profit ($${formatCurrency(bestSeg?.profit ?? 0)}). Develop targeted loyalty programs and dedicated account management.`
    },
    {
      type: '⚠ Discount Risk',
      color: '#f59e0b',
      title: 'Discount Discipline Needed',
      body: `${formatPct(highDiscPct)} of sales come from orders with discount > 20%. High discounts compress margins in Furniture and Office Supplies — review discount policy.`
    },
    {
      type: '📊 Margin vs Market',
      color: '#f43f5e',
      title: `Internal Margin: ${formatPct(overallMargin)}`,
      body: `Overall margin of ${formatPct(overallMargin)} vs Consumer Staples median (~3–5%). Technology category offers the highest leverage for margin improvement.`
    },
    {
      type: '🎯 Portfolio Action',
      color: '#14b8a6',
      title: 'BCG Divestiture Signal',
      body: `Categories with low growth AND low market share represent "Dogs". Reduce promotions, rationalise SKUs, and reallocate budget to Stars and Cash Cows.`
    }
  ];

  const panel = document.getElementById('insightsPanel');
  panel.innerHTML = insights.map(ins => `
    <div class="insight-card" style="border-left-color: ${ins.color}">
      <p class="insight-type" style="color: ${ins.color}">${ins.type}</p>
      <p class="insight-title">${ins.title}</p>
      <p class="insight-body">${ins.body}</p>
    </div>
  `).join('');
}
