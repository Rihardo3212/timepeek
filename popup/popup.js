/**
 * TimePeek — Popup Controller
 */
(function () {
  'use strict';

  const Parser = globalThis.TimePeekParser;
  const DEFAULT_SETTINGS = {
    enabled: true,
    autoDetect: false,
    timeFormat: 'auto',
    showCountdown: true,
    targetTimezone: 'auto',
  };

  // Fallback list if Intl.supportedValuesOf is unavailable
  const FALLBACK_TIMEZONES = [
    'UTC',
    'Europe/London', 'Europe/Dublin', 'Europe/Lisbon', 'Europe/Paris', 'Europe/Berlin',
    'Europe/Amsterdam', 'Europe/Madrid', 'Europe/Rome', 'Europe/Warsaw', 'Europe/Stockholm',
    'Europe/Riga', 'Europe/Tallinn', 'Europe/Vilnius', 'Europe/Helsinki', 'Europe/Athens',
    'Europe/Bucharest', 'Europe/Kyiv', 'Europe/Istanbul', 'Europe/Moscow',
    'America/New_York', 'America/Toronto', 'America/Chicago', 'America/Denver',
    'America/Los_Angeles', 'America/Vancouver', 'America/Anchorage', 'Pacific/Honolulu',
    'America/Mexico_City', 'America/Sao_Paulo', 'America/Argentina/Buenos_Aires',
    'Asia/Dubai', 'Asia/Kolkata', 'Asia/Bangkok', 'Asia/Singapore', 'Asia/Hong_Kong',
    'Asia/Shanghai', 'Asia/Tokyo', 'Asia/Seoul',
    'Australia/Perth', 'Australia/Adelaide', 'Australia/Sydney', 'Pacific/Auckland',
    'Africa/Cairo', 'Africa/Johannesburg', 'Africa/Lagos',
  ];

  const REGION_ORDER = [
    'Europe',
    'America',
    'Asia',
    'Australia',
    'Pacific',
    'Africa',
    'Atlantic',
    'Indian',
    'Antarctica',
    'Arctic',
  ];

  let currentSettings = { ...DEFAULT_SETTINGS };
  let allTimezonesPopulated = false;

  const tzInfoEl = document.getElementById('tzInfo');
  const settingsPanel = document.getElementById('settingsPanel');
  const toggleEnabled = document.getElementById('toggleEnabled');
  const toggleAutoDetect = document.getElementById('toggleAutoDetect');
  const toggleCountdown = document.getElementById('toggleCountdown');
  const segBtns = Array.from(document.querySelectorAll('.seg-btn'));
  const selectTimezone = document.getElementById('selectTimezone');
  const resetTimezoneBtn = document.getElementById('resetTimezone');
  const quickInput = document.getElementById('quickInput');
  const quickResult = document.getElementById('quickResult');

  function getStorageArea() {
    if (typeof chrome !== 'undefined' && chrome.storage) {
      return chrome.storage.sync || chrome.storage.local;
    }
    return null;
  }

  function formatCityLabel(iana) {
    const parts = iana.split('/');
    if (parts.length <= 1) return iana.replace(/_/g, ' ');
    const city = parts[parts.length - 1].replace(/_/g, ' ');
    if (parts.length === 2) return city;
    const sub = parts.slice(1, -1).join(' / ').replace(/_/g, ' ');
    return `${city} (${sub})`;
  }

  function initAutoOption() {
    if (!Parser || !selectTimezone) return;
    const detected = Parser.getLocalTimezoneInfo(new Date());
    const autoOpt = selectTimezone.querySelector('option[value="auto"]');
    const label = `Auto-detect (${detected.iana} · ${detected.utcOffset})`;
    if (autoOpt) {
      autoOpt.textContent = label;
    } else {
      const opt = document.createElement('option');
      opt.value = 'auto';
      opt.textContent = label;
      selectTimezone.appendChild(opt);
    }
  }

  function populateAllTimezones() {
    if (allTimezonesPopulated || !Parser || !selectTimezone) return;
    allTimezonesPopulated = true;

    const now = new Date();
    const detected = Parser.getLocalTimezoneInfo(now);
    const prevValue = selectTimezone.value || 'auto';
    const frag = document.createDocumentFragment();

    // 1. Auto-detect option
    const autoOpt = document.createElement('option');
    autoOpt.value = 'auto';
    autoOpt.textContent = `Auto-detect (${detected.iana} · ${detected.utcOffset})`;
    frag.appendChild(autoOpt);

    // 2. UTC option
    const utcGroup = document.createElement('optgroup');
    utcGroup.label = 'Universal';
    const utcOpt = document.createElement('option');
    utcOpt.value = 'UTC';
    utcOpt.textContent = 'UTC (UTC+0)';
    utcGroup.appendChild(utcOpt);
    frag.appendChild(utcGroup);

    // 3. All supported IANA zones grouped by region
    let allZones;
    try {
      allZones = typeof Intl.supportedValuesOf === 'function'
        ? Intl.supportedValuesOf('timeZone')
        : FALLBACK_TIMEZONES;
    } catch {
      allZones = FALLBACK_TIMEZONES;
    }

    const byRegion = new Map();
    for (const tz of allZones) {
      if (tz === 'UTC' || tz === 'Etc/UTC' || tz.startsWith('Etc/')) continue;
      const slash = tz.indexOf('/');
      if (slash === -1) continue;
      const region = tz.slice(0, slash);
      if (!byRegion.has(region)) byRegion.set(region, []);
      const info = Parser.getTimezoneInfo(tz, now);
      const cityLabel = formatCityLabel(tz);
      byRegion.get(region).push({
        value: tz,
        cityLabel,
        label: `${cityLabel} (${info.utcOffset})`,
      });
    }

    // Put detected region first for convenience
    const detectedRegion = detected.iana.includes('/') ? detected.iana.split('/')[0] : null;
    const orderedRegions = Array.from(byRegion.keys()).sort((a, b) => {
      if (a === detectedRegion) return -1;
      if (b === detectedRegion) return 1;
      const ia = REGION_ORDER.indexOf(a);
      const ib = REGION_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });

    for (const region of orderedRegions) {
      const items = byRegion.get(region);
      items.sort((a, b) => a.cityLabel.localeCompare(b.cityLabel));
      const group = document.createElement('optgroup');
      group.label = region;
      for (const item of items) {
        const opt = document.createElement('option');
        opt.value = item.value;
        opt.textContent = item.label;
        group.appendChild(opt);
      }
      frag.appendChild(group);
    }

    selectTimezone.textContent = '';
    selectTimezone.appendChild(frag);

    // Preserve active selection (adding fallback option if legacy/alias zone)
    if (prevValue !== 'auto' && !Array.from(selectTimezone.options).some((o) => o.value === prevValue)) {
      const info = Parser.getTimezoneInfo(prevValue, now);
      const opt = document.createElement('option');
      opt.value = prevValue;
      opt.textContent = `${formatCityLabel(prevValue)} (${info.utcOffset})`;
      selectTimezone.appendChild(opt);
    }
    selectTimezone.value = prevValue;
  }

  function updateHeaderTimezone() {
    if (!Parser || !tzInfoEl) return;
    const info = Parser.getTimezoneInfo(currentSettings.targetTimezone, new Date());
    const prefix = info.isAuto ? 'Auto' : 'Manual';
    tzInfoEl.textContent = `${prefix} · ${info.iana} (${info.utcOffset})`;
  }

  function saveSettings(partial) {
    currentSettings = { ...currentSettings, ...partial };
    syncUi();
    renderQuickConvert();
    const area = getStorageArea();
    if (area) {
      area.set(partial);
    }
  }

  function syncUi() {
    toggleEnabled.checked = Boolean(currentSettings.enabled);
    toggleAutoDetect.checked = Boolean(currentSettings.autoDetect);
    toggleCountdown.checked = Boolean(currentSettings.showCountdown);
    settingsPanel.classList.toggle('is-disabled', !currentSettings.enabled);

    for (const btn of segBtns) {
      const isActive = btn.dataset.format === currentSettings.timeFormat;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-checked', String(isActive));
    }

    const tzVal = Parser && Parser.isValidTimeZone(currentSettings.targetTimezone)
      ? currentSettings.targetTimezone
      : 'auto';

    // If a valid stored zone isn't in the dropdown yet (e.g. before deferred load or legacy alias), add it cleanly
    if (tzVal !== 'auto' && !Array.from(selectTimezone.options).some((o) => o.value === tzVal)) {
      const info = Parser.getTimezoneInfo(tzVal, new Date());
      const opt = document.createElement('option');
      opt.value = tzVal;
      opt.textContent = `${formatCityLabel(tzVal)} (${info.utcOffset})`;
      selectTimezone.appendChild(opt);
    }

    selectTimezone.value = tzVal;
    resetTimezoneBtn.hidden = tzVal === 'auto';
    updateHeaderTimezone();
  }

  function renderQuickConvert() {
    if (!Parser) return;
    const text = quickInput.value.trim();
    quickResult.textContent = '';

    if (!text) {
      quickResult.classList.add('is-empty');
      quickResult.textContent = 'Highlight any time on a webpage or type one above.';
      return;
    }

    const entries = Parser.parseSelection(text, new Date());
    if (entries.length === 0) {
      quickResult.classList.add('is-empty');
      quickResult.textContent = 'No time with timezone detected yet (e.g. 2pm EST).';
      return;
    }

    quickResult.classList.remove('is-empty');
    const now = new Date();

    for (const entry of entries.slice(0, 4)) {
      const f = Parser.formatEntry(entry, {
        now,
        timeFormat: currentSettings.timeFormat,
        timeZone: currentSettings.targetTimezone,
      });

      const item = document.createElement('div');
      item.className = 'res-item';

      const left = document.createElement('div');
      left.className = 'res-left';

      const timeEl = document.createElement('span');
      timeEl.className = 'res-time';
      timeEl.textContent = f.formattedTime;
      left.appendChild(timeEl);

      if (f.dayLabel) {
        const dayEl = document.createElement('span');
        dayEl.className = 'res-day';
        dayEl.textContent = f.dayLabel;
        left.appendChild(dayEl);
      }

      item.appendChild(left);

      if (currentSettings.showCountdown) {
        const cdEl = document.createElement('span');
        cdEl.className = `res-cd ${f.countdownState}`;
        cdEl.textContent = f.countdownText;
        item.appendChild(cdEl);
      }

      quickResult.appendChild(item);
    }
  }

  // Fast initial paint: only populate the single Auto option synchronously,
  // then populate the full 400+ timezone list after the first frame paints.
  initAutoOption();

  // Load saved settings
  const area = getStorageArea();
  if (area) {
    area.get(DEFAULT_SETTINGS, (stored) => {
      if (chrome.runtime && chrome.runtime.lastError) return;
      currentSettings = { ...DEFAULT_SETTINGS, ...stored };
      syncUi();
      renderQuickConvert();
    });
  } else {
    syncUi();
  }

  requestAnimationFrame(() => {
    setTimeout(populateAllTimezones, 0);
  });

  // Also ensure full list is ready immediately if user interacts before idle callback
  selectTimezone.addEventListener('pointerdown', populateAllTimezones, { once: true });
  selectTimezone.addEventListener('focus', populateAllTimezones, { once: true });

  // Event listeners
  toggleEnabled.addEventListener('change', () => {
    saveSettings({ enabled: toggleEnabled.checked });
  });

  toggleAutoDetect.addEventListener('change', () => {
    saveSettings({ autoDetect: toggleAutoDetect.checked });
  });

  toggleCountdown.addEventListener('change', () => {
    saveSettings({ showCountdown: toggleCountdown.checked });
  });

  for (const btn of segBtns) {
    btn.addEventListener('click', () => {
      saveSettings({ timeFormat: btn.dataset.format });
    });
  }

  selectTimezone.addEventListener('change', () => {
    saveSettings({ targetTimezone: selectTimezone.value });
  });

  resetTimezoneBtn.addEventListener('click', () => {
    saveSettings({ targetTimezone: 'auto' });
  });

  quickInput.addEventListener('input', renderQuickConvert);
})();
