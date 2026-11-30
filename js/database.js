/* =========================================================
   Luna — database.js
   IndexedDB storage, preferences, PIN hashing, backup/restore.
   No network access of any kind.
   ========================================================= */
'use strict';

const LunaDB = (function () {
  const DB_NAME = 'luna-db';
  const DB_VERSION = 1;
  const STORES = ['periods', 'journal', 'wellness', 'medications', 'medLogs'];

  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) {
        reject(new Error('IndexedDB is not available in this browser. Luna needs it to store your records locally.'));
        return;
      }
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = request.result;

        if (!db.objectStoreNames.contains('periods')) {
          const s = db.createObjectStore('periods', { keyPath: 'id' });
          s.createIndex('startDate', 'startDate', { unique: false });
        }
        if (!db.objectStoreNames.contains('journal')) {
          const s = db.createObjectStore('journal', { keyPath: 'id' });
          s.createIndex('date', 'date', { unique: true });
        }
        if (!db.objectStoreNames.contains('wellness')) {
          db.createObjectStore('wellness', { keyPath: 'date' });
        }
        if (!db.objectStoreNames.contains('medications')) {
          db.createObjectStore('medications', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('medLogs')) {
          const s = db.createObjectStore('medLogs', { keyPath: 'id' });
          s.createIndex('date', 'date', { unique: false });
        }
        if (event.oldVersion < 1) {
          // Fresh install: nothing to migrate.
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => db.close();
        resolve(db);
      };
      request.onerror = () => reject(request.error || new Error('Could not open local storage.'));
      request.onblocked = () => reject(new Error('Luna’s database is open in another tab. Close other Luna tabs and try again.'));
    });
    return dbPromise;
  }

  function tx(store, mode) {
    return open().then((db) => db.transaction(store, mode).objectStore(store));
  }

  function reqToPromise(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  return {
    STORES,
    ready() { return open(); },

    get(store, key) {
      return tx(store, 'readonly').then((s) => reqToPromise(s.get(key)));
    },

    getAll(store) {
      return tx(store, 'readonly').then((s) => reqToPromise(s.getAll()));
    },

    put(store, value) {
      return tx(store, 'readwrite').then((s) => reqToPromise(s.put(value)));
    },

    bulkPut(store, values) {
      if (!values || !values.length) return Promise.resolve();
      return open().then((db) => new Promise((resolve, reject) => {
        const transaction = db.transaction(store, 'readwrite');
        const objectStore = transaction.objectStore(store);
        values.forEach((v) => objectStore.put(v));
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error || new Error('Write aborted.'));
      }));
    },

    remove(store, key) {
      return tx(store, 'readwrite').then((s) => reqToPromise(s.delete(key)));
    },

    clear(store) {
      return tx(store, 'readwrite').then((s) => reqToPromise(s.clear()));
    },

    clearAll() {
      return Promise.all(STORES.map((store) => this.clear(store)));
    },

    count(store) {
      return tx(store, 'readonly').then((s) => reqToPromise(s.count()));
    },

    counts() {
      return Promise.all(STORES.map((s) => this.count(s)))
        .then((values) => STORES.reduce((acc, name, i) => { acc[name] = values[i]; return acc; }, {}));
    },

    async deleteDatabase() {
      try {
        const db = await open();
        db.close();
      } catch (err) { /* ignore */ }
      dbPromise = null;
      return new Promise((resolve, reject) => {
        const request = indexedDB.deleteDatabase(DB_NAME);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
        request.onblocked = () => resolve();
      });
    }
  };
})();


/* =========================================================
   Preferences — small, non-sensitive settings only.
   ========================================================= */
