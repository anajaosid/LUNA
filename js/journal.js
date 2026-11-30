/* =========================================================
   Luna — journal.js
   Daily mood, symptoms, pain, flow, discharge and notes.
   Entries are keyed by local date and fully editable.
   ========================================================= */
'use strict';

const LunaJournal = (function () {
  const MOODS = [
    { key: 'awful', label: 'Awful', face: 'awful' },
    { key: 'low', label: 'Low', face: 'low' },
    { key: 'okay', label: 'Okay', face: 'okay' },
    { key: 'good', label: 'Good', face: 'good' },
    { key: 'great', label: 'Great', face: 'great' }
  ];

  const SUGGESTED_SYMPTOMS = [
    'Cramps', 'Back pain', 'Nausea', 'Fatigue', 'Dizziness', 'Mood swings',
    'Insomnia', 'Cravings', 'Constipation', 'Diarrhoea', 'Tender breasts', 'Hot flushes'
  ];

  const PAIN_LOCATIONS = ['Lower belly', 'Lower back', 'Pelvis', 'Ovary (one side)', 'Thighs', 'Head', 'Breasts', 'Full body'];

  let selectedDate = null;

  function todayIso() { return LunaDate.todayISO(); }
  function esc(v) { return LunaApp.esc(v); }
  function icon(name, cls) { return LunaApp.icon(name, cls); }

  /* Hand-drawn style mood faces (inline SVG, offline). */
  function moodFace(kind) {
    const mouths = {
      awful: 'M7.4 17.2c1.6-2.2 3.5-3.3 5.6-3.3s4 1.1 5.6 3.3',
      low: 'M8 16.6c1.4-1.4 3-2.1 5-2.1s3.6.7 5 2.1',
      okay: 'M8.2 16c1.5-.5 3.3-.8 4.8-.8s3.3.3 4.8.8',
      good: 'M8 14.8c1.4 1.5 3 2.2 5 2.2s3.6-.7 5-2.2',
      great: 'M7.6 13.6c1.7 2.4 3.5 3.6 5.4 3.6s3.7-1.2 5.4-3.6'
    };
    const brows = {
      awful: '<path d="M7.6 8.4 10 9.6M16.4 8.4 14 9.6" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>',
      low: '<path d="M7.8 8.8 10 9.6M16.2 8.8 14 9.6" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" opacity=".7"/>',
      okay: '',
      good: '<path d="M7.8 9 10 8.6M16.2 9 14 8.6" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" opacity=".6"/>',
      great: '<path d="M8 8.6c.8-.6 1.6-.6 2.4 0M13.6 8.6c.8-.6 1.6-.6 2.4 0" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>'
    };
    const eyes = kind === 'great'
      ? '<path d="M8.7 11.4c.5-.6 1.2-.6 1.7 0M13.6 11.4c.5-.6 1.2-.6 1.7 0" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" fill="none"/>'
      : '<circle cx="9.6" cy="11.4" r="1.15" fill="currentColor"/><circle cx="14.4" cy="11.4" r="1.15" fill="currentColor"/>';
    return `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="9.2" fill="currentColor" opacity=".12"/>
      <circle cx="12" cy="12" r="9.2" fill="none" stroke="currentColor" stroke-width="1.4"/>
      ${eyes}
      <path d="${mouths[kind] || mouths.okay}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
      ${brows[kind] || ''}
    </svg>`;
  }

  function ensureDate(state) {
    const params = state.routeParams || {};
    if (params.date && LunaDate.isValidISO(params.date)) {
      selectedDate = params.date;
      state.routeParams = {};
    } else if (params.focusToday) {
      selectedDate = todayIso();
      state.routeParams = {};
    }
    if (!selectedDate || !LunaDate.isValidISO(selectedDate)) selectedDate = todayIso();
    if (selectedDate > todayIso()) selectedDate = todayIso();
    return selectedDate;
  }

  function getEntry(date) {
    return LunaApp.getJournalEntry(date);
  }

  function emptyEntry(date) {
    return {
      id: date,
      date,
      mood: '',
      symptoms: [],
      pain: 0,
      painLocation: [],
      flow: '',
      discharge: '',
      acne: false,
      headache: false,
      bloating: false,
      breastTenderness: false,
      energy: '',
      notes: '',
      createdAt: null,
      updatedAt: null
    };
  }

  function render(state) {
    const date = ensureDate(state);
    const entry = getEntry(date) || emptyEntry(date);
    const isToday = date === todayIso();

    const dateInput = document.getElementById('journal-date');
    if (dateInput) {
      dateInput.value = date;
      dateInput.max = todayIso();
      dateInput.onchange = () => {
        const value = dateInput.value;
        if (!LunaDate.isValidISO(value)) { dateInput.value = date; return; }
        if (value > todayIso()) {
          LunaApp.toast('Journal entries can only be dated today or earlier.', 'warn');
          dateInput.value = date;
          return;
        }
        selectedDate = value;
        LunaJournal.render(LunaApp.state);
      };
    }

    const pill = document.getElementById('journal-date-pill');
    if (pill) pill.textContent = isToday ? 'Today' : LunaDate.short(date);

    const hint = document.getElementById('journal-date-hint');
    if (hint) {
      hint.textContent = isToday
        ? 'You are editing today’s entry. Changes save only when you press Save.'
        : `Editing ${LunaDate.long(date)}. You can change any past entry.`;
    }

    renderMood(entry.mood);
    renderSymptoms(entry.symptoms);
    renderPainLocations(entry.painLocation);

    const painRange = document.getElementById('pain-range');
    const painValue = document.getElementById('pain-value');
    if (painRange) {
      painRange.value = entry.pain || 0;
      if (painValue) painValue.textContent = painRange.value;
      painRange.oninput = () => { if (painValue) painValue.textContent = painRange.value; };
    }

    setValue('journal-flow', entry.flow || '');
    setValue('journal-discharge', entry.discharge || '');
    setValue('journal-energy', entry.energy || '');
    setChecked('journal-acne', entry.acne);
    setChecked('journal-headache', entry.headache);
    setChecked('journal-bloating', entry.bloating);
    setChecked('journal-breast', entry.breastTenderness);

    const notes = document.getElementById('journal-notes');
    const count = document.getElementById('notes-count');
    if (notes) {
      notes.value = entry.notes || '';
      if (count) count.textContent = notes.value.length;
      notes.oninput = () => { if (count) count.textContent = notes.value.length; };
    }

    const otherInput = document.getElementById('symptom-other');
    const addOther = document.getElementById('symptom-add-other');
    if (otherInput) otherInput.value = '';
    if (addOther) {
      addOther.onclick = () => addCustomSymptom(otherInput);
    }
    if (otherInput) {
      otherInput.onkeydown = (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          addCustomSymptom(otherInput);
        }
      };
    }

    const form = document.getElementById('journal-form');
    if (form) form.onsubmit = (event) => { event.preventDefault(); saveEntry(date); };

    const deleteBtn = document.getElementById('journal-delete');
    if (deleteBtn) {
      deleteBtn.hidden = !getEntry(date);
      deleteBtn.onclick = () => deleteEntry(date);
    }

    renderHistory(state, date);
  }

  function setValue(id, value) {
    const el = document.getElementById(id);
    if (el) el.value = value;
  }

  function setChecked(id, value) {
    const el = document.getElementById(id);
    if (el) el.checked = Boolean(value);
  }

  function renderMood(current) {
    const root = document.getElementById('mood-grid');
    if (!root) return;
    root.innerHTML = MOODS.map((mood) => `
      <button type="button" class="mood-btn" role="radio" aria-checked="${current === mood.key}"
        data-mood="${mood.key}" aria-label="Mood: ${mood.label}">
        <span class="mood-emoji">${moodFace(mood.face)}</span>
        <span class="mood-label">${mood.label}</span>
      </button>
    `).join('');
    root.onclick = (event) => {
      const btn = event.target.closest('[data-mood]');
      if (!btn) return;
      const already = btn.getAttribute('aria-checked') === 'true';
      root.querySelectorAll('[data-mood]').forEach((b) => b.setAttribute('aria-checked', 'false'));
      btn.setAttribute('aria-checked', already ? 'false' : 'true');
    };
    root.onkeydown = (event) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      const buttons = Array.from(root.querySelectorAll('[data-mood]'));
      const index = buttons.indexOf(document.activeElement);
      if (index === -1) return;
      event.preventDefault();
      const next = event.key === 'ArrowRight' ? (index + 1) % buttons.length : (index - 1 + buttons.length) % buttons.length;
      buttons[next].focus();
    };
  }

  function allSymptoms(entrySymptoms) {
    const list = SUGGESTED_SYMPTOMS.slice();
    (entrySymptoms || []).forEach((s) => { if (list.indexOf(s) === -1) list.push(s); });
    return list;
  }

  function renderSymptoms(selected) {
    const root = document.getElementById('symptom-chips');
    if (!root) return;
    const chosen = selected || [];
    const list = allSymptoms(chosen).filter((s) => PAIN_LOCATIONS.indexOf(s) === -1);
    root.innerHTML = list.map((symptom) => `
      <button type="button" class="chip" aria-pressed="${chosen.indexOf(symptom) !== -1}" data-symptom="${esc(symptom)}">
        <span class="chip-check">${icon('check')}</span>${esc(symptom)}
      </button>`).join('');
    root.onclick = (event) => {
      const btn = event.target.closest('[data-symptom]');
      if (!btn) return;
      btn.setAttribute('aria-pressed', btn.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
    };
  }

  function addCustomSymptom(input) {
    if (!input) return;
    const value = input.value.trim().slice(0, 60);
    if (!value) { input.focus(); return; }
    const root = document.getElementById('symptom-chips');
    if (!root) return;
    const existing = Array.from(root.querySelectorAll('[data-symptom]')).find((b) => b.dataset.symptom.toLowerCase() === value.toLowerCase());
    if (existing) {
      existing.setAttribute('aria-pressed', 'true');
      existing.scrollIntoView({ block: 'nearest' });
    } else {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip';
      btn.setAttribute('aria-pressed', 'true');
      btn.dataset.symptom = value;
      btn.innerHTML = `<span class="chip-check">${icon('check')}</span>${esc(value)}`;
      root.appendChild(btn);
    }
    input.value = '';
    input.focus();
  }

  function renderPainLocations(selected) {
    const root = document.getElementById('pain-locations');
    if (!root) return;
    const chosen = selected || [];
    root.innerHTML = PAIN_LOCATIONS.map((place) => `
      <button type="button" class="chip" aria-pressed="${chosen.indexOf(place) !== -1}" data-location="${esc(place)}">${esc(place)}</button>
    `).join('');
    root.onclick = (event) => {
      const btn = event.target.closest('[data-location]');
      if (!btn) return;
      btn.setAttribute('aria-pressed', btn.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
    };
  }

  function readForm(date) {
    const existing = getEntry(date) || emptyEntry(date);
    const moodBtn = document.querySelector('[data-mood][aria-checked="true"]');
    const symptoms = Array.from(document.querySelectorAll('#symptom-chips [data-symptom][aria-pressed="true"]')).map((b) => b.dataset.symptom);
    const locations = Array.from(document.querySelectorAll('#pain-locations [data-location][aria-pressed="true"]')).map((b) => b.dataset.location);
    const pain = Number(document.getElementById('pain-range').value) || 0;
    const notes = document.getElementById('journal-notes').value.trim();

    return {
      id: date,
      date,
      mood: moodBtn ? moodBtn.dataset.mood : '',
      symptoms,
      pain,
      painLocation: locations,
      flow: document.getElementById('journal-flow').value,
      discharge: document.getElementById('journal-discharge').value,
      acne: document.getElementById('journal-acne').checked,
      headache: document.getElementById('journal-headache').checked,
      bloating: document.getElementById('journal-bloating').checked,
      breastTenderness: document.getElementById('journal-breast').checked,
      energy: document.getElementById('journal-energy').value,
      notes: notes.slice(0, 2000),
      createdAt: existing.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
  }

  function isEmptyEntry(entry) {
    return !entry.mood && !entry.symptoms.length && !entry.pain && !entry.painLocation.length &&
      !entry.flow && !entry.discharge && !entry.acne && !entry.headache && !entry.bloating &&
      !entry.breastTenderness && !entry.energy && !entry.notes;
  }

  async function saveEntry(date) {
    if (date > todayIso()) {
      LunaApp.toast('You can’t create an entry for a future date.', 'warn');
      return;
    }
    const entry = readForm(date);
    if (isEmptyEntry(entry)) {
      LunaApp.toast('Add at least one detail before saving.', 'warn');
      return;
    }
    try {
      await LunaDB.put('journal', entry);
      await LunaApp.refresh({ skipRender: true });
      selectedDate = date;
      LunaApp.render();
      LunaApp.toast(getEntry(date) ? 'Journal entry saved.' : 'Journal entry saved.', 'ok');
    } catch (error) {
      console.error(error);
      LunaApp.toast('Luna could not save this entry. Please try again.', 'error');
    }
  }

  async function deleteEntry(date) {
    const entry = getEntry(date);
    if (!entry) return;
    const ok = await LunaApp.confirmDialog({
      title: 'Delete this journal entry?',
      message: `Everything recorded for <strong>${esc(LunaDate.long(date))}</strong> — mood, symptoms, pain and notes — will be removed from this device.`,
      confirmLabel: 'Delete entry',
      danger: true
    });
    if (!ok) return;
    await LunaDB.remove('journal', entry.id);
    await LunaApp.refresh({ skipRender: true });
    LunaApp.render();
    LunaApp.toast('Journal entry deleted.', 'ok');
  }

  function renderHistory(state, currentDate) {
    const root = document.getElementById('journal-history');
    if (!root) return;
    const entries = state.journal.slice().reverse().filter((e) => e.date !== currentDate).slice(0, 8);

    if (!state.journal.length) {
      root.innerHTML = `
        <div class="empty-state">
          <img src="assets/empty-journal.svg" alt="">
          <p class="empty-title">Your journal is empty</p>
          <p class="empty-text">Entries help you spot patterns — like headaches before your period, or low energy mid-cycle.</p>
        </div>`;
      return;
    }

    if (!entries.length) {
      root.innerHTML = `<div class="empty-mini">That’s your only entry so far. Previous days will appear here.</div>`;
      return;
    }

    root.innerHTML = entries.map((entry) => {
      const tags = [];
      if (entry.mood) tags.push(`<span class="mini-tag tag-rose">${esc(capitalise(entry.mood))} mood</span>`);
      if (entry.flow && entry.flow !== 'none') tags.push(`<span class="mini-tag">${esc(capitalise(entry.flow))} flow</span>`);
      if (entry.pain) tags.push(`<span class="mini-tag">Pain ${entry.pain}/10</span>`);
      (entry.symptoms || []).slice(0, 3).forEach((s) => tags.push(`<span class="mini-tag">${esc(s)}</span>`));
      if (entry.headache) tags.push('<span class="mini-tag">Headache</span>');
      if (entry.bloating) tags.push('<span class="mini-tag">Bloating</span>');
      if (entry.energy) tags.push(`<span class="mini-tag">Energy ${esc(entry.energy.replace('-', ' '))}</span>`);

      return `<article class="card entry-card">
        <div class="entry-head">
          <div>
            <div class="entry-date">${esc(LunaDate.medium(entry.date))}</div>
            <div class="entry-meta">${esc(LunaDate.weekdayLong(entry.date))} · ${esc(LunaDate.relative(entry.date))}</div>
          </div>
          <div class="history-actions">
            <button class="icon-btn" data-entry-edit="${esc(entry.date)}" aria-label="Edit entry for ${esc(LunaDate.medium(entry.date))}">${icon('edit')}</button>
            <button class="icon-btn" data-entry-delete="${esc(entry.date)}" aria-label="Delete entry for ${esc(LunaDate.medium(entry.date))}">${icon('trash')}</button>
          </div>
        </div>
        ${tags.length ? `<div class="entry-tags">${tags.join('')}</div>` : ''}
        ${entry.notes ? `<p class="entry-note">${esc(entry.notes)}</p>` : ''}
      </article>`;
    }).join('');

    root.querySelectorAll('[data-entry-edit]').forEach((btn) => {
      btn.onclick = () => {
        selectedDate = btn.dataset.entryEdit;
        LunaJournal.render(LunaApp.state);
        const dateInput = document.getElementById('journal-date');
        if (dateInput && dateInput.scrollIntoView) dateInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
      };
    });
    root.querySelectorAll('[data-entry-delete]').forEach((btn) => {
      btn.onclick = () => deleteEntry(btn.dataset.entryDelete);
    });
  }

  function capitalise(value) {
    if (!value) return '';
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  return {
    render,
    MOODS,
    SUGGESTED_SYMPTOMS,
    PAIN_LOCATIONS,
    moodFace,
    getSelectedDate() { return selectedDate; }
  };
})();
