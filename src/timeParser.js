/**
 * TimePeek — Natural Time & Timezone Parser
 * Pure zero-dependency module compatible with browser content scripts, popup, and Node.js tests.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.TimePeekParser = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Fixed UTC offset abbreviations (in minutes)
  const FIXED_TZ_OFFSETS = {
    UTC: 0,
    GMT: 0,
    WET: 0,
    WEST: 60,
    BST: 60,     // British Summer Time
    CET: 60,
    CEST: 120,
    MEZ: 60,
    MESZ: 120,
    EET: 120,
    EEST: 180,
    MSK: 180,
    TRT: 180,
    GST: 240,
    IRST: 210,
    AFT: 270,
    PKT: 300,
    IST: 330,    // India Standard Time
    NPT: 345,
    ICT: 420,
    WIB: 420,
    WITA: 480,
    WIT: 540,
    SGT: 480,
    HKT: 480,
    PHT: 480,
    MYT: 480,
    AWST: 480,
    BJT: 480,
    JST: 540,
    KST: 540,
    ACST: 570,
    ACDT: 630,
    AEST: 600,
    AEDT: 660,
    NZST: 720,
    NZDT: 780,
    // Americas
    NST: -210,
    NDT: -150,
    AST: -240,
    ADT: -180,
    EST: -300,
    EDT: -240,
    CST: -360,
    CDT: -300,
    MST: -420,
    MDT: -360,
    PST: -480,
    PDT: -420,
    AKST: -540,
    AKDT: -480,
    HST: -600,
    HAST: -600,
    HADT: -540,
    BRT: -180,
    ART: -180,
    CLT: -240,
    CLST: -180,
    COT: -300,
    PET: -300,
    VET: -240,
    // Africa
    WAT: 60,
    CAT: 120,
    SAST: 120,
    EAT: 180,
  };

  // DST-aware generic abbreviations mapped to canonical IANA zones
  const IANA_TZ_ABBREVS = {
    ET: 'America/New_York',
    CT: 'America/Chicago',
    MT: 'America/Denver',
    PT: 'America/Los_Angeles',
    AKT: 'America/Anchorage',
    UK: 'Europe/London',
  };

  const ALL_ABBREVS = [
    ...Object.keys(FIXED_TZ_OFFSETS),
    ...Object.keys(IANA_TZ_ABBREVS),
  ].sort((a, b) => b.length - a.length); // longest first for regex alternation

  const ABBREV_ALT = ALL_ABBREVS.join('|');

  // Timezone token: explicit UTC/GMT offset, ISO-style +/-HH:MM, or known abbreviation
  const TZ_PATTERN = `(?:(?:UTC|GMT)\\s*[+-]\\s*\\d{1,2}(?::?\\d{2})?|[+-](?:0\\d|1[0-4]):[0-5]\\d|\\b(?:${ABBREV_ALT})\\b)`;

  // Single time token:
  // Either 12h with am/pm (e.g. "2pm", "2:30 pm", "2:30 p.m.")
  // OR 24h with colon (e.g. "14:00", "7:30", "19:00:00")
  // OR "noon" / "midnight"
  const TIME_CORE = `(?:(?:1[0-2]|0?[1-9])(?::[0-5]\\d)?(?::[0-5]\\d)?\\s*(?:a\\.?m\\.?|p\\.?m\\.?)|(?:2[0-3]|[01]?\\d):[0-5]\\d(?::[0-5]\\d)?|noon|midnight)`;

  // Time range with shared or individual meridiem + trailing timezone:
  // Examples: "2pm - 4pm EST", "2-4pm EST", "2:00 PM – 4:30 PM PST", "14:00-16:00 CET", "2pm to 5pm GMT"
  const RANGE_TIME_WITH_TZ_SOURCE =
    `(?<!\\w)(?:` +
      // Case A: "2-4pm EST" or "2:30 - 4:30pm EST" (start lacks am/pm, end has am/pm)
      `(?<rStartBare>(?:1[0-2]|0?[1-9])(?::[0-5]\\d)?)\\s*(?:-|–|—|\\bto\\b)\\s*(?<rEndMer>(?:1[0-2]|0?[1-9])(?::[0-5]\\d)?\\s*(?:a\\.?m\\.?|p\\.?m\\.?))` +
      `|` +
      // Case B: both sides are full time tokens ("2pm - 4pm EST", "14:00 - 16:00 CET")
      `(?<rStartFull>${TIME_CORE})\\s*(?:-|–|—|\\bto\\b)\\s*(?<rEndFull>${TIME_CORE})` +
    `)\\s*(?<rTz>${TZ_PATTERN})(?!\\w)`;

  // Single time + timezone:
  const SINGLE_TIME_WITH_TZ_SOURCE =
    `(?<!\\w)(?<sTime>${TIME_CORE})\\s*(?<sTz>${TZ_PATTERN})(?!\\w)`;

  // ISO-8601 timestamp:
  const ISO_TIMESTAMP_SOURCE =
    `(?<!\\w)(?<isoY>\\d{4})-(?<isoM>0[1-9]|1[0-2])-(?<isoD>0[1-9]|[12]\\d|3[01])[T ](?<isoH>[01]\\d|2[0-3]):(?<isoMin>[0-5]\\d)(?::(?<isoSec>[0-5]\\d))?(?:\\.\\d+)?(?<isoTz>Z|[+-](?:0\\d|1[0-4]):?[0-5]\\d)(?!\\w)`;

  // Combined master regex (ISO first, then Range, then Single)
  const MASTER_REGEX = new RegExp(
    `(?:${ISO_TIMESTAMP_SOURCE})|(?:${RANGE_TIME_WITH_TZ_SOURCE})|(?:${SINGLE_TIME_WITH_TZ_SOURCE})`,
    'gi'
  );

  // Month & weekday lookup tables for optional date context
  const MONTHS = {
    jan: 1, january: 1,
    feb: 2, february: 2,
    mar: 3, march: 3,
    apr: 4, april: 4,
    may: 5,
    jun: 6, june: 6,
    jul: 7, july: 7,
    aug: 8, august: 8,
    sep: 9, sept: 9, september: 9,
    oct: 10, october: 10,
    nov: 11, november: 11,
    dec: 12, december: 12,
  };

  const WEEKDAYS = {
    sun: 0, sunday: 0,
    mon: 1, monday: 1,
    tue: 2, tues: 2, tuesday: 2,
    wed: 3, wednesday: 3,
    thu: 4, thur: 4, thurs: 4, thursday: 4,
    fri: 5, friday: 5,
    sat: 6, saturday: 6,
  };

  /**
   * Parse a timezone token string into a normalized spec:
   * { type: 'offset', offsetMinutes: number, label: string }
   * or { type: 'iana', iana: string, label: string }
   */
  function parseTimezoneSpec(rawTz) {
    if (!rawTz) return null;
    const cleaned = rawTz.trim();
    const upper = cleaned.toUpperCase();

    if (upper === 'Z') {
      return { type: 'offset', offsetMinutes: 0, label: 'UTC' };
    }

    // Explicit UTC/GMT offset like "UTC+2", "GMT-05:30", "UTC -5", "GMT+0530"
    const utcOffsetMatch = upper.match(/^(UTC|GMT)\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?$/);
    if (utcOffsetMatch) {
      const base = utcOffsetMatch[1];
      const sign = utcOffsetMatch[2] === '-' ? -1 : 1;
      const hours = parseInt(utcOffsetMatch[3], 10);
      const mins = utcOffsetMatch[4] ? parseInt(utcOffsetMatch[4], 10) : 0;
      if (hours > 14 || mins >= 60) return null;
      const offsetMinutes = sign * (hours * 60 + mins);
      const label = mins
        ? `${base}${utcOffsetMatch[2]}${hours}:${String(mins).padStart(2, '0')}`
        : `${base}${utcOffsetMatch[2]}${hours}`;
      return { type: 'offset', offsetMinutes, label };
    }

    // Bare numeric offset like "+02:00", "-05:00", "+0530"
    const bareOffsetMatch = cleaned.match(/^([+-])(\d{2}):?(\d{2})$/);
    if (bareOffsetMatch) {
      const sign = bareOffsetMatch[1] === '-' ? -1 : 1;
      const hours = parseInt(bareOffsetMatch[2], 10);
      const mins = parseInt(bareOffsetMatch[3], 10);
      if (hours > 14 || mins >= 60) return null;
      const offsetMinutes = sign * (hours * 60 + mins);
      const label = `UTC${bareOffsetMatch[1]}${bareOffsetMatch[2]}:${bareOffsetMatch[3]}`;
      return { type: 'offset', offsetMinutes, label };
    }

    if (Object.prototype.hasOwnProperty.call(FIXED_TZ_OFFSETS, upper)) {
      return {
        type: 'offset',
        offsetMinutes: FIXED_TZ_OFFSETS[upper],
        label: upper,
      };
    }

    if (Object.prototype.hasOwnProperty.call(IANA_TZ_ABBREVS, upper)) {
      return {
        type: 'iana',
        iana: IANA_TZ_ABBREVS[upper],
        label: upper,
      };
    }

    return null;
  }

  /**
   * Parse a single time string (e.g. "2pm", "14:30", "12:15 a.m.", "noon")
   * Returns { hour: 0-23, minute: 0-59, second: 0-59, meridiem: 'am'|'pm'|null } or null
   */
  function parseClockTime(rawTime, fallbackMeridiem) {
    if (!rawTime) return null;
    const s = rawTime.trim().toLowerCase();

    if (s === 'noon') {
      return { hour: 12, minute: 0, second: 0, meridiem: 'pm' };
    }
    if (s === 'midnight') {
      return { hour: 0, minute: 0, second: 0, meridiem: 'am' };
    }

    const m = s.match(/^(\d{1,2})(?::(\d{2}))?(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?$/);
    if (!m) return null;

    let hour = parseInt(m[1], 10);
    const minute = m[2] ? parseInt(m[2], 10) : 0;
    const second = m[3] ? parseInt(m[3], 10) : 0;
    const merRaw = m[4] ? m[4].replace(/\./g, '') : fallbackMeridiem || null;

    if (minute > 59 || second > 59) return null;

    if (merRaw) {
      if (hour < 1 || hour > 12) return null;
      if (merRaw === 'am') {
        hour = hour === 12 ? 0 : hour;
      } else if (merRaw === 'pm') {
        hour = hour === 12 ? 12 : hour + 12;
      }
      return { hour, minute, second, meridiem: merRaw };
    } else {
      if (hour > 23) return null;
      return { hour, minute, second, meridiem: null };
    }
  }

  /**
   * Get the UTC offset in minutes of an IANA timezone at a given UTC Date.
   */
  function getIanaOffsetMinutes(ianaZone, utcDate) {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: ianaZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    const parts = {};
    for (const p of dtf.formatToParts(utcDate)) {
      if (p.type !== 'literal') parts[p.type] = Number(p.value);
    }
    const asUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour === 24 ? 0 : parts.hour,
      parts.minute,
      parts.second
    );
    const utcTrunc = Math.floor(utcDate.getTime() / 1000) * 1000;
    return Math.round((asUtc - utcTrunc) / 60000);
  }

  /**
   * Get calendar Y/M/D/dayOfWeek of `now` in the given timezone spec.
   */
  function getCalendarDateInTz(now, tzSpec) {
    if (tzSpec.type === 'offset') {
      const shifted = new Date(now.getTime() + tzSpec.offsetMinutes * 60000);
      return {
        year: shifted.getUTCFullYear(),
        month: shifted.getUTCMonth() + 1,
        day: shifted.getUTCDate(),
        dayOfWeek: shifted.getUTCDay(),
      };
    }
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: tzSpec.iana,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
    });
    const parts = {};
    for (const p of dtf.formatToParts(now)) {
      if (p.type !== 'literal') parts[p.type] = p.value;
    }
    return {
      year: Number(parts.year),
      month: Number(parts.month),
      day: Number(parts.day),
      dayOfWeek: WEEKDAYS[parts.weekday.toLowerCase().slice(0, 3)] ?? 0,
    };
  }

  /**
   * Convert a wall-clock date+time in a given tzSpec to a UTC Date.
   */
  function zonedDateTimeToUtc(year, month, day, hour, minute, second, tzSpec) {
    const naiveUtcMs = Date.UTC(year, month - 1, day, hour, minute, second);
    if (tzSpec.type === 'offset') {
      return new Date(naiveUtcMs - tzSpec.offsetMinutes * 60000);
    }
    const off1 = getIanaOffsetMinutes(tzSpec.iana, new Date(naiveUtcMs));
    const guess2 = new Date(naiveUtcMs - off1 * 60000);
    const off2 = getIanaOffsetMinutes(tzSpec.iana, guess2);
    return new Date(naiveUtcMs - off2 * 60000);
  }

  /**
   * Add calendar days to { year, month, day } safely.
   */
  function addCalendarDays(cal, deltaDays) {
    const d = new Date(Date.UTC(cal.year, cal.month - 1, cal.day + deltaDays));
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
    };
  }

  /**
   * Look for optional date context in surrounding text (e.g. "tomorrow", "Dec 20", "Friday").
   * Returns a resolver function (baseCal) => { year, month, day, hasExplicitDate: boolean } or null.
   */
  function extractDateCue(text) {
    if (!text) return null;

    // 1. Relative day words
    if (/\btomorrow\b/i.test(text)) {
      return (baseCal) => ({ ...addCalendarDays(baseCal, 1), hasExplicitDate: true });
    }
    if (/\byesterday\b/i.test(text)) {
      return (baseCal) => ({ ...addCalendarDays(baseCal, -1), hasExplicitDate: true });
    }
    if (/\btoday\b|\btonight\b/i.test(text)) {
      return (baseCal) => ({ year: baseCal.year, month: baseCal.month, day: baseCal.day, hasExplicitDate: false });
    }

    // 2. Explicit Month Day(, Year) e.g. "Dec 20", "December 20th, 2026"
    const monthNames = Object.keys(MONTHS).join('|');
    const mdRe = new RegExp(`\\b(${monthNames})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?\\b`, 'i');
    const mdMatch = text.match(mdRe);
    if (mdMatch) {
      const month = MONTHS[mdMatch[1].toLowerCase()];
      const day = parseInt(mdMatch[2], 10);
      const explicitYear = mdMatch[3] ? parseInt(mdMatch[3], 10) : null;
      if (day >= 1 && day <= 31) {
        return (baseCal) => ({
          year: explicitYear || baseCal.year,
          month,
          day,
          hasExplicitDate: true,
        });
      }
    }

    // 3. Day Month (Year) e.g. "20 Dec", "20th December 2026"
    const dmRe = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthNames})\\.?(?:,?\\s*(\\d{4}))?\\b`, 'i');
    const dmMatch = text.match(dmRe);
    if (dmMatch) {
      const day = parseInt(dmMatch[1], 10);
      const month = MONTHS[dmMatch[2].toLowerCase()];
      const explicitYear = dmMatch[3] ? parseInt(dmMatch[3], 10) : null;
      if (day >= 1 && day <= 31) {
        return (baseCal) => ({
          year: explicitYear || baseCal.year,
          month,
          day,
          hasExplicitDate: true,
        });
      }
    }

    // 4. Weekday name e.g. "Friday", "next Monday", "Sat"
    // Full weekday names match case-insensitively; 3-4 letter abbreviations require leading uppercase
    // to avoid matching common words like "sun" or "sat".
    const fullWeekdays = 'sunday|monday|tuesday|wednesday|thursday|friday|saturday';
    const shortWeekdays = 'Sun|Mon|Tue|Tues|Wed|Thu|Thur|Thurs|Fri|Sat';
    const wdFullMatch = text.match(new RegExp(`\\b(?:(next)\\s+)?(${fullWeekdays})\\b`, 'i'));
    const wdShortMatch = !wdFullMatch
      ? text.match(new RegExp(`\\b(?:(next)\\s+)?(${shortWeekdays})\\.?\\b`))
      : null;
    const wdMatch = wdFullMatch || wdShortMatch;
    if (wdMatch) {
      const isNext = Boolean(wdMatch[1]);
      const targetDow = WEEKDAYS[wdMatch[2].toLowerCase()];
      return (baseCal) => {
        let delta = (targetDow - baseCal.dayOfWeek + 7) % 7;
        if (delta === 0 && isNext) delta = 7;
        return { ...addCalendarDays(baseCal, delta), hasExplicitDate: true };
      };
    }

    return null;
  }

  /**
   * Parse all individual raw matches in `text` with character offsets.
   * Useful for both highlight conversion and auto-detect page scanning.
   */
  function findRawMatches(text, now = new Date(), options = {}) {
    if (!text || typeof text !== 'string') return [];

    const dateCue = options.useDateContext !== false ? extractDateCue(text) : null;
    const matches = [];
    const re = new RegExp(MASTER_REGEX.source, 'gi');
    let m;

    while ((m = re.exec(text)) !== null) {
      const raw = m[0];
      const startIndex = m.index;
      const endIndex = m.index + raw.length;
      const g = m.groups || {};

      // 1. ISO timestamp
      if (g.isoY) {
        const tzSpec = parseTimezoneSpec(g.isoTz);
        if (!tzSpec) continue;
        const year = parseInt(g.isoY, 10);
        const month = parseInt(g.isoM, 10);
        const day = parseInt(g.isoD, 10);
        const hour = parseInt(g.isoH, 10);
        const minute = parseInt(g.isoMin, 10);
        const second = g.isoSec ? parseInt(g.isoSec, 10) : 0;
        const utcDate = zonedDateTimeToUtc(year, month, day, hour, minute, second, tzSpec);
        matches.push({
          raw,
          startIndex,
          endIndex,
          isRange: false,
          startDate: utcDate,
          endDate: null,
          sourceTz: tzSpec.label,
          hasExplicitDate: true,
        });
        continue;
      }

      // 2. Time range
      if (g.rTz) {
        const tzSpec = parseTimezoneSpec(g.rTz);
        if (!tzSpec) continue;

        let startClock;
        let endClock;
        if (g.rStartBare && g.rEndMer) {
          endClock = parseClockTime(g.rEndMer);
          if (!endClock) continue;
          startClock = parseClockTime(g.rStartBare, endClock.meridiem);
          if (!startClock) continue;
          // Handle "11-1pm" -> 11am to 1pm
          const bareHour = parseInt(g.rStartBare.split(':')[0], 10);
          const endHour12 = parseInt(g.rEndMer.split(/[:\s]/)[0], 10);
          if (bareHour > endHour12 && bareHour !== 12) {
            const flippedMer = endClock.meridiem === 'pm' ? 'am' : 'pm';
            startClock = parseClockTime(g.rStartBare, flippedMer);
          }
        } else {
          startClock = parseClockTime(g.rStartFull);
          endClock = parseClockTime(g.rEndFull);
        }

        if (!startClock || !endClock) continue;

        const baseCal = getCalendarDateInTz(now, tzSpec);
        const targetCal = dateCue ? dateCue(baseCal) : { ...baseCal, hasExplicitDate: false };
        const startDate = zonedDateTimeToUtc(
          targetCal.year,
          targetCal.month,
          targetCal.day,
          startClock.hour,
          startClock.minute,
          startClock.second,
          tzSpec
        );
        let endDate = zonedDateTimeToUtc(
          targetCal.year,
          targetCal.month,
          targetCal.day,
          endClock.hour,
          endClock.minute,
          endClock.second,
          tzSpec
        );
        // If end <= start, assume range crosses midnight into next day
        if (endDate.getTime() <= startDate.getTime()) {
          const nextCal = addCalendarDays(targetCal, 1);
          endDate = zonedDateTimeToUtc(
            nextCal.year,
            nextCal.month,
            nextCal.day,
            endClock.hour,
            endClock.minute,
            endClock.second,
            tzSpec
          );
        }

        matches.push({
          raw,
          startIndex,
          endIndex,
          isRange: true,
          startDate,
          endDate,
          sourceTz: tzSpec.label,
          hasExplicitDate: targetCal.hasExplicitDate,
        });
        continue;
      }

      // 3. Single time + timezone
      if (g.sTime && g.sTz) {
        const tzSpec = parseTimezoneSpec(g.sTz);
        if (!tzSpec) continue;
        const clock = parseClockTime(g.sTime);
        if (!clock) continue;

        const baseCal = getCalendarDateInTz(now, tzSpec);
        const targetCal = dateCue ? dateCue(baseCal) : { ...baseCal, hasExplicitDate: false };
        const utcDate = zonedDateTimeToUtc(
          targetCal.year,
          targetCal.month,
          targetCal.day,
          clock.hour,
          clock.minute,
          clock.second,
          tzSpec
        );

        matches.push({
          raw,
          startIndex,
          endIndex,
          isRange: false,
          startDate: utcDate,
          endDate: null,
          sourceTz: tzSpec.label,
          hasExplicitDate: targetCal.hasExplicitDate,
        });
      }
    }

    return matches;
  }

  /**
   * Merge adjacent compound expressions like "2pm EST / 7pm GMT" or "2pm EST (7pm GMT)"
   * into single spans for auto-detect underlining.
   */
  function findAutoDetectSpans(text, now = new Date()) {
    const rawMatches = findRawMatches(text, now, { useDateContext: false });
    if (rawMatches.length <= 1) {
      return rawMatches.map((item) => ({
        startIndex: item.startIndex,
        endIndex: item.endIndex,
        raw: item.raw,
        items: [item],
      }));
    }

    const spans = [];
    let current = {
      startIndex: rawMatches[0].startIndex,
      endIndex: rawMatches[0].endIndex,
      items: [rawMatches[0]],
    };

    for (let i = 1; i < rawMatches.length; i++) {
      const next = rawMatches[i];
      const between = text.slice(current.endIndex, next.startIndex);
      // Join if separated only by "/", "|", ",", "or", "(", ")" and whitespace
      if (/^[\s/|(),-]*(\bor\b)?[\s/|(),-]*$/i.test(between) && between.length <= 8) {
        current.endIndex = next.endIndex;
        current.items.push(next);
      } else {
        current.raw = text.slice(current.startIndex, current.endIndex);
        spans.push(current);
        current = {
          startIndex: next.startIndex,
          endIndex: next.endIndex,
          items: [next],
        };
      }
    }
    // Include trailing closing paren if opening paren was inside
    const after = text[current.endIndex];
    if (after === ')' && text.slice(current.startIndex, current.endIndex).includes('(')) {
      current.endIndex += 1;
    }
    current.raw = text.slice(current.startIndex, current.endIndex);
    spans.push(current);

    return spans;
  }

  /**
   * Parse highlighted/input text and deduplicate identical UTC instants
   * (e.g. "2pm EST / 7pm GMT" -> single converted entry with combined source label).
   */
  function parseSelection(text, now = new Date()) {
    const rawMatches = findRawMatches(text, now, { useDateContext: true });
    if (rawMatches.length === 0) return [];

    const grouped = [];
    const keyMap = new Map();

    for (const item of rawMatches) {
      const key = item.isRange
        ? `R:${item.startDate.getTime()}-${item.endDate.getTime()}`
        : `S:${item.startDate.getTime()}`;

      if (keyMap.has(key)) {
        const existing = keyMap.get(key);
        if (!existing.sources.includes(item.raw)) {
          existing.sources.push(item.raw);
        }
        if (!existing.sourceTzs.includes(item.sourceTz)) {
          existing.sourceTzs.push(item.sourceTz);
        }
        existing.hasExplicitDate = existing.hasExplicitDate || item.hasExplicitDate;
      } else {
        const entry = {
          isRange: item.isRange,
          startDate: item.startDate,
          endDate: item.endDate,
          sources: [item.raw],
          sourceTzs: [item.sourceTz],
          hasExplicitDate: item.hasExplicitDate,
        };
        keyMap.set(key, entry);
        grouped.push(entry);
      }
    }

    return grouped;
  }

  /**
   * Format a relative countdown string between `now` and `targetDate` (or range).
   */
  function formatCountdown(entry, now = new Date()) {
    const formatDuration = (absMs) => {
      const totalMins = Math.round(absMs / 60000);
      if (totalMins < 1) return null;
      const days = Math.floor(totalMins / 1440);
      const hours = Math.floor((totalMins % 1440) / 60);
      const mins = totalMins % 60;

      if (days > 0) {
        return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
      }
      if (hours > 0) {
        return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
      }
      return `${mins}m`;
    };

    if (entry.isRange && entry.endDate) {
      const startDiff = entry.startDate.getTime() - now.getTime();
      const endDiff = entry.endDate.getTime() - now.getTime();

      if (startDiff > 30000) {
        const dur = formatDuration(startDiff);
        return { text: dur ? `starts in ${dur}` : 'starting now', state: 'future' };
      }
      if (endDiff >= -30000) {
        const dur = formatDuration(Math.max(0, endDiff));
        return { text: dur ? `live now · ends in ${dur}` : 'ending now', state: 'live' };
      }
      const dur = formatDuration(Math.abs(endDiff));
      return { text: dur ? `ended ${dur} ago` : 'just ended', state: 'past' };
    }

    const diffMs = entry.startDate.getTime() - now.getTime();
    if (Math.abs(diffMs) < 30000) {
      return { text: 'now', state: 'live' };
    }
    const dur = formatDuration(Math.abs(diffMs));
    if (!dur) return { text: 'now', state: 'live' };

    return diffMs > 0
      ? { text: `in ${dur}`, state: 'future' }
      : { text: `${dur} ago`, state: 'past' };
  }

  /**
   * Compute day difference between two Dates in a given local timezone (or browser default).
   */
  function getLocalDayDelta(targetDate, now, timeZone) {
    const opts = {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      ...(timeZone ? { timeZone } : {}),
    };
    const toDayUtc = (d) => {
      const parts = {};
      for (const p of new Intl.DateTimeFormat('en-US', opts).formatToParts(d)) {
        if (p.type !== 'literal') parts[p.type] = Number(p.value);
      }
      return Date.UTC(parts.year, parts.month - 1, parts.day);
    };
    return Math.round((toDayUtc(targetDate) - toDayUtc(now)) / 86400000);
  }

  /**
   * Check whether a string is a valid IANA timezone identifier (excluding 'auto').
   */
  function isValidTimeZone(tz) {
    if (!tz || typeof tz !== 'string' || tz === 'auto') return false;
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Resolve a targetTimezone setting ('auto' or IANA zone) into a safe timeZone option
   * for Intl.DateTimeFormat (undefined means browser auto-detected local timezone).
   */
  function resolveTargetTimeZone(targetTimezone) {
    return isValidTimeZone(targetTimezone) ? targetTimezone : undefined;
  }

  /**
   * Format an offset in minutes as "UTC+2", "UTC-5", "UTC+5:30", "UTC+0".
   */
  function formatUtcOffsetMinutes(offsetMins) {
    const sign = offsetMins >= 0 ? '+' : '-';
    const absMins = Math.abs(offsetMins);
    const h = Math.floor(absMins / 60);
    const m = absMins % 60;
    return m ? `UTC${sign}${h}:${String(m).padStart(2, '0')}` : `UTC${sign}${h}`;
  }

  /**
   * Format a converted entry into ready-to-render strings for the target (or local) timezone.
   */
  function formatEntry(entry, options = {}) {
    const now = options.now || new Date();
    const formatMode = options.timeFormat || 'auto'; // 'auto' | '12h' | '24h'
    const timeZone = resolveTargetTimeZone(options.timeZone); // undefined = browser local timezone
    const locale = options.locale; // undefined = browser locale

    const timeOpts = {
      hour: 'numeric',
      minute: '2-digit',
      ...(timeZone ? { timeZone } : {}),
    };
    if (formatMode === '12h') {
      timeOpts.hour12 = true;
    } else if (formatMode === '24h') {
      timeOpts.hour12 = false;
      timeOpts.hourCycle = 'h23';
    }

    const timeFmt = new Intl.DateTimeFormat(locale, timeOpts);
    const startTimeStr = timeFmt.format(entry.startDate);
    const formattedTime = entry.isRange && entry.endDate
      ? `${startTimeStr} – ${timeFmt.format(entry.endDate)}`
      : startTimeStr;

    // Day label if different from today or if explicit date was provided
    const dayDelta = getLocalDayDelta(entry.startDate, now, timeZone);
    let dayLabel = null;
    if (dayDelta === 1) {
      dayLabel = 'Tomorrow';
    } else if (dayDelta === -1) {
      dayLabel = 'Yesterday';
    } else if (dayDelta !== 0 || entry.hasExplicitDate) {
      if (dayDelta === 0) {
        dayLabel = 'Today';
      } else {
        dayLabel = new Intl.DateTimeFormat(locale, {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
          ...(timeZone ? { timeZone } : {}),
        }).format(entry.startDate);
      }
    }

    // Target timezone short name (e.g. EET, GMT+2, PST)
    const tzNamePart = new Intl.DateTimeFormat(locale, {
      timeZoneName: 'short',
      ...(timeZone ? { timeZone } : {}),
    })
      .formatToParts(entry.startDate)
      .find((p) => p.type === 'timeZoneName');
    const localTzLabel = tzNamePart ? tzNamePart.value : 'Local';

    const countdown = formatCountdown(entry, now);

    return {
      formattedTime,
      dayLabel,
      localTzLabel,
      countdownText: countdown.text,
      countdownState: countdown.state,
      sourceLabel: entry.sources.join(' / '),
      isRange: entry.isRange,
    };
  }

  /**
   * Return human-readable summary of either the auto-detected local timezone
   * or a manually chosen IANA timezone.
   */
  function getTimezoneInfo(targetTimezone = 'auto', now = new Date()) {
    const resolved = resolveTargetTimeZone(targetTimezone);
    if (resolved) {
      const offsetMinutes = getIanaOffsetMinutes(resolved, now);
      return {
        iana: resolved,
        offsetMinutes,
        utcOffset: formatUtcOffsetMinutes(offsetMinutes),
        isAuto: false,
      };
    }
    const iana = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
    const offsetMinutes = -now.getTimezoneOffset();
    return {
      iana,
      offsetMinutes,
      utcOffset: formatUtcOffsetMinutes(offsetMinutes),
      isAuto: true,
    };
  }

  /**
   * Return human-readable summary of the browser's auto-detected local timezone.
   */
  function getLocalTimezoneInfo(now = new Date()) {
    return getTimezoneInfo('auto', now);
  }

  return {
    parseTimezoneSpec,
    parseClockTime,
    findRawMatches,
    findAutoDetectSpans,
    parseSelection,
    formatCountdown,
    formatEntry,
    isValidTimeZone,
    resolveTargetTimeZone,
    formatUtcOffsetMinutes,
    getTimezoneInfo,
    getLocalTimezoneInfo,
  };
});
