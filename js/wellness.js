/* =========================================================
   Luna — wellness.js
   Water, sleep, movement, medication, habits, self-care, mood.
   Wellness is deliberately secondary to menstrual tracking.
   ========================================================= */
'use strict';

const LunaWellness = (function () {
  const MAX_WATER = 40;

  function todayIso() { return LunaDate.todayISO(); }
  function esc(v) { return LunaApp.esc(v); }
  function icon(name, cls) { return LunaApp.icon(name, cls); }

  function softRender() {
    const y = window.scrollY;
    LunaApp.render();
    window.scrollTo({ top: y, behavior: 'auto' });
  }

  function getDay(date) {
    return LunaApp.getWellnessDay(date);
  }

  async function saveDay(date, data, message) {
    const record = { ...data, date, updatedAt: new Date().toISOString() };
    await LunaDB.put('wellness', record);
    const state = LunaApp.state;
    const index = state.wellness.findIndex((w) => w.date === date);
    if (index >= 0) state.wellness[index] = record;
    else state.wellness.push(record);
    state.wellnessToday = getDay(state.today);
    if (message) LunaApp.toast(message, 'ok');
    softRender();
  }

  /* ================= RENDER ================= */
  function render(state) {
    const date = state.today;
    const day = getDay(date);
    const goal = Number(day.waterGoal) || state.prefs.waterGoal || 8;

    renderWater(state, day, goal);
    renderSleep(state, day);
    renderExercise(state, day);
    renderMedications(state, date);
    renderHabits(state, date);
    renderSelfCare(state, day);
    renderMood(state, day);

    const pill = document.getElementById('wellness-date-pill');
    if (pill) pill.textContent = 'Today';
  }

  function renderWater(state, day, goal) {
    const water = Number(day.water) || 0;
    const total = document.getElementById('water-total-pill');
    if (total) total.textContent = `${water} / ${goal} glasses`;

    const visual = document.getElementById('water-visual');
    if (visual) {
      const drops = Math.max(goal, water);
      const limit = Math.min(drops, 24);
      let html = '';
      for (let i = 0; i < limit; i += 1) {
        const filled = i < water;
        const extra = i >= goal;
        html += `<span class="water-drop ${filled ? 'is-filled' : ''} ${extra ? 'is-extra' : ''}">
          <svg viewBox="0 0 24 28" aria-hidden="true"><path d="M12 2.5c0 0 7.5 8 7.5 13.2A7.5 7.5 0 0 1 4.5 15.7C4.5 10.5 12 2.5 12 2.5z"
            fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>
        </span>`;
      }
      visual.innerHTML = html;
      visual.setAttribute('aria-hidden', 'true');
    }

    const progress = document.getElementById('water-progress');
    const fill = document.getElementById('water-progress-fill');
    const percent = Math.min(100, Math.round((water / goal) * 100));
    if (progress) progress.setAttribute('aria-valuenow', String(percent));
    if (fill) fill.style.width = `${percent}%`;

    const status = document.getElementById('water-status');
    if (status) {
      if (water === 0) status.textContent = 'No water logged yet today. Tap a quick-add button when you drink.';
      else if (water < goal) status.textContent = `${goal - water} ${LunaApp.plural(goal - water, 'glass', 'glasses')} to reach today's goal.`;
      else if (water === goal) status.textContent = 'Daily goal reached. Nicely done.';
      else status.textContent = `Goal reached, plus ${water - goal} extra ${LunaApp.plural(water - goal, 'glass', 'glasses')}.`;
    }

    const goalValue = document.getElementById('water-goal-value');
    if (goalValue) goalValue.textContent = `${goal} glasses`;

    document.querySelectorAll('[data-water-add]').forEach((btn) => {
      btn.onclick = () => addWater(Number(btn.dataset.waterAdd) || 1);
    });
    const minus = document.getElementById('water-goal-minus');
    const plus = document.getElementById('water-goal-plus');
    if (minus) minus.onclick = () => changeGoal(-1);
    if (plus) plus.onclick = () => changeGoal(1);
    const undo = document.getElementById('water-undo');
    if (undo) {
      undo.onclick = async () => {
        const current = getDay(todayIso());
        if (!current.water) { LunaApp.toast('Nothing to undo — no water logged today.', 'info'); return; }
        current.water = Math.max(0, current.water - 1);
        await saveDay(todayIso(), current, 'Removed one glass.');
      };
    }

    renderWaterWeek(state, goal);
  }

  function renderWaterWeek(state, goal) {
    const root = document.getElementById('water-week');
    if (!root) return;
    const days = [];
    for (let i = 6; i >= 0; i -= 1) {
      const iso = LunaDate.addDays(todayIso(), -i);
      const record = state.wellness.find((w) => w.date === iso);
      const value = record ? Number(record.water) || 0 : 0;
      const dayGoal = record && record.waterGoal ? record.waterGoal : goal;
      days.push({ iso, value, goal: dayGoal });
    }
    const max = Math.max(goal, ...days.map((d) => d.value), 1);
    root.innerHTML = days.map((d) => {
      const height = Math.round((d.value / max) * 100);
      const isToday = d.iso === todayIso();
      return `<div class="mini-bar-col" title="${esc(LunaDate.short(d.iso))}: ${d.value} of ${d.goal} glasses">
        <span class="mini-bar-value">${d.value}</span>
        <div class="mini-bar-track">
          <div class="mini-bar-fill" style="height:${Math.max(d.value ? 6 : 0, height)}%;${isToday ? 'opacity:1' : 'opacity:.72'}"></div>
        </div>
        <span class="mini-bar-label">${esc(LunaDate.weekdayShort(d.iso).slice(0, 1))}</span>
      </div>`;
    }).join('');
  }

  async function addWater(amount) {
    const date = todayIso();
    const day = getDay(date);
    const goal = Number(day.waterGoal) || LunaApp.state.prefs.waterGoal || 8;
    const next = Math.min(MAX_WATER, (Number(day.water) || 0) + amount);
    day.water = next;
    day.waterGoal = goal;
    await saveDay(date, day);
    const diff = next - goal;
    if (diff === 0) LunaApp.toast('Daily hydration goal reached.', 'ok');
    else if (diff > 0) LunaApp.toast(`Logged ${amount} ${LunaApp.plural(amount, 'glass', 'glasses')}. ${diff} over your goal.`, 'ok');
    else LunaApp.toast(`Logged ${amount} ${LunaApp.plural(amount, 'glass', 'glasses')}. ${Math.abs(diff)} to go.`, 'ok');
  }

  async function changeGoal(delta) {
    const date = todayIso();
    const day = getDay(date);
    const next = LunaMathClamp((Number(day.waterGoal) || LunaApp.state.prefs.waterGoal || 8) + delta, 1, 24);
    day.waterGoal = next;
    LunaPrefs.set('waterGoal', next);
    LunaApp.state.prefs = LunaPrefs.all();
    await saveDay(date, day, `Daily water goal set to ${next} glasses.`);
  }

  function LunaMathClamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function renderSleep(state, day) {
    const hoursInput = document.getElementById('sleep-hours');
    const qualityInput = document.getElementById('sleep-quality');
    if (hoursInput) hoursInput.value = day.sleepHours === null || day.sleepHours === undefined ? '' : day.sleepHours;
    if (qualityInput) qualityInput.value = day.sleepQuality || '';

    const pill = document.getElementById('sleep-pill');
    if (pill) {
      pill.textContent = day.sleepHours ? `${day.sleepHours} h${day.sleepQuality ? ` · ${day.sleepQuality}` : ''}` : 'Not logged';
    }

    const saveBtn = document.getElementById('sleep-save');
    if (saveBtn) {
      saveBtn.onclick = async () => {
        const raw = hoursInput.value;
        if (raw === '') {
          // Clearing the value is allowed — it removes the record for today.
          const current = getDay(todayIso());
          current.sleepHours = null;
          current.sleepQuality = '';
          await saveDay(todayIso(), current, 'Sleep entry cleared.');
          return;
        }
        const hours = Number(raw);
        if (!Number.isFinite(hours) || hours < 0 || hours > 24) {
          LunaApp.toast('Enter sleep between 0 and 24 hours.', 'warn');
          hoursInput.focus();
          return;
        }
        const current = getDay(todayIso());
        current.sleepHours = Math.round(hours * 100) / 100;
        current.sleepQuality = qualityInput.value;
        await saveDay(todayIso(), current, 'Sleep saved.');
      };
    }

    const root = document.getElementById('sleep-week');
    if (!root) return;
    const days = [];
    for (let i = 6; i >= 0; i -= 1) {
      const iso = LunaDate.addDays(todayIso(), -i);
      const record = state.wellness.find((w) => w.date === iso);
      days.push({ iso, value: record && record.sleepHours ? Number(record.sleepHours) : 0 });
    }
    const max = Math.max(10, ...days.map((d) => d.value));
    root.innerHTML = days.map((d) => {
      const height = Math.round((d.value / max) * 100);
      return `<div class="mini-bar-col" title="${esc(LunaDate.short(d.iso))}: ${d.value || 0} hours">
        <span class="mini-bar-value">${d.value ? d.value : ''}</span>
        <div class="mini-bar-track">
          <div class="mini-bar-fill is-lav" style="height:${Math.max(d.value ? 6 : 0, height)}%"></div>
        </div>
        <span class="mini-bar-label">${esc(LunaDate.weekdayShort(d.iso).slice(0, 1))}</span>
      </div>`;
    }).join('');
  }

  function renderExercise(state, day) {
    const form = document.getElementById('exercise-form');
    if (form) {
      form.onsubmit = async (event) => {
        event.preventDefault();
        const typeInput = document.getElementById('exercise-type');
        const minutesInput = document.getElementById('exercise-minutes');
        const type = typeInput.value.trim().slice(0, 40);
        const minutes = Number(minutesInput.value);
        if (!type) { LunaApp.toast('Give the activity a name, like “walk”.', 'warn'); typeInput.focus(); return; }
        if (!Number.isFinite(minutes) || minutes < 1 || minutes > 600) {
          LunaApp.toast('Enter minutes between 1 and 600.', 'warn'); minutesInput.focus(); return;
        }
        const current = getDay(todayIso());
        current.exercise = current.exercise.concat([{
          id: LunaApp.uid('ex'),
          type,
          minutes: Math.round(minutes)
        }]);
        await saveDay(todayIso(), current, 'Activity added.');
        const typeAgain = document.getElementById('exercise-type');
        const minAgain = document.getElementById('exercise-minutes');
        if (typeAgain) typeAgain.value = '';
        if (minAgain) minAgain.value = '';
      };
    }

    const root = document.getElementById('exercise-list');
    if (!root) return;
    const entries = day.exercise || [];
    if (!entries.length) {
      root.innerHTML = '<li class="empty-mini">No activity logged today. Even a short walk counts.</li>';
      return;
    }
    const total = entries.reduce((sum, e) => sum + (Number(e.minutes) || 0), 0);
    root.innerHTML = entries.map((entry) => `
      <li class="log-row">
        <span class="log-main">${icon('shoe')}<span>${esc(entry.type)} · ${Number(entry.minutes) || 0} min</span></span>
        <button class="chip-x" data-ex-delete="${esc(entry.id)}" aria-label="Remove ${esc(entry.type)}">${icon('close')}</button>
      </li>`).join('') +
      `<li class="log-row"><span class="log-main"><strong>Total today</strong></span><span class="pill">${total} min</span></li>`;

    root.querySelectorAll('[data-ex-delete]').forEach((btn) => {
      btn.onclick = async () => {
        const current = getDay(todayIso());
        current.exercise = current.exercise.filter((e) => e.id !== btn.dataset.exDelete);
        await saveDay(todayIso(), current, 'Activity removed.');
      };
    });
  }

  function renderMedications(state, date) {
    const scheduleRoot = document.getElementById('med-schedule');
    const todayRoot = document.getElementById('med-today');
    const addBtn = document.getElementById('med-add-btn');
    if (addBtn) addBtn.onclick = () => openMedicationModal();

    const meds = state.medications || [];

    if (scheduleRoot) {
      if (!meds.length) {
        scheduleRoot.innerHTML = '<div class="empty-mini">No medications scheduled. Add one only if your clinician has prescribed or recommended it.</div>';
      } else {
        scheduleRoot.innerHTML = meds.map((med) => `
          <div class="med-item">
            <div class="med-top">
              <div>
                <div class="med-name">${esc(med.name)} ${med.active === false ? '<span class="pill">paused</span>' : ''}</div>
                ${med.dose ? `<div class="med-detail">${esc(med.dose)}</div>` : ''}
              </div>
              <div class="history-actions">
                <button class="icon-btn" data-med-edit="${esc(med.id)}" aria-label="Edit ${esc(med.name)}">${icon('edit')}</button>
                <button class="icon-btn" data-med-delete="${esc(med.id)}" aria-label="Delete ${esc(med.name)}">${icon('trash')}</button>
              </div>
            </div>
            <div class="med-times">
              ${(med.times || []).map((t) => `<span class="mini-tag">${esc(LunaDate.formatTime12(t))}</span>`).join('')}
            </div>
            ${med.notes ? `<p class="field-hint mt-2">${esc(med.notes)}</p>` : ''}
          </div>`).join('');
      }
      scheduleRoot.querySelectorAll('[data-med-edit]').forEach((btn) => {
        btn.onclick = () => openMedicationModal(state.medications.find((m) => m.id === btn.dataset.medEdit));
      });
      scheduleRoot.querySelectorAll('[data-med-delete]').forEach((btn) => {
        btn.onclick = () => deleteMedication(btn.dataset.medDelete);
      });
    }

    if (!todayRoot) return;
    const doses = LunaApp.getMedDosesFor(date);
    if (!doses.length) {
      todayRoot.innerHTML = '<div class="empty-mini">Nothing scheduled for today.</div>';
      return;
    }
    todayRoot.innerHTML = doses.map((dose) => `
      <div class="dose-row">
        <span class="dose-label">
          <span class="dose-time">${esc(LunaDate.formatTime12(dose.time))}</span>
          <span>${esc(dose.med.name)}${dose.med.dose ? ` · ${esc(dose.med.dose)}` : ''}</span>
        </span>
        <button class="dose-btn" data-dose="${esc(dose.id)}" aria-pressed="${dose.taken}">
          ${dose.taken ? 'Taken' : 'Mark taken'}
        </button>
      </div>`).join('');

    todayRoot.querySelectorAll('[data-dose]').forEach((btn) => {
      btn.onclick = () => toggleDose(btn.dataset.dose);
    });
  }

  async function toggleDose(logId) {
    const parts = logId.split('|');
    const [medId, date, time] = parts;
    if (!medId || !date || !time) return;
    const existing = LunaApp.state.medLogs.find((l) => l.id === logId);
    const nextTaken = !(existing && existing.taken);
    const record = {
      id: logId,
      medId,
      date,
      time,
      taken: nextTaken,
      takenAt: new Date().toISOString()
    };
    await LunaDB.put('medLogs', record);
    const state = LunaApp.state;
    const index = state.medLogs.findIndex((l) => l.id === logId);
    if (index >= 0) state.medLogs[index] = record;
    else state.medLogs.push(record);
    LunaApp.render();
    if (nextTaken) LunaApp.toast('Dose marked as taken.', 'ok', { duration: 1800 });
  }

  function openMedicationModal(med) {
    const isEdit = Boolean(med && med.id);
    const times = isEdit && med.times && med.times.length ? med.times.slice() : ['08:00'];

    const timeRow = (value) => `
      <div class="field-row" style="align-items:center;margin-bottom:8px" data-time-row>
        <div class="field grow" style="margin:0">
          <label class="sr-only" for="">Dose time</label>
          <input class="input" type="time" value="${esc(value)}" data-med-time>
        </div>
        <button type="button" class="chip-x" data-remove-time aria-label="Remove this time">${icon('close')}</button>
      </div>`;

    const body = `
      <form id="med-form" novalidate>
        <div class="field">
          <label class="field-label" for="med-name">Medication name</label>
          <input class="input" type="text" id="med-name" maxlength="60" value="${isEdit ? esc(med.name) : ''}" placeholder="e.g. Iron supplement" data-autofocus required>
        </div>
        <div class="field">
          <label class="field-label" for="med-dose">Dose (optional)</label>
          <input class="input" type="text" id="med-dose" maxlength="60" value="${isEdit ? esc(med.dose || '') : ''}" placeholder="e.g. 1 tablet">
        </div>
        <div class="field">
          <span class="field-label">Times per day</span>
          <div id="med-times">${times.map(timeRow).join('')}</div>
          <button type="button" class="btn btn-ghost btn-sm" id="med-add-time">Add another time</button>
        </div>
        <div class="field">
          <label class="field-label" for="med-notes">Notes (optional)</label>
          <textarea class="input textarea" id="med-notes" rows="2" maxlength="300" placeholder="With food, side effects to watch for…">${isEdit ? esc(med.notes || '') : ''}</textarea>
        </div>
        <div class="toggle-list">
          <label class="toggle-row" for="med-active"><span>Active schedule<small>Paused medications stay in your history but stop appearing in daily doses.</small></span>
            <input type="checkbox" class="switch" id="med-active" ${!isEdit || med.active !== false ? 'checked' : ''}></label>
        </div>
        <p class="field-error" id="med-error" role="alert" hidden></p>
        <p class="field-hint">Luna only stores what you enter. It does not suggest dosages or give medical advice.</p>
      </form>`;

    const handle = LunaApp.openModal({
      title: isEdit ? 'Edit medication' : 'Add medication',
      subtitle: 'A personal schedule you control.',
      body,
      footer: `
        <button type="button" class="btn btn-ghost" data-modal-close>Cancel</button>
        <button type="button" class="btn btn-primary" id="med-save">${isEdit ? 'Save' : 'Add'}</button>`
    });

    const modal = handle.el;
    const timesRoot = modal.querySelector('#med-times');
    const errorEl = modal.querySelector('#med-error');

    function bindRemove(scope) {
      scope.querySelectorAll('[data-remove-time]').forEach((btn) => {
        btn.onclick = () => {
          if (timesRoot.querySelectorAll('[data-time-row]').length <= 1) {
            errorEl.textContent = 'Keep at least one time.';
            errorEl.hidden = false;
            return;
          }
          btn.closest('[data-time-row]').remove();
        };
      });
    }
    bindRemove(timesRoot);

    modal.querySelector('#med-add-time').onclick = () => {
      const wrap = document.createElement('div');
      wrap.innerHTML = timeRow('20:00');
      const row = wrap.firstElementChild;
      timesRoot.appendChild(row);
      bindRemove(row);
      const input = row.querySelector('input');
      if (input) input.focus();
    };

    modal.querySelector('#med-save').onclick = async () => {
      const name = modal.querySelector('#med-name').value.trim();
      const dose = modal.querySelector('#med-dose').value.trim();
      const notes = modal.querySelector('#med-notes').value.trim();
      const active = modal.querySelector('#med-active').checked;
      const timeValues = Array.from(modal.querySelectorAll('[data-med-time]'))
        .map((input) => input.value)
        .filter((value) => LunaDate.minutesFromTime(value) !== null);

      if (!name) {
        errorEl.textContent = 'Give the medication a name.';
        errorEl.hidden = false;
        modal.querySelector('#med-name').focus();
        return;
      }
      if (!timeValues.length) {
        errorEl.textContent = 'Add at least one valid time (24-hour).';
        errorEl.hidden = false;
        return;
      }
      const uniqueTimes = Array.from(new Set(timeValues)).sort();

      const record = {
        id: isEdit ? med.id : LunaApp.uid('med'),
        name: name.slice(0, 60),
        dose: dose.slice(0, 60),
        times: uniqueTimes,
        notes: notes.slice(0, 300),
        active,
        createdAt: isEdit ? (med.createdAt || new Date().toISOString()) : new Date().toISOString()
      };

      try {
        await LunaDB.put('medications', record);
        await LunaApp.refresh({ skipRender: true });
        handle.close();
        softRender();
        LunaApp.toast(isEdit ? 'Medication updated.' : 'Medication added.', 'ok');
      } catch (error) {
        console.error(error);
        errorEl.textContent = 'Luna could not save this medication. Try again.';
        errorEl.hidden = false;
      }
    };
  }

  async function deleteMedication(id) {
    const med = LunaApp.state.medications.find((m) => m.id === id);
    if (!med) return;
    const ok = await LunaApp.confirmDialog({
      title: 'Delete this medication?',
      message: `<strong>${esc(med.name)}</strong> and its dose history will be removed from this device.`,
      confirmLabel: 'Delete',
      danger: true
    });
    if (!ok) return;
    await LunaDB.remove('medications', id);
    const logs = LunaApp.state.medLogs.filter((l) => l.medId === id);
    await Promise.all(logs.map((l) => LunaDB.remove('medLogs', l.id)));
    await LunaApp.refresh({ skipRender: true });
    softRender();
    LunaApp.toast('Medication deleted.', 'ok');
  }

  /* ---------- habits ---------- */
  function habitStreak(state, habitId, date) {
    let streak = 0;
    for (let i = 0; i < 60; i += 1) {
      const iso = LunaDate.addDays(date, -i);
      const record = state.wellness.find((w) => w.date === iso);
      const done = record && record.habits && record.habits[habitId];
      if (done) streak += 1;
      else if (i > 0) break;
      else if (i === 0) { /* today not done yet — streak counts backwards from yesterday */ }
    }
    return streak;
  }

  function renderHabits(state, date) {
    const root = document.getElementById('habits-list');
    if (!root) return;
    const habits = (state.prefs.habits || []);
    const day = getDay(date);

    if (!habits.length) {
      root.innerHTML = '<div class="empty-mini">No habits yet. Add a small daily habit to encourage consistency.</div>';
    } else {
      root.innerHTML = habits.map((habit) => {
        const done = Boolean(day.habits && day.habits[habit.id]);
        const streak = habitStreak(state, habit.id, LunaDate.addDays(date, -1));
        return `<div class="habit-row">
          <span class="habit-main">
            <span class="habit-dot" style="--habit-color:${esc(habit.color || '#D9738C')}"></span>
            <span>
              <span class="habit-name">${esc(habit.name)}</span>
              ${streak ? `<span class="habit-streak"> · ${streak}-day streak</span>` : ''}
            </span>
          </span>
          <button class="check-btn" data-habit="${esc(habit.id)}" aria-pressed="${done}"
            aria-label="${done ? 'Mark not done' : 'Mark done'}: ${esc(habit.name)}">${icon('check')}</button>
        </div>`;
      }).join('');
      root.querySelectorAll('[data-habit]').forEach((btn) => {
        btn.onclick = async () => {
          const current = getDay(date);
          current.habits = { ...(current.habits || {}) };
          current.habits[btn.dataset.habit] = !current.habits[btn.dataset.habit];
          await saveDay(date, current);
        };
      });
    }

    let manage = document.getElementById('habits-manage');
    if (!manage) {
      manage = document.createElement('button');
      manage.id = 'habits-manage';
      manage.className = 'btn btn-ghost btn-sm mt-3';
      manage.textContent = 'Manage habits';
      root.parentNode.appendChild(manage);
    }
    manage.onclick = openHabitsModal;
  }

  function openHabitsModal() {
    const prefs = LunaPrefs.all();
    const colors = ['#D9738C', '#4E8C6E', '#9179BA', '#E2B160', '#7FB6CF'];

    const row = (habit) => `
      <div class="log-row" data-habit-row="${esc(habit.id)}">
        <span class="log-main"><span class="habit-dot" style="--habit-color:${esc(habit.color)}"></span>${esc(habit.name)}</span>
        <button class="chip-x" data-habit-del="${esc(habit.id)}" aria-label="Remove ${esc(habit.name)}">${icon('trash')}</button>
      </div>`;

    const handle = LunaApp.openModal({
      title: 'Manage habits',
      subtitle: 'Small, repeatable actions — not medical targets.',
      body: `
        <div id="habit-rows">${prefs.habits.map(row).join('') || '<p class="empty-mini">No habits yet.</p>'}</div>
        <div class="divider"></div>
        <div class="field-row" style="align-items:flex-end">
          <div class="field grow">
            <label class="field-label" for="habit-new">New habit</label>
            <input class="input" type="text" id="habit-new" maxlength="48" placeholder="e.g. 10-minute stretch" data-autofocus>
          </div>
          <button class="btn btn-primary btn-sm" id="habit-add">Add</button>
        </div>
        <p class="field-hint">Habits you remove keep their past history in your wellness records.</p>`,
      footer: `<button type="button" class="btn btn-primary" data-modal-close>Done</button>`
    });

    const modal = handle.el;
    const rowsRoot = modal.querySelector('#habit-rows');

    function bindDeletes() {
      rowsRoot.querySelectorAll('[data-habit-del]').forEach((btn) => {
        btn.onclick = () => {
          const habits = LunaPrefs.get('habits').filter((h) => h.id !== btn.dataset.habitDel);
          LunaPrefs.set('habits', habits);
          rowRemove(btn.dataset.habitDel);
          softRender();
          LunaApp.toast('Habit removed from your list.', 'ok', { duration: 1800 });
        };
      });
    }
    function rowRemove(id) {
      const el = Array.from(rowsRoot.querySelectorAll('[data-habit-row]'))
        .find((row) => row.dataset.habitRow === id);
      if (el) el.remove();
      if (!rowsRoot.querySelector('[data-habit-row]')) {
        rowsRoot.innerHTML = '<p class="empty-mini">No habits yet.</p>';
      }
    }
    bindDeletes();

    modal.querySelector('#habit-add').onclick = () => {
      const input = modal.querySelector('#habit-new');
      const name = input.value.trim().slice(0, 48);
      if (!name) { input.focus(); return; }
      const habits = LunaPrefs.get('habits').slice();
      const habit = { id: LunaApp.uid('h'), name, color: colors[habits.length % colors.length] };
      habits.push(habit);
      LunaPrefs.set('habits', habits);
      if (rowsRoot.querySelector('.empty-mini')) rowsRoot.innerHTML = '';
      rowsRoot.insertAdjacentHTML('beforeend', row(habit));
      bindDeletes();
      input.value = '';
      input.focus();
      softRender();
    };
  }

  /* ---------- self-care ---------- */
  function renderSelfCare(state, day) {
    const root = document.getElementById('selfcare-list');
    const pill = document.getElementById('selfcare-pill');
    const items = state.prefs.selfCare || [];
    const done = day.selfCare || [];

    if (pill) pill.textContent = `${done.filter((id) => items.some((i) => i.id === id)).length} / ${items.length}`;

    if (!root) return;
    if (!items.length) {
      root.innerHTML = '<div class="empty-mini">No self-care items yet. Add something kind you can do today.</div>';
    } else {
      root.innerHTML = items.map((item) => {
        const isDone = done.indexOf(item.id) !== -1;
        return `<div class="habit-row">
          <span class="habit-main">
            <span class="habit-dot" style="--habit-color:${esc(item.color || '#D9738C')}"></span>
            <span class="habit-name">${esc(item.name)}</span>
          </span>
          <button class="check-btn" data-selfcare="${esc(item.id)}" aria-pressed="${isDone}"
            aria-label="${isDone ? 'Uncheck' : 'Check'}: ${esc(item.name)}">${icon('check')}</button>
        </div>`;
      }).join('');
      root.querySelectorAll('[data-selfcare]').forEach((btn) => {
        btn.onclick = async () => {
          const current = getDay(day.date);
          const list = new Set(current.selfCare || []);
          if (list.has(btn.dataset.selfcare)) list.delete(btn.dataset.selfcare);
          else list.add(btn.dataset.selfcare);
          current.selfCare = Array.from(list);
          await saveDay(day.date, current);
        };
      });
    }

    let manage = document.getElementById('selfcare-manage');
    if (!manage) {
      manage = document.createElement('button');
      manage.id = 'selfcare-manage';
      manage.className = 'btn btn-ghost btn-sm mt-3';
      manage.textContent = 'Edit checklist';
      root.parentNode.appendChild(manage);
    }
    manage.onclick = openSelfCareModal;
  }

  function openSelfCareModal() {
    const prefs = LunaPrefs.all();
    const colors = ['#7FB6CF', '#D9738C', '#E2B160', '#4E8C6E', '#9179BA'];

    const row = (item) => `
      <div class="log-row" data-sc-row="${esc(item.id)}">
        <span class="log-main"><span class="habit-dot" style="--habit-color:${esc(item.color)}"></span>${esc(item.name)}</span>
        <button class="chip-x" data-sc-del="${esc(item.id)}" aria-label="Remove ${esc(item.name)}">${icon('trash')}</button>
      </div>`;

    const handle = LunaApp.openModal({
      title: 'Edit self-care checklist',
      subtitle: 'Kind things, not tasks to fail at.',
      body: `
        <div id="sc-rows">${prefs.selfCare.map(row).join('') || '<p class="empty-mini">Nothing here yet.</p>'}</div>
        <div class="divider"></div>
        <div class="field-row" style="align-items:flex-end">
          <div class="field grow">
            <label class="field-label" for="sc-new">New item</label>
            <input class="input" type="text" id="sc-new" maxlength="48" placeholder="e.g. Warm bath" data-autofocus>
          </div>
          <button class="btn btn-primary btn-sm" id="sc-add">Add</button>
        </div>`,
      footer: `<button type="button" class="btn btn-primary" data-modal-close>Done</button>`
    });

    const modal = handle.el;
    const rowsRoot = modal.querySelector('#sc-rows');

    function bindDeletes() {
      rowsRoot.querySelectorAll('[data-sc-del]').forEach((btn) => {
        btn.onclick = () => {
          const items = LunaPrefs.get('selfCare').filter((i) => i.id !== btn.dataset.scDel);
          LunaPrefs.set('selfCare', items);
          const rowEl = btn.closest('[data-sc-row]');
          if (rowEl) rowEl.remove();
          if (!rowsRoot.querySelector('[data-sc-row]')) rowsRoot.innerHTML = '<p class="empty-mini">Nothing here yet.</p>';
          softRender();
        };
      });
    }
    bindDeletes();

    modal.querySelector('#sc-add').onclick = () => {
      const input = modal.querySelector('#sc-new');
      const name = input.value.trim().slice(0, 48);
      if (!name) { input.focus(); return; }
      const items = LunaPrefs.get('selfCare').slice();
      const item = { id: LunaApp.uid('sc'), name, color: colors[items.length % colors.length] };
      items.push(item);
      LunaPrefs.set('selfCare', items);
      if (rowsRoot.querySelector('.empty-mini')) rowsRoot.innerHTML = '';
      rowsRoot.insertAdjacentHTML('beforeend', row(item));
      bindDeletes();
      input.value = '';
      input.focus();
      softRender();
    };
  }

  /* ---------- mood ---------- */
  function renderMood(state, day) {
    const root = document.getElementById('wellness-mood');
    if (!root) return;
    root.innerHTML = LunaJournal.MOODS.map((mood) => `
      <button type="button" class="mood-btn" role="radio" aria-checked="${day.mood === mood.key}"
        data-wellness-mood="${mood.key}" aria-label="Mood: ${mood.label}">
        <span class="mood-emoji">${LunaJournal.moodFace(mood.face)}</span>
        <span class="mood-label">${mood.label}</span>
      </button>`).join('');

    root.onclick = async (event) => {
      const btn = event.target.closest('[data-wellness-mood]');
      if (!btn) return;
      const current = getDay(todayIso());
      current.mood = current.mood === btn.dataset.wellnessMood ? '' : btn.dataset.wellnessMood;
      await saveDay(todayIso(), current);
      if (current.mood) LunaApp.toast('Mood check-in saved.', 'ok', { duration: 1800 });
    };
  }

  return {
    render,
    addWater,
    openMedicationModal
  };
})();