const LunaPrefs = (function () {
  const KEY = 'luna.prefs.v1';

  /**
   * Reading `window.localStorage` itself can throw (Safari private mode,
   * sandboxed frames, "block all cookies"). Never touch it before testing.
   */
  function safeStorage() {
    try {
      const storage = window.localStorage;
      if (!storage) return null;
      const probe = '__luna_probe__';
      storage.setItem(probe, '1');
      storage.removeItem(probe);
      return storage;
    } catch (error) {
      return null;
    }
  }

  const DEFAULTS = Object.freeze({
    setupComplete: false,
    setupVersion: 1,

    // Cycle configuration
    lmpOverride: null,        // 'YYYY-MM-DD' or null
    cycleLength: 28,
    periodLength: 5,
    lutealLength: 14,

    // Appearance
    theme: 'system',
    font: 'normal',
    fontStyle: 'classic',
    reduceMotion: false,
    highContrast: false,
    largeTargets: false,
    calLabels: true,

    // Reminders
    reminders: {
      period: true,
      hydration: false,
      journal: true,
      medication: false,
      custom: []
    },
    reminderTime: '09:00',
    quietHours: { start: '22:00', end: '07:00' },
    lastNotified: {},

    // Privacy
    pin: { enabled: false, hash: null, salt: null, len: 4 },
    autoLock: '5',

    // Wellness defaults
    waterGoal: 8,
    habits: [
      { id: 'h-movement', name: 'Movement or stretch', color: '#D9738C' },
      { id: 'h-outside', name: 'Time outdoors', color: '#4E8C6E' },
      { id: 'h-screen', name: 'Screen-free wind-down', color: '#9179BA' }
    ],
    selfCare: [
      { id: 'sc-water', name: 'Drink water regularly', color: '#7FB6CF' },
      { id: 'sc-rest', name: 'Rest without guilt', color: '#D9738C' },
      { id: 'sc-heat', name: 'Heat pack for cramps', color: '#E2B160' },
      { id: 'sc-move', name: 'Gentle movement', color: '#4E8C6E' }
    ],

    // Misc
    lastBackupAt: null,
    dismissed: {}
  });

  function deepClone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function deepMerge(base, patch) {
    const out = deepClone(base);
    if (!patch || typeof patch !== 'object') return out;
    Object.keys(patch).forEach((key) => {
      const val = patch[key];
      if (val && typeof val === 'object' && !Array.isArray(val) && base[key] && typeof base[key] === 'object' && !Array.isArray(base[key])) {
        out[key] = deepMerge(base[key], val);
      } else if (val !== undefined) {
        out[key] = val;
      }
    });
    return out;
  }

  let cache = null;
  let storage = safeStorage();
  let lastWritten = null;

  try {
    const raw = storage ? storage.getItem(KEY) : null;
    cache = deepMerge(DEFAULTS, raw ? JSON.parse(raw) : {});
  } catch (err) {
    cache = deepClone(DEFAULTS);
  }

  /* Migrate preferences written by older versions. */
  if (cache.theme !== 'light' && cache.theme !== 'dark' && cache.theme !== 'system') {
    // Any retired/nonsense theme value falls back to the system theme.
    cache.theme = 'system';
  }
  if (cache.font === 'girly') {
    // "Girly" used to be a text-size option; it is now a separate text style.
    cache.font = 'normal';
    cache.fontStyle = 'girly';
  }
  delete cache.reminderMsg;
  delete cache.reminderSound;

  function persist() {
    if (!storage) storage = safeStorage();
    if (!storage) return;
    try {
      const serialised = JSON.stringify(cache);
      if (serialised === lastWritten) return;
      storage.setItem(KEY, serialised);
      lastWritten = serialised;
    } catch (err) {
      // Storage full or blocked: keep the in-memory copy.
      console.warn('Luna could not save preferences:', err);
    }
  }

  return {
    KEY,
    DEFAULTS,
    all() { return cache; },
    get(key) { return key ? cache[key] : cache; },
    set(key, value) {
      if (typeof key === 'object' && key !== null) {
        cache = deepMerge(cache, key);
      } else {
        cache[key] = value;
      }
      persist();
      return this;
    },
    toggle(key) {
      cache[key] = !cache[key];
      persist();
      return cache[key];
    },
    reset() {
      cache = deepClone(DEFAULTS);
      persist();
      return cache;
    },
    exportSafe() {
      const clone = deepClone(cache);
      clone.pin = { enabled: false, hash: null, salt: null, len: clone.pin ? clone.pin.len || 4 : 4 };
      delete clone.lastNotified;
      return clone;
    }
  };
})();


