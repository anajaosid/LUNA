/* =========================================================
   Luna — settings.js
   Cycle configuration, reminders, appearance, privacy/PIN,
   data backup and restore, accessibility, about, setup wizard.
   ========================================================= */
'use strict';

const LunaSettings = (function () {
  const APP_VERSION = '1.0.0';

  function esc(v) { return LunaApp.esc(v); }
  function icon(name, cls) { return LunaApp.icon(name, cls); }

  function savePrefs(patch, message) {
    LunaPrefs.set(patch);
    LunaApp.state.prefs = LunaPrefs.all();
    LunaApp.buildModel ? LunaApp.buildModel() : null;
    LunaApp.render();
    if (message) LunaApp.toast(message, 'ok');
  }

  /* ======================= RENDER ======================= */
  function render(state) {
    renderCycleForm(state);
    renderReminders(state);
    renderAppearance(state);
    renderPrivacy(state);
    renderData(state);
    renderAccessibility(state);
    renderAbout(state);
  }

  /* ---------- cycle ---------- */
  function renderCycleForm(state) {
    const prefs = state.prefs;
    const lmp = document.getElementById('set-lmp');
    const cycle = document.getElementById('set-cycle-length');
    const period = document.getElementById('set-period-length');
    const luteal = document.getElementById('set-luteal');
    const error = document.getElementById('settings-cycle-error');

    if (lmp) {
      lmp.value = prefs.lmpOverride || '';
      lmp.max = LunaDate.todayISO();
    }
    if (cycle) cycle.value = prefs.cycleLength;
    if (period) period.value = prefs.periodLength;
    if (luteal) luteal.value = prefs.lutealLength;

    const form = document.getElementById('settings-cycle-form');
    if (!form) return;

    form.onsubmit = (event) => {
      event.preventDefault();
      error.hidden = true;

      const lmpValue = lmp.value;
      const cycleValue = Number(cycle.value);
      const periodValue = Number(period.value);
      const lutealValue = Number(luteal.value);

      if (lmpValue && !LunaDate.isValidISO(lmpValue)) {
        return showCycleError('Enter a valid date for your last period, or leave it blank.');
      }
      if (lmpValue && lmpValue > LunaDate.todayISO()) {
        return showCycleError('The first day of your last period can’t be in the future.');
      }
      if (!Number.isFinite(cycleValue) || cycleValue < 15 || cycleValue > 60) {
        return showCycleError('Average cycle length should be between 15 and 60 days.');
      }
      if (!Number.isFinite(periodValue) || periodValue < 1 || periodValue > 14) {
        return showCycleError('Bleeding duration should be between 1 and 14 days.');
      }
      if (!Number.isFinite(lutealValue) || lutealValue < 9 || lutealValue > 17) {
        return showCycleError('Luteal phase length should be between 9 and 17 days.');
      }
      if (periodValue >= cycleValue) {
        return showCycleError('Bleeding duration must be shorter than the whole cycle.');
      }
      if (lutealValue >= cycleValue) {
        return showCycleError('Luteal phase must be shorter than the whole cycle.');
      }

      LunaPrefs.set({
        lmpOverride: lmpValue || null,
        cycleLength: Math.round(cycleValue),
        periodLength: Math.round(periodValue),
        lutealLength: Math.round(lutealValue)
      });
      LunaApp.state.prefs = LunaPrefs.all();
      LunaApp.refresh({ message: 'Cycle settings saved.' });
    };

    function showCycleError(message) {
      error.textContent = message;
      error.hidden = false;
    }
  }

  /* ---------- reminders ---------- */
  const REMINDER_DEFS = [
    { key: 'period', label: 'Period reminders', hint: 'A heads-up the day before and on the expected day.' },
    { key: 'journal', label: 'Journal reminders', hint: 'A daily nudge if you haven’t logged how you feel.' },
    { key: 'hydration', label: 'Hydration reminders', hint: 'Every two hours between 8am and 9pm while under your water goal.' },
    { key: 'medication', label: 'Medication reminders', hint: 'At the times you set for each medication.' }
  ];

  function renderReminders(state) {
    const prefs = state.prefs;
    const reminderPrefs = prefs.reminders || {};
    const statusRoot = document.getElementById('notif-status');
    const perm = LunaReminders.permissionState();

    if (statusRoot) {
      if (!LunaReminders.notificationsSupported()) {
        statusRoot.innerHTML = `
          <div class="banner banner-info">${icon('info')}
            <div><strong>Notifications aren’t available here</strong>
            This browser can’t show system notifications. Reminders will appear inside Luna while it is open.</div>
          </div>`;
      } else {
        const label = perm === 'granted' ? 'Allowed' : perm === 'denied' ? 'Blocked' : 'Not enabled';
        const pillClass = perm === 'granted' ? 'pill-ok' : perm === 'denied' ? 'pill-warn' : 'pill';
        statusRoot.innerHTML = `
          <div class="row-between" style="margin-bottom:8px">
            <span class="text-sm text-muted">Device notifications</span>
            <span class="pill ${pillClass}">${label}</span>
          </div>
          <div class="btn-row" style="margin-top:0">
            ${perm === 'granted'
              ? `<button class="btn btn-soft btn-sm" id="notif-test">Send a test notification</button>`
              : perm === 'default'
                ? `<button class="btn btn-primary btn-sm" id="notif-enable">Enable notifications</button>`
                : `<span class="field-hint">Allow notifications for this site in your browser settings, then reopen Luna.</span>`}
          </div>`;
      }

      const enableBtn = statusRoot.querySelector('#notif-enable');
      if (enableBtn) {
        enableBtn.onclick = async () => {
          const result = await LunaReminders.ensurePermission();
          if (result === 'granted') {
            LunaApp.toast('Notifications enabled for this device.', 'ok');
          } else if (result === 'denied') {
            LunaApp.toast('Notifications were blocked. In-app reminders will still appear.', 'warn');
          }
          renderReminders(LunaApp.state);
        };
      }
      const testBtn = statusRoot.querySelector('#notif-test');
      if (testBtn) {
        testBtn.onclick = async () => {
          testBtn.disabled = true;
          await sendTestNotification();
          testBtn.disabled = false;
        };
      }
    }

    const togglesRoot = document.getElementById('reminder-toggles');
    if (togglesRoot) {
      togglesRoot.innerHTML = REMINDER_DEFS.map((def) => {
        const value = def.key === 'period' || def.key === 'journal'
          ? reminderPrefs[def.key] !== false
          : Boolean(reminderPrefs[def.key]);
        return `<label class="toggle-row" for="rem-${def.key}">
          <span>${esc(def.label)}<small>${esc(def.hint)}</small></span>
          <input type="checkbox" class="switch" id="rem-${def.key}" data-reminder="${def.key}" ${value ? 'checked' : ''}>
        </label>`;
      }).join('');

      togglesRoot.querySelectorAll('[data-reminder]').forEach((input) => {
        input.onchange = async () => {
          const next = { ...(LunaPrefs.get('reminders') || {}) };
          next[input.dataset.reminder] = input.checked;
          LunaPrefs.set('reminders', next);
          LunaApp.state.prefs = LunaPrefs.all();
          if (input.checked && LunaReminders.permissionState() === 'default') {
            await LunaReminders.ensurePermission();
            renderReminders(LunaApp.state);
          }
          if (input.dataset.reminder === 'hydration' && input.checked) {
            LunaApp.toast('Hydration reminders will appear while Luna is open.', 'ok');
          }
          LunaApp.render();
        };
      });
    }

    const quietStart = document.getElementById('set-quiet-start');
    const quietEnd = document.getElementById('set-quiet-end');
    const reminderTime = document.getElementById('set-reminder-time');
    const quiet = prefs.quietHours || { start: '22:00', end: '07:00' };

    if (quietStart) {
      quietStart.value = quiet.start;
      quietStart.onchange = () => updateQuiet();
    }
    if (quietEnd) {
      quietEnd.value = quiet.end;
      quietEnd.onchange = () => updateQuiet();
    }
    if (reminderTime) {
      reminderTime.value = prefs.reminderTime || '09:00';
      reminderTime.onchange = () => {
        if (LunaDate.minutesFromTime(reminderTime.value) === null) {
          LunaApp.toast('Choose a valid reminder time.', 'warn');
          reminderTime.value = prefs.reminderTime;
          return;
        }
        savePrefs({ reminderTime: reminderTime.value }, 'Reminder time saved.');
      };
    }

    function updateQuiet() {
      const start = quietStart.value;
      const end = quietEnd.value;
      if (LunaDate.minutesFromTime(start) === null || LunaDate.minutesFromTime(end) === null) {
        LunaApp.toast('Choose valid quiet-hour times.', 'warn');
        return;
      }
      savePrefs({ quietHours: { start, end } }, 'Quiet hours saved. Reminders stay silent during this window.');
    }

    // Custom reminders
    const section = document.getElementById('set-reminders-title');
    if (section && section.closest('.card')) {
      let wrap = document.getElementById('custom-reminders-wrap');
      if (!wrap) {
        wrap = document.createElement('div');
        wrap.id = 'custom-reminders-wrap';
        section.closest('.card').appendChild(wrap);
      }
      wrap.innerHTML = `
        <h3 class="card-subtitle">Custom reminders</h3>
        <div id="custom-reminders-list"></div>
        <button class="btn btn-soft btn-sm mt-2" id="add-custom-reminder">Add a custom reminder</button>`;
      LunaReminders.renderCustomList(document.getElementById('custom-reminders-list'));
      const addBtn = document.getElementById('add-custom-reminder');
      if (addBtn) addBtn.onclick = () => LunaReminders.openCustomModal();
    }
  }

  async function sendTestNotification() {
    const title = 'Luna test notification';
    const body = 'Notifications are working. Reminders are only checked while Luna is open.';
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration && registration.showNotification) {
        await registration.showNotification(title, { body, icon: 'assets/icon-192.png', badge: 'assets/icon-192.png', tag: 'luna-test' });
        LunaApp.toast('Test notification sent.', 'ok');
        return;
      }
    } catch (error) { /* fall through */ }
    try {
      new Notification(title, { body, icon: 'assets/icon-192.png' });
      LunaApp.toast('Test notification sent.', 'ok');
    } catch (error) {
      LunaApp.toast('This browser blocked the test notification.', 'warn');
    }
  }

  /* ---------- appearance ---------- */
  function renderAppearance(state) {
    const prefs = state.prefs;
    const themeRoot = document.getElementById('theme-options');
    const fontRoot = document.getElementById('font-options');

    if (themeRoot) {
      themeRoot.querySelectorAll('[data-theme-value]').forEach((btn) => {
        const active = prefs.theme === btn.dataset.themeValue;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-checked', String(active));
        btn.onclick = () => {
          LunaPrefs.set('theme', btn.dataset.themeValue);
          LunaApp.state.prefs = LunaPrefs.all();
          LunaApp.applyAppearance();
          LunaApp.render();
        };
      });
    }

    if (fontRoot) {
      fontRoot.querySelectorAll('[data-font-value]').forEach((btn) => {
        const active = prefs.font === btn.dataset.fontValue;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-checked', String(active));
        btn.onclick = () => {
          LunaPrefs.set('font', btn.dataset.fontValue);
          LunaApp.state.prefs = LunaPrefs.all();
          LunaApp.applyAppearance();
          LunaApp.render();
        };
      });
    }

    bindSwitch('set-reduce-motion', Boolean(prefs.reduceMotion), (checked) => {
      savePrefs({ reduceMotion: checked }, checked ? 'Motion reduced.' : 'Motion restored.');
    });

    bindSwitch('set-high-contrast', Boolean(prefs.highContrast), (checked) => {
      savePrefs({ highContrast: checked });
    });
  }

  function bindSwitch(id, checked, onChange) {
    const input = document.getElementById(id);
    if (!input) return;
    input.checked = checked;
    input.onchange = () => onChange(input.checked);
  }

  /* ---------- privacy ---------- */
  function renderPrivacy(state) {
    const prefs = state.prefs;
    const pin = prefs.pin || { enabled: false };
    const pinToggle = document.getElementById('set-pin-enabled');
    const pinWrap = document.getElementById('pin-settings');
    const autoWrap = document.getElementById('auto-lock-wrap');
    const autoSelect = document.getElementById('set-auto-lock');

    if (pinToggle) {
      pinToggle.checked = Boolean(pin.enabled);
      pinToggle.onchange = () => {
        if (pinToggle.checked) {
          openPinModal('set');
        } else {
          openPinModal('remove');
        }
      };
    }

    if (pinWrap) {
      if (pin.enabled) {
        pinWrap.innerHTML = `
          <div class="btn-row" style="margin-top:0">
            <button class="btn btn-soft btn-sm" id="pin-change">Change PIN</button>
            <button class="btn btn-ghost btn-sm" id="pin-remove">Turn off PIN</button>
          </div>
          <p class="field-hint mt-2">Your PIN is stored as a salted hash on this device only. It is a privacy screen — it does not encrypt the database, so keep your device locked too.</p>`;
        const change = pinWrap.querySelector('#pin-change');
        const remove = pinWrap.querySelector('#pin-remove');
        if (change) change.onclick = () => openPinModal('change');
        if (remove) remove.onclick = () => openPinModal('remove');
      } else {
        pinWrap.innerHTML = `<p class="field-hint">Add a 4–8 digit PIN and Luna will hide your records whenever you leave the app. Useful on a shared phone.</p>`;
      }
    }

    if (autoWrap) autoWrap.hidden = !pin.enabled;
    if (autoSelect) {
      autoSelect.value = prefs.autoLock || '5';
      autoSelect.onchange = () => savePrefs({ autoLock: autoSelect.value }, 'Auto-lock timing saved.');
    }
  }

  function openPinModal(mode) {
    const prefs = LunaPrefs.all();
    const enabled = Boolean(prefs.pin && prefs.pin.enabled);
    const needsCurrent = mode === 'change' || mode === 'remove';
    const titles = { set: 'Set a PIN', change: 'Change your PIN', remove: 'Turn off PIN lock' };

    const body = `
      <form id="pin-form" novalidate>
        ${needsCurrent ? `
        <div class="field">
          <label class="field-label" for="pin-current">Current PIN</label>
          <input class="input" type="password" inputmode="numeric" autocomplete="off" maxlength="8" id="pin-current" placeholder="Current PIN" data-autofocus>
        </div>` : ''}
        ${mode !== 'remove' ? `
        <div class="field">
          <label class="field-label" for="pin-new">New PIN (4–8 digits)</label>
          <input class="input" type="password" inputmode="numeric" autocomplete="off" maxlength="8" id="pin-new" placeholder="••••">
        </div>
        <div class="field">
          <label class="field-label" for="pin-confirm">Confirm new PIN</label>
          <input class="input" type="password" inputmode="numeric" autocomplete="off" maxlength="8" id="pin-confirm" placeholder="••••">
        </div>` : `
        <p class="confirm-text">Enter your current PIN to remove the lock. Your records stay on this device.</p>`}
        <p class="field-error" id="pin-error" role="alert" hidden></p>
        <p class="field-hint">${mode === 'remove'
          ? 'Without a PIN, anyone holding your unlocked phone can open Luna.'
          : 'Choose something you will remember — Luna cannot recover a forgotten PIN, though you can always clear site data and start fresh.'}</p>
      </form>`;

    const handle = LunaApp.openModal({
      title: titles[mode],
      subtitle: 'Protects this device’s view of Luna.',
      body,
      footer: `
        <button type="button" class="btn btn-ghost" data-modal-close>Cancel</button>
        <button type="button" class="btn ${mode === 'remove' ? 'btn-danger' : 'btn-primary'}" id="pin-save">
          ${mode === 'remove' ? 'Turn off PIN' : 'Save PIN'}
        </button>`
    });

    const modal = handle.el;
    const errorEl = modal.querySelector('#pin-error');

    // Cancelling a toggle-off must restore the switch state.
    modal.querySelectorAll('[data-modal-close]').forEach((btn) => {
      btn.addEventListener('click', () => LunaApp.render());
    });

    modal.querySelector('#pin-save').onclick = async () => {
      errorEl.hidden = true;
      const currentInput = modal.querySelector('#pin-current');
      const newInput = modal.querySelector('#pin-new');
      const confirmInput = modal.querySelector('#pin-confirm');

      if (needsCurrent) {
        const value = (currentInput.value || '').trim();
        const valid = await LunaPIN.verify(value, prefs.pin);
        if (!valid) {
          errorEl.textContent = 'That current PIN does not match.';
          errorEl.hidden = false;
          currentInput.focus();
          return;
        }
      }

      if (mode === 'remove') {
        LunaPrefs.set({ pin: { enabled: false, hash: null, salt: null, len: 4 } });
        LunaApp.state.prefs = LunaPrefs.all();
        handle.close();
        LunaApp.render();
        LunaApp.toast('PIN lock turned off.', 'ok');
        return;
      }

      const pinValue = (newInput.value || '').trim();
      const confirmValue = (confirmInput.value || '').trim();
      if (!/^\d{4,8}$/.test(pinValue)) {
        errorEl.textContent = 'Use 4 to 8 digits.';
        errorEl.hidden = false;
        newInput.focus();
        return;
      }
      if (pinValue !== confirmValue) {
        errorEl.textContent = 'The two PINs do not match.';
        errorEl.hidden = false;
        confirmInput.focus();
        return;
      }

      try {
        const stored = await LunaPIN.create(pinValue);
        LunaPrefs.set({ pin: { enabled: true, hash: stored.hash, salt: stored.salt, len: stored.len } });
        LunaApp.state.prefs = LunaPrefs.all();
        if (!LunaPrefs.get('autoLock')) LunaPrefs.set('autoLock', '5');
        handle.close();
        LunaApp.render();
        LunaApp.toast(enabled ? 'PIN updated.' : 'PIN lock is on. Luna will hide itself when you leave.', 'ok', { duration: 4200 });
      } catch (error) {
        console.error(error);
        errorEl.textContent = 'Luna could not save the PIN. Try again.';
        errorEl.hidden = false;
      }
    };
  }

  /* ---------- data ---------- */
  function renderData(state) {
    const summary = document.getElementById('data-summary');
    if (summary) {
      const counts = {
        periods: state.periods.length,
        journal: state.journal.length,
        wellness: state.wellness.length,
        medications: state.medications.length,
        medLogs: state.medLogs.length
      };
      summary.textContent = `${counts.periods} period record${counts.periods === 1 ? '' : 's'} · ${counts.journal} journal entr${counts.journal === 1 ? 'y' : 'ies'} · ${counts.wellness} wellness day${counts.wellness === 1 ? '' : 's'} · ${counts.medications} medication${counts.medications === 1 ? '' : 's'} · ${counts.medLogs} dose log${counts.medLogs === 1 ? '' : 's'}.`;
    }

    const exportBtn = document.getElementById('btn-export');
    if (exportBtn) exportBtn.onclick = exportData;

    const importBtn = document.getElementById('btn-import');
    const fileInput = document.getElementById('import-file');
    if (importBtn && fileInput) {
      importBtn.onclick = () => fileInput.click();
      fileInput.onchange = () => {
        const file = fileInput.files && fileInput.files[0];
        if (file) openImportFlow(file);
        fileInput.value = '';
      };
    }

    const deleteAll = document.getElementById('btn-delete-all');
    if (deleteAll) deleteAll.onclick = confirmDeleteAll;

    const rerun = document.getElementById('btn-rerun-setup');
    if (rerun) rerun.onclick = () => openWizard({ firstRun: false });

    const clearFlag = document.getElementById('btn-clear-setup-flag');
    if (clearFlag) {
      clearFlag.onclick = async () => {
        const ok = await LunaApp.confirmDialog({
          title: 'Show setup next time?',
          message: 'Luna will show the first-time setup wizard the next time it opens. Your records are not changed.',
          confirmLabel: 'Continue',
          danger: false
        });
        if (!ok) return;
        LunaPrefs.set('setupComplete', false);
        LunaApp.toast('Setup will appear next time Luna opens.', 'ok');
      };
    }
  }

  async function exportData() {
    try {
      const payload = await LunaBackup.exportAll();
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const filename = `luna-backup-${LunaDate.todayISO()}.json`;

      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 8000);

      LunaPrefs.set('lastBackupAt', new Date().toISOString());
      LunaApp.state.prefs = LunaPrefs.all();
      LunaApp.toast(`Backup saved as ${filename}.`, 'ok', { duration: 4600 });
    } catch (error) {
      console.error(error);
      LunaApp.toast('Luna could not create the backup file.', 'error');
    }
  }

  function readFileText(file) {
    if (file.text) return file.text();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('Could not read that file.'));
      reader.readAsText(file);
    });
  }

  async function openImportFlow(file) {
    if (file.size > LunaBackup.MAX_FILE_BYTES) {
      LunaApp.toast('That file is too large to be a Luna backup (over 12 MB).', 'error');
      return;
    }
    let text;
    try {
      text = await readFileText(file);
    } catch (error) {
      LunaApp.toast('Luna could not read that file.', 'error');
      return;
    }

    const result = LunaBackup.validatePayload(text);
    if (!result.ok) {
      LunaApp.toast(result.error, 'error', { duration: 6000 });
      return;
    }

    const s = result.summary;
    const handle = LunaApp.openModal({
      title: 'Restore from backup',
      subtitle: result.payload.exportedAt
        ? `Exported ${new Date(result.payload.exportedAt).toLocaleString()}`
        : 'Backup file read successfully.',
      body: `
        <div class="summary-strip">
          <span><b>${s.periods}</b> periods</span>
          <span><b>${s.journal}</b> journal</span>
          <span><b>${s.wellness}</b> wellness days</span>
          <span><b>${s.medications}</b> medications</span>
          <span><b>${s.medLogs}</b> dose logs</span>
        </div>
        ${result.skipped ? `<p class="field-hint">${result.skipped} record${result.skipped === 1 ? '' : 's'} could not be read and will be skipped.</p>` : ''}
        <div class="field">
          <span class="field-label">How should Luna restore this?</span>
          <div role="radiogroup" aria-label="Restore mode">
            <button type="button" class="wizard-choice" role="radio" aria-checked="true" data-import-mode="merge">
              <span class="radio-dot" aria-hidden="true"></span>
              <span><span class="wl-title">Merge with current data</span>
              <span class="wl-text">Adds these records and keeps what you already have. Matching dates are replaced by the backup.</span></span>
            </button>
            <button type="button" class="wizard-choice" role="radio" aria-checked="false" data-import-mode="replace">
              <span class="radio-dot" aria-hidden="true"></span>
              <span><span class="wl-title">Replace everything</span>
              <span class="wl-text">Deletes all current records on this device first, then restores the backup.</span></span>
            </button>
          </div>
        </div>`,
      footer: `
        <button type="button" class="btn btn-ghost" data-modal-close>Cancel</button>
        <button type="button" class="btn btn-primary" id="import-confirm">Restore backup</button>`
    });

    const modal = handle.el;
    let mode = 'merge';
    modal.querySelectorAll('[data-import-mode]').forEach((btn) => {
      btn.onclick = () => {
        mode = btn.dataset.importMode;
        modal.querySelectorAll('[data-import-mode]').forEach((b) => b.setAttribute('aria-checked', String(b === btn)));
      };
    });

    modal.querySelector('#import-confirm').onclick = async () => {
      const btn = modal.querySelector('#import-confirm');
      btn.disabled = true;
      try {
        if (mode === 'replace') {
          const ok = await LunaApp.confirmDialog({
            title: 'Replace all current data?',
            message: 'Every record currently on this device will be deleted before the backup is restored. This cannot be undone.',
            confirmLabel: 'Replace everything',
            danger: true
          });
          if (!ok) { btn.disabled = false; return; }
        }
        await LunaBackup.applyPayload(result.payload, mode);
        handle.close();
        await LunaApp.refresh({ message: 'Backup restored successfully.' });
        LunaApp.setRoute('settings');
      } catch (error) {
        console.error(error);
        btn.disabled = false;
        LunaApp.toast('The backup could not be restored. Your existing data was left as it was.', 'error', { duration: 6000 });
      }
    };
  }

  function confirmDeleteAll() {
    const handle = LunaApp.openModal({
      title: 'Delete all personal data',
      subtitle: 'This cannot be undone.',
      body: `
        <div class="confirm-icon">${icon('alert')}</div>
        <p class="confirm-text">This permanently deletes every period, journal entry, wellness record, medication, dose log and preference stored by Luna on this device. Export a backup first if you might want your history later.</p>
        <div class="field mt-3">
          <label class="field-label" for="delete-confirm-input">Type DELETE to confirm</label>
          <input class="input" type="text" id="delete-confirm-input" autocomplete="off" placeholder="DELETE" data-autofocus>
        </div>
        <p class="field-error" id="delete-error" role="alert" hidden></p>`,
      footer: `
        <button type="button" class="btn btn-ghost" data-modal-close>Cancel</button>
        <button type="button" class="btn btn-danger" id="delete-confirm-btn" disabled>Delete everything</button>`
    });

    const modal = handle.el;
    const input = modal.querySelector('#delete-confirm-input');
    const confirmBtn = modal.querySelector('#delete-confirm-btn');
    const errorEl = modal.querySelector('#delete-error');

    input.oninput = () => { confirmBtn.disabled = input.value.trim().toUpperCase() !== 'DELETE'; };

    confirmBtn.onclick = async () => {
      if (input.value.trim().toUpperCase() !== 'DELETE') return;
      confirmBtn.disabled = true;
      try {
        await LunaDB.clearAll();
        LunaPrefs.reset();
        LunaApp.state.prefs = LunaPrefs.all();
        handle.close();
        await LunaApp.refresh({ skipRender: true });
        LunaApp.applyAppearance();
        LunaApp.render();
        LunaApp.toast('All personal data deleted from this device.', 'ok', { duration: 4600 });
        setTimeout(() => openWizard({ firstRun: true }), 700);
      } catch (error) {
        console.error(error);
        errorEl.textContent = 'Luna could not delete everything. Please try again.';
        errorEl.hidden = false;
        confirmBtn.disabled = false;
      }
    };
  }

  /* ---------- accessibility ---------- */
  function renderAccessibility(state) {
    const prefs = state.prefs;
    bindSwitch('set-large-targets', Boolean(prefs.largeTargets), (checked) => {
      savePrefs({ largeTargets: checked }, checked ? 'Larger tap targets on.' : 'Larger tap targets off.');
    });
    bindSwitch('set-cal-labels', prefs.calLabels !== false, (checked) => {
      savePrefs({ calLabels: checked });
    });
  }

  /* ---------- about ---------- */
  function renderAbout(state) {
    const version = document.getElementById('about-version');
    if (version) version.textContent = APP_VERSION;

    const storage = document.getElementById('about-storage');
    if (storage) {
      if (navigator.storage && navigator.storage.estimate) {
        navigator.storage.estimate().then((estimate) => {
          const used = estimate.usage || 0;
          storage.textContent = used > 1024 * 1024
            ? `${(used / (1024 * 1024)).toFixed(1)} MB on this device`
            : `${Math.max(1, Math.round(used / 1024))} KB on this device`;
        }).catch(() => { storage.textContent = 'Stored locally (size unavailable)'; });
      } else {
        storage.textContent = 'Stored locally in IndexedDB';
      }
    }

    const sw = document.getElementById('about-sw');
    if (sw) {
      if (!('serviceWorker' in navigator)) sw.textContent = 'Not supported by this browser';
      else if (location.protocol === 'file:') sw.textContent = 'Unavailable over file://';
      else sw.textContent = navigator.serviceWorker.controller ? 'Active — offline ready' : 'Registering…';
    }

    const install = document.getElementById('about-install');
    const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if (install) {
      install.textContent = standalone
        ? 'Installed as an app'
        : LunaApp.state.installPrompt
          ? 'Available'
          : 'Running in browser tab';
    }

    // Inject an install button once, only when it can do something.
    let installBtn = document.getElementById('about-install-btn');
    const aboutSection = document.getElementById('set-about-title');
    if (aboutSection && aboutSection.closest('.card')) {
      const card = aboutSection.closest('.card');
      if (LunaApp.state.installPrompt && !standalone) {
        if (!installBtn) {
          installBtn = document.createElement('button');
          installBtn.id = 'about-install-btn';
          installBtn.className = 'btn btn-primary btn-sm mt-3';
          installBtn.textContent = 'Install Luna on this device';
          card.appendChild(installBtn);
        }
        installBtn.onclick = async () => {
          const prompt = LunaApp.state.installPrompt;
          if (!prompt) return;
          prompt.prompt();
          const choice = await prompt.userChoice;
          LunaApp.state.installPrompt = null;
          LunaApp.toast(choice.outcome === 'accepted' ? 'Luna installed.' : 'Install dismissed.', choice.outcome === 'accepted' ? 'ok' : 'info');
          LunaApp.render();
        };
      } else if (installBtn) {
        installBtn.remove();
      }
    }
  }

  /* ======================= WIZARD ======================= */
  function openWizard(options) {
    const firstRun = Boolean(options && options.firstRun);
    const draft = {
      knowsLmp: null,
      lmp: firstRun ? LunaDate.todayISO() : (LunaPrefs.get('lmpOverride') || LunaDate.todayISO()),
      cycleLength: LunaPrefs.get('cycleLength') || 28,
      periodLength: LunaPrefs.get('periodLength') || 5,
      theme: LunaPrefs.get('theme') || 'system',
      notifications: false,
      pin: false
    };
    let step = 0;
    const steps = 4;

    const handle = LunaApp.openModal({
      title: firstRun ? 'Welcome to Luna' : 'Set up Luna again',
      subtitle: firstRun ? 'A private space for your cycle.' : 'Nothing is deleted — this just refreshes your setup.',
      size: 'large',
      body: '<div id="wizard-body"></div>',
      footer: '<div class="wizard-nav" id="wizard-nav"></div>'
    });

    const bodyRoot = handle.el.querySelector('#wizard-body');
    const navRoot = handle.el.querySelector('#wizard-nav');

    function progressDots() {
      return `<div class="wizard-progress" aria-hidden="true">
        ${Array.from({ length: steps }).map((_, i) => `<span class="wizard-step-dot ${i === step ? 'is-current' : i < step ? 'is-done' : ''}"></span>`).join('')}
      </div>`;
    }

    function renderStep() {
      if (step === 0) {
        bodyRoot.innerHTML = `
          ${progressDots()}
          <div class="wizard-icon">${icon('moon')}</div>
          <h3 class="modal-title" style="font-size:var(--step-2);margin-bottom:8px">Your cycle, kept private</h3>
          <p class="wizard-lede">Luna works entirely on this device. No account, no cloud, no ads, no trackers.</p>
          <ul class="wizard-list">
            <li>${icon('check')}<span>All records stay in this browser’s local storage (IndexedDB).</span></li>
            <li>${icon('check')}<span>Luna makes no network requests after it is installed.</span></li>
            <li>${icon('check')}<span>Predictions are rule-based estimates from your own logs — never AI, never a diagnosis.</span></li>
            <li>${icon('check')}<span>You can export a backup, lock the app with a PIN, or delete everything at any time.</span></li>
          </ul>
          <p class="field-hint">Luna is an educational tracker. It is not contraception and cannot confirm pregnancy.</p>`;
        navRoot.innerHTML = `
          <button type="button" class="btn btn-ghost" data-skip>Skip setup</button>
          <button type="button" class="btn btn-primary" data-next>Get started</button>`;
      } else if (step === 1) {
        bodyRoot.innerHTML = `
          ${progressDots()}
          <div class="wizard-icon">${icon('calendar')}</div>
          <h3 class="modal-title" style="font-size:var(--step-2);margin-bottom:8px">When did your last period start?</h3>
          <p class="wizard-lede">The first day of bleeding. This gives Luna a starting point — you can change it any time in Settings.</p>
          <div role="radiogroup" aria-label="Last period">
            <button type="button" class="wizard-choice" role="radio" aria-checked="true" data-knows="yes">
              <span class="radio-dot" aria-hidden="true"></span>
              <span><span class="wl-title">I know the date</span>
              <span class="wl-text">Use a real date for more accurate first estimates.</span></span>
            </button>
            <button type="button" class="wizard-choice" role="radio" aria-checked="false" data-knows="no">
              <span class="radio-dot" aria-hidden="true"></span>
              <span><span class="wl-title">I’m not sure</span>
              <span class="wl-text">Start without a date. Luna will use your cycle length and wait for your first logged period.</span></span>
            </button>
          </div>
          <div class="field mt-3" id="wizard-date-wrap">
            <label class="field-label" for="wizard-lmp">First day of your last period</label>
            <input class="input" type="date" id="wizard-lmp" max="${LunaDate.todayISO()}" value="${draft.lmp}">
            <p class="field-hint" id="wizard-date-hint">Today is ${esc(LunaDate.long(LunaDate.todayISO()))}.</p>
          </div>`;
        navRoot.innerHTML = `
          <button type="button" class="btn btn-ghost" data-back>Back</button>
          <button type="button" class="btn btn-primary" data-next>Continue</button>`;

        const dateWrap = bodyRoot.querySelector('#wizard-date-wrap');
        const knowsButtons = bodyRoot.querySelectorAll('[data-knows]');
        knowsButtons.forEach((btn) => {
          btn.onclick = () => {
            knowsButtons.forEach((b) => b.setAttribute('aria-checked', String(b === btn)));
            const yes = btn.dataset.knows === 'yes';
            dateWrap.hidden = !yes;
            draft.knowsLmp = yes;
          };
        });
      } else if (step === 2) {
        bodyRoot.innerHTML = `
          ${progressDots()}
          <div class="wizard-icon">${icon('cycle')}</div>
          <h3 class="modal-title" style="font-size:var(--step-2);margin-bottom:8px">How long are your cycles?</h3>
          <p class="wizard-lede">An estimate is fine. Luna replaces this with your own average as you log periods.</p>
          <div class="field-row">
            <div class="field">
              <label class="field-label" for="wizard-cycle">Cycle length (days)</label>
              <input class="input" type="number" id="wizard-cycle" min="15" max="60" step="1" inputmode="numeric" value="${draft.cycleLength}">
            </div>
            <div class="field">
              <label class="field-label" for="wizard-period">Bleeding days</label>
              <input class="input" type="number" id="wizard-period" min="1" max="14" step="1" inputmode="numeric" value="${draft.periodLength}">
            </div>
          </div>
          <p class="field-error" id="wizard-error" role="alert" hidden></p>
          <div class="chip-wrap mt-2" id="cycle-presets" role="group" aria-label="Common cycle lengths">
            ${[24, 26, 28, 30, 32].map((n) => `<button type="button" class="chip" data-preset="${n}">${n} days</button>`).join('')}
          </div>
          <p class="field-hint">Typical cycle lengths sit between 21 and 35 days. Stress, illness and travel can shift them by a few days.</p>`;
        navRoot.innerHTML = `
          <button type="button" class="btn btn-ghost" data-back>Back</button>
          <button type="button" class="btn btn-primary" data-next>Continue</button>`;

        bodyRoot.querySelectorAll('[data-preset]').forEach((btn) => {
          btn.onclick = () => {
            bodyRoot.querySelector('#wizard-cycle').value = btn.dataset.preset;
            bodyRoot.querySelectorAll('[data-preset]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
          };
        });
      } else {
        bodyRoot.innerHTML = `
          ${progressDots()}
          <div class="wizard-icon">${icon('sparkle')}</div>
          <h3 class="modal-title" style="font-size:var(--step-2);margin-bottom:8px">Almost ready</h3>
          <p class="wizard-lede">Choose how Luna looks and how it can nudge you. Everything here can be changed later.</p>
          <div class="field">
            <span class="field-label">Theme</span>
            <div class="segmented segmented-3" role="radiogroup" aria-label="Theme" id="wizard-theme">
              <button type="button" class="segmented-btn" role="radio" data-wtheme="light" aria-checked="false">Light</button>
              <button type="button" class="segmented-btn" role="radio" data-wtheme="dark" aria-checked="false">Dark</button>
              <button type="button" class="segmented-btn" role="radio" data-wtheme="system" aria-checked="false">System</button>
            </div>
          </div>
          <div class="toggle-list">
            <label class="toggle-row" for="wizard-notifications">
              <span>Turn on period &amp; journal reminders<small>On-device notifications, checked while Luna is open.</small></span>
              <input type="checkbox" class="switch" id="wizard-notifications">
            </label>
            <label class="toggle-row" for="wizard-pin">
              <span>Protect Luna with a PIN<small>Asks for a 4–8 digit code when you return.</small></span>
              <input type="checkbox" class="switch" id="wizard-pin">
            </label>
          </div>
          <div class="banner banner-info" style="margin-bottom:0">
            ${icon('info')}
            <div><strong>One last thing</strong>Luna estimates; it does not diagnose. Calendar predictions are never a method of contraception.</div>
          </div>`;
        navRoot.innerHTML = `
          <button type="button" class="btn btn-ghost" data-back>Back</button>
          <button type="button" class="btn btn-primary" data-finish>${firstRun ? 'Start using Luna' : 'Save setup'}</button>`;

        const themeRoot = bodyRoot.querySelector('#wizard-theme');
        themeRoot.querySelectorAll('[data-wtheme]').forEach((btn) => {
          const active = btn.dataset.wtheme === draft.theme;
          btn.setAttribute('aria-checked', String(active));
          btn.classList.toggle('is-active', active);
          btn.onclick = () => {
            draft.theme = btn.dataset.wtheme;
            themeRoot.querySelectorAll('[data-wtheme]').forEach((b) => {
              b.setAttribute('aria-checked', String(b === btn));
              b.classList.toggle('is-active', b === btn);
            });
          };
        });
      }

      bindNav();
    }

    function bindNav() {
      const next = navRoot.querySelector('[data-next]');
      if (next) next.onclick = () => advance();
      const back = navRoot.querySelector('[data-back]');
      if (back) back.onclick = () => { step = Math.max(0, step - 1); renderStep(); };
      const skip = navRoot.querySelector('[data-skip]');
      if (skip) skip.onclick = () => finish(true);
      const finishBtn = navRoot.querySelector('[data-finish]');
      if (finishBtn) finishBtn.onclick = () => finish(false);

      const closeBtn = handle.el.querySelector('[data-modal-close]');
      if (closeBtn) {
        closeBtn.onclick = (event) => {
          event.preventDefault();
          event.stopImmediatePropagation();
          handle.close();
          if (!LunaPrefs.get('setupComplete')) {
            LunaPrefs.set('setupComplete', true);
            LunaApp.toast('Setup skipped. You can run it any time from Settings.', 'info');
          }
        };
      }
    }

    function advance() {
      if (step === 1) {
        const knowsYes = bodyRoot.querySelector('[data-knows="yes"]');
        const selectedYes = knowsYes && knowsYes.getAttribute('aria-checked') === 'true';
        draft.knowsLmp = selectedYes;
        if (selectedYes) {
          const dateInput = bodyRoot.querySelector('#wizard-lmp');
          const value = dateInput.value;
          if (!LunaDate.isValidISO(value)) {
            dateInput.focus();
            LunaApp.toast('Choose a valid date, or select “I’m not sure”.', 'warn');
            return;
          }
          if (value > LunaDate.todayISO()) {
            LunaApp.toast('The date can’t be in the future.', 'warn');
            return;
          }
          draft.lmp = value;
        }
      }
      if (step === 2) {
        const cycleValue = Number(bodyRoot.querySelector('#wizard-cycle').value);
        const periodValue = Number(bodyRoot.querySelector('#wizard-period').value);
        const errorEl = bodyRoot.querySelector('#wizard-error');
        if (!Number.isFinite(cycleValue) || cycleValue < 15 || cycleValue > 60) {
          errorEl.textContent = 'Cycle length should be between 15 and 60 days.';
          errorEl.hidden = false;
          return;
        }
        if (!Number.isFinite(periodValue) || periodValue < 1 || periodValue > 14 || periodValue >= cycleValue) {
          errorEl.textContent = 'Bleeding days should be between 1 and 14, and shorter than the cycle.';
          errorEl.hidden = false;
          return;
        }
        draft.cycleLength = Math.round(cycleValue);
        draft.periodLength = Math.round(periodValue);
      }
      step = Math.min(steps - 1, step + 1);
      renderStep();
    }

    async function finish(skipped) {
      if (!skipped) {
        draft.notifications = bodyRoot.querySelector('#wizard-notifications') ? bodyRoot.querySelector('#wizard-notifications').checked : false;
        draft.pin = bodyRoot.querySelector('#wizard-pin') ? bodyRoot.querySelector('#wizard-pin').checked : false;
      }

      const patch = { setupComplete: true };
      if (!skipped) {
        patch.cycleLength = draft.cycleLength;
        patch.periodLength = draft.periodLength;
        patch.theme = draft.theme;
        if (draft.knowsLmp === false) patch.lmpOverride = null;
        else if (LunaDate.isValidISO(draft.lmp)) patch.lmpOverride = draft.lmp;

        if (draft.notifications) {
          patch.reminders = { ...(LunaPrefs.get('reminders') || {}), period: true, journal: true };
        }
      }

      // Only set the LMP anchor when the user has no logged periods at all.
      if (!skipped && LunaApp.state.periods.length > 0) delete patch.lmpOverride;

      LunaPrefs.set(patch);
      LunaApp.state.prefs = LunaPrefs.all();
      handle.close();

      await LunaApp.refresh({ skipRender: true });
      LunaApp.applyAppearance();
      LunaApp.render();

      if (!skipped && draft.notifications) {
        const perm = await LunaReminders.ensurePermission();
        if (perm === 'granted') LunaApp.toast('Notifications enabled.', 'ok');
      }
      LunaApp.toast(skipped ? 'You can set things up later in Settings.' : 'Luna is ready. Your data stays on this device.', 'ok', { duration: 4200 });

      if (!skipped && draft.pin) {
        setTimeout(() => openPinModal('set'), 350);
      }
    }

    renderStep();
  }

  return {
    render,
    openWizard,
    exportData,
    openPinModal
  };
})();
