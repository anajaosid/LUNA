/* =========================================================
   Luna — cycle.js
   Local-date utilities, cycle model, predictions, phases,
   and the deterministic (non-AI, rule-based) observation engine.
   ========================================================= */
'use strict';

/* ---------------------------------------------------------
   Date helpers — all local-time, all device-clock based.
   --------------------------------------------------------- */
const LunaDate = (function () {
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];
  const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function pad(n) { return String(n).padStart(2, '0'); }

  function toISO(date) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function todayISO() {
    return toISO(new Date());
  }

  function isValidISO(iso) {
    if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
    const [y, m, d] = iso.split('-').map(Number);
    if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return false;
    const date = new Date(y, m - 1, d, 12, 0, 0, 0);
    return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
  }

  function parseISO(iso) {
    if (!isValidISO(iso)) return null;
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d, 12, 0, 0, 0);
  }

  function addDays(iso, amount) {
    if (!isValidISO(iso) || !Number.isFinite(amount)) return null;
    const [y, m, d] = iso.split('-').map(Number);
    // Local noon avoids DST midnight shifts.
    const date = new Date(y, m - 1, d + amount, 12, 0, 0, 0);
    return toISO(date);
  }

  /** Whole days from b to a: diffDays('2026-03-05','2026-03-01') === 4 */
  function diffDays(a, b) {
    if (!isValidISO(a) || !isValidISO(b)) return NaN;
    const [ay, am, ad] = a.split('-').map(Number);
    const [by, bm, bd] = b.split('-').map(Number);
    return Math.round((Date.UTC(ay, am - 1, ad) - Date.UTC(by, bm - 1, bd)) / 86400000);
  }

  function parts(iso) {
    if (!isValidISO(iso)) return null;
    const [year, month, day] = iso.split('-').map(Number);
    const date = new Date(year, month - 1, day, 12, 0, 0, 0);
    return { year, month, day, weekday: date.getDay(), date };
  }

  function daysInMonth(year, monthIndex) {
    return new Date(year, monthIndex + 1, 0, 12, 0, 0, 0).getDate();
  }

  function long(iso) {
    const p = parts(iso);
    if (!p) return '';
    return `${WEEKDAYS[p.weekday]}, ${p.day} ${MONTHS[p.month - 1]} ${p.year}`;
  }

  function medium(iso) {
    const p = parts(iso);
    if (!p) return '';
    return `${p.day} ${MONTHS_SHORT[p.month - 1]} ${p.year}`;
  }

  function short(iso) {
    const p = parts(iso);
    if (!p) return '';
    return `${p.day} ${MONTHS_SHORT[p.month - 1]}`;
  }

  function weekdayShort(iso) {
    const p = parts(iso);
    return p ? WEEKDAYS_SHORT[p.weekday] : '';
  }

  function weekdayLong(iso) {
    const p = parts(iso);
    return p ? WEEKDAYS[p.weekday] : '';
  }

  function monthYear(year, monthIndex) {
    return `${MONTHS[((monthIndex % 12) + 12) % 12]} ${year}`;
  }

  /** "12–16 Nov" / "28 Feb – 3 Mar 2026" */
  function range(startIso, endIso, opts) {
    if (!startIso) return '';
    if (!endIso || endIso === startIso) return short(startIso);
    const a = parts(startIso);
    const b = parts(endIso);
    if (!a || !b) return short(startIso);
    if (a.month === b.month && a.year === b.year) {
      return `${a.day}–${b.day} ${MONTHS_SHORT[a.month - 1]}${opts && opts.year ? ` ${a.year}` : ''}`;
    }
    return `${a.day} ${MONTHS_SHORT[a.month - 1]} – ${b.day} ${MONTHS_SHORT[b.month - 1]}${opts && opts.year ? ` ${b.year}` : ''}`;
  }

  function relative(iso, today) {
    const base = today || todayISO();
    const d = diffDays(iso, base);
    if (!Number.isFinite(d)) return '';
    if (d === 0) return 'Today';
    if (d === 1) return 'Tomorrow';
    if (d === -1) return 'Yesterday';
    if (d > 1 && d <= 6) return `In ${d} days`;
    if (d < -1 && d >= -6) return `${Math.abs(d)} days ago`;
    if (d > 6 && d < 14) return `In ${Math.ceil(d / 7)} week${Math.ceil(d / 7) > 1 ? 's' : ''}`;
    if (d < -6 && d > -14) return `${Math.ceil(Math.abs(d) / 7)} week${Math.ceil(Math.abs(d) / 7) > 1 ? 's' : ''} ago`;
    return medium(iso);
  }

  function countdownLabel(days) {
    if (!Number.isFinite(days)) return '';
    if (days === 0) return 'today';
    if (days === 1) return 'tomorrow';
    if (days > 1) return `in ${days} days`;
    if (days === -1) return '1 day late';
    return `${Math.abs(days)} days late`;
  }

  function nowTime() {
    const d = new Date();
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function minutesFromTime(time) {
    if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
    const [h, m] = time.split(':').map(Number);
    return h * 60 + m;
  }

  function nowMinutes() {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  }

  function formatTime12(time) {
    const mins = minutesFromTime(time);
    if (mins === null) return time || '';
    const h24 = Math.floor(mins / 60);
    const m = mins % 60;
    const suffix = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
  }

  function startOfWeek(iso, weekStartsOn) {
    const start = weekStartsOn === 0 ? 0 : 1;
    const p = parts(iso);
    if (!p) return iso;
    const shift = (p.weekday - start + 7) % 7;
    return addDays(iso, -shift);
  }

  return {
    MONTHS, MONTHS_SHORT, WEEKDAYS, WEEKDAYS_SHORT,
    toISO, todayISO, isValidISO, parseISO, addDays, diffDays, parts,
    daysInMonth, long, medium, short, weekdayShort, weekdayLong, monthYear, range,
    relative, countdownLabel, nowTime, minutesFromTime, nowMinutes, formatTime12, startOfWeek
  };
})();