/* =========================================================
   PIN hashing — a privacy screen, not disk encryption.
   ========================================================= */
const LunaPIN = (function () {
  function randomSalt() {
    const bytes = new Uint8Array(16);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  function fallbackHash(text) {
    // FNV-1a style fallback for contexts without crypto.subtle (e.g. file://).
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < text.length; i += 1) {
      const c = text.charCodeAt(i);
      h1 ^= c; h1 = Math.imul(h1, 0x01000193) >>> 0;
      h2 = (h2 + c * (i + 7)) >>> 0;
      h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
    }
    return 'f' + h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
  }

  async function hash(pin, salt) {
    const text = `${salt}::${pin}`;
    if (window.crypto && window.crypto.subtle && window.isSecureContext) {
      try {
        const data = new TextEncoder().encode(text);
        const digest = await window.crypto.subtle.digest('SHA-256', data);
        return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
      } catch (err) {
        return fallbackHash(text);
      }
    }
    return fallbackHash(text);
  }

  return {
    randomSalt,
    hash,
    async create(pin) {
      const salt = randomSalt();
      return { salt, hash: await hash(pin, salt), len: pin.length };
    },
    async verify(pin, stored) {
      if (!stored || !stored.hash || !stored.salt) return false;
      return (await hash(pin, stored.salt)) === stored.hash;
    }
  };
})();


/* =========================================================
   Backup / restore
   ========================================================= */
