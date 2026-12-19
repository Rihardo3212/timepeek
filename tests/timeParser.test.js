const test = require('node:test');
const assert = require('node:assert/strict');
const Parser = require('../src/timeParser.js');

// Reference "now": 2026-12-19 15:35:00 UTC (17:35 UTC+2, 10:35 EST)
const WINTER_NOW = new Date('2026-12-19T15:35:00Z');
// Summer reference "now": 2026-07-19 15:00:00 UTC (11:00 EDT, 18:00 EEST)
const SUMMER_NOW = new Date('2026-07-19T15:00:00Z');

test('Screenshot example: "2pm EST / 7pm GMT" deduplicates and converts accurately', () => {
  const entries = Parser.parseSelection('2pm EST / 7pm GMT', WINTER_NOW);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].startDate.toISOString(), '2026-12-19T19:00:00.000Z');
  assert.deepEqual(entries[0].sources, ['2pm EST', '7pm GMT']);

  const fmt24 = Parser.formatEntry(entries[0], {
    now: WINTER_NOW,
    timeFormat: '24h',
    timeZone: 'Europe/Riga',
    locale: 'en-US',
  });
  assert.equal(fmt24.formattedTime, '21:00');
  assert.equal(fmt24.countdownText, 'in 3h 25m');
  assert.equal(fmt24.countdownState, 'future');
  assert.equal(fmt24.dayLabel, null);

  const fmt12 = Parser.formatEntry(entries[0], {
    now: WINTER_NOW,
    timeFormat: '12h',
    timeZone: 'Europe/Riga',
    locale: 'en-US',
  });
  assert.equal(fmt12.formattedTime, '9:00 PM');
});

test('Full tweet sentence parses cleanly without false date cues', () => {
  const entries = Parser.parseSelection('Tune in LIVE at 2pm EST / 7pm GMT !', WINTER_NOW);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].startDate.toISOString(), '2026-12-19T19:00:00.000Z');
});

test('Auto-detect spans merge "2pm EST / 7pm GMT" into one span', () => {
  const text = 'Tune in LIVE at 2pm EST / 7pm GMT !';
  const spans = Parser.findAutoDetectSpans(text, WINTER_NOW);
  assert.equal(spans.length, 1);
  assert.equal(spans[0].raw, '2pm EST / 7pm GMT');
  assert.equal(text.slice(spans[0].startIndex, spans[0].endIndex), '2pm EST / 7pm GMT');
});

test('Multiple distinct times in one selection stay separate', () => {
  const entries = Parser.parseSelection('Doors at 2pm EST, Finals at 5pm EST', WINTER_NOW);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].startDate.toISOString(), '2026-12-19T19:00:00.000Z');
  assert.equal(entries[1].startDate.toISOString(), '2026-12-19T22:00:00.000Z');
});

test('Time ranges: standard, shared meridiem, am-to-pm, and midnight rollover', () => {
  const r1 = Parser.parseSelection('2pm - 4pm EST', WINTER_NOW);
  assert.equal(r1.length, 1);
  assert.equal(r1[0].isRange, true);
  assert.equal(r1[0].startDate.toISOString(), '2026-12-19T19:00:00.000Z');
  assert.equal(r1[0].endDate.toISOString(), '2026-12-19T21:00:00.000Z');

  const r2 = Parser.parseSelection('2-4pm EST', WINTER_NOW);
  assert.equal(r2.length, 1);
  assert.equal(r2[0].startDate.toISOString(), '2026-12-19T19:00:00.000Z');
  assert.equal(r2[0].endDate.toISOString(), '2026-12-19T21:00:00.000Z');

  const r3 = Parser.parseSelection('11-1pm EST', WINTER_NOW);
  assert.equal(r3.length, 1);
  assert.equal(r3[0].startDate.toISOString(), '2026-12-19T16:00:00.000Z');
  assert.equal(r3[0].endDate.toISOString(), '2026-12-19T18:00:00.000Z');

  const r4 = Parser.parseSelection('11pm - 1am EST', WINTER_NOW);
  assert.equal(r4.length, 1);
  assert.equal(r4[0].startDate.toISOString(), '2026-12-20T04:00:00.000Z');
  assert.equal(r4[0].endDate.toISOString(), '2026-12-20T06:00:00.000Z');

  const r5 = Parser.parseSelection('14:00 - 16:30 CET', WINTER_NOW);
  assert.equal(r5.length, 1);
  assert.equal(r5[0].startDate.toISOString(), '2026-12-19T13:00:00.000Z');
  assert.equal(r5[0].endDate.toISOString(), '2026-12-19T15:30:00.000Z');
});