/* ---------------------------------------------------------
   Phase definitions & education content
   --------------------------------------------------------- */
const LunaPhase = (function () {
  const DEFS = [
    {
      key: 'menstrual',
      name: 'Menstrual',
      range: 'Day 1 to the end of bleeding',
      color: 'var(--cal-period)',
      soft: 'var(--cal-period-soft)',
      summary: 'Your period. The uterine lining sheds, and energy is often at its lowest.',
      body: [
        'The menstrual phase begins on the first day of full bleeding and usually lasts 3–7 days. Hormone levels (oestrogen and progesterone) are at their lowest, which is why cramps, tiredness and low mood are common.',
        'Bleeding is not a single fixed volume — it is normal for flow to be heavier on the first two days and lighter towards the end.'
      ],
      tips: ['Rest more than usual if you can', 'Iron-rich food and warm drinks help many people', 'Heat on the lower belly can ease cramps']
    },
    {
      key: 'follicular',
      name: 'Follicular',
      range: 'After bleeding, up to ovulation',
      color: 'var(--sage-500)',
      soft: 'var(--cal-fertile-soft)',
      summary: 'Rebuilding phase. Oestrogen rises, energy and mood often lift.',
      body: [
        'After bleeding stops, the body prepares an egg to mature. Rising oestrogen tends to improve energy, focus and mood for many people.',
        'Cervical discharge often becomes more noticeable — clearer and wetter as ovulation approaches.'
      ],
      tips: ['Often a good window for exercise and demanding tasks', 'Note any changes in discharge or skin', 'Hydration supports general comfort']
    },
    {
      key: 'ovulation',
      name: 'Ovulation',
      range: 'A single estimated day, mid-cycle',
      color: 'var(--cal-ovulation)',
      soft: 'var(--cal-ovulation-soft)',
      summary: 'An egg is estimated to be released. This is the most fertile single day.',
      body: [
        'Ovulation is estimated as the next period date minus your luteal phase length (usually 12–16 days). It is an estimate, not a measurement — calendars cannot confirm that ovulation happened.',
        'Some people notice mittelschmerz (one-sided twinges), stretchy egg-white discharge, or a slight rise in body temperature.'
      ],
      tips: ['Calendar estimates are not reliable contraception', 'If you are trying to conceive, a clinician can explain more precise methods', 'Note any twinges or discharge changes']
    },
    {
      key: 'luteal',
      name: 'Luteal',
      range: 'After ovulation, up to your next period',
      color: 'var(--accent)',
      soft: 'var(--accent-soft)',
      summary: 'Wind-down phase. Progesterone rises, then falls before bleeding begins.',
      body: [
        'The luteal phase usually lasts 12–16 days and tends to be the most stable part of the cycle. If progesterone falls without a pregnancy, the lining sheds and a new period begins.',
        'Premenstrual symptoms — bloating, breast tenderness, irritability, food cravings, headaches — often appear in the second half of this phase.'
      ],
      tips: ['Gentle movement and steady sleep often help PMS', 'Track which days symptoms appear to spot your pattern', 'If PMS seriously disrupts your life, speak to a clinician']
    }
  ];

  function get(key) {
    return DEFS.find((p) => p.key === key) || DEFS[0];
  }

  return { DEFS, get };
})();


