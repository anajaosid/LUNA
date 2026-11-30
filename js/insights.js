/* =========================================================
   Luna — insights.js
   Averages, charts (native SVG), symptom frequency,
   mood trends and monthly/yearly summaries.
   ========================================================= */
'use strict';

const LunaInsights = (function () {
  const MOOD_SCORE = { awful: 1, low: 2, okay: 3, good: 4, great: 5 };
  const MOOD_LABEL = { 1: 'Awful', 2: 'Low', 3: 'Okay', 4: 'Good', 5: 'Great' };

  let summaryMode = 'month';
  let summaryYear = null;
  let summaryMonth = null;

  function esc(v) { return LunaApp.esc(v); }
  function icon(name, cls) { return LunaApp.icon(name, cls); }

  function ensureSummaryCursor() {
    if (summaryYear === null || summaryMonth === null) {
      const p = LunaDate.parts(LunaDate.todayISO());
      summaryYear = p.year;
      summaryMonth = p.month - 1;
    }
  }

  /* ======================= RENDER ======================= */
  function render(state) {
    ensureSummaryCursor();
    const model = state.model;
    const stats = model.stats;

    const pill = document.getElementById('insights-confidence-pill');
    if (pill) pill.textContent = `${model.confidence.label} confidence`;

    renderStats(state, model);
    renderCycleChart(state, model);
    renderSymptomChart(state);
    renderMoodChart(state);
    renderPeriodDurationChart(state, model);

    const tabs = document.getElementById('summary-tabs');
    if (tabs) {
      tabs.querySelectorAll('[data-summary]').forEach((btn) => {
        const active = btn.dataset.summary === summaryMode;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', String(active));
        btn.onclick = () => {
          summaryMode = btn.dataset.summary;
          LunaInsights.render(LunaApp.state);
        };
      });
    }
    renderSummary(state);

    const disclaimer = document.getElementById('insights-disclaimer');
    if (disclaimer) {
      disclaimer.innerHTML = `<strong>How these numbers work</strong>
        Averages use only the cycles and periods you have logged. Gaps shorter than 15 or longer than 90 days are left out as likely missing records.
        Everything here is descriptive — it is not a diagnosis, and missing logs are never treated as evidence about your health.
        ${stats.excludedCycles ? ` ${stats.excludedCycles} unusual gap${stats.excludedCycles === 1 ? '' : 's'} excluded.` : ''}`;
    }
  }

  function renderStats(state, model) {
    const root = document.getElementById('insights-stats');
    if (!root) return;
    const stats = model.stats;
    const hasCycles = stats.cycleSampleCount > 0;

    const journalCount = state.journal.length;
    const periodCount = stats.periods.length;

    root.innerHTML = `
      <div class="stat-grid">
        <div class="stat-card">
          <div class="stat-label">Average cycle</div>
          <div class="stat-value">${hasCycles ? stats.avgCycle : model.cycleLen}<small>days</small></div>
          <div class="stat-note">${hasCycles ? `${stats.cycleSampleCount} cycle${stats.cycleSampleCount === 1 ? '' : 's'} recorded` : 'from settings'}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Average period</div>
          <div class="stat-value">${stats.bleedingSampleCount ? stats.avgPeriod : model.periodLen}<small>days</small></div>
          <div class="stat-note">${stats.bleedingSampleCount ? `${stats.bleedingSampleCount} period${stats.bleedingSampleCount === 1 ? '' : 's'} recorded` : 'from settings'}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Shortest cycle</div>
          <div class="stat-value">${stats.minCycle || '—'}${stats.minCycle ? '<small>days</small>' : ''}</div>
          <div class="stat-note">${stats.minCycle ? 'recorded' : 'needs 2 periods'}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Longest cycle</div>
          <div class="stat-value">${stats.maxCycle || '—'}${stats.maxCycle ? '<small>days</small>' : ''}</div>
          <div class="stat-note">${stats.maxCycle ? 'recorded' : 'needs 2 periods'}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Periods logged</div>
          <div class="stat-value">${periodCount}<small>total</small></div>
          <div class="stat-note">${periodCount ? `latest ${esc(LunaDate.short(stats.lastPeriod.startDate))}` : 'none yet'}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Journal entries</div>
          <div class="stat-value">${journalCount}<small>total</small></div>
          <div class="stat-note">${journalCount ? `latest ${esc(LunaDate.short(state.journal[state.journal.length - 1].date))}` : 'none yet'}</div>
        </div>
      </div>`;
  }

  /* ---------- chart: cycle length ---------- */
  function renderCycleChart(state, model) {
    const root = document.getElementById('cycle-length-chart');
    if (!root) return;
    const cycles = model.stats.recentCycles.slice(-8);
    if (cycles.length < 1) {
      root.innerHTML = emptyChart('Not enough cycles', 'Log two periods so Luna can measure the gap between them.');
      return;
    }
    const items = cycles.map((c) => ({
      label: LunaDate.short(c.start),
      fullLabel: `${LunaDate.medium(c.start)} — ${c.days} days`,
      value: c.days
    }));
    const average = model.stats.avgCycle;
    root.innerHTML = barChart(items, {
      key: 'cycle',
      target: average,
      targetLabel: `Dashed line — your average of ${average} days`,
      ariaLabel: `Cycle lengths for the last ${items.length} cycles`,
      caption: `Bars show each recorded cycle in days. The dashed line marks your average (${average} days).`
    });
  }

  /* ---------- chart: period duration ---------- */
  function renderPeriodDurationChart(state, model) {
    const root = document.getElementById('period-duration-chart');
    if (!root) return;
    const periods = model.stats.bleeding.filter((b) => b.hasEnd).slice(-8);
    if (!periods.length) {
      root.innerHTML = emptyChart('No completed periods', 'Add an end date to your periods to see how long bleeding usually lasts.');
      return;
    }
    const items = periods.map((b) => ({
      label: LunaDate.short(b.startDate),
      fullLabel: `Started ${LunaDate.medium(b.startDate)} — ${b.days} days`,
      value: b.days
    }));
    root.innerHTML = barChart(items, {
      key: 'period',
      target: model.stats.avgPeriod,
      targetLabel: `Dashed line — average of ${model.stats.avgPeriod} days`,
      ariaLabel: 'Bleeding duration for recent periods',
      caption: 'Bars show bleeding days per period. Periods without an end date are excluded.'
    });
  }

  /* ---------- symptom frequency ---------- */
  function renderSymptomChart(state) {
    const root = document.getElementById('symptom-chart');
    if (!root) return;
    const entries = state.journal.slice(-90);
    if (!entries.length) {
      root.innerHTML = emptyChart('No journal entries yet', 'Log mood and symptoms in the Journal to see which ones recur.');
      return;
    }
    const counts = {};
    entries.forEach((entry) => {
      (entry.symptoms || []).forEach((s) => { counts[s] = (counts[s] || 0) + 1; });
      if (entry.headache) counts.Headache = (counts.Headache || 0) + 1;
      if (entry.bloating) counts.Bloating = (counts.Bloating || 0) + 1;
      if (entry.breastTenderness) counts['Breast tenderness'] = (counts['Breast tenderness'] || 0) + 1;
      if (entry.acne) counts.Acne = (counts.Acne || 0) + 1;
      if (entry.pain >= 4) counts['Pain 4+'] = (counts['Pain 4+'] || 0) + 1;
    });
    const list = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 8);
    if (!list.length) {
      root.innerHTML = emptyChart('No symptoms recorded', 'Symptoms you log will be counted here — including headache, bloating and pain.');
      return;
    }
    const max = list[0][1];
    root.innerHTML = `<div class="symptom-bars">${list.map(([name, count]) => `
      <div class="symptom-bar-row">
        <span class="symptom-name" title="${esc(name)}">${esc(name)}</span>
        <div class="symptom-track">
          <div class="symptom-fill" style="width:${Math.max(6, Math.round((count / max) * 100))}%"></div>
        </div>
        <span class="symptom-count">${count}</span>
      </div>`).join('')}</div>
      <p class="chart-cap">Out of ${entries.length} journal entr${entries.length === 1 ? 'y' : 'ies'} in the last 90 days.</p>`;
  }

  /* ---------- mood trend ---------- */
  function renderMoodChart(state) {
    const root = document.getElementById('mood-chart');
    if (!root) return;
    const withMood = state.journal.filter((e) => e.mood && MOOD_SCORE[e.mood]).slice(-14);
    if (withMood.length < 2) {
      root.innerHTML = emptyChart('Mood needs a few entries', 'Log your mood on at least two days to see a trend line.');
      return;
    }

    const width = 340;
    const height = 168;
    const pad = { top: 16, right: 12, bottom: 26, left: 42 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const n = withMood.length;

    const x = (i) => pad.left + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);
    const y = (score) => pad.top + plotH - ((score - 1) / 4) * plotH;

    const points = withMood.map((entry, i) => ({ x: x(i), y: y(MOOD_SCORE[entry.mood]), entry }));

    const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const areaPath = `${linePath} L${points[points.length - 1].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} L${points[0].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`;

    const gridLines = [1, 2, 3, 4, 5].map((score) => {
      const yy = y(score);
      return `<line class="chart-grid-line" x1="${pad.left}" x2="${width - pad.right}" y1="${yy}" y2="${yy}"/>
        <text class="chart-label" x="${pad.left - 7}" y="${yy + 3}" text-anchor="end">${MOOD_LABEL[score]}</text>`;
    }).join('');

    const dots = points.map((p) => `<circle class="chart-dot" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.2">
        <title>${esc(LunaDate.medium(p.entry.date))}: ${esc(MOOD_LABEL[MOOD_SCORE[p.entry.mood]])}</title>
      </circle>`).join('');

    const labelIndices = new Set();
    if (n <= 6) {
      points.forEach((_, i) => labelIndices.add(i));
    } else {
      const slots = 5;
      for (let s = 0; s < slots; s += 1) {
        labelIndices.add(Math.round((s * (n - 1)) / (slots - 1)));
      }
      labelIndices.add(n - 1);
    }
    const xLabels = points.map((p, i) => {
      if (!labelIndices.has(i)) return '';
      return `<text class="chart-label" x="${p.x.toFixed(1)}" y="${height - 8}" text-anchor="middle">${esc(LunaDate.short(p.entry.date))}</text>`;
    }).join('');

    root.innerHTML = `
      <svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img"
           aria-label="Mood trend across the last ${n} journal entries">
        ${gridLines}
        <path class="chart-area" d="${areaPath}"/>
        <path class="chart-line" d="${linePath}"/>
        ${dots}
        ${xLabels}
      </svg>
      <p class="chart-cap">Mood from ${esc(LunaDate.short(withMood[0].date))} to ${esc(LunaDate.short(withMood[n - 1].date))}. Dates with no mood logged are skipped.</p>`;
  }

  /* ---------- generic bar chart ---------- */
  function barChart(items, options) {
    const opts = options || {};
    const width = 340;
    const height = 172;
    const pad = { top: 20, right: 10, bottom: 28, left: 30 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const values = items.map((i) => i.value);
    const target = Number(opts.target) || 0;
    const maxValue = Math.max(...values, target, 1);
    const step = niceStep((maxValue * 1.1) / 4);
    const yMax = step * 4;
    const bandWidth = plotW / items.length;
    const barWidth = Math.min(30, bandWidth * 0.56);

    const y = (value) => pad.top + plotH - (value / yMax) * plotH;

    const grid = [0, 1, 2, 3, 4].map((index) => {
      const value = step * index;
      const yy = y(value);
      return `<line class="chart-grid-line" x1="${pad.left}" x2="${width - pad.right}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}"/>
        <text class="chart-label" x="${pad.left - 5}" y="${(yy + 3).toFixed(1)}" text-anchor="end">${value}</text>`;
    }).join('');

    const bars = items.map((item, index) => {
      const cx = pad.left + bandWidth * index + bandWidth / 2;
      const top = y(item.value);
      const barHeight = Math.max(2, pad.top + plotH - top);
      return `<g>
        <rect class="chart-bar" x="${(cx - barWidth / 2).toFixed(1)}" y="${top.toFixed(1)}"
          width="${barWidth.toFixed(1)}" height="${barHeight.toFixed(1)}" rx="4">
          <title>${esc(item.fullLabel || item.label)}</title>
        </rect>
        <text class="chart-value" x="${cx.toFixed(1)}" y="${(top - 5).toFixed(1)}" text-anchor="middle">${item.value}</text>
        <text class="chart-label" x="${cx.toFixed(1)}" y="${height - 9}" text-anchor="middle">${esc(item.label)}</text>
      </g>`;
    }).join('');

    const targetLine = target
      ? `<line x1="${pad.left}" x2="${width - pad.right}" y1="${y(target).toFixed(1)}" y2="${y(target).toFixed(1)}"
           stroke="var(--accent)" stroke-width="1.4" stroke-dasharray="4 4" opacity=".85"/>`
      : '';
    const legend = target
      ? `<div class="chart-legend-row"><span class="dash-swatch" aria-hidden="true"></span>${esc(opts.targetLabel || '')}</div>`
      : '';

    return `${legend}<svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(opts.ariaLabel || 'Chart')}">
        <defs>
          <linearGradient id="barGrad-${esc(opts.key || 'x')}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--rose-400)"/>
            <stop offset="100%" stop-color="var(--rose-600)"/>
          </linearGradient>
        </defs>
        <style>.chart-bar { fill: url(#barGrad-${esc(opts.key || 'x')}); }</style>
        <line class="chart-axis" x1="${pad.left}" x2="${pad.left}" y1="${pad.top}" y2="${pad.top + plotH}"/>
        ${grid}
        ${targetLine}
        ${bars}
      </svg>
      <p class="chart-cap">${esc(opts.caption || '')}</p>`;
  }

  function niceStep(raw) {
    if (!Number.isFinite(raw) || raw <= 0) return 1;
    const magnitude = Math.pow(10, Math.floor(Math.log10(raw)));
    const normalized = raw / magnitude;
    const options = [1, 1.5, 2, 2.5, 5, 10];
    const chosen = options.find((option) => normalized <= option) || 10;
    const value = chosen * magnitude;
    // Keep day counts whole.
    return Math.max(1, Math.round(value));
  }

  function emptyChart(title, text) {
    return `<div class="empty-mini"><strong>${esc(title)}</strong><br>${esc(text)}</div>`;
  }

  /* ---------- summaries ---------- */
  function rangeForSummary() {
    const year = summaryYear;
    const month = summaryMonth;
    if (summaryMode === 'month') {
      const start = `${year}-${String(month + 1).padStart(2, '0')}-01`;
      const end = LunaDate.addDays(LunaDate.addDays(start, LunaDate.daysInMonth(year, month) - 1), 0);
      return { start, end, label: LunaDate.monthYear(year, month), unit: 'month' };
    }
    return { start: `${year}-01-01`, end: `${year}-12-31`, label: String(year), unit: 'year' };
  }

  function inRange(date, start, end) {
    return Boolean(date) && date >= start && date <= end;
  }

  function relevantMedLogs(state, start, end) {
    return state.medLogs.filter((log) => inRange(log.date, start, end));
  }

  function renderSummary(state) {
    const root = document.getElementById('summary-content');
    if (!root) return;
    const range = rangeForSummary();
    const { start, end } = range;

    // Navigation header
    const canGoForward = summaryMode === 'month'
      ? `${summaryYear}-${String(summaryMonth + 1).padStart(2, '0')}` < LunaDate.todayISO().slice(0, 7)
      : summaryYear < new Date().getFullYear();

    const header = `
      <div class="row-between mb-3">
        <button class="icon-btn" data-sum-prev aria-label="Previous ${range.unit}">${icon('chevron-left')}</button>
        <strong style="font-family:var(--font-display);font-size:var(--step-1)">${esc(range.label)}</strong>
        <button class="icon-btn" data-sum-next aria-label="Next ${range.unit}" ${canGoForward ? '' : 'disabled'}>${icon('chevron-right')}</button>
      </div>`;

    const journal = state.journal.filter((entry) => inRange(entry.date, start, end));
    const wellness = state.wellness.filter((entry) => inRange(entry.date, start, end));
    const periods = state.model.stats.periods;
    const medLogs = relevantMedLogs(state, start, end);

    // Period days inside range
    let periodDays = 0;
    let cycleStarts = 0;
    periods.forEach((p) => {
      const pEnd = p.endDate || LunaDate.addDays(p.startDate, Math.max(0, state.model.periodLen - 1));
      const from = p.startDate > start ? p.startDate : start;
      const to = pEnd < end ? pEnd : end;
      if (from <= to) periodDays += LunaDate.diffDays(to, from) + 1;
      if (inRange(p.startDate, start, end)) cycleStarts += 1;
    });

    const symptoms = {};
    journal.forEach((entry) => {
      (entry.symptoms || []).forEach((s) => { symptoms[s] = (symptoms[s] || 0) + 1; });
      if (entry.headache) symptoms.Headache = (symptoms.Headache || 0) + 1;
      if (entry.bloating) symptoms.Bloating = (symptoms.Bloating || 0) + 1;
      if (entry.breastTenderness) symptoms['Breast tenderness'] = (symptoms['Breast tenderness'] || 0) + 1;
      if (entry.acne) symptoms.Acne = (symptoms.Acne || 0) + 1;
    });
    const topSymptoms = Object.entries(symptoms).sort((a, b) => b[1] - a[1]).slice(0, 3);

    const moods = journal.filter((e) => e.mood && MOOD_SCORE[e.mood]).map((e) => MOOD_SCORE[e.mood]);
    const avgMood = moods.length ? Math.round((moods.reduce((a, b) => a + b, 0) / moods.length) * 10) / 10 : null;
    const moodLabel = avgMood ? MOOD_LABEL[Math.round(avgMood)] : null;

    const waterEntries = wellness.filter((w) => w.water > 0);
    const avgWater = waterEntries.length
      ? Math.round((waterEntries.reduce((sum, w) => sum + w.water, 0) / waterEntries.length) * 10) / 10
      : null;

    const sleepEntries = wellness.filter((w) => Number(w.sleepHours) > 0);
    const avgSleep = sleepEntries.length
      ? Math.round((sleepEntries.reduce((sum, w) => sum + Number(w.sleepHours), 0) / sleepEntries.length) * 10) / 10
      : null;

    const exerciseMinutes = wellness.reduce((sum, w) => sum + (w.exercise || []).reduce((s, e) => s + (Number(e.minutes) || 0), 0), 0);

    const dosesTaken = medLogs.filter((l) => l.taken).length;
    const dosesTracked = medLogs.length;
    const adherence = dosesTracked ? Math.round((dosesTaken / dosesTracked) * 100) : null;

    const hasAnything = journal.length || wellness.length || periodDays || medLogs.length;

    const cells = [
      { label: 'Period days', value: periodDays || '0', note: `${cycleStarts} ${LunaApp.plural(cycleStarts, 'period')} started` },
      { label: 'Journal entries', value: journal.length, note: avgMood ? `avg mood ${moodLabel}` : 'no moods logged' },
      { label: 'Avg water', value: avgWater !== null ? avgWater : '—', note: avgWater !== null ? 'glasses on logged days' : 'not logged' },
      { label: 'Avg sleep', value: avgSleep !== null ? avgSleep : '—', note: avgSleep !== null ? 'hours on logged days' : 'not logged' },
      { label: 'Movement', value: exerciseMinutes, note: 'minutes logged' },
      { label: 'Medication', value: adherence !== null ? `${adherence}%` : '—', note: adherence !== null ? `${dosesTaken}/${dosesTracked} doses marked` : 'no doses tracked' }
    ];

    let extra = '';
    if (topSymptoms.length) {
      extra = `<p class="field-hint mt-3">Most logged symptoms: ${topSymptoms.map(([name, count]) => `${esc(name)} (${count})`).join(', ')}.</p>`;
    }

    let monthRows = '';
    if (summaryMode === 'year') {
      const rows = [];
      for (let m = 0; m < 12; m += 1) {
        const mStart = `${summaryYear}-${String(m + 1).padStart(2, '0')}-01`;
        const mEnd = LunaDate.addDays(mStart, LunaDate.daysInMonth(summaryYear, m) - 1);
        const mJournal = state.journal.filter((e) => inRange(e.date, mStart, mEnd)).length;
        const mPeriods = periods.filter((p) => inRange(p.startDate, mStart, mEnd)).length;
        const mWater = state.wellness.filter((w) => inRange(w.date, mStart, mEnd) && w.water > 0).length;
        if (!mJournal && !mPeriods && !mWater) continue;
        rows.push(`<div class="month-row">
          <span class="month-name">${esc(LunaDate.MONTHS_SHORT[m])}</span>
          <span class="month-meta">${mPeriods ? `${mPeriods} ${LunaApp.plural(mPeriods, 'period')}` : 'no period'} · ${mJournal} journal · ${mWater} water days</span>
          <span class="pill">${mJournal + mPeriods + mWater ? 'logged' : ''}</span>
        </div>`);
      }
      monthRows = rows.length
        ? `<div class="month-list">${rows.join('')}</div>`
        : '<p class="empty-mini mt-3">Nothing logged this year yet.</p>';
    }

    root.innerHTML = `
      ${header}
      ${!hasAnything ? `<div class="empty-state" style="padding:var(--space-4) 0">
        <img src="assets/empty-insights.svg" alt="">
        <p class="empty-title">Nothing logged in this ${range.unit}</p>
        <p class="empty-text">Records you add in the Journal or Wellness screens will be summarised here — no invented statistics.</p>
      </div>` : `
        <div class="summary-grid">
          ${cells.map((cell) => `<div class="summary-cell">
            <div class="stat-label">${esc(cell.label)}</div>
            <div class="stat-value">${esc(String(cell.value))}</div>
            <div class="stat-note">${esc(cell.note)}</div>
          </div>`).join('')}
        </div>
        ${extra}
      `}
      ${monthRows}`;

    const prevBtn = root.querySelector('[data-sum-prev]');
    const nextBtn = root.querySelector('[data-sum-next]');
    if (prevBtn) {
      prevBtn.onclick = () => {
        if (summaryMode === 'month') {
          summaryMonth -= 1;
          if (summaryMonth < 0) { summaryMonth = 11; summaryYear -= 1; }
        } else {
          summaryYear -= 1;
        }
        LunaInsights.render(LunaApp.state);
      };
    }
    if (nextBtn) {
      nextBtn.onclick = () => {
        if (summaryMode === 'month') {
          summaryMonth += 1;
          if (summaryMonth > 11) { summaryMonth = 0; summaryYear += 1; }
        } else {
          summaryYear += 1;
        }
        LunaInsights.render(LunaApp.state);
      };
    }
  }

  return {
    render
  };
})();