test('Range countdown states: future, live, past', () => {
  const [range] = Parser.parseSelection('10am - 12pm EST', WINTER_NOW);
  // 10am EST = 15:00 UTC, 12pm EST = 17:00 UTC; WINTER_NOW = 15:35 UTC (live!)
  const liveCd = Parser.formatCountdown(range, WINTER_NOW);
  assert.equal(liveCd.state, 'live');
  assert.equal(liveCd.text, 'live now · ends in 1h 25m');

  const futureCd = Parser.formatCountdown(range, new Date('2026-12-19T14:00:00Z'));
  assert.equal(futureCd.state, 'future');
  assert.equal(futureCd.text, 'starts in 1h');

  const pastCd = Parser.formatCountdown(range, new Date('2026-12-19T18:30:00Z'));
  assert.equal(pastCd.state, 'past');
  assert.equal(pastCd.text, 'ended 1h 30m ago');
});

test('Explicit UTC/GMT offsets and half-hour timezones', () => {
  assert.equal(
    Parser.parseSelection('14:00 UTC+2', WINTER_NOW)[0].startDate.toISOString(),
    '2026-12-19T12:00:00.000Z'
  );
  assert.equal(
    Parser.parseSelection('7pm GMT-4', WINTER_NOW)[0].startDate.toISOString(),
    '2026-12-19T23:00:00.000Z'
  );
  assert.equal(
    Parser.parseSelection('10:30 UTC+05:30', WINTER_NOW)[0].startDate.toISOString(),
    '2026-12-19T05:00:00.000Z'
  );
  assert.equal(
    Parser.parseSelection('9:30pm IST', WINTER_NOW)[0].startDate.toISOString(),
    '2026-12-19T16:00:00.000Z'
  );
});

test('DST-aware generic zones (ET, PT, UK) adjust between winter and summer', () => {
  // Winter: ET = UTC-5, PT = UTC-8, UK = UTC+0
  assert.equal(
    Parser.parseSelection('2pm ET', WINTER_NOW)[0].startDate.toISOString(),
    '2026-12-19T19:00:00.000Z'
  );
  assert.equal(
    Parser.parseSelection('2pm PT', WINTER_NOW)[0].startDate.toISOString(),
    '2026-12-19T22:00:00.000Z'
  );
  assert.equal(
    Parser.parseSelection('7pm UK', WINTER_NOW)[0].startDate.toISOString(),
    '2026-12-19T19:00:00.000Z'
  );

  // Summer: ET = UTC-4, PT = UTC-7, UK = UTC+1 (BST)
  assert.equal(
    Parser.parseSelection('2pm ET', SUMMER_NOW)[0].startDate.toISOString(),
    '2026-07-19T18:00:00.000Z'
  );
  assert.equal(
    Parser.parseSelection('2pm PT', SUMMER_NOW)[0].startDate.toISOString(),
    '2026-07-19T21:00:00.000Z'
  );
  assert.equal(
    Parser.parseSelection('7pm UK', SUMMER_NOW)[0].startDate.toISOString(),
    '2026-07-19T18:00:00.000Z'
  );
});

test('ISO-8601 timestamps parse accurately', () => {
  const iso1 = Parser.parseSelection('2026-12-19T19:00:00Z', WINTER_NOW);
  assert.equal(iso1.length, 1);
  assert.equal(iso1[0].startDate.toISOString(), '2026-12-19T19:00:00.000Z');

  const iso2 = Parser.parseSelection('2026-12-19T14:00:00-05:00', WINTER_NOW);
  assert.equal(iso2.length, 1);
  assert.equal(iso2[0].startDate.toISOString(), '2026-12-19T19:00:00.000Z');
});

test('Date cues work and avoid common English words like "sat" or "sun"', () => {
  const tmr = Parser.parseSelection('Tomorrow at 2pm EST', WINTER_NOW);
  assert.equal(tmr[0].startDate.toISOString(), '2026-12-20T19:00:00.000Z');

  const dec25 = Parser.parseSelection('Dec 25, 7pm GMT', WINTER_NOW);
  assert.equal(dec25[0].startDate.toISOString(), '2026-12-25T19:00:00.000Z');

  // WINTER_NOW is Saturday Dec 19, 2026. Lowercase "sun" in prose must NOT shift date to Sunday!
  const prose = Parser.parseSelection('The sun goes down around 5pm EST', WINTER_NOW);
  assert.equal(prose[0].startDate.toISOString(), '2026-12-19T22:00:00.000Z');

  // Capitalized "Sun" DOES shift to Sunday Dec 20
  const sunExplicit = Parser.parseSelection('Sun 5pm EST', WINTER_NOW);
  assert.equal(sunExplicit[0].startDate.toISOString(), '2026-12-20T22:00:00.000Z');
});