const LunaEducation = (function () {
  const TOPICS = [
    {
      id: 'pms',
      title: 'PMS and premenstrual symptoms',
      body: [
        'Premenstrual syndrome (PMS) is a group of symptoms that appear in the luteal phase — usually the 1–2 weeks before bleeding — and ease once your period starts. Common ones include bloating, breast tenderness, headaches, irritability, low mood, food cravings and fatigue.',
        'PMS is very common and usually manageable with sleep, movement, reducing alcohol and caffeine, and tracking your pattern. If symptoms are severe enough to disrupt work or relationships, that is worth mentioning to a clinician — more intense premenstrual symptoms are a recognised condition, not something to push through silently.'
      ]
    },
    {
      id: 'variation',
      title: 'Why cycle lengths vary',
      body: [
        'A cycle is counted from the first day of bleeding to the day before the next period. Lengths commonly fall between roughly 21 and 35 days, and a few days of variation between cycles is normal.',
        'Stress, illness, travel, sleep changes, weight changes, intense training and hormonal contraception can all shift timing. Occasional long or short cycles are not automatically a problem — patterns matter more than single cycles.'
      ]
    },
    {
      id: 'symptoms',
      title: 'Common symptoms worth tracking',
      body: [
        'Cramps, headaches, acne, bloating, breast tenderness, back pain, fatigue and mood changes are all commonly linked to the cycle. Tracking when they appear helps you see patterns — for example, whether headaches cluster before bleeding.',
        'Tracking is for your own understanding. It is not a diagnosis, and a symptom appearing at the same point in your cycle does not confirm its cause.'
      ]
    },
    {
      id: 'late',
      title: 'When a period is late',
      body: [
        'A late period can have many explanations: ovulation shifting later, stress, illness, travel, significant sleep or weight change, intense exercise, or a hormonal condition. Late periods are common and usually not a sign of something serious.',
        'Luna will never tell you why a period is late. Missing logs are treated as missing information, not as a medical event. If you are sexually active and your period is more than a week late, a home pregnancy test is the standard next step.',
        'Speak to a clinician if your periods stop for three months or more (and you are not pregnant), if bleeding becomes very heavy, or if pain becomes severe.'
      ]
    },
    {
      id: 'timing',
      title: 'Period and ovulation estimates',
      body: [
        'Luna estimates future periods from your logged cycle lengths and the average you configured. Ovulation is estimated as the expected next period minus your luteal phase length. The fertile window shown is an estimate of the days around that point.',
        'These are statistical estimates from your own records — not measurements, and not a medical test. Accuracy improves as you log more cycles, and it drops when your cycles are irregular.',
        'Never use calendar predictions as contraception, and do not use them to time a pregnancy test. A pregnancy test is only meaningful after enough time has passed since possible conception.'
      ]
    },
    {
      id: 'pregancy-test',
      title: 'Pregnancy tests: what calendars cannot tell you',
      body: [
        'A calendar can only predict timing. It cannot tell you whether you are pregnant. Home urine tests detect hCG, a hormone produced after implantation — testing too early can give a false negative, so most tests advise testing from the first day of a missed period.',
        'If a test is negative and your period still has not started, wait a few days and test again, or speak to a clinician. Luna will never indicate pregnancy from your data.'
      ]
    },
    {
      id: 'warning',
      title: 'When to seek medical care',
      body: [
        'Contact a healthcare professional if you experience: soaking through a pad or tampon every hour for several hours; bleeding between periods that is new or heavy; severe pain that does not respond to usual pain relief; fever with pelvic pain or unusual discharge; fainting or dizziness; bleeding after sex; or no period for three months or more.',
        'This list is educational, not exhaustive. If something feels wrong, it is always reasonable to ask a clinician. Luna cannot diagnose any condition.'
      ]
    }
  ];
  return { TOPICS };
})();


/* ---------------------------------------------------------
   Cycle model & statistics
   --------------------------------------------------------- */
