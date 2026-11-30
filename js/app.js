/* =========================================================
   Luna — app.js
   Boot, state, routing, home screen, modals, toasts,
   lock screen and day-change lifecycle.
   ========================================================= */
'use strict';

const LunaApp = (function () {
  const ROUTES = ['home', 'calendar', 'cycle', 'journal', 'wellness', 'insights', 'settings'];

  const state = {
    periods: [],
    journal: [],
    wellness: [],
    medications: [],
    medLogs: [],
    prefs: LunaPrefs.all(),
    route: 'home',
    today: LunaDate.todayISO(),
    model: null,
    wellnessToday: null,
    ready: false,
    locked: false,
    lastActive: Date.now(),
    routeParams: {}
  };

  let dayTimer = null;
  let autosaveTimer = null;
  let modalStack = [];
  let lastFocused = null;
  let pendingHashAction = null;

  /* ---------------- small helpers ---------------- */
  function icon(name, cls) {
    return `<svg class="icon${cls ? ` ${cls}` : ''}" aria-hidden="true" focusable="false"><use href="#i-${name}"/></svg>`;
  }

  function esc(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }

  function plural(n, singular, pluralWord) {
    return n === 1 ? singular : (pluralWord || `${singular}s`);
  }

  function greeting() {
    const h = new Date().getHours();
    if (h < 5) return 'Still awake?';
    if (h < 12) return 'Good morning';
    if (h < 18) return 'Good afternoon';
    return 'Good evening';
  }

  function uid(prefix) {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return `${prefix}-${window.crypto.randomUUID()}`;
    }
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  /* ---------------- toasts ---------------- */
  function toast(message, type, options) {
    const root = document.getElementById('toast-root');
    if (!root) return;
    const el = document.createElement('div');
    el.className = `toast toast-${type || 'ok'}`;
    const iconName = type === 'error' ? 'alert' : type === 'warn' ? 'info' : 'check';
    el.innerHTML = `${icon(iconName)}<span>${esc(message)}</span>`;
    root.appendChild(el);
    const timeout = (options && options.duration) || 3400;
    setTimeout(() => {
      el.classList.add('is-out');
      setTimeout(() => el.remove(), 240);
    }, timeout);
  }

  /* ---------------- modal system ---------------- */
  function purgeModals() {
    while (modalStack.length) {
      const backdrop = modalStack.pop();
      if (backdrop._lunaKeydown) document.removeEventListener('keydown', backdrop._lunaKeydown);
      backdrop.remove();
    }
    const root = document.getElementById('modal-root');
    if (root) root.querySelectorAll('.modal-backdrop').forEach((el) => el.remove());
  }

  function openModal(config) {
    const root = document.getElementById('modal-root');
    // Only one dialog at a time — clear anything still on screen (including
    // backdrops mid-close-animation) so handlers always bind to the live modal.
    if (root.querySelector('.modal-backdrop')) purgeModals();
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.setAttribute('role', 'presentation');

    const modal = document.createElement('div');
    modal.className = 'modal' + (config.size === 'large' ? ' modal-lg' : '');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'modal-title');

    modal.innerHTML = `
      <div class="modal-grab" aria-hidden="true"></div>
      <div class="modal-head">
        <div>
          <h2 class="modal-title" id="modal-title">${esc(config.title || '')}</h2>
          ${config.subtitle ? `<p class="modal-sub">${esc(config.subtitle)}</p>` : ''}
        </div>
        <button type="button" class="icon-btn" data-modal-close aria-label="Close dialog">${icon('close')}</button>
      </div>
      <div class="modal-body">${config.body || ''}</div>
      ${config.footer ? `<div class="modal-foot">${config.footer}</div>` : ''}
    `;

    backdrop.appendChild(modal);
    root.appendChild(backdrop);

    lastFocused = document.activeElement;
    modalStack.push(backdrop);

    function onKeydown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeModal();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusables = modal.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
      const list = Array.from(focusables).filter((el) => !el.disabled && el.offsetParent !== null);
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first.focus();
      }
    }
    document.addEventListener('keydown', onKeydown);
    backdrop._lunaKeydown = onKeydown;

    backdrop.addEventListener('mousedown', (event) => {
      if (event.target === backdrop) closeModal();
    });
    backdrop.querySelectorAll('[data-modal-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal());
    });

    const focusTarget = modal.querySelector('[data-autofocus]') ||
      modal.querySelector('input:not([type="hidden"]), select, textarea, button.btn-primary');
    setTimeout(() => { if (focusTarget) focusTarget.focus({ preventScroll: true }); }, 60);

    if (typeof config.onMount === 'function') config.onMount(modal);

    return {
      el: modal,
      close: () => closeModal(),
      body: modal.querySelector('.modal-body')
    };
  }

  function closeModal(immediate) {
    const backdrop = modalStack.pop();
    if (!backdrop) return;
    if (backdrop._closing) return;
    backdrop._closing = true;
    if (backdrop._lunaKeydown) document.removeEventListener('keydown', backdrop._lunaKeydown);
    if (immediate) {
      backdrop.remove();
    } else {
      backdrop.style.transition = 'opacity 160ms ease';
      backdrop.style.opacity = '0';
      setTimeout(() => backdrop.remove(), 160);
    }
    if (lastFocused && typeof lastFocused.focus === 'function') {
      try { lastFocused.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
    }
  }

  function confirmDialog(config) {
    return new Promise((resolve) => {
      const { title, message, confirmLabel, cancelLabel, danger } = config;
      let settled = false;
      const handle = openModal({
        title: title || 'Are you sure?',
        body: `
          <div class="confirm-icon">${icon(danger === false ? 'info' : 'alert')}</div>
          <p class="confirm-text">${message || ''}</p>
        `,
        footer: `
          <button type="button" class="btn btn-ghost" data-cancel>${esc(cancelLabel || 'Cancel')}</button>
          <button type="button" class="btn ${danger === false ? 'btn-primary' : 'btn-danger'}" data-confirm>${esc(confirmLabel || 'Confirm')}</button>
        `
      });
      handle.el.querySelector('[data-cancel]').addEventListener('click', () => {
        settled = true; handle.close(); resolve(false);
      });
      handle.el.querySelector('[data-confirm]').addEventListener('click', () => {
        settled = true; handle.close(); resolve(true);
      });
      handle.el.closest('.modal-backdrop').addEventListener('click', (event) => {
        if (event.target.classList.contains('modal-backdrop')) {
          setTimeout(() => { if (!settled) resolve(false); }, 0);
        }
      });
    });
  }

  /* ---------------- data loading ---------------- */
  async function loadData() {
    const [periods, journal, wellness, medications, medLogs] = await Promise.all([
      LunaDB.getAll('periods'),
      LunaDB.getAll('journal'),
      LunaDB.getAll('wellness'),
      LunaDB.getAll('medications'),
      LunaDB.getAll('medLogs')
    ]);
    state.periods = periods || [];
    state.journal = (journal || []).sort((a, b) => (a.date < b.date ? -1 : 1));
    state.wellness = wellness || [];
    state.medications = medications || [];
    state.medLogs = medLogs || [];
    state.prefs = LunaPrefs.all();
    state.today = LunaDate.todayISO();
    buildModel();
    state.wellnessToday = getWellnessDay(state.today);
    return true;
  }

  function buildModel() {
    state.model = LunaCycle.build(state.periods, state.prefs, state.today);
    return state.model;
  }

  function getModel() { return state.model; }

  function getJournalEntry(date) {
    return state.journal.find((entry) => entry.date === date) || null;
  }

  function getWellnessDay(date) {
    const stored = state.wellness.find((w) => w.date === date);
    const base = stored || {
      date,
      water: 0,
      waterGoal: state.prefs.waterGoal || 8,
      sleepHours: null,
      sleepQuality: '',
      exercise: [],
      habits: {},
      selfCare: [],
      mood: '',
      updatedAt: null
    };
    return {
      ...base,
      exercise: Array.isArray(base.exercise) ? base.exercise.slice() : [],
      habits: base.habits ? { ...base.habits } : {},
      selfCare: Array.isArray(base.selfCare) ? base.selfCare.slice() : []
    };
  }

  function getMedDosesFor(date) {
    const doses = [];
    state.medications.filter((m) => m.active !== false).forEach((med) => {
      (med.times || []).forEach((time) => {
        const id = `${med.id}|${date}|${time}`;
        const log = state.medLogs.find((l) => l.id === id);
        doses.push({ med, time, id, taken: Boolean(log && log.taken) });
      });
    });
    return doses.sort((a, b) => a.time.localeCompare(b.time));
  }

  function getMedsDueNow() {
    const doses = getMedDosesFor(state.today);
    const now = LunaDate.nowMinutes();
    const pending = doses.filter((d) => !d.taken && LunaDate.minutesFromTime(d.time) <= now).length;
    return { doses, pending, total: doses.length, taken: doses.filter((d) => d.taken).length };
  }

  /* ---------------- appearance ---------------- */
  function resolveTheme(pref) {
    if (pref === 'dark') return 'dark';
    if (pref === 'light') return 'light';
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    return mq.matches ? 'dark' : 'light';
  }

  function applyAppearance() {
    const prefs = state.prefs;
    document.documentElement.setAttribute('data-theme', resolveTheme(prefs.theme));
    document.documentElement.setAttribute('data-font', prefs.font || 'normal');
    document.documentElement.setAttribute('data-font-style', prefs.fontStyle || 'classic');
    document.documentElement.setAttribute('data-motion', prefs.reduceMotion ? 'reduce' : 'normal');
    document.documentElement.setAttribute('data-contrast', prefs.highContrast ? 'high' : 'normal');
    document.documentElement.setAttribute('data-large-targets', prefs.largeTargets ? 'true' : 'false');
    document.documentElement.style.colorScheme = resolveTheme(prefs.theme);

    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      const themeName = resolveTheme(prefs.theme);
      themeMeta.setAttribute('content', themeName === 'dark' ? '#1A1418' : '#FFF8F5');
    }

  }

  /* ---------------- routing ---------------- */
  function parseHash() {
    const raw = (window.location.hash || '').replace(/^#\/?/, '');
    if (!raw) return { route: 'home', params: {} };
    if (raw === 'log-period') return { route: 'home', params: { openPeriodModal: true } };
    if (ROUTES.indexOf(raw) !== -1) return { route: raw, params: {} };
    if (raw.indexOf('journal') === 0) return { route: 'journal', params: {} };
    return { route: 'home', params: {} };
  }

  function setRoute(route, params) {
    if (ROUTES.indexOf(route) === -1) route = 'home';
    state.route = route;
    state.routeParams = params || {};
    if (window.location.hash.replace(/^#\/?/, '') !== route) {
      history.replaceState(null, '', `#${route}`);
    }
    render();
    const main = document.getElementById('main-content');
    if (main) {
      main.scrollTop = 0;
      window.scrollTo({ top: 0, behavior: state.prefs.reduceMotion ? 'auto' : 'smooth' });
    }
  }

  function updateNav() {
    document.querySelectorAll('.nav-item').forEach((btn) => {
      const active = btn.dataset.route === state.route;
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
  }

  function showView(route) {
    ROUTES.forEach((name) => {
      const section = document.getElementById(`view-${name}`);
      if (!section) return;
      section.hidden = name !== route;
    });
  }

  /* ---------------- main render ---------------- */
  function render() {
    state.today = LunaDate.todayISO();
    state.prefs = LunaPrefs.all();
    buildModel();
    state.wellnessToday = getWellnessDay(state.today);

    const headerDate = document.getElementById('header-date');
    if (headerDate) headerDate.textContent = LunaDate.long(state.today).replace(/ \d{4}$/, '');

    showView(state.route);
    updateNav();

    try {
      switch (state.route) {
        case 'home': renderHome(); break;
        case 'calendar': LunaCalendar.render(state); break;
        case 'cycle': LunaCalendar.renderCycle(state); break;
        case 'journal': LunaJournal.render(state); break;
        case 'wellness': LunaWellness.render(state); break;
        case 'insights': LunaInsights.render(state); break;
        case 'settings': LunaSettings.render(state); break;
        default: renderHome();
      }
    } catch (error) {
      console.error('Render error:', error);
      toast('Something went wrong drawing this screen. Your data is safe.', 'error', { duration: 5000 });
    }

    updateLockButton();
  }

  function updateLockButton() {
    const btn = document.getElementById('btn-lock-now');
    if (btn) btn.hidden = !(state.prefs.pin && state.prefs.pin.enabled);
  }

  /* ---------------- HOME ---------------- */
  function renderHome() {
    const model = state.model;
    const hero = document.getElementById('home-hero');
    const obsRoot = document.getElementById('home-observations');
    const fertileRoot = document.getElementById('home-fertile');
    const symptomsRoot = document.getElementById('home-symptoms');
    const remindersRoot = document.getElementById('home-reminders');
    const disclaimer = document.getElementById('home-disclaimer');

    if (!model) return;

    const phase = model.phase;
    const hasCycle = Boolean(model.hasHistory || model.anchor);
    // Without a recorded period there is no phase yet: keep the hero neutral
    // instead of borrowing a phase colour that would imply information we do not have.
    const phaseClass = hasCycle ? `phase-${phase.key}` : 'phase-none';
    const phaseLabel = hasCycle ? `${phase.name} phase` : 'No cycle yet';
    const hasCycleDay = Boolean(model.cycleDay && model.cycleDay > 0);
    const ringPct = hasCycleDay ? clamp(Math.round((model.cycleDay / model.cycleLen) * 100), 2, 100) : 0;

    let countdownHtml = '';
    if (model.ongoingPeriod) {
      const day = LunaDate.diffDays(state.today, model.ongoingPeriod.startDate) + 1;
      countdownHtml = `<p class="hero-line">Bleeding day <strong>${day}</strong>${model.ongoingPeriod.endDate ? ` · ends ${esc(LunaDate.medium(model.ongoingPeriod.endDate))}` : ' · no end date yet'}</p>`;
    } else if (model.nextPeriod) {
      const d = model.daysUntilNextPeriod;
      const label = d > 0
        ? `Next period in <strong>${d} ${plural(d, 'day')}</strong>`
        : d === 0
          ? 'Next period <strong>expected today</strong>'
          : `Period is <strong>${Math.abs(d)} ${plural(Math.abs(d), 'day')} late</strong>`;
      countdownHtml = `<p class="hero-line">${label}</p>
        <p class="hero-countdown">Estimated ${esc(LunaDate.medium(model.nextPeriod.start))} · <span class="nowrap">${model.cycleLen}-day cycle</span></p>`;
    } else {
      countdownHtml = '<p class="hero-line">Add your last period to see predictions.</p>';
    }

    const tags = [];
    if (model.ongoingPeriod) tags.push(`<span class="tag tag-rose">${icon('droplet')} Period logged</span>`);
    if (model.dayInfo && model.dayInfo.isFertile) {
      tags.push(`<span class="tag tag-fertile">${icon('flower')} ${model.dayInfo.isOvulation ? 'Estimated ovulation' : 'Fertile window (estimated)'}</span>`);
    }
    if (model.lateDays > 0 && !model.ongoingPeriod) {
      tags.push(`<span class="tag tag-warn">${icon('alert')} ${model.lateDays} ${plural(model.lateDays, 'day')} late</span>`);
    }
    if (model.hasHistory) {
      tags.push(`<span class="tag tag-lav">${icon('sparkle')} ${esc(model.confidence.label)} confidence</span>`);
    }
    if (state.prefs.reminders && state.prefs.reminders.journal) {
      const hasEntry = Boolean(getJournalEntry(state.today));
      tags.push(`<span class="tag">${icon(hasEntry ? 'check' : 'journal')} ${hasEntry ? 'Journal logged' : 'Journal not logged'}</span>`);
    }

    if (hero) {
      hero.innerHTML = `
        <article class="hero" aria-label="Cycle summary">
          <div class="hero-top">
            <div>
              <p class="hero-greet">${greeting()}</p>
              <p class="hero-date">${esc(LunaDate.long(state.today).replace(/ \d{4}$/, ''))}</p>
            </div>
            ${hasCycleDay ? `<span class="pill pill-soft">${model.cycleLen}-day cycle</span>` : ''}
          </div>
          <div class="hero-body">
            <div class="cycle-ring ${phaseClass}" style="--ring-pct:${ringPct}; --ring-color:var(--phase-color)" role="img"
                 aria-label="${hasCycleDay ? `Cycle day ${model.cycleDay} of about ${model.cycleLen}` : 'Cycle day not available yet'}">
              <div class="cycle-ring-inner">
                <span class="ring-day">${hasCycleDay ? model.cycleDay : '—'}</span>
                <span class="ring-label">cycle day</span>
              </div>
            </div>
            <div class="hero-meta">
              <span class="phase-pill ${phaseClass}">
                <span class="phase-dot"></span>${esc(phaseLabel)}
              </span>
              ${countdownHtml}
            </div>
          </div>
          ${tags.length ? `<div class="hero-tags">${tags.join('')}</div>` : ''}
        </article>
      `;
    }

    /* Observations */
    const dismissed = state.prefs.dismissed || {};
    const observations = LunaCycle.observations({
      model,
      prefs: state.prefs,
      journalEntries: state.journal.slice(-60),
      wellnessToday: state.wellnessToday,
      medsDue: getMedsDueNow(),
      dismissed,
      today: state.today
    });

    if (obsRoot) {
      if (!observations.length) {
        obsRoot.innerHTML = '';
      } else {
        obsRoot.innerHTML = observations.map((obs) => `
          <article class="obs-card tone-${obs.tone || 'lav'}" aria-labelledby="obs-${esc(obs.id)}">
            <div class="obs-icon">${icon(obs.icon || 'info')}</div>
            <div>
              <h3 class="obs-title" id="obs-${esc(obs.id)}">${esc(obs.title)}</h3>
              <p class="obs-text">${esc(obs.text)}</p>
              <details class="obs-why">
                <summary>Why am I seeing this?</summary>
                <p>${esc(obs.why)}</p>
              </details>
              <div class="obs-actions">
                ${(obs.actions || []).map((action, index) => `
                  <button class="btn ${action.primary ? 'btn-primary' : 'btn-ghost'} btn-sm"
                    data-obs-action="${esc(action.action || '')}"
                    data-obs-route="${esc(action.route || '')}"
                    data-obs-primary="${action.primary ? '1' : '0'}"
                    data-obs-key="${esc(obs.id)}">${esc(action.label)}</button>
                `).join('')}
                <button class="btn btn-ghost btn-sm" data-dismiss-obs="${esc(obs.id)}"
                  aria-label="Dismiss this observation for today">Dismiss</button>
              </div>
            </div>
          </article>
        `).join('');
      }
    }

    /* Fertile window */
    if (fertileRoot) {
      const windows = model.fertileWindows || [];
      const nextWindow = windows.find((w) => w.end >= state.today) || windows[0] || null;
      if (nextWindow) {
        const isNow = state.today >= nextWindow.start && state.today <= nextWindow.end;
        const daysTo = LunaDate.diffDays(nextWindow.start, state.today);
        fertileRoot.innerHTML = `
          <section class="card" aria-labelledby="fertile-title">
            <div class="card-head">
              <h2 class="card-title" id="fertile-title">${icon('flower', 'icon-inline')} Fertile window</h2>
              <span class="pill ${isNow ? 'pill-ok' : 'pill-lav'}">${isNow ? 'Estimated now' : daysTo > 0 ? `In ${daysTo} ${plural(daysTo, 'day')}` : 'Estimated'}</span>
            </div>
            <p class="text-sm text-muted" style="margin-bottom:10px">
              Estimated fertile days: <strong>${esc(LunaDate.range(nextWindow.start, nextWindow.end))}</strong><br>
              Estimated ovulation: <strong>${esc(LunaDate.medium(nextWindow.ovulation))}</strong>
            </p>
            <p class="field-hint">These dates are calculated from your average cycle and luteal phase (${model.luteal} days). They are estimates, not measurements — do not use them as contraception.</p>
          </section>
        `;
      } else {
        fertileRoot.innerHTML = '';
      }
    }

    /* Recent symptoms */
    if (symptomsRoot) {
      const recent = state.journal.filter((entry) => {
        const d = LunaDate.diffDays(state.today, entry.date);
        return d >= 0 && d <= 21;
      });
      const counts = {};
      recent.forEach((entry) => {
        (entry.symptoms || []).forEach((s) => { counts[s] = (counts[s] || 0) + 1; });
        if (entry.headache) counts.Headache = (counts.Headache || 0) + 1;
        if (entry.bloating) counts.Bloating = (counts.Bloating || 0) + 1;
        if (entry.breastTenderness) counts['Breast tenderness'] = (counts['Breast tenderness'] || 0) + 1;
        if (entry.acne) counts.Acne = (counts.Acne || 0) + 1;
      });
      const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);
      const latest = recent[recent.length - 1] || null;

      if (!recent.length) {
        symptomsRoot.innerHTML = `
          <section class="card" aria-labelledby="symptoms-title">
            <div class="card-head"><h2 class="card-title" id="symptoms-title">${icon('heart', 'icon-inline')} Recent symptoms</h2></div>
            <div class="empty-mini">
              No symptoms logged in the last three weeks.
              <div class="btn-row" style="justify-content:center">
                <button class="btn btn-soft btn-sm" data-route-link="journal">Log how you feel</button>
              </div>
            </div>
          </section>`;
      } else {
        symptomsRoot.innerHTML = `
          <section class="card" aria-labelledby="symptoms-title">
            <div class="card-head">
              <h2 class="card-title" id="symptoms-title">${icon('heart', 'icon-inline')} Recent symptoms</h2>
              <span class="pill">Last 21 days</span>
            </div>
            <div class="chip-wrap" style="margin-bottom:10px">
              ${top.map(([name, count]) => `<span class="chip" style="pointer-events:none">${esc(name)} <b style="color:var(--primary)">${count}</b></span>`).join('')}
            </div>
            ${latest ? `<p class="field-hint">Most recent entry: ${esc(LunaDate.short(latest.date))}${latest.mood ? ` · mood ${esc(latest.mood)}` : ''}${latest.pain ? ` · pain ${latest.pain}/10` : ''}</p>` : ''}
          </section>`;
      }
    }

    /* Reminders summary */
    if (remindersRoot) {
      const status = LunaReminders.getStatus(state);
      remindersRoot.innerHTML = `
        <section class="card" aria-labelledby="reminders-title">
          <div class="card-head">
            <h2 class="card-title" id="reminders-title">${icon('bell', 'icon-inline')} Reminders</h2>
            <button class="btn btn-ghost btn-sm" data-route-link="settings">Manage</button>
          </div>
          <div class="day-status-list">
            ${status.map((row) => `
              <div class="day-status">
                ${icon(row.on ? 'check' : 'info')}
                <span><strong>${esc(row.label)}</strong> — ${esc(row.detail)}</span>
              </div>`).join('')}
          </div>
          <p class="field-hint">${esc(LunaReminders.limitationNote())}</p>
        </section>`;
    }

    if (disclaimer) {
      disclaimer.innerHTML = `${icon('info')}<p>Luna offers educational estimates based on your own records. It does not diagnose conditions, confirm pregnancy or prevent pregnancy. Late or missing periods are never treated as medical events — they are simply missing or shifted data.</p>`;
    }

    bindHomeEvents();
  }

  function bindHomeEvents() {
    const home = document.getElementById('view-home');
    if (!home) return;

    const logBtn = document.getElementById('btn-log-period');
    if (logBtn) logBtn.onclick = () => LunaCalendar.openPeriodModal('new');
    const quickJournal = document.getElementById('btn-quick-journal');
    if (quickJournal) quickJournal.onclick = () => setRoute('journal', { focusToday: true });
    const quickWater = document.getElementById('btn-quick-water');
    if (quickWater) quickWater.onclick = () => LunaWellness.addWater(1);
    const quickWellness = document.getElementById('btn-quick-wellness');
    if (quickWellness) quickWellness.onclick = () => setRoute('wellness');

    home.querySelectorAll('[data-route-link]').forEach((btn) => {
      btn.onclick = () => setRoute(btn.dataset.routeLink);
    });

    home.querySelectorAll('[data-obs-action]').forEach((btn) => {
      btn.onclick = () => handleObservationAction(btn.dataset.obsAction, btn.dataset.obsKey);
    });

    home.querySelectorAll('[data-dismiss-obs]').forEach((btn) => {
      btn.onclick = () => {
        const key = `${btn.dataset.dismissObs}|${state.today}`;
        const dismissed = { ...(state.prefs.dismissed || {}), [key]: true };
        LunaPrefs.set('dismissed', dismissed);
        state.prefs = LunaPrefs.all();
        toast('Observation hidden for today.', 'ok', { duration: 2200 });
        renderHome();
      };
    });
  }

  function handleObservationAction(action, obsKey) {
    const model = state.model;
    switch (action) {
      case 'log-period':
        LunaCalendar.openPeriodModal('new');
        break;
      case 'log-period-start':
        LunaCalendar.quickLogToday();
        break;
      case 'end-period': {
        const target = model.ongoingPeriod || model.stats.lastPeriod;
        LunaCalendar.openPeriodModal('edit', target);
        break;
      }
      case 'edit-period':
        LunaCalendar.openPeriodModal('edit', model.ongoingPeriod || model.stats.lastPeriod);
        break;
      case 'add-water':
        LunaWellness.addWater(1);
        break;
      default:
        if (obsKey) toast('Use the buttons below to continue.', 'info');
    }
  }

  /* ---------------- refresh ---------------- */
  async function refresh(options) {
    const opts = options || {};
    await loadData();
    applyAppearance();
    if (!opts.skipRender) render();
    if (opts.message) toast(opts.message, opts.type || 'ok');
  }

  /* ---------------- lock screen ---------------- */
  function lockNow(reason) {
    const pin = state.prefs.pin || {};
    if (!pin.enabled || !pin.hash) return;
    if (state.locked) return;
    state.locked = true;
    const shell = document.getElementById('app-shell');
    const lock = document.getElementById('lock-screen');
    if (shell) shell.hidden = true;
    if (lock) {
      lock.hidden = false;
      const input = document.getElementById('unlock-pin');
      const error = document.getElementById('unlock-error');
      if (input) { input.value = ''; setTimeout(() => input.focus(), 120); }
      if (error) { error.hidden = true; error.textContent = ''; }
    }
    if (reason === 'manual') toast('Luna is locked.', 'ok', { duration: 1800 });
  }

  function unlock() {
    state.locked = false;
    state.lastActive = Date.now();
    const shell = document.getElementById('app-shell');
    const lock = document.getElementById('lock-screen');
    if (lock) lock.hidden = true;
    if (shell) shell.hidden = false;
    render();
  }

  async function handleUnlockSubmit(event) {
    event.preventDefault();
    const input = document.getElementById('unlock-pin');
    const error = document.getElementById('unlock-error');
    const value = (input.value || '').trim();
    if (!/^\d{4,8}$/.test(value)) {
      error.textContent = 'Enter your 4–8 digit PIN.';
      error.hidden = false;
      input.focus();
      return;
    }
    const ok = await LunaPIN.verify(value, state.prefs.pin);
    if (ok) {
      unlock();
    } else {
      error.textContent = 'That PIN does not match. Try again.';
      error.hidden = false;
      input.value = '';
      input.focus();
    }
  }

  function checkAutoLock() {
    const pin = state.prefs.pin || {};
    if (!pin.enabled || !pin.hash) return;
    if (state.locked) return;
    if (document.visibilityState !== 'visible') return;
    const timeoutSetting = state.prefs.autoLock;
    if (timeoutSetting === 'never') return;
    const minutes = Number(timeoutSetting);
    if (!Number.isFinite(minutes)) return;
    const elapsed = (Date.now() - state.lastActive) / 60000;
    if (elapsed >= minutes) lockNow();
  }

  /* ---------------- day change ---------------- */
  function checkDayChange() {
    const nowToday = LunaDate.todayISO();
    if (nowToday !== state.today) {
      state.today = nowToday;
      refresh({ message: 'A new day — Luna has refreshed your dates.' });
      LunaReminders.checkDue(true);
    }
    checkAutoLock();
  }

  function onVisibilityChange() {
    if (document.visibilityState === 'visible') {
      checkAutoLock();
      const nowToday = LunaDate.todayISO();
      if (nowToday !== state.today) {
        refresh({ skipRender: false });
      } else {
        // Re-check reminder timing without a full reload.
        LunaReminders.checkDue(false);
      }
    } else {
      state.lastActive = Date.now();
    }
  }

  /* ---------------- service worker ---------------- */
  let reloadingForUpdate = false;

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol === 'file:') return;

    const hadController = Boolean(navigator.serviceWorker.controller);

    // When a new worker takes over an app that was already installed, load the
    // fresh version once. The first-ever install is skipped so nothing reloads
    // while someone is setting the app up.
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloadingForUpdate) return;
      reloadingForUpdate = true;
      window.location.reload();
    });

    window.addEventListener('load', () => {
      navigator.serviceWorker.register('service-worker.js', { scope: './', updateViaCache: 'none' })
        .then((registration) => {
          // Check for a new deployment when the app regains focus, at most hourly.
          let lastCheck = Date.now();
          const checkForUpdate = () => {
            if (Date.now() - lastCheck < 60 * 60 * 1000) return;
            lastCheck = Date.now();
            registration.update().catch(() => {});
          };
          document.addEventListener('visibilitychange', () => {
            if (!document.hidden) checkForUpdate();
          });
          window.setInterval(checkForUpdate, 60 * 60 * 1000);
        })
        .catch((error) => {
          console.warn('Service worker registration failed:', error);
        });
    });
  }

  /* ---------------- boot ---------------- */

  /**
   * Last-resort screen used when local storage cannot be opened at all
   * (private browsing, site data blocked, an embedded frame, or a browser
   * without IndexedDB). Without it the splash would spin forever.
   */
  function showFatal(error) {
    console.error('Luna could not start:', error);
    const splash = document.getElementById('boot-splash');
    if (splash) {
      splash.classList.add('is-hidden');
      splash.hidden = true;
    }
    document.getElementById('app-shell').hidden = false;
    const headerDate = document.getElementById('header-date');
    if (headerDate) headerDate.textContent = 'Storage unavailable';
    const settingsBtn = document.getElementById('btn-quick-settings');
    if (settingsBtn) settingsBtn.hidden = true;
    const nav = document.querySelector('.bottom-nav');
    if (nav) nav.hidden = true;
    document.querySelectorAll('.view').forEach((view) => { view.hidden = true; });

    const main = document.getElementById('main-content');
    if (!main) return;
    main.innerHTML = `
      <section class="view is-active" aria-labelledby="fatal-title">
        <div class="card stack-gap">
          <div class="empty-state">
            <img src="./assets/empty-storage.svg" alt="" width="132" height="132" loading="lazy">
            <h1 class="empty-title" id="fatal-title">Luna can’t open its local storage</h1>
            <p class="empty-text">Your records are stored in this browser, and the browser is
              blocking that storage right now. Nothing has been deleted.</p>
            <p class="empty-text">This usually means private/incognito browsing, blocked site
              data, a restricted in-app preview, or a full device storage.</p>
            <button type="button" class="btn btn-primary" id="fatal-retry">Try again</button>
          </div>
          <p class="field-hint">If it keeps happening, open Luna in a normal browser tab
            (Chrome, Edge or Safari) instead of an embedded preview.</p>
        </div>
      </section>`;

    const retry = document.getElementById('fatal-retry');
    if (retry) retry.addEventListener('click', () => window.location.reload());
  }

  function bootWithTimeout(promise, ms) {
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        reject(new Error('Local storage did not respond in time.'));
      }, ms);
      promise.then((value) => { window.clearTimeout(timer); resolve(value); },
        (error) => { window.clearTimeout(timer); reject(error); });
    });
  }

  let initialized = false;

  async function init() {
    if (initialized) return;
    initialized = true;
    applyAppearance();

    // Register the service worker early so offline caching starts immediately.
    registerServiceWorker();

    try {
      await bootWithTimeout(loadData(), 8000);
    } catch (error) {
      showFatal(error);
      return;
    }

    // Global navigation
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => setRoute(btn.dataset.route));
    });
    const quickSettings = document.getElementById('btn-quick-settings');
    if (quickSettings) quickSettings.addEventListener('click', () => setRoute('settings'));
    const lockBtn = document.getElementById('btn-lock-now');
    if (lockBtn) lockBtn.addEventListener('click', () => lockNow('manual'));

    const unlockForm = document.getElementById('unlock-form');
    if (unlockForm) unlockForm.addEventListener('submit', handleUnlockSubmit);

    window.addEventListener('hashchange', () => {
      const parsed = parseHash();
      if (parsed.route !== state.route) {
        state.route = parsed.route;
        render();
      }
    });
    window.addEventListener('resize', debounce(() => {
      if (state.route === 'insights') LunaInsights.render(state);
    }, 250));

    const darkMq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSchemeChange = () => { if (state.prefs.theme === 'system') { applyAppearance(); render(); } };
    if (darkMq.addEventListener) darkMq.addEventListener('change', onSchemeChange);
    else if (darkMq.addListener) darkMq.addListener(onSchemeChange);

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', checkAutoLock);

    // Date-sensitive refresh: check every 30 seconds.
    dayTimer = window.setInterval(checkDayChange, 30000);

    // Hide splash
    const splash = document.getElementById('boot-splash');
    if (splash) {
      splash.classList.add('is-hidden');
      setTimeout(() => { splash.hidden = true; }, 400);
    }
    document.getElementById('app-shell').hidden = false;

    const parsed = parseHash();
    state.route = parsed.route;
    render();

    // Locked on cold start when a PIN is configured.
    if (state.prefs.pin && state.prefs.pin.enabled && state.prefs.pin.hash) {
      lockNow();
    } else {
      state.locked = false;
      document.getElementById('lock-screen').hidden = true;
    }

    if (parsed.params.openPeriodModal) {
      setTimeout(() => LunaCalendar.openPeriodModal('new'), 400);
    }

    LunaReminders.init(state);
    state.ready = true;

    if (!state.prefs.setupComplete) {
      setTimeout(() => LunaSettings.openWizard({ firstRun: true }), 500);
    } else {
      // Give the user an at-a-glance confirmation the app is ready.
      setTimeout(() => {
        if (state.prefs.reminders && state.prefs.reminders.period && state.prefs.pin.enabled) {
          LunaReminders.checkDue(false);
        }
      }, 1200);
    }
  }

  function debounce(fn, wait) {
    let timer = null;
    return function debounced() {
      const args = arguments;
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(null, args), wait);
    };
  }

  /* Expose */
  return {
    state,
    init,
    render,
    renderHome,
    refresh,
    loadData,
    setRoute,
    toast,
    openModal,
    closeModal,
    confirmDialog,
    lockNow,
    unlock,
    applyAppearance,
    getModel,
    getJournalEntry,
    getWellnessDay,
    getMedDosesFor,
    getMedsDueNow,
    resolveTheme,
    icon,
    esc,
    uid,
    plural,
    clamp,
    greeting,
    checkDayChange
  };
})();

window.LunaApp = LunaApp;
document.addEventListener('DOMContentLoaded', () => { LunaApp.init(); });