test('Midnight day-shift indicator shows Tomorrow when local date crosses midnight', () => {
  const [entry] = Parser.parseSelection('10pm EST', WINTER_NOW);
  // 10pm EST = 03:00 UTC on Dec 20 = 05:00 Europe/Riga on Dec 20 (Tomorrow!)
  const fmt = Parser.formatEntry(entry, {
    now: WINTER_NOW,
    timeFormat: '24h',
    timeZone: 'Europe/Riga',
    locale: 'en-US',
  });
  assert.equal(fmt.formattedTime, '05:00');
  assert.equal(fmt.dayLabel, 'Tomorrow');
});

test('Noon and midnight keywords work with timezones', () => {
  assert.equal(
    Parser.parseSelection('noon EST', WINTER_NOW)[0].startDate.toISOString(),
    '2026-12-19T17:00:00.000Z'
  );
  assert.equal(
    Parser.parseSelection('midnight GMT', WINTER_NOW)[0].startDate.toISOString(),
    '2026-12-19T00:00:00.000Z'
  );
});

test('False-positive resistance: rejects bare numbers, partial words, and times without timezone', () => {
  const negatives = [
    'Level 2 ET',
    'He scored 3 PT in the game',
    'Watch at 2:30 in the video',
    '2pm estimated arrival',
    'Total cost is $100',
    '123456',
    'hello world',
  ];
  for (const sample of negatives) {
    assert.deepEqual(Parser.parseSelection(sample, WINTER_NOW), [], `Should not match: "${sample}"`);
  }
});

test('Target timezone helpers: validation, manual override, and fallback to auto', () => {
  assert.equal(Parser.isValidTimeZone('Europe/Riga'), true);
  assert.equal(Parser.isValidTimeZone('UTC'), true);
  assert.equal(Parser.isValidTimeZone('Asia/Kolkata'), true);
  assert.equal(Parser.isValidTimeZone('auto'), false);
  assert.equal(Parser.isValidTimeZone('Mars/Olympus'), false);
  assert.equal(Parser.isValidTimeZone(''), false);

  assert.equal(Parser.resolveTargetTimeZone('auto'), undefined);
  assert.equal(Parser.resolveTargetTimeZone('Invalid/Zone'), undefined);
  assert.equal(Parser.resolveTargetTimeZone('Asia/Tokyo'), 'Asia/Tokyo');

  const tokyoInfo = Parser.getTimezoneInfo('Asia/Tokyo', WINTER_NOW);
  assert.equal(tokyoInfo.iana, 'Asia/Tokyo');
  assert.equal(tokyoInfo.utcOffset, 'UTC+9');
  assert.equal(tokyoInfo.isAuto, false);

  const indiaInfo = Parser.getTimezoneInfo('Asia/Kolkata', WINTER_NOW);
  assert.equal(indiaInfo.utcOffset, 'UTC+5:30');

  const autoInfo = Parser.getTimezoneInfo('auto', WINTER_NOW);
  assert.equal(autoInfo.isAuto, true);

  // Convert "2pm EST / 7pm GMT" (19:00 UTC) into manual target timezone Asia/Tokyo (04:00 Dec 20).
  // At WINTER_NOW (15:35 UTC = 00:35 Dec 20 in Tokyo), 04:00 is the same Tokyo day (no day badge).
  const [entry] = Parser.parseSelection('2pm EST / 7pm GMT', WINTER_NOW);
  const tokyoFmtSameDay = Parser.formatEntry(entry, {
    now: WINTER_NOW,
    timeFormat: '24h',
    timeZone: 'Asia/Tokyo',
    locale: 'en-US',
  });
  assert.equal(tokyoFmtSameDay.formattedTime, '04:00');
  assert.equal(tokyoFmtSameDay.dayLabel, null);

  // At 14:00 UTC (23:00 Dec 19 in Tokyo), 04:00 Dec 20 crosses midnight -> Tomorrow!
  const tokyoFmtNextDay = Parser.formatEntry(entry, {
    now: new Date('2026-12-19T14:00:00Z'),
    timeFormat: '24h',
    timeZone: 'Asia/Tokyo',
    locale: 'en-US',
  });
  assert.equal(tokyoFmtNextDay.formattedTime, '04:00');
  assert.equal(tokyoFmtNextDay.dayLabel, 'Tomorrow');

  // Convert into America/Los_Angeles (11:00 PST)
  const laFmt = Parser.formatEntry(entry, {
    now: WINTER_NOW,
    timeFormat: '24h',
    timeZone: 'America/Los_Angeles',
    locale: 'en-US',
  });
  assert.equal(laFmt.formattedTime, '11:00');

  // Invalid or 'auto' targetTimezone falls back safely without throwing
  assert.doesNotThrow(() => {
    Parser.formatEntry(entry, { now: WINTER_NOW, timeZone: 'auto' });
    Parser.formatEntry(entry, { now: WINTER_NOW, timeZone: 'Not/A_Zone' });
  });
});
