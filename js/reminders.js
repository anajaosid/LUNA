/* =========================================================
   Luna — reminders.js
   On-device reminders that work while Luna is open.
   No background scheduling, no push servers, no fake promises.
   ========================================================= */
'use strict';

const LunaReminders = (function () {
  let timer = null;
  let lastInAppNotice = {};
  const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function esc(v) { return LunaApp.esc(v); }
  function icon(name, cls) { return LunaApp.icon(name, cls); }

  function notificationsSupported() {
    return typeof window !== 'undefined' && 'Notification' in window;
  }

  function permissionState() {
    if (!notificationsSupported()) return 'unsupported';
    return Notification.permission; // 'default' | 'granted' | 'denied'
  }

  function prefs() { return LunaPrefs.all(); }

  function isQuietNow() {
    const quiet = prefs().quietHours || { start: '22:00', end: '07:00' };
    const start = LunaDate.minutesFromTime(quiet.start);
    const end = LunaDate.minutesFromTime(quiet.end);
    if (start === null || end === null) return false;
    const now = LunaDate.nowMinutes();
    if (start === end) return false;
    if (start < end) return now >= start && now < end;
    return now >= start || now < end; // quiet window crosses midnight
  }

  function quietRangeLabel() {
    const quiet = prefs().quietHours || { start: '22:00', end: '07:00' };
    return `${LunaDate.formatTime12(quiet.start)}–${LunaDate.formatTime12(quiet.end)}`;
  }

  function todayKey() { return LunaDate.todayISO(); }

  function alreadyNotified(key) {
    const last = prefs().lastNotified || {};
    return Boolean(last[key]);
  }

  function markNotified(key) {
    const last = { ...(prefs().lastNotified || {}) };
    // Keep the map small: retain only today's entries.
    const today = todayKey();
    Object.keys(last).forEach((k) => {
      if (k.indexOf(today) === -1) delete last[k];
    });
    last[key] = new Date().toISOString();
    LunaPrefs.set('lastNotified', last);
  }

  function customReminders() {
    const reminderPrefs = prefs().reminders || {};
    return Array.isArray(reminderPrefs.custom) ? reminderPrefs.custom : [];
  }

  function saveCustomReminders(list) {
    const reminderPrefs = { ...(prefs().reminders || {}) };
    reminderPrefs.custom = list;
    LunaPrefs.set('reminders', reminderPrefs);
    LunaApp.state.prefs = LunaPrefs.all();
  }

  async function ensurePermission() {
    if (!notificationsSupported()) return 'unsupported';
    if (Notification.permission === 'granted') return 'granted';
    if (Notification.permission === 'denied') return 'denied';
    try {
      const result = await Notification.requestPermission();
      LunaApp.state.prefs = LunaPrefs.all();
      return result;
    } catch (error) {
      return 'default';
    }
  }

  async function sendNotification(title, body, tag) {
    if (permissionState() !== 'granted') return false;
    const options = { body, tag, icon: 'assets/icon-192.png', badge: 'assets/icon-192.png' };
    // Android Chrome only allows notifications through a service worker registration.
    try {
      if ('serviceWorker' in navigator) {
        const registration = await navigator.serviceWorker.getRegistration();
        if (registration && registration.showNotification) {
          await registration.showNotification(title, options);
          return true;
        }
      }
    } catch (error) { /* fall through */ }
    try {
      new Notification(title, options);
      return true;
    } catch (error) {
      return false;
    }
  }

  /** Evaluate all reminders. Returns the list that fired. */
  async function checkDue(force) {
    const appState = LunaApp.state;
    if (!appState || !appState.ready) return [];
    const p = prefs();
    const reminderPrefs = p.reminders || {};
    const now = LunaDate.nowMinutes();
    const today = todayKey();
    const fired = [];

    if (isQuietNow()) return fired;

    const reminderMinutes = LunaDate.minutesFromTime(p.reminderTime || '09:00');
    const dueWindow = force ? 24 * 60 : 30; // minutes after the target time we still fire
    const within = (target) => {
      if (target === null) return false;
      const delta = now - target;
      return delta >= 0 && delta <= dueWindow && delta <= 12 * 60;
    };

    const model = appState.model || LunaCycle.build(appState.periods, p, today);

    /* Period reminder */
    if (reminderPrefs.period !== false) {
      const key = `period|${today}`;
      const daysAway = model.daysUntilNextPeriod;
      const shouldFire = (daysAway === 1 || daysAway === 0 || model.lateDays > 0) && within(reminderMinutes) && !alreadyNotified(key);
      if (shouldFire) {
        const body = model.lateDays > 0
          ? `Your period is ${model.lateDays} day${model.lateDays === 1 ? '' : 's'} later than estimated. Log it if it has started.`
          : daysAway === 0
            ? 'Your period is expected today. Tap to log it if it starts.'
            : 'Your period is expected tomorrow.';
        await notifyOrToast('Period reminder', body, key, 'period');
        markNotified(key);
        fired.push({ type: 'period', body });
      }
    }

    /* Journal reminder */
    if (reminderPrefs.journal) {
      const key = `journal|${today}`;
      const hasEntry = Boolean(appState.journal.find((entry) => entry.date === today));
      if (!hasEntry && within(reminderMinutes) && !alreadyNotified(key)) {
        await notifyOrToast('Journal check-in', 'How are you feeling today? A 30-second entry keeps your patterns clear.', key, 'journal');
        markNotified(key);
        fired.push({ type: 'journal' });
      }
    }

    /* Hydration reminder — every two hours after waking until 9pm */
    if (reminderPrefs.hydration) {
      const day = appState.wellnessToday || { water: 0, waterGoal: p.waterGoal || 8 };
      const goal = Number(day.waterGoal) || p.waterGoal || 8;
      const water = Number(day.water) || 0;
      const slot = Math.floor(now / 120); // two-hour slots
      const key = `hydration|${today}|${slot}`;
      if (water < goal && now >= 8 * 60 && now < 21 * 60 && !alreadyNotified(key)) {
        await notifyOrToast('Hydration', `${water} of ${goal} glasses so far today. A glass now keeps you on track.`, key, 'water');
        markNotified(key);
        fired.push({ type: 'hydration' });
      }
    }

    /* Medication reminders */
    if (reminderPrefs.medication) {
      const doses = LunaApp.getMedDosesFor(today);
      for (const dose of doses) {
        if (dose.taken) continue;
        const doseMinutes = LunaDate.minutesFromTime(dose.time);
        const key = `med|${today}|${dose.med.id}|${dose.time}`;
        if (within(doseMinutes) && !alreadyNotified(key)) {
          await notifyOrToast('Medication reminder', `${dose.med.name}${dose.med.dose ? ` (${dose.med.dose})` : ''} is scheduled for ${LunaDate.formatTime12(dose.time)}.`, key, 'pill');
          markNotified(key);
          fired.push({ type: 'medication' });
        }
      }
    }

    /* Custom reminders */
    const weekday = LunaDate.parts(today).weekday;
    customReminders().filter((reminder) => reminder.enabled !== false).forEach((reminder) => {
      const days = Array.isArray(reminder.days) && reminder.days.length ? reminder.days : [0, 1, 2, 3, 4, 5, 6];
      if (days.indexOf(weekday) === -1) return;
      const target = LunaDate.minutesFromTime(reminder.time);
      const key = `custom|${today}|${reminder.id}`;
      if (within(target) && !alreadyNotified(key)) {
        notifyOrToast(reminder.label || 'Reminder', 'A reminder you set in Luna.', key, 'bell');
        markNotified(key);
        fired.push({ type: 'custom' });
      }
    });

    if (fired.length && !document.querySelector('.modal-backdrop')) LunaApp.render();
    return fired;
  }

  async function notifyOrToast(title, body, key, iconName) {
    const sent = await sendNotification(title, body, key);
    if (sent) return true;
    // Fall back to an in-app toast. Only once per key per session.
    if (!lastInAppNotice[key]) {
      lastInAppNotice[key] = true;
      LunaApp.toast(`${title}: ${body}`, 'info', { duration: 6000 });
    }
    return false;
  }

  function init(state) {
    if (timer) clearInterval(timer);
    timer = window.setInterval(() => {
      checkDue(false).catch(() => {});
    }, 45000);
    // A first gentle check shortly after opening.
    setTimeout(() => { checkDue(false).catch(() => {}); }, 4000);
  }

  function getStatus(state) {
    const p = state.prefs || prefs();
    const reminderPrefs = p.reminders || {};
    const model = state.model;
    const permission = permissionState();
    const rows = [];

    if (!notificationsSupported()) {
      rows.push({
        on: false,
        label: 'Notifications',
        detail: 'Not supported by this browser. In-app reminders still appear while Luna is open.'
      });
    } else if (permission === 'granted') {
      rows.push({ on: true, label: 'Notifications', detail: `Allowed on this device · checked while Luna is open` });
    } else if (permission === 'denied') {
      rows.push({ on: false, label: 'Notifications', detail: 'Blocked in your browser settings. In-app reminders only.' });
    } else {
      rows.push({ on: false, label: 'Notifications', detail: 'Not enabled yet — turn on in Settings for on-device alerts.' });
    }

    rows.push({
      on: reminderPrefs.period !== false,
      label: 'Period reminder',
      detail: reminderPrefs.period !== false
        ? (model && model.daysUntilNextPeriod === 0
          ? 'Expected today — reminder due'
          : model && model.daysUntilNextPeriod === 1
            ? 'Expected tomorrow'
            : model && model.lateDays > 0
              ? `${model.lateDays} days past the estimate`
              : `Daily check at ${LunaDate.formatTime12(p.reminderTime)}`)
        : 'Turned off'
    });

    rows.push({
      on: Boolean(reminderPrefs.journal),
      label: 'Journal reminder',
      detail: reminderPrefs.journal
        ? `${state.journal.some((e) => e.date === state.today) ? 'Today already logged' : 'No entry yet today'} · ${LunaDate.formatTime12(p.reminderTime)}`
        : 'Turned off'
    });

    if (reminderPrefs.hydration) {
      const day = state.wellnessToday || { water: 0, waterGoal: p.waterGoal };
      rows.push({
        on: true,
        label: 'Hydration',
        detail: `${day.water || 0} of ${day.waterGoal || p.waterGoal} glasses · every 2 hours, 8am–9pm`
      });
    }

    if (reminderPrefs.medication) {
      const doses = LunaApp.getMedDosesFor(state.today);
      rows.push({
        on: true,
        label: 'Medication',
        detail: doses.length ? `${doses.filter((d) => d.taken).length} of ${doses.length} doses marked today` : 'No doses scheduled today'
      });
    }

    const customCount = customReminders().filter((r) => r.enabled !== false).length;
    if (customCount) {
      rows.push({ on: true, label: 'Custom reminders', detail: `${customCount} active` });
    }

    rows.push({
      on: !isQuietNow(),
      label: 'Quiet hours',
      detail: `${quietRangeLabel()}${isQuietNow() ? ' · active now' : ''}`
    });

    return rows;
  }

  function limitationNote() {
    return 'Reminders are checked only while Luna is open in a tab. Browsers do not allow a closed web app to schedule background alerts, so nothing will wake your phone. For medication or time-critical reminders, also use your phone’s own alarm or calendar.';
  }

  /* ---------- custom reminder management ---------- */
  function openCustomModal(reminder) {
    const isEdit = Boolean(reminder && reminder.id);
    const current = reminder || { id: null, label: '', time: '20:00', days: [], enabled: true };
    const days = Array.isArray(current.days) ? current.days : [];

    const handle = LunaApp.openModal({
      title: isEdit ? 'Edit reminder' : 'Add a custom reminder',
      subtitle: 'A private nudge, checked while Luna is open.',
      body: `
        <form id="custom-form" novalidate>
          <div class="field">
            <label class="field-label" for="custom-label">Reminder</label>
            <input class="input" type="text" id="custom-label" maxlength="60" value="${esc(current.label)}"
              placeholder="e.g. Refill prescription" data-autofocus>
          </div>
          <div class="field">
            <label class="field-label" for="custom-time">Time</label>
            <input class="input" type="time" id="custom-time" value="${esc(current.time || '20:00')}">
          </div>
          <div class="field">
            <span class="field-label">Days</span>
            <p class="field-hint">Leave all unchecked to repeat every day.</p>
            <div class="chip-wrap chip-wrap-sm" id="custom-days">
              ${DAY_LABELS.map((label, index) => `
                <button type="button" class="chip" data-day="${index}" aria-pressed="${days.indexOf(index) !== -1}">${label}</button>`).join('')}
            </div>
          </div>
          <div class="toggle-list">
            <label class="toggle-row" for="custom-enabled"><span>Enabled</span>
              <input type="checkbox" class="switch" id="custom-enabled" ${current.enabled !== false ? 'checked' : ''}></label>
          </div>
          <p class="field-error" id="custom-error" role="alert" hidden></p>
        </form>`,
      footer: `
        <button type="button" class="btn btn-ghost" data-modal-close>Cancel</button>
        <button type="button" class="btn btn-primary" id="custom-save">Save reminder</button>`
    });

    const modal = handle.el;
    const daysRoot = modal.querySelector('#custom-days');
    daysRoot.onclick = (event) => {
      const btn = event.target.closest('[data-day]');
      if (!btn) return;
      btn.setAttribute('aria-pressed', btn.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
    };

    modal.querySelector('#custom-save').onclick = () => {
      const label = modal.querySelector('#custom-label').value.trim();
      const time = modal.querySelector('#custom-time').value;
      const enabled = modal.querySelector('#custom-enabled').checked;
      const errorEl = modal.querySelector('#custom-error');
      const selectedDays = Array.from(daysRoot.querySelectorAll('[data-day][aria-pressed="true"]'))
        .map((btn) => Number(btn.dataset.day));

      if (!label) {
        errorEl.textContent = 'Give the reminder a name.';
        errorEl.hidden = false;
        modal.querySelector('#custom-label').focus();
        return;
      }
      if (LunaDate.minutesFromTime(time) === null) {
        errorEl.textContent = 'Choose a valid time.';
        errorEl.hidden = false;
        return;
      }

      const list = customReminders().slice();
      const record = {
        id: isEdit ? current.id : LunaApp.uid('rem'),
        label: label.slice(0, 60),
        time,
        days: selectedDays,
        enabled
      };
      const index = list.findIndex((r) => r.id === record.id);
      if (index >= 0) list[index] = record;
      else list.push(record);
      saveCustomReminders(list);
      handle.close();
      LunaApp.render();
      LunaApp.toast(isEdit ? 'Reminder updated.' : 'Reminder added.', 'ok');
    };
  }

  function renderCustomList(container) {
    if (!container) return;
    const list = customReminders();
    if (!list.length) {
      container.innerHTML = '<p class="empty-mini">No custom reminders yet.</p>';
      return;
    }
    container.innerHTML = list.map((reminder) => {
      const daysText = Array.isArray(reminder.days) && reminder.days.length
        ? reminder.days.slice().sort().map((d) => DAY_LABELS[d]).join(' ')
        : 'Every day';
      return `<div class="med-item">
        <div class="med-top">
          <div>
            <div class="med-name">${esc(reminder.label)} ${reminder.enabled === false ? '<span class="pill">off</span>' : ''}</div>
            <div class="med-detail">${esc(LunaDate.formatTime12(reminder.time))} · ${esc(daysText)}</div>
          </div>
          <div class="history-actions">
            <button class="icon-btn" data-custom-edit="${esc(reminder.id)}" aria-label="Edit ${esc(reminder.label)}">${icon('edit')}</button>
            <button class="icon-btn" data-custom-delete="${esc(reminder.id)}" aria-label="Delete ${esc(reminder.label)}">${icon('trash')}</button>
          </div>
        </div>
      </div>`;
    }).join('');

    container.querySelectorAll('[data-custom-edit]').forEach((btn) => {
      btn.onclick = () => openCustomModal(customReminders().find((r) => r.id === btn.dataset.customEdit));
    });
    container.querySelectorAll('[data-custom-delete]').forEach((btn) => {
      btn.onclick = async () => {
        const ok = await LunaApp.confirmDialog({
          title: 'Delete this reminder?',
          message: 'This custom reminder will be removed from this device.',
          confirmLabel: 'Delete',
          danger: true
        });
        if (!ok) return;
        saveCustomReminders(customReminders().filter((r) => r.id !== btn.dataset.customDelete));
        renderCustomList(container);
        LunaApp.render();
        LunaApp.toast('Reminder deleted.', 'ok');
      };
    });
  }

  return {
    init,
    checkDue,
    getStatus,
    limitationNote,
    permissionState,
    notificationsSupported,
    ensurePermission,
    isQuietNow,
    quietRangeLabel,
    openCustomModal,
    renderCustomList,
    customReminders,
    saveCustomReminders
  };
})();