const LunaCycle = (function () {
  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function mean(values) {
    if (!values.length) return null;
    return values.reduce((sum, v) => sum + v, 0) / values.length;
  }

  function median(values) {
    if (!values.length) return null;
    const sorted = values.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  /** endDate === null means the period is still open (end not recorded). */
  function normalizePeriods(periods) {
    const clean = (periods || [])
      .filter((p) => p && LunaDate.isValidISO(p.startDate))
      .map((p) => ({
        ...p,
        endDate: LunaDate.isValidISO(p.endDate) && p.endDate >= p.startDate ? p.endDate : null
      }))
      .sort((a, b) => (a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : 0));

    // Merge overlapping closed records defensively (the UI prevents duplicates).
    const merged = [];
    clean.forEach((p) => {
      const last = merged[merged.length - 1];
      if (last && last.endDate && p.startDate <= last.endDate) {
        if (p.endDate && p.endDate > last.endDate) last.endDate = p.endDate;
        last.flow = last.flow || p.flow;
        return;
      }
      merged.push({ ...p });
    });
    return merged;
  }

  function computeStats(periods, prefs, todayIso) {
    const today = todayIso || LunaDate.todayISO();
    const sorted = normalizePeriods(periods);
    const bleeding = [];
    const rawCycles = [];

    sorted.forEach((p, index) => {
      const days = p.endDate
        ? LunaDate.diffDays(p.endDate, p.startDate) + 1
        : Math.max(1, Math.min(14, LunaDate.diffDays(today, p.startDate) + 1));
      bleeding.push({
        id: p.id,
        startDate: p.startDate,
        endDate: p.endDate,
        days,
        hasEnd: Boolean(p.endDate),
        flow: p.flow
      });
      if (index > 0) {
        rawCycles.push({
          from: sorted[index - 1].startDate,
          start: p.startDate,
          days: LunaDate.diffDays(p.startDate, sorted[index - 1].startDate)
        });
      }
    });

    const validCycles = rawCycles.filter((c) => c.days >= 15 && c.days <= 90);
    const recent = validCycles.slice(-6);
    const recentLengths = recent.map((c) => c.days);

    const fallbackCycle = clamp(Number(prefs && prefs.cycleLength) || 28, 15, 60);
    const fallbackPeriod = clamp(Number(prefs && prefs.periodLength) || 5, 1, 14);

    const avgCycle = recentLengths.length ? Math.round(mean(recentLengths)) : fallbackCycle;
    const medCycle = recentLengths.length ? Math.round(median(recentLengths)) : fallbackCycle;
    const minCycle = recentLengths.length ? Math.min(...recentLengths) : null;
    const maxCycle = recentLengths.length ? Math.max(...recentLengths) : null;
    const variability = recentLengths.length > 1 ? maxCycle - minCycle : 0;

    const recentBleeding = bleeding.filter((b) => b.hasEnd && b.days >= 1 && b.days <= 14).slice(-6);
    const bleedingLengths = recentBleeding.map((b) => b.days);
    const avgPeriod = bleedingLengths.length ? Math.round(mean(bleedingLengths)) : fallbackPeriod;

    const last = sorted[sorted.length - 1] || null;
    const previous = sorted[sorted.length - 2] || null;
    const lastCycleLength = rawCycles.length ? rawCycles[rawCycles.length - 1].days : null;

    return {
      periods: sorted,
      bleeding,
      rawCycles,
      validCycles,
      recentCycles: recent,
      avgCycle,
      medCycle,
      minCycle,
      maxCycle,
      variability,
      avgPeriod,
      minPeriod: bleedingLengths.length ? Math.min(...bleedingLengths) : null,
      maxPeriod: bleedingLengths.length ? Math.max(...bleedingLengths) : null,
      lastPeriod: last,
      previousPeriod: previous,
      lastCycleLength,
      cycleSampleCount: recentLengths.length,
      bleedingSampleCount: bleedingLengths.length,
      usesFallback: recentLengths.length === 0,
      excludedCycles: rawCycles.length - validCycles.length,
      lutealLength: clamp(Number(prefs && prefs.lutealLength) || 14, 9, 17)
    };
  }

  function confidenceFor(stats) {
    const n = stats.cycleSampleCount;
    if (n === 0) {
      return {
        score: 18,
        label: 'Estimate only',
        reason: 'Based on the cycle length you set up, not on logged cycles. Log two periods and predictions become personal.'
      };
    }
    let score = 32 + Math.min(n, 6) * 8;
    score -= Math.min(28, stats.variability * 2.6);
    if (stats.lastCycleLength) {
      const drift = Math.abs(stats.lastCycleLength - stats.avgCycle);
      score -= Math.min(12, drift * 1.2);
    }
    if (stats.excludedCycles > 0) score -= 4;
    score = Math.round(clamp(score, 12, 94));
    let label = 'Low';
    if (score >= 70) label = 'High';
    else if (score >= 45) label = 'Moderate';

    const parts = [];
    parts.push(`${n} completed cycle${n === 1 ? '' : 's'} recorded`);
    if (stats.variability > 1) parts.push(`your recent cycle lengths vary by ${stats.variability} days`);
    else parts.push('your recent cycle lengths are steady');
    if (stats.excludedCycles > 0) parts.push(`${stats.excludedCycles} unusually short or long gap${stats.excludedCycles === 1 ? '' : 's'} excluded`);
    return { score, label, reason: `${parts.join(', ')}.` };
  }

  /**
   * Build the full model used across the app.
   * Everything is derived from real records + settings; nothing is hardcoded.
   */
  function build(periods, prefs, todayIso) {
    const today = todayIso || LunaDate.todayISO();
    const stats = computeStats(periods, prefs, today);
    const confidence = confidenceFor(stats);
    const cycleLen = stats.avgCycle;
    const periodLen = stats.avgPeriod;
    const luteal = stats.lutealLength;

    let anchor = stats.lastPeriod ? stats.lastPeriod.startDate : null;
    let anchorSource = 'period';
    if (!anchor && prefs && LunaDate.isValidISO(prefs.lmpOverride)) {
      anchor = prefs.lmpOverride;
      anchorSource = 'settings';
    }
    if (anchor && anchor > today) {
      // A start date in the future cannot anchor today's prediction.
      anchor = null;
      anchorSource = 'none';
    }

    const predictedPeriods = [];
    const ovulationDays = [];
    const fertileWindows = [];

    if (anchor) {
      for (let i = 1; i <= 6; i += 1) {
        const start = LunaDate.addDays(anchor, cycleLen * i);
        predictedPeriods.push({
          start,
          end: LunaDate.addDays(start, periodLen - 1),
          cycleStart: start,
          index: i
        });
      }
      for (let i = 0; i <= 6; i += 1) {
        const cycleStart = LunaDate.addDays(anchor, cycleLen * i);
        const ovulation = LunaDate.addDays(cycleStart, cycleLen - luteal);
        if (!ovulation) continue;
        ovulationDays.push(ovulation);
        fertileWindows.push({
          start: LunaDate.addDays(ovulation, -5),
          end: LunaDate.addDays(ovulation, 1),
          ovulation,
          cycleStart
        });
      }
    }

    const nextPeriod = predictedPeriods[0] || null;
    const cycleDay = anchor ? LunaDate.diffDays(today, anchor) + 1 : null;
    const cycleLengthForToday = cycleLen;
    const daysUntilNextPeriod = nextPeriod ? LunaDate.diffDays(nextPeriod.start, today) : null;
    const lateDays = daysUntilNextPeriod !== null && daysUntilNextPeriod < 0 ? Math.abs(daysUntilNextPeriod) : 0;

    // A period is "ongoing" if today falls inside a closed record, or an open
    // record's normal bleeding window has not yet passed.
    const ongoingPeriod = stats.periods.filter((p) => {
      if (p.startDate > today) return false;
      if (p.endDate) return p.endDate >= today;
      return LunaDate.diffDays(today, p.startDate) <= periodLen + 2;
    }).pop() || null;

    const currentStart = stats.lastPeriod ? stats.lastPeriod.startDate : anchor;
    const dayInCycle = currentStart ? LunaDate.diffDays(today, currentStart) + 1 : null;
    const ovulationDayIndex = cycleLen - luteal + 1;
    const dayInfo = describeDay(today, {
      stats, cycleLen, periodLen, luteal, anchor,
      predictedPeriods, fertileWindows, ovulationDays, today
    });

    let phaseKey = dayInfo.phaseKey;
    let phaseIsEstimated = true;

    return {
      today,
      stats,
      confidence,
      cycleLen,
      periodLen,
      luteal,
      anchor,
      anchorSource,
      predictedPeriods,
      ovulationDays,
      fertileWindows,
      nextPeriod,
      cycleDay: cycleDay && cycleDay > 0 ? cycleDay : null,
      dayInCycle,
      daysUntilNextPeriod,
      lateDays,
      ongoingPeriod,
      currentStart,
      ovulationDayIndex,
      dayInfo,
      phase: LunaPhase.get(phaseKey),
      phaseIsEstimated,
      hasHistory: stats.periods.length > 0,
      hasPredictions: Boolean(anchor),
      currentCycleStart: anchor
    };
  }

  /**
   * Latest cycle boundary at or before `iso`.
   * Recorded period starts always win for today and past dates — an unlogged
   * expected period must never be treated as if a new cycle had begun.
   * Projected cycles are only used for future dates (calendar browsing) or
   * before the first record exists.
   */
  function findCycleStart(iso, periods, anchor, cycleLen, today) {
    const reference = today || LunaDate.todayISO();
    const recorded = periods.filter((p) => p.startDate <= iso).map((p) => p.startDate);
    const isFuture = iso > reference;

    if (recorded.length && !isFuture) {
      return recorded.sort().pop();
    }

    const candidates = recorded.slice();
    if (anchor) {
      const offset = LunaDate.diffDays(iso, anchor);
      if (offset >= 0) {
        const k = Math.floor(offset / cycleLen);
        for (let i = Math.max(0, k - 1); i <= k; i += 1) {
          candidates.push(LunaDate.addDays(anchor, cycleLen * i));
        }
      }
    }
    if (!candidates.length) return null;
    return candidates.sort().pop();
  }

  /** Full flag set for a single calendar day. */
  function describeDay(iso, context) {
    const { stats, cycleLen, periodLen, luteal, predictedPeriods } = context;
    const periods = stats.periods;

    const record = periods.find((p) => {
      if (p.startDate > iso) return false;
      if (p.endDate) return p.endDate >= iso;
      return LunaDate.diffDays(iso, p.startDate) <= periodLen + 2;
    }) || null;
    const startRecord = periods.find((p) => p.startDate === iso) || null;

    // Any open period start in the recent window still counts as bleeding today.
    const openRecord = periods.filter((p) => {
      if (p.startDate > iso || p.endDate) return false;
      return LunaDate.diffDays(iso, p.startDate) <= periodLen + 2;
    }).pop() || null;

    const predicted = predictedPeriods.find((w) => iso >= w.start && iso <= w.end) || null;

    let fertileWindow = null;
    let isOvulation = false;
    (context.fertileWindows || []).forEach((w) => {
      if (iso >= w.start && iso <= w.end) fertileWindow = w;
      if (w.ovulation === iso) { isOvulation = true; fertileWindow = w; }
    });

    const isPeriod = Boolean(record);
    const isPredictedPeriod = Boolean(predicted) && !isPeriod;
    const isLate = Boolean(context.lateDays > 0 && predicted && iso >= predicted.start && iso <= context.today && !isPeriod)
      || Boolean(context.lateDays > 0 && context.today >= iso && predicted && iso === predicted.start);

    let phaseKey = 'follicular';
    let dayInCycle = null;

    if (isPeriod || openRecord) {
      phaseKey = 'menstrual';
    } else {
      const cycleStart = findCycleStart(iso, periods, context.anchor, cycleLen, context.today);
      if (cycleStart) {
        dayInCycle = LunaDate.diffDays(iso, cycleStart) + 1;
        const ovulationDay = cycleLen - luteal + 1; // 1-based estimated day of ovulation
        if (isOvulation) phaseKey = 'ovulation';
        else if (dayInCycle <= periodLen) phaseKey = 'menstrual';
        else if (dayInCycle < ovulationDay - 1) phaseKey = 'follicular';
        else if (dayInCycle <= ovulationDay + 1) phaseKey = 'ovulation';
        else phaseKey = 'luteal';
        if (dayInCycle > cycleLen) phaseKey = 'luteal';
      }
    }

    return {
      iso,
      isPeriod,
      isPredictedPeriod,
      isFertile: Boolean(fertileWindow) && !isPeriod,
      isOvulation: isOvulation && !isPeriod,
      isLate,
      isSpotting: false,
      phaseKey,
      dayInCycle,
      record,
      startRecord,
      predictedWindow: predicted,
      fertileWindow,
      isToday: iso === context.today
    };
  }

  /** Annotate a day with spotting + journal presence (needs extra data). */
  function annotateDay(info, spottingSet, journalSet) {
    return {
      ...info,
      isSpotting: Boolean(spottingSet && spottingSet.has(info.iso)) && !info.isPeriod,
      hasJournal: Boolean(journalSet && journalSet.has(info.iso))
    };
  }

  function describe(periods, prefs, todayIso) {
    return build(periods, prefs, todayIso);
  }

  /* -------------------------------------------------------
     Deterministic observation engine
     Every message states the rule that produced it.
     ------------------------------------------------------- */
  function observations(context) {
    const {
      model, prefs, journalEntries, wellnessToday, medsDue, dismissed, today
    } = context;
    const out = [];
    const stats = model.stats;
    const add = (obs) => {
      if (dismissed && dismissed[`${obs.id}|${today}`]) return;
      out.push(obs);
    };

    /* 1. No history at all */
    if (!stats.periods.length) {
      add({
        id: 'no-history',
        tone: 'rose',
        icon: 'sparkle',
        title: 'Start with your last period',
        text: model.anchor
          ? `Predictions are based on the date you entered during setup (${LunaDate.medium(model.anchor)}) and the ${model.cycleLen}-day cycle length you chose. They are rough until you log real periods.`
          : 'Add the first day of your last period to unlock cycle day, phase and predictions. Nothing is shared — it all stays on this device.',
        why: 'Rule: fewer than one period recorded. Predictions need at least one anchor date, and become personal after two logged periods.',
        actions: [{ label: 'Log a period', action: 'log-period', primary: true }]
      });
    }

    /* 2. Ongoing period */
    if (model.ongoingPeriod) {
      const p = model.ongoingPeriod;
      const day = LunaDate.diffDays(today, p.startDate) + 1;
      const closed = Boolean(p.endDate);
      const longBleed = day > 7 && !closed;
      add({
        id: 'period-ongoing',
        tone: 'rose',
        icon: 'droplet',
        title: `Period day ${day}`,
        text: closed
          ? `You logged this period from ${LunaDate.medium(p.startDate)} to ${LunaDate.medium(p.endDate)}. ${longBleed ? 'Bleeding longer than a week is worth mentioning to a clinician if it continues.' : 'You can edit the end date any time.'}`
          : `Started ${LunaDate.medium(p.startDate)}. No end date yet — add one when your bleeding stops so your averages stay accurate.`,
        why: `Rule: today falls within a logged period record that started ${LunaDate.medium(p.startDate)}.`,
        actions: closed
          ? [{ label: 'Edit this period', action: 'edit-period' }]
          : [{ label: 'Set end date', action: 'end-period', primary: true }]
      });
    }

    /* 3. Expected today */
    if (!model.ongoingPeriod && model.daysUntilNextPeriod === 0) {
      add({
        id: 'expected-today',
        tone: 'rose',
        icon: 'bell',
        title: 'Your period is expected today',
        text: `Based on an average ${model.cycleLen}-day cycle, today is the estimated first day. If it starts, log it — if not, nothing is wrong.`,
        why: `Rule: today equals last period start (${LunaDate.medium(model.anchor)}) plus average cycle length (${model.cycleLen}) days.`,
        actions: [{ label: 'Log it started today', action: 'log-period-start', primary: true }]
      });
    }

    /* 4. Upcoming within 5 days */
    if (!model.ongoingPeriod && model.daysUntilNextPeriod !== null && model.daysUntilNextPeriod > 0 && model.daysUntilNextPeriod <= 5) {
      const d = model.daysUntilNextPeriod;
      add({
        id: 'period-upcoming',
        tone: 'rose',
        icon: 'calendar',
        title: d === 1 ? 'Your period is expected tomorrow' : `Your period is expected in ${d} days`,
        text: `Estimated start: ${LunaDate.medium(model.nextPeriod.start)}. Symptoms like cramps, bloating or breast tenderness often build up now. Having supplies ready can help.`,
        why: `Rule: predicted start date is ${d} day${d === 1 ? '' : 's'} away, using your average cycle length of ${model.cycleLen} days from ${stats.cycleSampleCount} recorded cycle${stats.cycleSampleCount === 1 ? '' : 's'}.`,
        actions: [{ label: 'Add a note', route: 'journal' }]
      });
    }

    /* 5. Late */
    if (!model.ongoingPeriod && model.lateDays > 0) {
      const late = model.lateDays;
      add({
        id: 'period-late',
        tone: 'warn',
        icon: 'alert',
        title: `Period is ${late} day${late === 1 ? '' : 's'} later than estimated`,
        text: late >= 7
          ? `Estimates shift for many reasons — stress, illness, travel, sleep or weight changes can all delay ovulation. Your period being late is not a diagnosis. If you are sexually active, a home pregnancy test is the standard next step; calendars cannot tell you either way.`
          : 'A few days of variation is common. Your estimates will re-align as soon as you log the next period.',
        why: `Rule: today is ${late} day${late === 1 ? '' : 's'} past the estimated start (${LunaDate.medium(model.nextPeriod.start)}), which is last logged start plus your ${model.cycleLen}-day average. Missing logs also look like a late period — Luna cannot tell which it is.`,
        actions: [{ label: 'Log it started', action: 'log-period-start', primary: true }]
      });
    }

    /* 6. Long gap without logs (missing record, not a medical event) */
    if (stats.periods.length && !model.ongoingPeriod) {
      const daysSince = LunaDate.diffDays(today, stats.lastPeriod.startDate);
      if (daysSince > model.cycleLen + 20 && model.lateDays === 0) {
        add({
          id: 'missing-log',
          tone: 'lav',
          icon: 'info',
          title: 'No period logged recently',
          text: `The last period you logged started ${LunaDate.medium(stats.lastPeriod.startDate)}. If you have had periods since then, logging them will make your estimates accurate again.`,
          why: `Rule: ${daysSince} days have passed since the last recorded start, which is more than your average cycle (${model.cycleLen} days) plus 20 days.`,
          actions: [{ label: 'Add a past period', action: 'log-period' }]
        });
      }
    }

    /* 7. Cycle length changes */
    const prevCycles = stats.recentCycles;
    if (prevCycles.length >= 2) {
      const lastCycle = prevCycles[prevCycles.length - 1];
      const earlier = prevCycles.slice(0, -1);
      const earlierAvg = Math.round(mean(earlier.map((c) => c.days)));
      const delta = lastCycle.days - earlierAvg;

      if (delta >= 4) {
        add({
          id: 'cycle-longer',
          tone: 'lav',
          icon: 'cycle',
          title: `Your last cycle was ${Math.abs(delta)} days longer than usual`,
          text: `It ran ${lastCycle.days} days, compared with about ${earlierAvg} days in earlier cycles. One longer cycle is common and often has an everyday explanation; a pattern of long cycles is worth discussing with a clinician.`,
          why: `Rule: most recent cycle length (${lastCycle.days} days) is at least 4 days above the average of your previous ${earlier.length} cycle${earlier.length === 1 ? '' : 's'} (${earlierAvg} days).`
        });
      } else if (delta <= -4) {
        add({
          id: 'cycle-shorter',
          tone: 'lav',
          icon: 'cycle',
          title: `Your last cycle was ${Math.abs(delta)} days shorter than usual`,
          text: `It ran ${lastCycle.days} days, compared with about ${earlierAvg} days in earlier cycles. Short cycles can follow stress or illness. If they repeat, it is worth mentioning to a clinician.`,
          why: `Rule: most recent cycle length (${lastCycle.days} days) is at least 4 days below the average of your previous ${earlier.length} cycle${earlier.length === 1 ? '' : 's'} (${earlierAvg} days).`
        });
      }
    }

    /* 8. Early start compared with prediction */
    if (model.anchorSource === 'period' && prevCycles.length >= 2) {
      const last = prevCycles[prevCycles.length - 1];
      const earlierAvg = Math.round(mean(prevCycles.slice(0, -1).map((c) => c.days)));
      if (last.days <= earlierAvg - 4) {
        add({
          id: 'period-early',
          tone: 'lav',
          icon: 'history',
          title: 'This cycle started earlier than expected',
          text: `Your period began ${earlierAvg - last.days} days earlier than the average of your earlier cycles. Ovulation timing shifts can cause this, and single early periods are common.`,
          why: `Rule: the most recent cycle started ${last.days} days after the previous start, at least 4 days before your earlier average (${earlierAvg} days).`
        });
      }
    }

    /* 9. Recurring symptom detection */
    if (Array.isArray(journalEntries) && journalEntries.length >= 3) {
      const counts = {};
      journalEntries.forEach((entry) => {
        (entry.symptoms || []).forEach((s) => { counts[s] = (counts[s] || 0) + 1; });
      });
      const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
      if (top && top[1] >= 3) {
        const [name, count] = top;
        const total = journalEntries.length;
        add({
          id: `recurring-${name}`,
          tone: 'lav',
          icon: 'heart',
          title: `“${name}” keeps appearing`,
          text: `${name} shows up in ${count} of your last ${total} journal entries. Tracking the days it appears can help you see whether it lines up with a phase of your cycle.`,
          why: `Rule: the symptom appears in at least 3 journal entries among the ${total} most recent.`
        });
      }
    }

    /* 10. Insufficient history */
    if (stats.periods.length >= 1 && stats.cycleSampleCount < 2) {
      add({
        id: 'insufficient-history',
        tone: 'lav',
        icon: 'info',
        title: 'Predictions are still learning',
        text: stats.cycleSampleCount === 0
          ? `This is your first logged cycle, so Luna is using the ${model.cycleLen}-day length from your settings. Once you log the next period, the estimate switches to your own average.`
          : `You have ${stats.cycleSampleCount} completed cycle recorded. After your next period, Luna can compare cycles and personalise the estimate instead of relying on your configured ${model.cycleLen}-day length.`,
        why: 'Rule: fewer than 2 completed cycles are available for averaging, so settings act as the fallback.'
      });
    }

    /* 11. Irregularity */
    if (stats.cycleSampleCount >= 3 && stats.variability >= 9) {
      add({
        id: 'high-variability',
        tone: 'lav',
        icon: 'cycle',
        title: 'Your cycles vary quite a bit',
        text: `Recent cycle lengths range from ${stats.minCycle} to ${stats.maxCycle} days. Predictions will be marked lower confidence, and you may want to track symptoms daily for a clearer picture.`,
        why: `Rule: the difference between your shortest and longest recent cycle is ${stats.variability} days (9 or more).`
      });
    }

    /* 12. Fertile window approaching */
    if (model.fertileWindows && model.fertileWindows.length) {
      const upcomingFertile = model.fertileWindows.find((w) => w.start > today);
      if (upcomingFertile) {
        const daysTo = LunaDate.diffDays(upcomingFertile.start, today);
        if (daysTo > 0 && daysTo <= 4) {
          add({
            id: 'fertile-soon',
            tone: 'sage',
            icon: 'flower',
            title: daysTo === 1 ? 'Estimated fertile window starts tomorrow' : `Estimated fertile window in ${daysTo} days`,
            text: `${LunaDate.medium(upcomingFertile.start)} to ${LunaDate.medium(upcomingFertile.end)}, with ovulation estimated around ${LunaDate.medium(upcomingFertile.ovulation)}. This is a calendar estimate only — not a measure of fertility and never a method of contraception.`,
            why: `Rule: the estimated fertile window begins within 4 days. It is calculated as ovulation ± days, where ovulation = next expected period minus your ${model.luteal}-day luteal phase.`
          });
        }
      }
    }

    /* 13. Journal missing today */
    if (Array.isArray(journalEntries) && journalEntries.length > 0 && !journalEntries.some((e) => e.date === today)) {
      add({
        id: 'journal-missing',
        tone: 'lav',
        icon: 'journal',
        title: 'No journal entry for today yet',
        text: 'A short entry — mood, energy, any symptoms — makes patterns visible later. It takes under a minute.',
        why: 'Rule: at least one journal entry exists, but none is dated today.',
        actions: [{ label: 'Write today’s entry', route: 'journal', primary: true }]
      });
    }

    /* 14. Hydration nudge */
    if (prefs && prefs.reminders && prefs.reminders.hydration && wellnessToday) {
      const goal = wellnessToday.waterGoal || prefs.waterGoal || 8;
      const water = wellnessToday.water || 0;
      if (water < goal && LunaDate.nowMinutes() < 21 * 60) {
        add({
          id: 'hydration',
          tone: 'lav',
          icon: 'droplet',
          title: `Water: ${water} of ${goal} glasses`,
          text: `You are ${goal - water} glass${goal - water === 1 ? '' : 'es'} from today's goal. Hydration reminders are on in Settings.`,
          why: `Rule: hydration reminders are enabled and today's logged water (${water}) is below the daily goal (${goal}).`,
          actions: [{ label: 'Add a glass', action: 'add-water' }]
        });
      }
    }

    /* 15. Medication doses outstanding */
    if (medsDue && medsDue.pending > 0) {
      add({
        id: 'meds-pending',
        tone: 'gold',
        icon: 'pill',
        title: `${medsDue.pending} medication dose${medsDue.pending === 1 ? '' : 's'} still unmarked`,
        text: 'Mark doses as taken in Wellness to keep your log accurate. This is a personal schedule you set — not medical advice.',
        why: `Rule: ${medsDue.pending} scheduled dose${medsDue.pending === 1 ? '' : 's'} before now are not marked as taken today.`,
        actions: [{ label: 'Open Wellness', route: 'wellness' }]
      });
    }

    /* 16. End date missing for a past period */
    if (stats.lastPeriod && !stats.lastPeriod.endDate && LunaDate.diffDays(today, stats.lastPeriod.startDate) > model.periodLen) {
      add({
        id: 'missing-end',
        tone: 'lav',
        icon: 'edit',
        title: 'A period has no end date',
        text: `The period that started ${LunaDate.medium(stats.lastPeriod.startDate)} is still open. Adding the last day keeps your average bleeding length accurate.`,
        why: 'Rule: the most recent period has no explicit end date and started more than your average bleed length ago.',
        actions: [{ label: 'Set end date', action: 'end-period' }]
      });
    }

    /* 17. Data completeness encouragement */
    if (stats.periods.length >= 2 && stats.cycleSampleCount >= 2 && journalEntries && journalEntries.length >= 5 && out.length === 0) {
      add({
        id: 'all-good',
        tone: 'sage',
        icon: 'check',
        title: 'Everything looks up to date',
        text: 'Your period, journal and wellness logs are current. Predictions will keep improving with each cycle you log.',
        why: `Rule: at least 2 cycles and 5 journal entries recorded, and no other rule matched today.`
      });
    }

    return out;
  }

  return {
    normalizePeriods,
    computeStats,
    confidenceFor,
    build,
    describeDay,
    annotateDay,
    describe,
    observations,
    findCycleStart,
    clamp,
    mean,
    median
  };
})();
