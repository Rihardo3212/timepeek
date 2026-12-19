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
  };

  let currentSettings = { ...DEFAULT_SETTINGS };

  const tzInfoEl = document.getElementById('tzInfo');
  const settingsPanel = document.getElementById('settingsPanel');
  const toggleEnabled = document.getElementById('toggleEnabled');
  const toggleAutoDetect = document.getElementById('toggleAutoDetect');
  const toggleCountdown = document.getElementById('toggleCountdown');
  const segBtns = Array.from(document.querySelectorAll('.seg-btn'));
  const quickInput = document.getElementById('quickInput');
  const quickResult = document.getElementById('quickResult');

  function getStorageArea() {
    if (typeof chrome !== 'undefined' && chrome.storage) {
      return chrome.storage.sync || chrome.storage.local;
    }
    return null;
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

  // Display user's local timezone info in header
  if (Parser) {
    const info = Parser.getLocalTimezoneInfo(new Date());
    tzInfoEl.textContent = `${info.iana} · ${info.utcOffset}`;
  }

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

  quickInput.addEventListener('input', renderQuickConvert);
})();
