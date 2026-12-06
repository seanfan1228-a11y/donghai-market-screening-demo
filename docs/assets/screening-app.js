(() => {
  'use strict';
  const data = window.SCREENING_SAMPLES;
  const byId = id => document.getElementById(id);
  const mode = byId('mode');
  const threshold = byId('threshold');
  const reviewed = new Map();
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  const colors = ['#08765b', '#3869a9', '#a56720'];
  const mobileLayout = window.matchMedia('(max-width: 52rem)');
  const pages = { candidates: 0, trace: 0 };
  const pageSize = group => !mobileLayout.matches ? 5 : group === 'trace' ? 3 : 4;
  let selected;

  const el = (tag, value, className) => {
    const element = document.createElement(tag);
    if (value !== undefined) element.textContent = value;
    if (className) element.className = className;
    return element;
  };
  const session = () => data.sessions[Number(mode.value)];
  const run = () => session().variants[threshold.value];
  const sample = () => run().trace.find(row => row.id === selected);
  const fixed = (n, digits = 2) => n === null || n === undefined ? '—' : n.toFixed(digits);
  const signed = n => `${n > 0 ? '+' : ''}${fixed(n)}`;
  const unit = (n, suffix, digits = 2) => n == null ? '缺失' : `${fixed(n, digits)}${suffix}`;
  const key = row => `${mode.value}:${row.id}`;
  const label = row => `${row.name} · ${row.id}`;

  if (!data?.sessions?.length) {
    byId('run-notice').textContent = '演示数据加载失败，请重新加载页面。';
    return;
  }

  function chip(value, tone) {
    const item = el('span', value, 'chip');
    if (tone) item.dataset.tone = tone;
    return item;
  }

  function step(title, value) {
    const card = el('div', undefined, 'step');
    card.append(el('span', title), el('strong', value));
    return card;
  }

  function cell(row, value, className) {
    const body = el('td', undefined, className);
    if (typeof value === 'string') body.textContent = value;
    else body.append(value);
    row.append(body);
  }

  function emptyRow(body, columns, message) {
    const row = el('tr');
    const msg = el('td', message, 'empty-message');
    msg.colSpan = columns;
    row.append(msg);
    body.append(row);
  }

  function paged(items, group) {
    const size = pageSize(group);
    const last = Math.max(0, Math.ceil(items.length / size) - 1);
    pages[group] = Math.min(pages[group], last);
    const start = pages[group] * size;
    const end = Math.min(start + size, items.length);
    byId(`${group}-range`).textContent = items.length ? `${start + 1}–${end} / ${items.length} 条` : '0 条';
    byId(`${group}-prev`).disabled = pages[group] === 0;
    byId(`${group}-next`).disabled = pages[group] === last;
    return items.slice(start, end);
  }

  function ticker(stock, action) {
    const button = el('button', undefined, 'ticker');
    button.type = 'button';
    button.append(el('span', stock.name, 'ticker-name'), el('span', stock.id, 'ticker-code'));
    button.addEventListener('click', action);
    return button;
  }

  function putQuotes(id, values) {
    byId(id).replaceChildren(...values.map(([name, value]) => {
      const pair = el('div');
      pair.append(el('dt', name), el('dd', value));
      return pair;
    }));
  }

  function renderCandidates() {
    const view = run();
    const body = byId('candidates');
    body.replaceChildren();
    for (const id of paged(view.candidates, 'candidates')) {
      const stock = view.trace.find(item => item.id === id);
      const row = el('tr');
      row.dataset.id = id;
      cell(row, ticker(stock, () => {
        selectStock(id);
        if (mobileLayout.matches) byId('detail-dialog').showModal();
      }));
      cell(row, chip(stock.signal, stock.signal === '量价背离' ? 'caution' : undefined));
      cell(row, `${signed(stock.pct)}%`, stock.pct < 0 ? 'numeric loss' : 'numeric gain');
      for (const value of [`${fixed(stock.day.amount)} 亿`, `${fixed(stock.day.turnover)}%`,
                           `${fixed(stock.ratio)} 倍`, `${fixed(stock.distance)} pp`]) cell(row, value, 'numeric desktop-column');
      body.append(row);
    }
    if (!view.candidates.length) emptyRow(body, 7, '当前规则没有筛出候选，可调低流动性分位。');
    markSelected();
  }

  function renderPicker() {
    const view = run();
    const picker = byId('compare-stock');
    picker.replaceChildren(...view.candidates.map(id => {
      const stock = view.trace.find(item => item.id === id);
      return new Option(label(stock), id);
    }));
    picker.disabled = view.candidates.length === 0;
    byId('export-csv').disabled = picker.disabled;
  }

  function showTraceDetail(item) {
    byId('trace-dialog-title').textContent = label(item);
    byId('trace-detail-reason').textContent = `${item.stage} · ${item.reason}`;
    putQuotes('trace-detail-quotes', [
      ['开盘价', unit(item.day.open, ' 元')], ['收盘价', unit(item.day.close, ' 元')],
      ['成交量', unit(item.day.volume, ' 万股', 0)], ['成交额', unit(item.day.amount, ' 亿元')],
      ['换手率', unit(item.day.turnover, '%')]
    ]);
    byId('trace-dialog').showModal();
  }

  function renderTrace() {
    const body = byId('trace-rows');
    const filter = byId('trace-filter').value;
    body.replaceChildren();
    const items = run().trace.filter(row => filter === '全部' || row.stage === filter);
    for (const item of paged(items, 'trace')) {
      const row = el('tr');
      cell(row, ticker(item, () => showTraceDetail(item)));
      cell(row, chip(item.stage, item.stage === '数据隔离' ? 'caution' : 'muted'));
      cell(row, item.reason);
      cell(row, unit(item.day.close, ' 元'), 'numeric desktop-column');
      cell(row, unit(item.day.volume, ' 万股', 0), 'numeric desktop-column');
      body.append(row);
    }
    if (!body.children.length) emptyRow(body, 5, '当前没有这一阶段的样本。');
  }

  function renderDetail() {
    const stock = sample();
    byId('candidate-detail').hidden = !stock;
    byId('detail-slot').hidden = !stock;
    byId('open-feature').disabled = !stock;
    if (!stock) return;
    byId('detail-title').textContent = label(stock);
    byId('detail-reason').textContent = stock.reason;
    byId('detail-data').textContent = `${stock.market} · ${stock.sector}`;
    putQuotes('detail-quotes', [
      ['成交额', `${fixed(stock.day.amount)} 亿元`], ['换手率', `${fixed(stock.day.turnover)}%`],
      ['量比', `${fixed(stock.ratio)} 倍`], ['换手变化', `${signed(stock.delta)} pp`],
      ['距涨停', `${fixed(stock.distance)} pp`], ['当日涨跌幅', `${signed(stock.pct)}%`]
    ]);
    byId('review').value = reviewed.get(key(stock)) ?? '待复核';
    byId('feature-json').textContent = JSON.stringify({
      date: data.date, symbol: stock.id, data_source: data.source, cleaning_status: '通过',
      daily_return_pct: stock.pct, volume_ratio_5d: stock.ratio, turnover_change_pp: stock.delta,
      rule: stock.signal, index: stock.market, industry: stock.sector,
      relative_return_10d_pp: session().comparisons[stock.id][10].excess,
      human_review: byId('review').value
    }, null, 2);
  }

  function drawChart(values, axisLabels, names) {
    const chart = byId('chart');
    const w = chart.clientWidth;
    const h = chart.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    chart.width = Math.round(w * dpr);
    chart.height = Math.round(h * dpr);
    const ctx = chart.getContext('2d');
    ctx.scale(dpr, dpr);
    const left = 44, right = w - 12, top = 18, bottom = h - 31;
    const low = Math.floor(Math.min(...values.flat()) - 1);
    const high = Math.ceil(Math.max(...values.flat()) + 1);
    const toX = i => left + (right - left) * i / (axisLabels.length - 1);
    const toY = n => top + (bottom - top) * (high - n) / (high - low);
    ctx.font = '13px "Microsoft YaHei", sans-serif';
    ctx.textBaseline = 'middle';
    for (let i = 0; i <= 4; i++) {
      const n = low + (high - low) * i / 4;
      const y = toY(n);
      ctx.beginPath();
      ctx.strokeStyle = '#d6e1ec';
      ctx.lineWidth = 1;
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();
      ctx.textAlign = 'right';
      ctx.fillStyle = '#4b6178';
      ctx.fillText(n.toFixed(1), left - 7, y);
    }
    for (const i of [0, Math.floor((axisLabels.length - 1) / 2), axisLabels.length - 1]) {
      ctx.textAlign = i === 0 ? 'left' : i === axisLabels.length - 1 ? 'right' : 'center';
      ctx.fillText(axisLabels[i].slice(5), toX(i), bottom + 15);
    }
    for (const i of [2, 1, 0]) {
      ctx.beginPath();
      ctx.strokeStyle = colors[i];
      ctx.lineWidth = i === 0 ? 3 : 2;
      values[i].forEach((value, point) => point ? ctx.lineTo(toX(point), toY(value)) : ctx.moveTo(toX(point), toY(value)));
      ctx.stroke();
    }
    chart.setAttribute('aria-label', `以 100 为起点的同期走势。${names.map((n, i) => `${n}终值 ${fixed(values[i].at(-1))}`).join('，')}`);
  }

  function renderComparison() {
    const stock = sample();
    byId('chart-content').hidden = !stock;
    byId('compare-empty').hidden = !!stock;
    byId('window').disabled = !stock;
    if (!stock) return;
    const series = session().comparisons[stock.id][byId('window').value];
    const names = [stock.name, stock.market, `${stock.sector}行业`];
    byId('comparison-metrics').replaceChildren(step('个股累计收益', `${signed(series.returns[0])}%`),
      step('相对市场指数', `${signed(series.excess[0])} pp`), step('相对所属行业', `${signed(series.excess[1])} pp`));
    byId('chart-legend').replaceChildren(...names.map((s, i) => {
      const li = el('li');
      const swatch = el('span', undefined, 'swatch');
      swatch.style.backgroundColor = colors[i];
      li.append(swatch, el('span', `${s} ${signed(series.returns[i])}%`));
      return li;
    }));
    drawChart(series.series, series.dates, names);
  }

  function markSelected() {
    for (const row of byId('candidates').children) {
      row.dataset.current = String(row.dataset.id === selected);
      row.querySelector('button')?.setAttribute('aria-pressed', row.dataset.current);
    }
  }

  function selectStock(id) {
    selected = id;
    markSelected();
    if (id) byId('compare-stock').value = id;
    renderDetail();
    renderComparison();
  }

  function render() {
    const view = run();
    const labels = ['行情样本', '通过清洗', '通过流动性', '进入候选池'];
    byId('steps').replaceChildren(...view.stages.map((n, i) => step(labels[i], n)));
    byId('threshold-readout').textContent = `本次门槛 · 成交额 ≥ ${fixed(view.threshold.amount)} 亿元 · 换手率 ≥ ${fixed(view.threshold.turnover)}%`;
    const status = byId('run-notice');
    status.dataset.warning = String(view.alert);
    status.textContent = `${view.alert ? '候选数量超出历史参考区间，需人工检查。' : '候选数量落在历史参考区间内。'}前 10 日参考 ${view.baseline.join('–')} 只。`;
    renderPicker();
    pages.trace = 0;
    if (!view.candidates.includes(selected)) selected = view.candidates[0];
    showSelectedPage();
    renderTrace();
  }

  function showSelectedPage() {
    pages.candidates = Math.floor(Math.max(0, run().candidates.indexOf(selected)) / pageSize('candidates'));
    renderCandidates();
    selectStock(selected);
  }

  function reflow() {
    const dialog = byId('detail-dialog');
    if (!mobileLayout.matches && dialog.open) dialog.close();
    byId(mobileLayout.matches ? 'mobile-detail-slot' : 'detail-slot').append(byId('candidate-detail'));
    showSelectedPage();
    renderTrace();
  }

  function showTab(tab, focus = false) {
    for (const item of tabs) {
      const active = item === tab;
      item.setAttribute('aria-selected', String(active));
      item.tabIndex = active ? 0 : -1;
      byId(item.getAttribute('aria-controls')).hidden = !active;
    }
    if (focus) tab.focus();
    if (tab.id === 'compare-tab') renderComparison();
  }

  function exportCsv() {
    const view = run();
    const rows = [['日期', '标的代码', '样本名称', '数据来源', '成交额亿元', '换手率%', '当日涨跌幅%', '量比', '距涨停pp', '触发信号', '人工复核', '筛选分位']];
    for (const id of view.candidates) {
      const item = view.trace.find(stock => stock.id === id);
      rows.push([data.date, id, item.name, data.source, item.day.amount, item.day.turnover, item.pct,
                 item.ratio, item.distance, item.signal, reviewed.get(key(item)) ?? '待复核', `P${threshold.value}`]);
    }
    const csv = rows.map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff', csv], {type: 'text/csv;charset=utf-8'}));
    const a = el('a');
    a.href = url;
    a.download = `screening-${data.date}-${mode.value}-P${threshold.value}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  for (const [i, sampleSession] of data.sessions.entries()) mode.add(new Option(sampleSession.name, i));
  byId('session-date').textContent = data.date;
  byId('session-date').dateTime = data.date;
  byId(mobileLayout.matches ? 'mobile-detail-slot' : 'detail-slot').append(byId('candidate-detail'));
  mobileLayout.addEventListener('change', reflow);
  mode.addEventListener('change', render);
  threshold.addEventListener('change', render);
  byId('trace-filter').addEventListener('change', () => { pages.trace = 0; renderTrace(); });
  byId('window').addEventListener('change', renderComparison);
  byId('compare-stock').addEventListener('change', event => {
    selected = event.target.value;
    showSelectedPage();
  });
  byId('view-compare').addEventListener('click', () => {
    if (byId('detail-dialog').open) byId('detail-dialog').close();
    showTab(byId('compare-tab'), true);
  });
  byId('export-csv').addEventListener('click', exportCsv);
  byId('open-rules').addEventListener('click', () => byId('rules-dialog').showModal());
  byId('open-feature').addEventListener('click', () => byId('feature-dialog').showModal());
  byId('review').addEventListener('change', event => { if (sample()) { reviewed.set(key(sample()), event.target.value); renderDetail(); } });
  for (const [direction, delta] of [['prev', -1], ['next', 1]]) {
    byId(`candidates-${direction}`).addEventListener('click', () => {
      pages.candidates += delta;
      renderCandidates();
      selectStock(run().candidates[pages.candidates * pageSize('candidates')]);
    });
    byId(`trace-${direction}`).addEventListener('click', () => {
      pages.trace += delta;
      renderTrace();
    });
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => showTab(tab));
    tab.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const target = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
        : (i + (event.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length;
      showTab(tabs[target], true);
    });
  });
  window.addEventListener('resize', renderComparison);
  render();
})();