const LunaBackup = (function () {
  const FORMAT = 'luna-backup';
  const FORMAT_VERSION = 1;
  const MAX_FILE_BYTES = 12 * 1024 * 1024;

  const VALID = {
    flow: ['spotting', 'light', 'medium', 'heavy', 'none', ''],
    mood: ['awful', 'low', 'okay', 'good', 'great', ''],
    energy: ['very-low', 'low', 'okay', 'good', 'high', ''],
    sleepQuality: ['poor', 'fair', 'good', 'great', '']
  };

  function isDateString(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [y, m, d] = value.split('-').map(Number);
    if (m < 1 || m > 12 || d < 1 || d > 31) return false;
    const date = new Date(y, m - 1, d);
    return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
  }

  function isTimeString(value) {
    return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  }

  function cleanString(value, max) {
    if (typeof value !== 'string') return '';
    return value.slice(0, max || 500);
  }

  function oneOf(value, allowed, fallback) {
    return allowed.indexOf(value) !== -1 ? value : fallback;
  }

  function now() { return new Date().toISOString(); }

  function sanitizePeriod(raw) {
    if (!raw || !isDateString(raw.startDate)) return null;
    // endDate null means "still bleeding / end not recorded".
    const endDate = isDateString(raw.endDate) && raw.endDate >= raw.startDate ? raw.endDate : null;
    return {
      id: cleanString(raw.id, 64) || `p-${raw.startDate}`,
      startDate: raw.startDate,
      endDate,
      flow: oneOf(raw.flow, VALID.flow, 'medium') || 'medium',
      pain: Number.isFinite(Number(raw.pain)) ? Math.min(10, Math.max(0, Math.round(Number(raw.pain)))) : 0,
      cramps: Boolean(raw.cramps),
      spotting: Boolean(raw.spotting),
      notes: cleanString(raw.notes, 1000),
      createdAt: cleanString(raw.createdAt, 40) || now(),
      updatedAt: cleanString(raw.updatedAt, 40) || now()
    };
  }

  function sanitizeJournal(raw) {
    if (!raw || !isDateString(raw.date)) return null;
    const symptoms = Array.isArray(raw.symptoms)
      ? raw.symptoms.filter((s) => typeof s === 'string' && s.length <= 60).slice(0, 40)
      : [];
    const painLocation = Array.isArray(raw.painLocation)
      ? raw.painLocation.filter((s) => typeof s === 'string' && s.length <= 40).slice(0, 12)
      : [];
    return {
      id: cleanString(raw.id, 64) || raw.date,
      date: raw.date,
      mood: oneOf(raw.mood, VALID.mood, ''),
      symptoms,
      pain: Number.isFinite(Number(raw.pain)) ? Math.min(10, Math.max(0, Math.round(Number(raw.pain)))) : 0,
      painLocation,
      flow: oneOf(raw.flow, VALID.flow, ''),
      discharge: ['none', 'sticky', 'creamy', 'watery', 'eggwhite', 'unusual', ''].indexOf(raw.discharge) !== -1 ? raw.discharge : '',
      acne: Boolean(raw.acne),
      headache: Boolean(raw.headache),
      bloating: Boolean(raw.bloating),
      breastTenderness: Boolean(raw.breastTenderness),
      energy: oneOf(raw.energy, VALID.energy, ''),
      notes: cleanString(raw.notes, 2000),
      createdAt: cleanString(raw.createdAt, 40) || now(),
      updatedAt: cleanString(raw.updatedAt, 40) || now()
    };
  }

  function sanitizeWellness(raw) {
    if (!raw || !isDateString(raw.date)) return null;
    const exercise = Array.isArray(raw.exercise)
      ? raw.exercise
        .filter((e) => e && typeof e === 'object')
        .map((e) => ({
          id: cleanString(e.id, 48) || `ex-${Math.random().toString(36).slice(2, 9)}`,
          type: cleanString(e.type, 40) || 'Activity',
          minutes: Number.isFinite(Number(e.minutes)) ? Math.min(600, Math.max(1, Math.round(Number(e.minutes)))) : 0
        })).slice(0, 40)
      : [];
    const habits = (raw.habits && typeof raw.habits === 'object' && !Array.isArray(raw.habits)) ? raw.habits : {};
    const selfCare = Array.isArray(raw.selfCare) ? raw.selfCare.filter((s) => typeof s === 'string').slice(0, 40) : [];
    return {
      date: raw.date,
      water: Number.isFinite(Number(raw.water)) ? Math.min(40, Math.max(0, Math.round(Number(raw.water)))) : 0,
      waterGoal: Number.isFinite(Number(raw.waterGoal)) ? Math.min(30, Math.max(1, Math.round(Number(raw.waterGoal)))) : 8,
      sleepHours: Number.isFinite(Number(raw.sleepHours)) ? Math.min(24, Math.max(0, Number(raw.sleepHours))) : null,
      sleepQuality: oneOf(raw.sleepQuality, VALID.sleepQuality, ''),
      exercise,
      habits,
      selfCare,
      mood: oneOf(raw.mood, VALID.mood, ''),
      updatedAt: cleanString(raw.updatedAt, 40) || now()
    };
  }

  function sanitizeMedication(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const name = cleanString(raw.name, 60).trim();
    if (!name) return null;
    const times = Array.isArray(raw.times) ? raw.times.filter(isTimeString).slice(0, 8) : [];
    return {
      id: cleanString(raw.id, 64) || `med-${Math.random().toString(36).slice(2, 9)}`,
      name,
      dose: cleanString(raw.dose, 60),
      times: times.length ? times : ['08:00'],
      notes: cleanString(raw.notes, 300),
      active: raw.active !== false,
      createdAt: cleanString(raw.createdAt, 40) || now()
    };
  }

  function sanitizeMedLog(raw) {
    if (!raw || !isDateString(raw.date) || !isTimeString(raw.time)) return null;
    const medId = cleanString(raw.medId, 64);
    if (!medId) return null;
    return {
      id: `${medId}|${raw.date}|${raw.time}`,
      medId,
      date: raw.date,
      time: raw.time,
      taken: Boolean(raw.taken),
      takenAt: cleanString(raw.takenAt, 40) || now()
    };
  }

  async function exportAll() {
    const [periods, journal, wellness, medications, medLogs] = await Promise.all(
      LunaDB.STORES.map((store) => LunaDB.getAll(store))
    );
    return {
      format: FORMAT,
      formatVersion: FORMAT_VERSION,
      app: 'Luna',
      appVersion: '1.0.0',
      exportedAt: new Date().toISOString(),
      device: { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'unknown' },
      preferences: LunaPrefs.exportSafe(),
      data: {
        periods: periods.slice().sort((a, b) => (a.startDate < b.startDate ? -1 : 1)),
        journal: journal.slice().sort((a, b) => (a.date < b.date ? -1 : 1)),
        wellness: wellness.slice().sort((a, b) => (a.date < b.date ? -1 : 1)),
        medications,
        medLogs
      }
    };
  }

  function validatePayload(text) {
    if (typeof text !== 'string' || !text.trim()) {
      return { ok: false, error: 'The file is empty.' };
    }
    if (text.length > MAX_FILE_BYTES) {
      return { ok: false, error: 'That file is too large to be a Luna backup (over 12 MB).' };
    }
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      return { ok: false, error: 'That file is not valid JSON. Choose a Luna .json backup file.' };
    }
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'That file does not look like a Luna backup.' };
    }
    if (parsed.format !== FORMAT) {
      return { ok: false, error: 'That file is not a Luna backup (missing the Luna format marker).' };
    }
    if (Number(parsed.formatVersion) > FORMAT_VERSION) {
      return { ok: false, error: 'This backup was made by a newer version of Luna. Update Luna, then try again.' };
    }
    if (!parsed.data || typeof parsed.data !== 'object') {
      return { ok: false, error: 'The backup is missing its data section.' };
    }

    const periods = [];
    const journal = [];
    const wellness = [];
    const medications = [];
    const medLogs = [];
    let skipped = 0;

    (Array.isArray(parsed.data.periods) ? parsed.data.periods : []).forEach((raw) => {
      const clean = sanitizePeriod(raw);
      if (clean) periods.push(clean); else skipped += 1;
    });
    (Array.isArray(parsed.data.journal) ? parsed.data.journal : []).forEach((raw) => {
      const clean = sanitizeJournal(raw);
      if (clean) journal.push(clean); else skipped += 1;
    });
    (Array.isArray(parsed.data.wellness) ? parsed.data.wellness : []).forEach((raw) => {
      const clean = sanitizeWellness(raw);
      if (clean) wellness.push(clean); else skipped += 1;
    });
    (Array.isArray(parsed.data.medications) ? parsed.data.medications : []).forEach((raw) => {
      const clean = sanitizeMedication(raw);
      if (clean) medications.push(clean); else skipped += 1;
    });
    (Array.isArray(parsed.data.medLogs) ? parsed.data.medLogs : []).forEach((raw) => {
      const clean = sanitizeMedLog(raw);
      if (clean) medLogs.push(clean); else skipped += 1;
    });

    if (!periods.length && !journal.length && !wellness.length && !medications.length && !medLogs.length && !skipped) {
      return { ok: false, error: 'This backup contains no records.' };
    }

    return {
      ok: true,
      payload: {
        periods, journal, wellness, medications, medLogs,
        preferences: parsed.preferences && typeof parsed.preferences === 'object' ? parsed.preferences : null,
        exportedAt: parsed.exportedAt || null
      },
      skipped,
      summary: {
        periods: periods.length,
        journal: journal.length,
        wellness: wellness.length,
        medications: medications.length,
        medLogs: medLogs.length
      }
    };
  }

  async function applyPayload(payload, mode) {
    if (mode === 'replace') {
      await LunaDB.clearAll();
    }
    await LunaDB.bulkPut('periods', payload.periods);
    await LunaDB.bulkPut('medications', payload.medications);
    await LunaDB.bulkPut('journal', payload.journal);
    await LunaDB.bulkPut('wellness', payload.wellness);
    await LunaDB.bulkPut('medLogs', payload.medLogs);
    if (payload.preferences) {
      const prefs = payload.preferences;
      const safe = {};
      ['cycleLength', 'periodLength', 'lutealLength', 'theme', 'font', 'reduceMotion', 'highContrast',
        'largeTargets', 'calLabels', 'waterGoal', 'habits', 'selfCare', 'reminders', 'reminderTime',
        'quietHours', 'lmpOverride'].forEach((key) => {
        if (prefs[key] !== undefined) safe[key] = prefs[key];
      });
      LunaPrefs.set(safe);
    }
    return true;
  }

  return { FORMAT, FORMAT_VERSION, exportAll, validatePayload, applyPayload, isDateString, isTimeString, MAX_FILE_BYTES };
})();
