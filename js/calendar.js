/* =========================================================
   Luna — calendar.js
   Month calendar with predictions, day detail panel,
   period logging/editing modal and the Cycle view.
   ========================================================= */
'use strict';

const LunaCalendar = (function () {
  const WEEK_START = 0; // Sunday

  let viewYear = null;
  let viewMonth = null;
  let selectedDate = null;

  function todayIso() { return LunaDate.todayISO(); }

  function ensureViewState(model) {
    const today = todayIso();
    if (viewYear === null || viewMonth === null) {
      const p = LunaDate.parts(today);
      viewYear = p.year;
      viewMonth = p.month - 1;
    }
    if (!selectedDate) selectedDate = today;
    return model;
  }

  function escape(value) { return LunaApp.esc(value); }
  function icon(name, cls) { return LunaApp.icon(name, cls); }

  function isCurrentMonthVisible() {
    const p = LunaDate.parts(todayIso());
    return p.year === viewYear && p.month - 1 === viewMonth;
  }

  function spottingSet(journal) {
    return new Set(journal.filter((e) => e.flow === 'spotting').map((e) => e.date));
  }

  function journalSet(journal) {
    return new Set(journal.map((e) => e.date));
  }

  /* ======================= CALENDAR ======================= */
  function render(state) {
    const model = state.model;
    ensureViewState(model);

    const label = document.getElementById('cal-month-label');
    if (label) label.textContent = LunaDate.monthYear(viewYear, viewMonth);

    const jump = document.getElementById('cal-jump-today');
    if (jump) jump.hidden = isCurrentMonthVisible();

    renderWeekdays();
    renderGrid(state);
    renderLegend();
    renderLateBanner(state);
    renderDayPanel(state);
    renderHistory(state);

    const prev = document.getElementById('cal-prev');
    const next = document.getElementById('cal-next');
    const todayBtn = document.getElementById('btn-cal-today');
    const jumpBtn = document.getElementById('cal-jump-today');

    if (prev) prev.onclick = () => changeMonth(-1);
    if (next) next.onclick = () => changeMonth(1);
    if (todayBtn) todayBtn.onclick = () => goToday();
    if (jumpBtn) jumpBtn.onclick = () => goToday();
  }

  function changeMonth(delta) {
    viewMonth += delta;
    if (viewMonth < 0) { viewMonth = 11; viewYear -= 1; }
    if (viewMonth > 11) { viewMonth = 0; viewYear += 1; }
    LunaCalendar.render(LunaApp.state);
  }

  function goToday() {
    const p = LunaDate.parts(todayIso());
    viewYear = p.year;
    viewMonth = p.month - 1;
    selectedDate = todayIso();
    LunaCalendar.render(LunaApp.state);
  }

  function renderWeekdays() {
    const root = document.getElementById('cal-weekdays');
    if (!root || root.dataset.built === 'true') return;
    const labels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    root.innerHTML = labels.map((d) => `<span aria-hidden="true">${d.slice(0, 2)}</span>`).join('');
    root.dataset.built = 'true';
  }

  function renderGrid(state) {
    const grid = document.getElementById('cal-grid');
    if (!grid) return;
    const model = state.model;
    const today = todayIso();
    const firstOfMonth = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-01`;
    const firstParts = LunaDate.parts(firstOfMonth);
    const leading = (firstParts.weekday - WEEK_START + 7) % 7;
    const gridStart = LunaDate.addDays(firstOfMonth, -leading);

    const context = {
      stats: model.stats,
      cycleLen: model.cycleLen,
      periodLen: model.periodLen,
      luteal: model.luteal,
      anchor: model.anchor,
      predictedPeriods: model.predictedPeriods,
      fertileWindows: model.fertileWindows,
      ovulationDays: model.ovulationDays,
      today,
      lateDays: model.lateDays
    };

    const spot = spottingSet(state.journal);
    const withJournal = journalSet(state.journal);
    const showLabels = state.prefs.calLabels !== false;

    let html = '';
    for (let i = 0; i < 42; i += 1) {
      const iso = LunaDate.addDays(gridStart, i);
      const p = LunaDate.parts(iso);
      const dayInfo = LunaCycle.annotateDay(LunaCycle.describeDay(iso, context), spot, withJournal);
      const outside = p.month - 1 !== viewMonth || p.year !== viewYear;

      const classes = ['cal-day'];
      const isSelected = iso === selectedDate;
      if (outside) classes.push('is-outside');
      if (iso === today) classes.push('is-today');
      if (dayInfo.isPeriod) classes.push('is-period');
      else if (dayInfo.isPredictedPeriod) classes.push('is-predicted');
      if (dayInfo.isFertile) classes.push('is-fertile');
      if (dayInfo.isOvulation) classes.push('is-ovulation');
      if (dayInfo.isSpotting && !dayInfo.isPeriod) classes.push('is-spotting');
      const lateHere = model.lateDays > 0 && !dayInfo.isPeriod &&
        model.nextPeriod && iso >= model.nextPeriod.start && iso <= today;
      if (lateHere) classes.push('is-late');
      if (dayInfo.hasJournal) classes.push('has-entry');
      if (isSelected) classes.push('is-selected');

      const statusBits = [];
      if (dayInfo.isPeriod) statusBits.push('logged period day');
      if (dayInfo.isPredictedPeriod) statusBits.push('predicted period');
      if (dayInfo.isSpotting) statusBits.push('spotting');
      if (dayInfo.isFertile) statusBits.push(dayInfo.isOvulation ? 'estimated ovulation' : 'estimated fertile day');
      if (lateHere) statusBits.push('later than estimated');
      if (dayInfo.hasJournal) statusBits.push('journal entry');

      let badge = '';
      if (showLabels && !outside) {
        if (lateHere) badge = 'late';
        else if (dayInfo.isOvulation) badge = 'ovu';
        else if (dayInfo.isSpotting && !dayInfo.isPeriod) badge = 'spot';
      }

      // Name comes from the content itself (number + status + hidden description),
      // which keeps visible text and accessible name in sync.
      const description = `${LunaDate.long(iso)}${statusBits.length ? `, ${statusBits.join(', ')}` : ''}`;

      html += `<button type="button" class="${classes.join(' ')}"
        aria-pressed="${isSelected}"
        tabindex="${isSelected ? '0' : '-1'}"
        data-date="${iso}" ${dayInfo.isToday ? 'aria-current="date"' : ''}>
        <span class="cal-num">${p.day}</span>
        ${badge ? `<span class="cal-badge">${badge}</span>` : ''}
        <span class="sr-only">${escape(description)}</span>
      </button>`;
    }

    grid.innerHTML = html;
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', `${LunaDate.monthYear(viewYear, viewMonth)} — choose a day`);

    grid.querySelectorAll('[data-date]').forEach((btn) => {
      btn.addEventListener('click', () => selectDay(btn.dataset.date));
    });

    // Roving-tabindex keyboard navigation: arrows move by day/week.
    grid.onkeydown = (event) => {
      const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
      if (event.key in moves) {
        event.preventDefault();
        selectDay(LunaDate.addDays(selectedDate || todayIso(), moves[event.key]), { focus: true });
        return;
      }
      if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        const firstOfMonth = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-01`;
        const isoDate = event.key === 'Home'
          ? firstOfMonth
          : LunaDate.addDays(firstOfMonth, LunaDate.daysInMonth(viewYear, viewMonth) - 1);
        selectDay(isoDate, { focus: true });
      }
    };
  }

  function selectDay(iso, options) {
    if (!LunaDate.isValidISO(iso)) return;
    selectedDate = iso;
    const parts = LunaDate.parts(iso);
    viewYear = parts.year;
    viewMonth = parts.month - 1;
    LunaCalendar.render(LunaApp.state);
    if (options && options.focus) {
      const btn = document.querySelector(`.cal-day[data-date="${iso}"]`);
      if (btn) btn.focus({ preventScroll: false });
    }
    const panel = document.querySelector('.day-panel');
    if (panel && panel.scrollIntoView && !(options && options.focus)) {
      panel.scrollIntoView({ behavior: LunaApp.state.prefs.reduceMotion ? 'auto' : 'smooth', block: 'nearest' });
    }
  }

  function renderLegend() {
    const root = document.getElementById('cal-legend');
    if (!root) return;
    const items = [
      { cls: 'sw-period', label: 'Recorded period' },
      { cls: 'sw-predicted', label: 'Predicted period' },
      { cls: 'sw-fertile', label: 'Fertile window (est.)' },
      { cls: 'sw-ovulation', label: 'Estimated ovulation' },
      { cls: 'sw-spotting', label: 'Spotting' },
      { cls: 'sw-late', label: 'Later than estimated' },
      { cls: 'sw-today', label: 'Today' }
    ];
    root.innerHTML = items.map((item) => `
      <span class="legend-item"><span class="legend-swatch ${item.cls}" aria-hidden="true"></span>${escape(item.label)}</span>
    `).join('');
  }

  function renderLateBanner(state) {
    const root = document.getElementById('calendar-late-banner');
    if (!root) return;
    const model = state.model;
    if (model.lateDays > 0 && !model.ongoingPeriod) {
      root.innerHTML = `
        <div class="banner banner-warn" role="status">
          ${icon('alert')}
          <div>
            <strong>${model.lateDays} ${LunaApp.plural(model.lateDays, 'day')} later than estimated</strong>
            Estimated start was ${escape(LunaDate.medium(model.nextPeriod.start))}. This is a timing estimate, not a diagnosis — see the note in Cycle for what late periods can mean.
            <div class="btn-row">
              <button class="btn btn-primary btn-sm" data-late-log>Log it started</button>
            </div>
          </div>
        </div>`;
      const btn = root.querySelector('[data-late-log]');
      if (btn) btn.onclick = () => quickLogToday();
    } else {
      root.innerHTML = '';
    }
  }

  function renderDayPanel(state) {
    const root = document.getElementById('calendar-day-panel');
    if (!root) return;
    const model = state.model;
    const iso = selectedDate || todayIso();
    const context = {
      stats: model.stats,
      cycleLen: model.cycleLen,
      periodLen: model.periodLen,
      luteal: model.luteal,
      anchor: model.anchor,
      predictedPeriods: model.predictedPeriods,
      fertileWindows: model.fertileWindows,
      ovulationDays: model.ovulationDays,
      today: todayIso(),
      lateDays: model.lateDays
    };
    const info = LunaCycle.annotateDay(
      LunaCycle.describeDay(iso, context),
      spottingSet(state.journal),
      journalSet(state.journal)
    );
    const journal = state.journal.find((e) => e.date === iso);
    const record = info.record;
    const isFuture = iso > todayIso();
    const phase = LunaPhase.get(info.phaseKey);

    const statuses = [];
    if (record) {
      const day = LunaDate.diffDays(iso, record.startDate) + 1;
      statuses.push(`Recorded period — day ${day}${record.endDate ? ` of ${LunaDate.diffDays(record.endDate, record.startDate) + 1}` : ' (end not recorded)'}${record.flow ? ` · ${record.flow} flow` : ''}`);
    } else if (info.isPredictedPeriod) {
      statuses.push('Predicted period day (estimate)');
    }
    if (info.isSpotting && !record) statuses.push('Spotting recorded in your journal');
    if (info.isFertile) statuses.push(info.isOvulation ? 'Estimated ovulation day' : 'Within the estimated fertile window');
    if (!record && !info.isPredictedPeriod && !info.isFertile) statuses.push(`${phase.name} phase (estimated)`);
    if (journal) statuses.push('Journal entry exists for this day');
    const lateHere = model.lateDays > 0 && model.nextPeriod && iso >= model.nextPeriod.start && iso <= todayIso() && !record;
    if (lateHere) statuses.push('Later than the estimated start');

    const actions = [];
    if (!isFuture) {
      if (record) {
        actions.push(`<button class="btn btn-primary btn-sm" data-day-edit>Edit this period</button>`);
      } else if (!info.isPredictedPeriod || true) {
        actions.push(`<button class="btn btn-primary btn-sm" data-day-log>Start a period here</button>`);
      }
      if (!info.isPeriod) {
        actions.push(`<button class="btn btn-ghost btn-sm" data-day-spotting>Add spotting</button>`);
      }
    }
    actions.push(`<button class="btn btn-ghost btn-sm" data-day-journal>${journal ? 'Edit journal entry' : 'Add journal entry'}</button>`);

    root.innerHTML = `
      <section class="card day-panel" aria-labelledby="day-panel-title">
        <div class="day-panel-head">
          <div>
            <h2 class="day-panel-date" id="day-panel-title">${escape(LunaDate.medium(iso))}</h2>
            <p class="day-panel-sub">${escape(LunaDate.weekdayLong(iso))} · ${escape(LunaDate.relative(iso))}</p>
          </div>
          ${iso === todayIso() ? '<span class="pill pill-soft">Today</span>' : ''}
        </div>
        <div class="day-status-list">
          ${statuses.map((s) => `<div class="day-status">${icon('check')}<span>${escape(s)}</span></div>`).join('')}
        </div>
        ${isFuture ? '<p class="field-hint">Future dates can’t be logged — Luna only records what has happened. Predictions for future days are estimates.</p>' : ''}
        <div class="btn-row">${actions.join('')}</div>
      </section>`;

    const logBtn = root.querySelector('[data-day-log]');
    if (logBtn) logBtn.onclick = () => openPeriodModal('new', null, iso);
    const editBtn = root.querySelector('[data-day-edit]');
    if (editBtn) editBtn.onclick = () => openPeriodModal('edit', record);
    const spotBtn = root.querySelector('[data-day-spotting]');
    if (spotBtn) spotBtn.onclick = () => markSpotting(iso);
    const journalBtn = root.querySelector('[data-day-journal]');
    if (journalBtn) journalBtn.onclick = () => LunaApp.setRoute('journal', { date: iso });
  }

  function renderHistory(state) {
    const root = document.getElementById('calendar-history');
    if (!root) return;
    const periods = state.model.stats.periods.slice().reverse();
    if (!periods.length) {
      root.innerHTML = `<div class="empty-mini">No periods recorded yet. Your history will appear here.</div>`;
      return;
    }
    const cycleLengths = state.model.stats.rawCycles;
    root.innerHTML = `<div class="history-list">${periods.slice(0, 6).map((p) => {
      const length = p.endDate ? LunaDate.diffDays(p.endDate, p.startDate) + 1 : null;
      const cycleRecord = cycleLengths.find((c) => c.start === p.startDate);
      return `<div class="history-row">
        <div class="history-main">
          <div class="history-title">${escape(LunaDate.range(p.startDate, p.endDate, { year: false }))}</div>
          <div class="history-sub">${length ? `${length} ${LunaApp.plural(length, 'day')} bleeding` : 'End date not recorded'}${cycleRecord ? ` · ${cycleRecord.days}-day cycle` : ''}${p.flow ? ` · ${escape(p.flow)} flow` : ''}</div>
        </div>
        <div class="history-actions">
          <button class="icon-btn" data-hist-edit="${escape(p.id)}" aria-label="Edit period starting ${escape(LunaDate.medium(p.startDate))}">${icon('edit')}</button>
          <button class="icon-btn" data-hist-delete="${escape(p.id)}" aria-label="Delete period starting ${escape(LunaDate.medium(p.startDate))}">${icon('trash')}</button>
        </div>
      </div>`;
    }).join('')}</div>`;

    root.querySelectorAll('[data-hist-edit]').forEach((btn) => {
      btn.onclick = () => {
        const period = state.periods.find((p) => p.id === btn.dataset.histEdit);
        if (period) openPeriodModal('edit', period);
      };
    });
    root.querySelectorAll('[data-hist-delete]').forEach((btn) => {
      btn.onclick = () => deletePeriod(btn.dataset.histDelete);
    });
  }

  /* ======================= PERIOD ACTIONS ======================= */
  async function markSpotting(iso) {
    const existing = LunaApp.getJournalEntry(iso);
    const record = {
      id: existing ? existing.id : iso,
      date: iso,
      mood: existing ? existing.mood : '',
      symptoms: existing ? existing.symptoms : [],
      pain: existing ? existing.pain : 0,
      painLocation: existing ? existing.painLocation : [],
      flow: 'spotting',
      discharge: existing ? existing.discharge : '',
      acne: existing ? existing.acne : false,
      headache: existing ? existing.headache : false,
      bloating: existing ? existing.bloating : false,
      breastTenderness: existing ? existing.breastTenderness : false,
      energy: existing ? existing.energy : '',
      notes: existing ? existing.notes : '',
      createdAt: existing ? existing.createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    await LunaDB.put('journal', record);
    await LunaApp.refresh({ skipRender: true });
    LunaApp.render();
    LunaApp.toast(`Spotting recorded for ${LunaDate.short(iso)}.`, 'ok');
  }

  async function quickLogToday() {
    const today = todayIso();
    const duplicate = LunaCycle.normalizePeriods(LunaApp.state.periods).find((p) =>
      p.startDate <= today && (p.endDate ? p.endDate >= today : LunaDate.diffDays(today, p.startDate) <= 12));
    if (duplicate) {
      LunaApp.toast(`A period is already recorded for ${LunaDate.short(today)}.`, 'warn');
      return;
    }
    const record = {
      id: LunaApp.uid('p'),
      startDate: today,
      endDate: null,
      flow: 'medium',
      pain: 0,
      cramps: false,
      spotting: false,
      notes: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    await LunaDB.put('periods', record);
    await LunaApp.refresh({ skipRender: true });
    LunaApp.render();
    LunaApp.toast('Period logged for today. Add an end date when it stops.', 'ok', { duration: 4200 });
  }

  function findOverlap(startDate, endDate, ignoreId) {
    const periods = LunaCycle.normalizePeriods(LunaApp.state.periods).filter((p) => p.id !== ignoreId);
    const newEnd = endDate || startDate;
    return periods.find((p) => {
      const pEnd = p.endDate || (p.startDate === startDate ? startDate : LunaDate.addDays(p.startDate, 12));
      return startDate <= pEnd && newEnd >= p.startDate;
    }) || null;
  }

  function openPeriodModal(mode, period, presetDate) {
    const today = todayIso();
    const isEdit = mode === 'edit' && period;
    const start = isEdit ? period.startDate : (presetDate || today);
    const end = isEdit ? period.endDate : null;
    const ongoing = isEdit ? !period.endDate : true;

    const formHtml = `
      <form id="period-form" novalidate>
        <div class="summary-strip" id="period-summary">
          <span>Today is <b>${escape(LunaDate.medium(today))}</b></span>
          <span>Average cycle: <b>${LunaApp.state.model.cycleLen} days</b></span>
        </div>
        <div class="field">
          <label class="field-label" for="p-start">First day of bleeding</label>
          <input class="input" type="date" id="p-start" max="${today}" value="${escape(start)}" required data-autofocus>
        </div>
        <div class="toggle-list" style="margin-top:0">
          <label class="toggle-row" for="p-ongoing">
            <span>Still bleeding — no end date yet<small>You can add the last day later.</small></span>
            <input type="checkbox" class="switch" id="p-ongoing" ${ongoing ? 'checked' : ''}>
          </label>
        </div>
        <div class="field" id="p-end-wrap" ${ongoing ? 'hidden' : ''}>
          <label class="field-label" for="p-end">Last day of bleeding</label>
          <input class="input" type="date" id="p-end" max="${today}" value="${escape(end || LunaDate.addDays(start, Math.max(0, LunaApp.state.model.periodLen - 1)))}">
        </div>
        <div class="field-row">
          <div class="field">
            <label class="field-label" for="p-flow">Flow intensity</label>
            <select class="select" id="p-flow">
              ${['spotting', 'light', 'medium', 'heavy'].map((f) => `<option value="${f}" ${((isEdit ? period.flow : 'medium') === f) ? 'selected' : ''}>${f[0].toUpperCase() + f.slice(1)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="p-pain">Pain <span class="range-value" id="p-pain-val">${isEdit ? period.pain || 0 : 0}</span>/10</label>
            <input class="range" type="range" id="p-pain" min="0" max="10" step="1" value="${isEdit ? period.pain || 0 : 0}">
          </div>
        </div>
        <div class="toggle-list">
          <label class="toggle-row" for="p-cramps"><span>Cramps</span>
            <input type="checkbox" class="switch" id="p-cramps" ${isEdit && period.cramps ? 'checked' : ''}></label>
          <label class="toggle-row" for="p-spot"><span>Started as spotting</span>
            <input type="checkbox" class="switch" id="p-spot" ${isEdit && period.spotting ? 'checked' : ''}></label>
        </div>
        <div class="field">
          <label class="field-label" for="p-notes">Bleeding notes</label>
          <textarea class="input textarea" id="p-notes" rows="3" maxlength="1000" placeholder="Clots, pad changes, anything you want to remember…">${isEdit ? escape(period.notes || '') : ''}</textarea>
        </div>
        <p class="field-error" id="p-error" role="alert" hidden></p>
      </form>
    `;

    const handle = LunaApp.openModal({
      title: isEdit ? 'Edit period' : 'Log a period',
      subtitle: isEdit ? 'Corrections update your predictions immediately.' : 'Only real dates — Luna never guesses your records.',
      body: formHtml,
      footer: `
        <button type="button" class="btn btn-ghost" data-modal-close>Cancel</button>
        <button type="button" class="btn btn-primary" id="p-save">${isEdit ? 'Save changes' : 'Save period'}</button>
      `
    });

    const modal = handle.el;
    const startInput = modal.querySelector('#p-start');
    const endInput = modal.querySelector('#p-end');
    const ongoingToggle = modal.querySelector('#p-ongoing');
    const endWrap = modal.querySelector('#p-end-wrap');
    const painRange = modal.querySelector('#p-pain');
    const painVal = modal.querySelector('#p-pain-val');
    const errorEl = modal.querySelector('#p-error');

    if (isEdit) {
      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'btn btn-danger btn-sm';
      deleteBtn.style.marginTop = '14px';
      deleteBtn.textContent = 'Delete this period';
      deleteBtn.addEventListener('click', async () => {
        handle.close();
        await deletePeriod(period.id);
      });
      modal.querySelector('.modal-body').appendChild(deleteBtn);
    }

    ongoingToggle.addEventListener('change', () => {
      endWrap.hidden = ongoingToggle.checked;
      if (!ongoingToggle.checked && !endInput.value) {
        endInput.value = LunaDate.addDays(startInput.value || today, Math.max(0, LunaApp.state.model.periodLen - 1));
      }
    });

    painRange.addEventListener('input', () => { painVal.textContent = painRange.value; });

    startInput.addEventListener('change', () => {
      if (!ongoingToggle.checked) {
        endInput.value = '';
        errorEl.hidden = true;
      }
    });

    modal.querySelector('#p-save').addEventListener('click', savePeriod);

    async function savePeriod() {
      errorEl.hidden = true;
      const startValue = startInput.value;
      const endValue = ongoingToggle.checked ? null : (endInput.value || null);

      if (!LunaDate.isValidISO(startValue)) {
        return showError('Choose a valid first day for this period.');
      }
      if (startValue > today) {
        return showError('A period can’t start in the future. Pick today or earlier.');
      }
      if (!ongoingToggle.checked) {
        if (!endValue) return showError('Add the last day of bleeding, or switch on “Still bleeding”.');
        if (!LunaDate.isValidISO(endValue)) return showError('The end date is not valid.');
        if (endValue < startValue) return showError('The last day can’t be before the first day.');
        if (endValue > today) return showError('The end date can’t be in the future.');
        const duration = LunaDate.diffDays(endValue, startValue) + 1;
        if (duration > 14) {
          return showError('That would be a 15+ day period. Please check the dates — if bleeding really lasted that long it is worth speaking to a clinician.');
        }
      }

      const overlap = findOverlap(startValue, endValue, isEdit ? period.id : null);
      if (overlap) {
        return showError(`These dates overlap a period already recorded (${LunaDate.range(overlap.startDate, overlap.endDate)}). Edit that record instead of adding a duplicate.`);
      }

      const flow = modal.querySelector('#p-flow').value;
      const pain = Number(painRange.value) || 0;
      const cramps = modal.querySelector('#p-cramps').checked;
      const spotting = modal.querySelector('#p-spot').checked;
      const notes = modal.querySelector('#p-notes').value.trim();

      const payload = {
        id: isEdit ? period.id : LunaApp.uid('p'),
        startDate: startValue,
        endDate: endValue,
        flow,
        pain,
        cramps,
        spotting,
        notes,
        createdAt: isEdit ? (period.createdAt || new Date().toISOString()) : new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      try {
        await LunaDB.put('periods', payload);
        await LunaApp.refresh({ skipRender: true });
        handle.close();
        if (LunaApp.state.route !== 'calendar') {
          // Keep the user where they are, but ensure the home screen updates.
          LunaApp.render();
        } else {
          LunaApp.render();
        }
        LunaApp.toast(isEdit ? 'Period updated.' : 'Period saved. Predictions recalculated.', 'ok');
      } catch (error) {
        console.error(error);
        showError('Luna could not save this period. Try again — your other records are unaffected.');
      }
    }

    function showError(message) {
      errorEl.textContent = message;
      errorEl.hidden = false;
      errorEl.scrollIntoView({ block: 'nearest' });
    }
  }

  async function deletePeriod(id) {
    const period = LunaApp.state.periods.find((p) => p.id === id);
    if (!period) return;
    const ok = await LunaApp.confirmDialog({
      title: 'Delete this period?',
      message: `The period starting <strong>${escape(LunaDate.medium(period.startDate))}</strong> will be permanently removed from this device. Cycle averages and predictions will be recalculated.`,
      confirmLabel: 'Delete period',
      danger: true
    });
    if (!ok) return;
    await LunaDB.remove('periods', id);
    await LunaApp.refresh({ skipRender: true });
    LunaApp.render();
    LunaApp.toast('Period deleted.', 'ok');
  }

  /* ======================= CYCLE VIEW ======================= */
  function phaseRangeText(key, model) {
    const start = model.currentStart || model.anchor;
    if (!start) return '';
    const cycleLen = model.cycleLen;
    const periodLen = model.periodLen;
    const ovulationDay = cycleLen - model.luteal + 1; // 1-based
    let from;
    let to;
    switch (key) {
      case 'menstrual': from = 1; to = periodLen; break;
      case 'follicular': from = periodLen + 1; to = Math.max(periodLen + 1, ovulationDay - 2); break;
      case 'ovulation': from = Math.max(1, ovulationDay - 1); to = ovulationDay + 1; break;
      default: from = ovulationDay + 2; to = cycleLen; break;
    }
    const fromIso = LunaDate.addDays(start, from - 1);
    const toIso = LunaDate.addDays(start, Math.max(from - 1, to - 1));
    return `Estimated ${LunaDate.range(fromIso, toIso)}`;
  }

  function renderCycle(state) {
    const model = state.model;
    const stats = model.stats;
    const summaryRoot = document.getElementById('cycle-summary');
    const phasesRoot = document.getElementById('cycle-phases');
    const historyRoot = document.getElementById('cycle-history');
    const disclaimer = document.getElementById('cycle-disclaimer');

    if (summaryRoot) {
      const confidenceClass = model.confidence.score >= 70 ? 'is-high' : model.confidence.score >= 45 ? '' : 'is-low';
      summaryRoot.innerHTML = `
        <div class="stat-grid">
          <div class="stat-card">
            <div class="stat-label">Average cycle</div>
            <div class="stat-value">${stats.usesFallback ? model.cycleLen : stats.avgCycle}<small>days</small></div>
            <div class="stat-note">${stats.usesFallback ? 'from your settings' : `from ${stats.cycleSampleCount} ${LunaApp.plural(stats.cycleSampleCount, 'cycle')}`}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Bleeding duration</div>
            <div class="stat-value">${stats.usesFallback ? model.periodLen : stats.avgPeriod}<small>days</small></div>
            <div class="stat-note">${stats.bleedingSampleCount ? `from ${stats.bleedingSampleCount} ${LunaApp.plural(stats.bleedingSampleCount, 'period')}` : 'from your settings'}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Shortest cycle</div>
            <div class="stat-value">${stats.minCycle ? stats.minCycle : '—'}<small>${stats.minCycle ? 'days' : ''}</small></div>
            <div class="stat-note">${stats.minCycle ? `${stats.minCycle - 3}–${stats.minCycle + 3} is still typical` : 'needs 2 periods'}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Longest cycle</div>
            <div class="stat-value">${stats.maxCycle ? stats.maxCycle : '—'}<small>${stats.maxCycle ? 'days' : ''}</small></div>
            <div class="stat-note">${stats.maxCycle ? `variation ${stats.variability} ${LunaApp.plural(stats.variability, 'day')}` : 'needs 2 periods'}</div>
          </div>
          <div class="stat-card stat-wide">
            <div class="stat-label">Prediction confidence</div>
            <div class="stat-value">${escape(model.confidence.label)}<small>${model.confidence.score}%</small></div>
            <div class="confidence-meter">
              <div class="confidence-track" role="progressbar" aria-valuemin="0" aria-valuemax="100"
                   aria-valuenow="${model.confidence.score}" aria-label="Prediction confidence">
                <div class="confidence-fill ${confidenceClass}" style="width:${model.confidence.score}%"></div>
              </div>
            </div>
            <div class="stat-note">${escape(model.confidence.reason)}</div>
          </div>
          ${model.cycleDay ? `
          <div class="stat-card stat-wide">
            <div class="row-between">
              <div>
                <div class="stat-label">Today</div>
                <div class="stat-value">Day ${model.cycleDay}<small>of ~${model.cycleLen}</small></div>
              </div>
              <span class="phase-pill phase-${model.phase.key}"><span class="phase-dot"></span>${escape(model.phase.name)}</span>
            </div>
            <div class="stat-note">${model.nextPeriod ? `Next period estimated ${escape(LunaDate.medium(model.nextPeriod.start))}${model.daysUntilNextPeriod >= 0 ? ` · in ${model.daysUntilNextPeriod} ${LunaApp.plural(model.daysUntilNextPeriod, 'day')}` : ` · ${Math.abs(model.daysUntilNextPeriod)} ${LunaApp.plural(Math.abs(model.daysUntilNextPeriod), 'day')} later than estimated`}` : 'Add a period to see a countdown.'}</div>
          </div>` : ''}
        </div>
        ${!model.hasHistory ? `
          <div class="banner banner-info">
            ${icon('info')}
            <div><strong>These numbers come from your setup choices</strong>${stats.usesFallback ? 'Log your first period to start building a personal average.' : ''}</div>
          </div>` : ''}
      `;
    }

    if (phasesRoot) {
      phasesRoot.innerHTML = LunaPhase.DEFS.map((phase) => {
        const isCurrent = model.phase.key === phase.key && Boolean(model.anchor);
        return `
          <details class="phase-item phase-${phase.key}" ${isCurrent ? 'open' : ''}>
            <summary>
              <span class="phase-swatch" aria-hidden="true"></span>
              <span>
                <span class="phase-name">${escape(phase.name)} phase</span>
                <span class="phase-range" style="display:block">${escape(isCurrent ? phaseRangeText(phase.key, model) || phase.range : phase.range)}</span>
              </span>
              <span class="phase-chev">${icon('chevron-right')}</span>
            </summary>
            <div class="phase-body">
              ${isCurrent ? '<span class="phase-current">Current phase</span>' : ''}
              <p><strong>${escape(phase.summary)}</strong></p>
              ${phase.body.map((p) => `<p>${escape(p)}</p>`).join('')}
              <ul>${phase.tips.map((t) => `<li><span>${escape(t)}</span></li>`).join('')}</ul>
            </div>
          </details>`;
      }).join('');
    }

    if (historyRoot) {
      if (!stats.periods.length) {
        historyRoot.innerHTML = `
          <div class="empty-state">
            <img src="assets/empty-calendar.svg" alt="">
            <p class="empty-title">No cycles recorded yet</p>
            <p class="empty-text">Log a period and your cycle history, averages and predictions will build here.</p>
            <button class="btn btn-primary btn-sm" data-cycle-log>Log my period</button>
          </div>`;
        const btn = historyRoot.querySelector('[data-cycle-log]');
        if (btn) btn.onclick = () => openPeriodModal('new');
      } else {
        const rows = stats.periods.slice().reverse().map((p) => {
          const bleeding = p.endDate ? LunaDate.diffDays(p.endDate, p.startDate) + 1 : null;
          const cycle = stats.rawCycles.find((c) => c.start === p.startDate);
          return `<div class="history-row">
            <div class="history-main">
              <div class="history-title">${escape(LunaDate.range(p.startDate, p.endDate, { year: true }))}</div>
              <div class="history-sub">${bleeding ? `${bleeding} ${LunaApp.plural(bleeding, 'day')} bleeding` : 'Still open — add an end date'}${cycle ? ` · ${cycle.days}-day cycle` : ''}</div>
            </div>
            <div class="history-actions">
              <button class="icon-btn" data-cycle-edit="${escape(p.id)}" aria-label="Edit period starting ${escape(LunaDate.medium(p.startDate))}">${icon('edit')}</button>
              <button class="icon-btn" data-cycle-delete="${escape(p.id)}" aria-label="Delete period starting ${escape(LunaDate.medium(p.startDate))}">${icon('trash')}</button>
            </div>
          </div>`;
        }).join('');
        historyRoot.innerHTML = `<div class="history-list">${rows}</div>
          <p class="field-hint mt-3">Cycle length counts from the first day of one period to the day before the next. Gaps under 15 or over 90 days are excluded from averages as likely missing or unusual records.</p>`;
        historyRoot.querySelectorAll('[data-cycle-edit]').forEach((btn) => {
          btn.onclick = () => openPeriodModal('edit', state.periods.find((p) => p.id === btn.dataset.cycleEdit));
        });
        historyRoot.querySelectorAll('[data-cycle-delete]').forEach((btn) => {
          btn.onclick = () => deletePeriod(btn.dataset.cycleDelete);
        });
      }
    }

    // Explain first, then educate.
    const view = document.getElementById('view-cycle');
    if (view && disclaimer) {
      let edu = document.getElementById('cycle-education');
      if (!edu) {
        edu = document.createElement('div');
        edu.id = 'cycle-education';
        disclaimer.parentNode.insertBefore(edu, disclaimer);
      }
      edu.innerHTML = `
        <h2 class="section-title">Learn about your cycle</h2>
        <div class="phase-accordion edu-accordion">
          ${LunaEducation.TOPICS.map((topic) => `
            <details class="phase-item edu-item">
              <summary>
                <span class="phase-swatch" aria-hidden="true" style="background:var(--lav-300)"></span>
                <span><span class="phase-name">${escape(topic.title)}</span></span>
                <span class="phase-chev">${icon('chevron-right')}</span>
              </summary>
              <div class="edu-body">${topic.body.map((p) => `<p>${escape(p)}</p>`).join('')}</div>
            </details>`).join('')}
        </div>`;

      disclaimer.innerHTML = `
        <strong>Estimates, not measurements</strong>
        Phase dates, ovulation and your next period are calculated from the cycle length you set and the periods you log. Real ovulation cannot be confirmed from a calendar. Never use Luna as contraception, and speak to a clinician about anything that worries you.`;
    }
  }

  return {
    render,
    renderCycle,
    openPeriodModal,
    quickLogToday,
    deletePeriod,
    markSpotting,
    goToday
  };
})();
