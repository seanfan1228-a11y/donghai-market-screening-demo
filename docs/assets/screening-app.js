(() => {
  'use strict';
  const data = window.SCREENING_SAMPLES;
  const byId = id => document.getElementById(id);
  const mode = byId('mode');
  const threshold = byId('threshold');
  const storagePrefix = 'donghai-screening-review-v3:';
  const reviewed = new Map();
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  const colors = ['#08765b', '#3869a9', '#a56720'];
  const mobileLayout = window.matchMedia('(max-width: 52rem)');
  const pages = { candidates: 0, trace: 0 };
  const pageSize = group => !mobileLayout.matches ? 5 : group === 'trace' ? 3 : 4;
  let selected;
  let chartView = 'cumulative';
  let reviewFromMobile = false;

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
  const key = row => `${storagePrefix}${data.date}:${mode.value}:${threshold.value}:${row.id}`;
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

  function stageStep(title, shortTitle, value) {
    const card = step(title, value);
    card.firstElementChild.classList.add('wide-label');
    card.prepend(el('span', shortTitle, 'short-label'));
    card.setAttribute('aria-label', title + ' ' + value);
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

  function reviewFor(stock) {
    const id = key(stock);
    if (!reviewed.has(id)) {
      try {
        reviewed.set(id, JSON.parse(localStorage.getItem(id)));
      } catch {
        reviewed.set(id, null);
      }
    }
    return reviewed.get(id);
  }

  function reviewFlags(stock) {
    return [
      ...(stock.signal === '量价背离' ? ['价涨量缩'] : []),
      ...(run().alert ? ['当日候选数量超出参考区间'] : [])
    ];
  }

  function openReview() {
    const stock = sample();
    const record = reviewFor(stock);
    const flags = reviewFlags(stock);
    byId('review-stock').textContent = label(stock);
    byId('review-context').textContent = `${mode.selectedOptions[0].text} · P${threshold.value}。复核依据：${flags.join('、') || stock.reason}。`;
    byId('review').value = record?.status ?? '';
    byId('review-note').value = record?.note ?? '';
    byId('review-note').setCustomValidity('');
    byId('review-message').textContent = '记录保存在当前浏览器。';
    reviewFromMobile = byId('detail-dialog').open;
    if (reviewFromMobile) byId('detail-dialog').close();
    byId('review-dialog').showModal();
  }

  function saveReview(event) {
    event.preventDefault();
    const noteInput = byId('review-note');
    const note = noteInput.value.trim();
    if (!note) {
      noteInput.setCustomValidity('请填写复核理由。');
      noteInput.reportValidity();
      return;
    }
    const record = {status: byId('review').value, note, reviewed_at: new Date().toISOString()};
    const id = key(sample());
    reviewed.set(id, record);
    try {
      localStorage.setItem(id, JSON.stringify(record));
    } catch {
      byId('review-message').textContent = '此浏览器无法保存，记录暂留在当前页面，可导出 CSV。';
      renderDetail();
      return;
    }
    renderDetail();
    byId('review-dialog').close();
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
    const record = reviewFor(stock);
    const flags = reviewFlags(stock);
    const status = byId('detail-status');
    status.textContent = record?.status ?? (flags.length ? '优先复核' : '待复核');
    status.dataset.tone = record?.status === '加入观察' ? 'good' : !record && flags.length ? 'caution' : 'muted';
    byId('feature-json').textContent = JSON.stringify({
      date: data.date, symbol: stock.id, data_source: data.source, cleaning_status: '通过',
      daily_return_pct: stock.pct, volume_ratio_5d: stock.ratio, turnover_change_pp: stock.delta,
      rule: stock.signal, index: stock.market, industry: stock.sector,
      relative_return_10d_pp: session().comparisons[stock.id][10].excess,
      history: session().trends[stock.id], review_flags: flags, human_review: record ?? {status: '待复核'}
    }, null, 2);
  }

  const chartStates = new Map();

  function drawChart(chart) {
    const state = chartStates.get(chart);
    if (!state || !chart.clientWidth || !chart.clientHeight) return;
    const {view, index} = state;
    const {values, dates, names, unit, baseline, reference} = view;
    const w = chart.clientWidth, h = chart.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    chart.width = Math.round(w * dpr);
    chart.height = Math.round(h * dpr);
    const ctx = chart.getContext('2d');
    ctx.scale(dpr, dpr);
    const left = 49, right = w - 16, top = 14, bottom = h - 24;
    const points = [...values.flat().filter(v => v != null), ...(baseline ?? []), ...(reference == null ? [] : [reference])];
    const min = Math.min(...points), max = Math.max(...points);
    const padding = (max - min || 1) * .13;
    const low = min - padding, high = max + padding;
    const toX = i => left + (right - left) * i / (dates.length - 1);
    const toY = n => top + (bottom - top) * (high - n) / (high - low);
    const line = (x1, y1, x2, y2, color, width = 1) => {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };

    if (baseline) {
      ctx.fillStyle = '#e5f0fc';
      ctx.fillRect(left, toY(baseline[1]), right - left, toY(baseline[0]) - toY(baseline[1]));
    }
    ctx.font = '12px "Microsoft YaHei", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#455d74';
    ctx.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
      const n = low + (high - low) * i / 4;
      const y = toY(n);
      line(left, y, right, y, '#dce6f1');
      const digits = view.whole || Math.max(Math.abs(low), Math.abs(high)) > 100 ? 0 : high - low < 5 ? 2 : 1;
      ctx.fillText(n.toFixed(digits), left - 6, y);
    }
    if (reference != null) {
      ctx.setLineDash([4, 4]);
      line(left, toY(reference), right, toY(reference), '#8297aa');
      ctx.setLineDash([]);
    }
    for (const i of [0, Math.floor((dates.length - 1) / 2), dates.length - 1]) {
      ctx.textAlign = i === 0 ? 'left' : i === dates.length - 1 ? 'right' : 'center';
      ctx.fillText(dates[i].slice(5), toX(i), bottom + 13);
    }
    for (let i = values.length - 1; i >= 0; i--) {
      ctx.beginPath();
      ctx.strokeStyle = colors[i];
      ctx.lineWidth = i === 0 ? 2.9 : 2;
      let previous = null;
      values[i].forEach((value, point) => {
        if (value != null) {
          if (previous == null) ctx.moveTo(toX(point), toY(value));
          else ctx.lineTo(toX(point), toY(value));
        }
        previous = value;
      });
      ctx.stroke();
    }
    const activeX = toX(index);
    ctx.setLineDash([3, 3]);
    line(activeX, top, activeX, bottom, '#8297aa');
    ctx.setLineDash([]);
    values.forEach((series, i) => {
      if (series[index] == null) return;
      ctx.beginPath();
      ctx.arc(activeX, toY(series[index]), 4, 0, Math.PI * 2);
      ctx.fillStyle = i === 0 && view.alert && index === dates.length - 1 ? '#a56720' : colors[i];
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    });
    const target = byId(chart.getAttribute('aria-describedby'));
    target.replaceChildren(el('strong', dates[index]), el('span',
      names.map((name, i) => name + ' ' + formatTrend(values[i][index], unit, view)).join(' · ')));
    state.bounds = [left, right];
  }

  function formatTrend(n, unit, view) {
    if (n == null) return '数据缺失';
    return (view.signed ? signed(n) : fixed(n, view.whole ? 0 : 2)) + unit;
  }

  function setChart(chart, view) {
    chartStates.set(chart, {view, index: view.dates.length - 1});
    chart.setAttribute('aria-label', view.label + '。按左右方向键逐日查看。');
    drawChart(chart);
  }

  function enableChart(chart) {
    function selectPoint(index) {
      const state = chartStates.get(chart);
      state.index = Math.min(state.view.dates.length - 1, Math.max(0, index));
      drawChart(chart);
    }
    chart.addEventListener('pointermove', event => {
      const state = chartStates.get(chart);
      if (!state?.bounds) return;
      const [left, right] = state.bounds;
      selectPoint(Math.round((event.offsetX - left) / (right - left) * (state.view.dates.length - 1)));
    });
    chart.addEventListener('keydown', event => {
      const state = chartStates.get(chart);
      if (!state || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      selectPoint(event.key === 'Home' ? 0 : event.key === 'End' ? state.view.dates.length - 1
        : state.index + (event.key === 'ArrowLeft' ? -1 : 1));
    });
  }

  function comparisonView(stock, length) {
    if (chartView === 'cumulative') {
      const record = session().comparisons[stock.id][length];
      const names = [stock.name, stock.market, stock.sector + '行业'];
      return {label: '个股、市场指数与行业基准的同期走势', dates: record.dates, values: record.series, names, unit: '',
        reference: 100, legend: record.returns.map(n => signed(n) + '%'),
        stats: [['个股同期收益', signed(record.returns[0]) + '%'],
          ['相对市场指数', signed(record.excess[0]) + ' pp'], ['相对所属行业', signed(record.excess[1]) + ' pp']],
        explanation: '起点为 100。超额收益＝个股同期收益率减去基准同期收益率。'};
    }
    const history = session().trends[stock.id];
    const dates = history.dates.slice(-length);
    if (chartView === 'excess') {
      const values = [history.market_excess.slice(-length), history.industry_excess.slice(-length)];
      const [market, industry] = values;
      const both = market.filter((n, i) => n > 0 && industry[i] > 0).length;
      return {label: '滚动 5 个交易日的相对收益', dates, values, names: ['相对' + stock.market, '相对' + stock.sector + '行业'],
        unit: ' pp', signed: true, reference: 0,
        stats: [['最新相对指数', signed(market.at(-1)) + ' pp'], ['最新相对行业', signed(industry.at(-1)) + ' pp'],
          ['同时跑赢两项基准', both + ' / ' + dates.length + ' 日']],
        explanation: '每个点回看前 5 个交易日。零线上方表示同期跑赢基准。'};
    }
    const key = byId('trend-metric').value;
    const [name, unit, explanation] = {
      price_change: ['日涨跌幅', '%', '收盘价相对上一交易日收盘价的变化。'],
      volume: ['日成交量', ' 万股', '对照放量或缩量日期，回看触发规则前的成交变化。'],
      volume_ratio: ['量比', ' 倍', '当日成交量除以前 5 日均量。低于 0.90 且价格上涨时触发量价背离。'],
      turnover: ['日换手率', '%', '按各交易日查看换手率。当日与此前 5 日均值的差用于判断换手抬升。']
    }[key];
    const values = history[key].slice(-length);
    const observed = values.filter(n => n != null);
    const view = {label: name + '趋势', dates, values: [values], names: [name], unit, explanation,
      signed: key === 'price_change', whole: key === 'volume', reference: key === 'volume_ratio' ? 1 : key === 'price_change' ? 0 : null};
    view.stats = [['当日' + name, formatTrend(values.at(-1), unit, view)],
      ['窗口均值', formatTrend(observed.reduce((sum, n) => sum + n, 0) / observed.length, unit, view)],
      ['窗口最高', formatTrend(Math.max(...observed), unit, view)]];
    return view;
  }

  function renderComparison() {
    const stock = sample();
    byId('chart-content').hidden = !stock;
    byId('compare-empty').hidden = !!stock;
    byId('window').disabled = !stock;
    if (!stock) return;
    const view = comparisonView(stock, Number(byId('window').value));
    byId('trend-metric').hidden = chartView !== 'metrics';
    byId('comparison-metrics').replaceChildren(...view.stats.map(([name, value]) => step(name, value)));
    byId('chart-legend').replaceChildren(...view.names.map((name, i) => {
      const li = el('li');
      const swatch = el('span', undefined, 'swatch');
      swatch.style.backgroundColor = colors[i];
      li.append(swatch, el('span', view.legend ? name + ' ' + view.legend[i] : name));
      return li;
    }));
    byId('trend-explanation').textContent = view.explanation;
    setChart(byId('chart'), view);
  }

  function openMonitor() {
    const view = run();
    byId('monitor-context').textContent = mode.selectedOptions[0].text + ' · P' + threshold.value +
      ' · 前 10 日参考区间 ' + view.baseline.join('–') + ' 只。' +
      (view.alert ? '今日越界，需复核行情环境。' : '');
    byId('monitor-dialog').showModal();
    setChart(byId('monitor-chart'), {label: '每日候选数量和历史参考区间',
      dates: data.monitor_dates, names: ['入选候选'], values: [view.counts],
      unit: ' 只', whole: true, alert: view.alert, baseline: view.baseline});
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
    const shortLabels = ['行情样本', '清洗通过', '流动性', '候选池'];
    byId('steps').replaceChildren(...view.stages.map((n, i) => stageStep(labels[i], shortLabels[i], n)));
    byId('threshold-readout').textContent = `本次门槛 · 成交额 ≥ ${fixed(view.threshold.amount)} 亿元 · 换手率 ≥ ${fixed(view.threshold.turnover)}%`;
    const status = byId('run-notice');
    status.dataset.warning = String(view.alert);
    status.textContent = `今日入选 ${view.counts.at(-1)} 只 · 历史参考 ${view.baseline.join('–')} 只${view.alert ? ' · 越界需复核' : ''}`;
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
    const rows = [['日期', '标的代码', '样本名称', '数据来源', '成交额亿元', '换手率%', '当日涨跌幅%', '量比', '距涨停pp',
      '触发信号', '人工复核', '筛选分位', '行情场景', '复核提示', '复核理由', '复核时间 UTC']];
    for (const id of view.candidates) {
      const item = view.trace.find(stock => stock.id === id);
      const record = reviewFor(item);
      const note = record?.note ?? '';
      rows.push([data.date, id, item.name, data.source, item.day.amount, item.day.turnover, item.pct,
                 item.ratio, item.distance, item.signal, record?.status ?? '待复核', `P${threshold.value}`,
                 session().name, reviewFlags(item).join('、'), /^[=+@-]/.test(note) ? "'" + note : note, record?.reviewed_at ?? '']);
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
  // A case-study link may select an existing synthetic scenario and candidate.
  const target = new URLSearchParams(location.search);
  if (Array.from(mode.options).some(o => o.value === target.get('scenario'))) mode.value = target.get('scenario');
  if (Array.from(threshold.options).some(o => o.value === target.get('level'))) threshold.value = target.get('level');
  if (run().candidates.includes(target.get('stock'))) selected = target.get('stock');
  mode.addEventListener('change', render);
  threshold.addEventListener('change', render);
  byId('trace-filter').addEventListener('change', () => { pages.trace = 0; renderTrace(); });
  byId('window').addEventListener('change', renderComparison);
  byId('trend-metric').addEventListener('change', renderComparison);
  const chartButtons = [...document.querySelectorAll('[data-chart-view]')];
  for (const button of chartButtons) {
    button.addEventListener('click', () => {
      chartView = button.dataset.chartView;
      for (const item of chartButtons) item.setAttribute('aria-pressed', String(item === button));
      renderComparison();
    });
  }
  enableChart(byId('chart'));
  enableChart(byId('monitor-chart'));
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
  byId('open-monitor').addEventListener('click', openMonitor);
  byId('open-review').addEventListener('click', openReview);
  byId('review-form').addEventListener('submit', saveReview);
  byId('review-note').addEventListener('input', event => event.currentTarget.setCustomValidity(''));
  byId('review-dialog').addEventListener('close', () => {
    if (reviewFromMobile && mobileLayout.matches && sample()) byId('detail-dialog').showModal();
    reviewFromMobile = false;
  });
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
  window.addEventListener('resize', () => {
    for (const chart of chartStates.keys()) drawChart(chart);
  });
  render();
})();
