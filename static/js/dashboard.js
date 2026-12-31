const $ = s => document.querySelector(s), page = document.body.dataset.page;
const M = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const inr = v => '₹' + Number(v).toLocaleString('en-IN', {maximumFractionDigits: 0});
const num = v => Number(v).toLocaleString('en-IN');
const COL = ['#172554','#FF9900','#3b82f6','#16a34a','#dc2626'];
let params = new URLSearchParams(location.search), charts = [], run = 0;

async function get(path) {
  const r = await fetch(`/api/${path}?${params}`), j = await r.json();
  if (!r.ok) throw new Error(j.error);
  return j;
}
function chart(title, type, labels, sets, cls = '', horizontal = false, money = true) {
  const box = document.createElement('div');
  box.className = 'box ' + cls;
  box.innerHTML = `<h3>${title}</h3><div class="cv"><canvas></canvas></div>`;
  $('#charts').append(box);
  const fmt = money ? inr : num, round = type === 'doughnut', axis = horizontal ? 'x' : 'y';
  charts.push(new Chart(box.querySelector('canvas'), {type,
    data: {labels, datasets: sets.map(([label, data], i) => ({label, data,
      backgroundColor: round ? COL : COL[i], borderColor: round ? '#fff' : COL[i]}))},
    options: {maintainAspectRatio: false, indexAxis: horizontal ? 'y' : 'x',
      plugins: {tooltip: {callbacks: {label: c => `${round ? c.label : c.dataset.label}: ${fmt(c.raw)}`}}},
      scales: round ? {} : {[axis]: {beginAtZero: true, ticks: {callback: v => fmt(v)}}}}}));
}
const bar = (title, rows, key, label, h = false, money = true, cls = '') =>
  chart(title, 'bar', rows.map(r => r.name), [[label, rows.map(r => r[key])]], cls, h, money);
const kpis = list => $('#kpis').innerHTML = list.map(([l, v]) => `<div>${l}<strong>${v}</strong></div>`).join('');

function table(title, heads, rows, best = false) {
  let asc = false;
  const draw = () => {
    $('#table').innerHTML = `<h3>${title}</h3><table><tr>${heads.map(h => `<th>${h[0]}</th>`).join('')}</tr>${rows.map((r, i) =>
      `<tr class="${best && i < 3 ? 'best' : ''}">${heads.map(([, k, f]) => `<td>${f ? f(r[k]) : r[k]}</td>`).join('')}</tr>`).join('')}</table>`;
    $('#table').querySelectorAll('th').forEach((th, i) => th.onclick = () => {
      const k = heads[i][1]; asc = !asc; best = false;
      rows.sort((a, b) => (a[k] > b[k] ? 1 : -1) * (asc ? 1 : -1)); draw();
    });
  };
  draw();
}
const moneyCols = [['Name','name'],['Sales','sales',inr],['Profit','profit',inr],['Units','units',num],['Orders','orders',num]];

const views = {
  async overview() {
    const [s, t, ins] = await Promise.all([get('dashboard/summary'), get('dashboard/monthly-trends'), get('dashboard/insights')]);
    kpis([['Total sales', inr(s.total_sales)], ['Total profit', inr(s.total_profit)], ['Total orders', num(s.total_orders)],
      ['Units sold', num(s.units_sold)], ['Average order value', inr(s.average_order_value)], ['Profit margin', s.profit_margin + '%']]);
    chart('Monthly sales and profit', 'line', t.map(r => `${M[r.month-1]} ${r.year}`),
      [['Sales', t.map(r => r.sales)], ['Profit', t.map(r => r.profit)]], 'wide');
    table('Business insights', [['Question',0],['Answer',1],['What it means',2]], ins);
  },
  async products() {
    const d = await get('products/performance');
    bar('Sales by category', d.categories, 'sales', 'Sales');
    bar('Profit by category', d.categories, 'profit', 'Profit');
    bar('Units sold by category', d.categories, 'units', 'Units', false, false);
    bar('Top 10 products by sales', d.top_products, 'sales', 'Sales', true, true, 'tall');
    table('All products (top 3 by sales highlighted; click a heading to sort)', moneyCols, d.products, true);
  },
  async orders() {
    const o = await get('orders/performance'), S = ['delivered','shipped','returned','cancelled'];
    const names = ['Delivered','Shipped','Returned','Cancelled'];
    kpis([...S.map((k, i) => [names[i] + ' orders', num(o[k])]), ['Return rate', o.return_rate + '%'], ['Cancellation rate', o.cancellation_rate + '%']]);
    chart('Order status', 'doughnut', names, [['Orders', S.map(k => o[k])]], 'wide', false, false);
    bar('Returns by category', o.categories, 'returns', 'Returns', false, false);
    bar('Cancellations by category', o.categories, 'cancellations', 'Cancellations', false, false);
    table('Summary by category', [['Category','name'],['Orders','orders',num],['Returns','returns',num],['Cancellations','cancellations',num]], o.categories);
  },
  async geography() {
    const [p, f, g] = await Promise.all(['payment','fulfillment','geography'].map(x => get(x + '/performance')));
    chart('Sales by payment method', 'doughnut', p.map(r => r.name), [['Sales', p.map(r => r.sales)]]);
    bar('Profit by payment method', p, 'profit', 'Profit');
    bar('Sales by fulfilment method', f, 'sales', 'Sales');
    bar('Profit by fulfilment method', f, 'profit', 'Profit', true);
    bar('Sales by state', g, 'sales', 'Sales', true, true, 'wide tall');
    bar('Profit by state', g, 'profit', 'Profit', true, true, 'tall');
    bar('Orders by state', g, 'orders', 'Orders', true, false, 'tall');
    table('State summary', moneyCols, g);
  }
};

async function load() {
  const mine = ++run;
  $('#msg').textContent = 'Loading…'; $('#content').hidden = true;
  const q = params.toString() ? '?' + params : '';
  history.replaceState(null, '', location.pathname + q);
  document.querySelectorAll('nav a').forEach(a => a.href = a.pathname + q);
  $('#csv').href = '/export/data' + q; $('#sum').href = '/export/summary' + q;
  try {
    const s = await get('dashboard/summary');
    if (mine !== run) return;
    if (!s.total_orders) { $('#msg').textContent = 'No orders match these filters. Change or clear them.'; return; }
    charts.forEach(c => c.destroy()); charts = [];
    ['#kpis','#charts','#table'].forEach(x => $(x).innerHTML = '');
    $('#content').hidden = false;
    await views[page]();
    $('#msg').textContent = '';
  } catch (e) { $('#msg').textContent = 'Could not load the dashboard: ' + e.message; }
}
(async () => {
  $('#today').textContent = new Date().toLocaleDateString('en-IN', {dateStyle: 'long'});
  try {
    const opts = await get('options');
    for (const [key, values] of Object.entries(opts)) {
      const s = document.createElement('select'); s.name = key; s.setAttribute('aria-label', key);
      s.add(new Option('All: ' + key, ''));
      values.forEach(v => s.add(new Option(key === 'month' ? M[v-1] : v, v)));
      s.value = params.get(key) || '';
      s.onchange = () => { s.value ? params.set(key, s.value) : params.delete(key); load(); };
      $('#clear').before(s);
    }
  } catch (e) { $('#msg').textContent = e.message; return; }
  $('#clear').onclick = () => { params = new URLSearchParams(); document.querySelectorAll('select').forEach(s => s.value = ''); load(); };
  $('#refresh').onclick = load;
  load();
})();
