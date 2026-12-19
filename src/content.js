/**
 * TimePeek — Content Script
 * Handles highlight-to-convert floating tooltip (Shadow DOM) and optional auto-detect mode.
 */
(function () {
  'use strict';

  const Parser = globalThis.TimePeekParser;
  if (!Parser) return;

  const DEFAULT_SETTINGS = {
    enabled: true,
    autoDetect: false,
    timeFormat: 'auto', // 'auto' | '12h' | '24h'
    showCountdown: true,
    targetTimezone: 'auto', // 'auto' or valid IANA timezone (e.g. 'Europe/Riga')
  };

  let settings = { ...DEFAULT_SETTINGS };

  // Tooltip DOM & state
  let shadowHost = null;
  let shadowRoot = null;
  let tooltipEl = null;
  let tooltipBodyEl = null;
  let activeMode = null; // 'selection' | 'hover' | null
  let activeEntries = null;
  let activeAnchorRect = null;
  let hoverShowTimer = null;
  let hoverHideTimer = null;
  let liveTickInterval = null;
  let lastMousePos = { x: 0, y: 0 };

  // Auto-detect state
  let mutationObserver = null;
  let pendingNodes = new Set();
  let scanDebounceTimer = null;

  const SKIP_TAGS = new Set([
    'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA', 'INPUT',
    'SELECT', 'OPTION', 'CODE', 'PRE', 'KBD', 'SAMP', 'SVG', 'MATH',
    'CANVAS', 'IFRAME', 'OBJECT', 'EMBED', 'AUDIO', 'VIDEO', 'HEAD',
  ]);

  const MAX_SELECTION_LENGTH = 300;
  const MAX_TOOLTIP_ENTRIES = 5;

  // ---------------------------------------------------------------------------
  // Settings Storage
  // ---------------------------------------------------------------------------
  function getStorageArea() {
    if (typeof chrome !== 'undefined' && chrome.storage) {
      return chrome.storage.sync || chrome.storage.local;
    }
    return null;
  }

  function loadSettings() {
    const area = getStorageArea();
    if (!area) return;
    area.get(DEFAULT_SETTINGS, (stored) => {
      if (chrome.runtime && chrome.runtime.lastError) return;
      applySettings({ ...DEFAULT_SETTINGS, ...stored });
    });
  }

  function applySettings(next) {
    const prevAuto = settings.autoDetect && settings.enabled;
    settings = { ...DEFAULT_SETTINGS, ...next };
    const nextAuto = settings.autoDetect && settings.enabled;

    if (!settings.enabled) {
      hideTooltip();
    } else if (activeEntries && tooltipEl && tooltipEl.classList.contains('tp-visible')) {
      renderTooltipContent(activeEntries);
      if (activeAnchorRect) positionTooltip(activeAnchorRect);
    }

    if (nextAuto && !prevAuto) {
      enableAutoDetect();
    } else if (!nextAuto && prevAuto) {
      disableAutoDetect();
    }
  }

  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'sync' && areaName !== 'local') return;
      const updated = { ...settings };
      for (const [key, change] of Object.entries(changes)) {
        if (Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, key)) {
          updated[key] = change.newValue;
        }
      }
      applySettings(updated);
    });
  }

  // ---------------------------------------------------------------------------
  // Shadow DOM Tooltip
  // ---------------------------------------------------------------------------
  function ensureTooltip() {
    if (shadowHost && shadowHost.isConnected) return;

    shadowHost = document.createElement('div');
    shadowHost.id = 'timepeek-tooltip-host';
    shadowHost.style.cssText =
      'position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;pointer-events:none;';

    shadowRoot = shadowHost.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      :host {
        all: initial;
      }
      * {
        box-sizing: border-box;
      }
      .tp-card {
        position: fixed;
        top: 0;
        left: 0;
        pointer-events: auto;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, Helvetica, Arial, sans-serif;
        font-size: 13px;
        line-height: 1.35;
        color: #f4f4f5;
        background: rgba(20, 21, 26, 0.94);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        border: 1px solid rgba(255, 255, 255, 0.12);
        border-radius: 11px;
        padding: 9px 12px;
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.38), 0 2px 6px rgba(0, 0, 0, 0.22);
        min-width: 148px;
        max-width: 310px;
        opacity: 0;
        transform: translateY(4px) scale(0.98);
        transition: opacity 0.14s cubic-bezier(0.16, 1, 0.3, 1),
                    transform 0.14s cubic-bezier(0.16, 1, 0.3, 1);
        user-select: text;
        -webkit-font-smoothing: antialiased;
      }
      .tp-card.tp-below {
        transform: translateY(-4px) scale(0.98);
      }
      .tp-card.tp-visible {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
      .tp-entry + .tp-entry {
        margin-top: 8px;
        padding-top: 8px;
        border-top: 1px solid rgba(255, 255, 255, 0.08);
      }
      .tp-main-row {
        display: flex;
        align-items: center;
        gap: 7px;
        flex-wrap: wrap;
      }
      .tp-icon {
        width: 15px;
        height: 15px;
        flex-shrink: 0;
        color: #818cf8;
      }
      .tp-time {
        font-size: 15px;
        font-weight: 650;
        letter-spacing: -0.015em;
        font-variant-numeric: tabular-nums;
        color: #ffffff;
      }
      .tp-tz {
        font-size: 11px;
        font-weight: 500;
        color: #a1a1aa;
        background: rgba(255, 255, 255, 0.07);
        padding: 1px 5px;
        border-radius: 5px;
      }
      .tp-day {
        font-size: 11px;
        font-weight: 600;
        color: #c7d2fe;
        background: rgba(99, 102, 241, 0.22);
        padding: 1px 6px;
        border-radius: 5px;
      }
      .tp-meta-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-top: 4px;
        padding-left: 22px;
      }
      .tp-countdown {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 11.5px;
        font-weight: 550;
        font-variant-numeric: tabular-nums;
      }
      .tp-countdown.tp-future {
        color: #93c5fd;
      }
      .tp-countdown.tp-live {
        color: #6ee7b7;
      }
      .tp-countdown.tp-past {
        color: #a1a1aa;
      }
      .tp-live-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: #34d399;
        box-shadow: 0 0 6px rgba(52, 211, 153, 0.8);
      }
      .tp-source {
        font-size: 11px;
        color: #71717a;
        margin-top: 3px;
        padding-left: 22px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      @media (prefers-color-scheme: light) {
        .tp-card {
          color: #18181b;
          background: rgba(255, 255, 255, 0.96);
          border: 1px solid rgba(24, 24, 27, 0.1);
          box-shadow: 0 12px 30px rgba(15, 23, 42, 0.14), 0 2px 6px rgba(15, 23, 42, 0.08);
        }
        .tp-entry + .tp-entry {
          border-top-color: rgba(24, 24, 27, 0.08);
        }
        .tp-icon {
          color: #4f46e5;
        }
        .tp-time {
          color: #09090b;
        }
        .tp-tz {
          color: #52525b;
          background: rgba(24, 24, 27, 0.06);
        }
        .tp-day {
          color: #4338ca;
          background: rgba(99, 102, 241, 0.12);
        }
        .tp-countdown.tp-future {
          color: #2563eb;
        }
        .tp-countdown.tp-live {
          color: #059669;
        }
        .tp-countdown.tp-past {
          color: #71717a;
        }
        .tp-source {
          color: #71717a;
        }
      }
    `;

    tooltipEl = document.createElement('div');
    tooltipEl.className = 'tp-card';
    tooltipEl.setAttribute('role', 'tooltip');

    tooltipBodyEl = document.createElement('div');
    tooltipEl.appendChild(tooltipBodyEl);

    tooltipEl.addEventListener('mouseenter', () => {
      if (hoverHideTimer) {
        clearTimeout(hoverHideTimer);
        hoverHideTimer = null;
      }
    });
    tooltipEl.addEventListener('mouseleave', () => {
      if (activeMode === 'hover') {
        scheduleHoverHide();
      }
    });

    shadowRoot.appendChild(style);
    shadowRoot.appendChild(tooltipEl);
    (document.documentElement || document.body).appendChild(shadowHost);
  }

  function createClockSvg() {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.1');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('class', 'tp-icon');

    const circle = document.createElementNS(svgNS, 'circle');
    circle.setAttribute('cx', '12');
    circle.setAttribute('cy', '12');
    circle.setAttribute('r', '9.5');

    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', 'M12 7v5l3.2 2');

    svg.appendChild(circle);
    svg.appendChild(path);
    return svg;
  }

  function renderTooltipContent(entries) {
    ensureTooltip();
    tooltipBodyEl.textContent = '';

    const now = new Date();
    const visibleEntries = entries.slice(0, MAX_TOOLTIP_ENTRIES);

    for (const entry of visibleEntries) {
      const formatted = Parser.formatEntry(entry, {
        now,
        timeFormat: settings.timeFormat,
        timeZone: settings.targetTimezone,
      });

      const entryDiv = document.createElement('div');
      entryDiv.className = 'tp-entry';

      // Main time row
      const mainRow = document.createElement('div');
      mainRow.className = 'tp-main-row';
      mainRow.appendChild(createClockSvg());

      const timeSpan = document.createElement('span');
      timeSpan.className = 'tp-time';
      timeSpan.textContent = formatted.formattedTime;
      mainRow.appendChild(timeSpan);

      const tzSpan = document.createElement('span');
      tzSpan.className = 'tp-tz';
      tzSpan.textContent = formatted.localTzLabel;
      mainRow.appendChild(tzSpan);

      if (formatted.dayLabel) {
        const daySpan = document.createElement('span');
        daySpan.className = 'tp-day';
        daySpan.textContent = formatted.dayLabel;
        mainRow.appendChild(daySpan);
      }

      entryDiv.appendChild(mainRow);

      // Countdown row
      if (settings.showCountdown) {
        const metaRow = document.createElement('div');
        metaRow.className = 'tp-meta-row';

        const cdSpan = document.createElement('span');
        cdSpan.className = `tp-countdown tp-${formatted.countdownState}`;

        if (formatted.countdownState === 'live') {
          const dot = document.createElement('span');
          dot.className = 'tp-live-dot';
          cdSpan.appendChild(dot);
        }

        cdSpan.appendChild(document.createTextNode(formatted.countdownText));
        metaRow.appendChild(cdSpan);
        entryDiv.appendChild(metaRow);
      }

      // Source caption
      const sourceDiv = document.createElement('div');
      sourceDiv.className = 'tp-source';
      sourceDiv.textContent = formatted.sourceLabel;
      entryDiv.appendChild(sourceDiv);

      tooltipBodyEl.appendChild(entryDiv);
    }
  }

  function positionTooltip(anchorRect) {
    if (!tooltipEl) return;

    const margin = 10;
    const gap = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Measure card dimensions
    const cardRect = tooltipEl.getBoundingClientRect();
    const cardW = cardRect.width || 180;
    const cardH = cardRect.height || 64;

    // Center horizontally on anchor, clamped to viewport
    let left = anchorRect.left + anchorRect.width / 2 - cardW / 2;
    left = Math.max(margin, Math.min(left, vw - cardW - margin));

    // Prefer above anchor; flip below if insufficient space
    let top = anchorRect.top - cardH - gap;
    let isBelow = false;
    if (top < margin) {
      top = anchorRect.bottom + gap;
      isBelow = true;
      // If it still overflows bottom, clamp to viewport bottom
      if (top + cardH > vh - margin) {
        top = Math.max(margin, vh - cardH - margin);
      }
    }

    tooltipEl.classList.toggle('tp-below', isBelow);
    tooltipEl.style.left = `${Math.round(left)}px`;
    tooltipEl.style.top = `${Math.round(top)}px`;
  }

  function showTooltip(entries, anchorRect, mode) {
    if (!entries || entries.length === 0) return;

    ensureTooltip();
    activeEntries = entries;
    activeAnchorRect = anchorRect;
    activeMode = mode;

    renderTooltipContent(entries);

    // Position first, then reveal on next animation frame for crisp transition
    tooltipEl.classList.remove('tp-visible');
    positionTooltip(anchorRect);
    requestAnimationFrame(() => {
      if (activeEntries === entries && tooltipEl) {
        tooltipEl.classList.add('tp-visible');
      }
    });

    startLiveTick();
  }

  function hideTooltip() {
    if (hoverShowTimer) {
      clearTimeout(hoverShowTimer);
      hoverShowTimer = null;
    }
    if (hoverHideTimer) {
      clearTimeout(hoverHideTimer);
      hoverHideTimer = null;
    }
    stopLiveTick();
    activeMode = null;
    activeEntries = null;
    activeAnchorRect = null;
    if (tooltipEl) {
      tooltipEl.classList.remove('tp-visible');
    }
  }

  function startLiveTick() {
    stopLiveTick();
    liveTickInterval = setInterval(() => {
      if (activeEntries && settings.showCountdown && tooltipEl && tooltipEl.classList.contains('tp-visible')) {
        renderTooltipContent(activeEntries);
      } else {
        stopLiveTick();
      }
    }, 15000);
  }

  function stopLiveTick() {
    if (liveTickInterval) {
      clearInterval(liveTickInterval);
      liveTickInterval = null;
    }
  }

  // ---------------------------------------------------------------------------
  // Selection (Highlight) Handling
  // ---------------------------------------------------------------------------
  function isEventInsideTooltip(e) {
    if (!shadowHost) return false;
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
    return path.includes(shadowHost) || e.target === shadowHost;
  }

  function handleSelectionCheck() {
    if (!settings.enabled) return;

    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      if (activeMode === 'selection') hideTooltip();
      return;
    }

    const selectedText = sel.toString().trim();
    if (!selectedText || selectedText.length > MAX_SELECTION_LENGTH) {
      if (activeMode === 'selection') hideTooltip();
      return;
    }

    const entries = Parser.parseSelection(selectedText, new Date());
    if (entries.length === 0) {
      if (activeMode === 'selection') hideTooltip();
      return;
    }

    const range = sel.getRangeAt(0);
    let rect = range.getBoundingClientRect();

    // Fallback for selections inside input/textarea where range rect may be 0x0
    if ((!rect || (rect.width === 0 && rect.height === 0)) && lastMousePos) {
      rect = {
        left: lastMousePos.x - 10,
        right: lastMousePos.x + 10,
        top: lastMousePos.y - 14,
        bottom: lastMousePos.y + 6,
        width: 20,
        height: 20,
      };
    }

    showTooltip(entries, rect, 'selection');
  }

  document.addEventListener('mouseup', (e) => {
    if (isEventInsideTooltip(e)) return;
    lastMousePos = { x: e.clientX, y: e.clientY };
    // Tiny delay so browser finalizes selection (e.g. double/triple click)
    setTimeout(handleSelectionCheck, 10);
  }, true);

  document.addEventListener('keyup', (e) => {
    if (e.key === 'Escape') {
      hideTooltip();
      return;
    }
    if (e.shiftKey || e.key === 'Shift') {
      setTimeout(handleSelectionCheck, 10);
    }
  }, true);

  document.addEventListener('mousedown', (e) => {
    if (isEventInsideTooltip(e)) return;
    hideTooltip();
  }, true);

  document.addEventListener('selectionchange', () => {
    if (activeMode === 'selection') {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) {
        hideTooltip();
      }
    }
  });

  window.addEventListener('scroll', () => {
    if (activeMode) hideTooltip();
  }, { passive: true, capture: true });

  window.addEventListener('resize', () => {
    if (activeMode) hideTooltip();
  }, { passive: true });

  // ---------------------------------------------------------------------------
  // Auto-Detect Mode (Optional Toggle)
  // ---------------------------------------------------------------------------
  function shouldSkipNode(node) {
    let el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    while (el) {
      if (SKIP_TAGS.has(el.tagName)) return true;
      if (el.id === 'timepeek-tooltip-host') return true;
      if (el.classList && el.classList.contains('timepeek-detected')) return true;
      if (el.isContentEditable) return true;
      el = el.parentElement;
    }
    return false;
  }

  function processTextNode(textNode) {
    if (!textNode || !textNode.nodeValue || !textNode.parentNode) return;
    if (shouldSkipNode(textNode)) return;

    const text = textNode.nodeValue;
    // Fast pre-check: must contain a digit or "noon"/"midnight"
    if (!/\d|noon|midnight/i.test(text)) return;

    const spans = Parser.findAutoDetectSpans(text, new Date());
    if (spans.length === 0) return;

    const frag = document.createDocumentFragment();
    let cursor = 0;

    for (const span of spans) {
      if (span.startIndex > cursor) {
        frag.appendChild(document.createTextNode(text.slice(cursor, span.startIndex)));
      }
      const mark = document.createElement('span');
      mark.className = 'timepeek-detected';
      mark.dataset.timepeekRaw = span.raw;
      mark.textContent = span.raw;
      frag.appendChild(mark);
      cursor = span.endIndex;
    }

    if (cursor < text.length) {
      frag.appendChild(document.createTextNode(text.slice(cursor)));
    }

    textNode.parentNode.replaceChild(frag, textNode);
  }

  function scanRoot(rootNode) {
    if (!rootNode || !settings.enabled || !settings.autoDetect) return;
    if (rootNode.nodeType === Node.TEXT_NODE) {
      processTextNode(rootNode);
      return;
    }
    if (rootNode.nodeType !== Node.ELEMENT_NODE && rootNode.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) {
      return;
    }
    if (shouldSkipNode(rootNode)) return;

    const walker = document.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || node.nodeValue.trim().length < 4) {
          return NodeFilter.FILTER_REJECT;
        }
        return shouldSkipNode(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      },
    });

    const nodes = [];
    let current;
    while ((current = walker.nextNode())) {
      nodes.push(current);
    }
    for (const n of nodes) {
      processTextNode(n);
    }
  }

  function schedulePendingScan() {
    if (scanDebounceTimer) clearTimeout(scanDebounceTimer);
    scanDebounceTimer = setTimeout(() => {
      scanDebounceTimer = null;
      const batch = Array.from(pendingNodes);
      pendingNodes.clear();
      for (const node of batch) {
        if (node.isConnected) {
          scanRoot(node);
        }
      }
    }, 220);
  }

  function enableAutoDetect() {
    if (!document.body) return;
    scanRoot(document.body);

    if (mutationObserver) mutationObserver.disconnect();
    mutationObserver = new MutationObserver((mutations) => {
      if (!settings.enabled || !settings.autoDetect) return;
      for (const mut of mutations) {
        if (mut.type === 'childList') {
          for (const added of mut.addedNodes) {
            if (added.nodeType === Node.ELEMENT_NODE && added.id === 'timepeek-tooltip-host') continue;
            if (added.nodeType === Node.ELEMENT_NODE && added.classList && added.classList.contains('timepeek-detected')) continue;
            pendingNodes.add(added);
          }
        } else if (mut.type === 'characterData' && mut.target) {
          pendingNodes.add(mut.target);
        }
      }
      if (pendingNodes.size > 0) {
        schedulePendingScan();
      }
    });

    mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }

  function disableAutoDetect() {
    if (mutationObserver) {
      mutationObserver.disconnect();
      mutationObserver = null;
    }
    if (scanDebounceTimer) {
      clearTimeout(scanDebounceTimer);
      scanDebounceTimer = null;
    }
    pendingNodes.clear();

    if (activeMode === 'hover') {
      hideTooltip();
    }

    // Cleanly unwrap all detected spans
    const marks = document.querySelectorAll('span.timepeek-detected');
    const parents = new Set();
    for (const mark of marks) {
      const parent = mark.parentNode;
      if (!parent) continue;
      parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
      parents.add(parent);
    }
    for (const p of parents) {
      p.normalize();
    }
  }

  // Hover delegation for auto-detected spans
  function scheduleHoverHide() {
    if (hoverHideTimer) clearTimeout(hoverHideTimer);
    hoverHideTimer = setTimeout(() => {
      if (activeMode === 'hover') hideTooltip();
    }, 150);
  }

  document.addEventListener('mouseover', (e) => {
    if (!settings.enabled || !settings.autoDetect) return;
    const target = e.target && e.target.closest ? e.target.closest('.timepeek-detected') : null;
    if (!target) return;

    // Don't interrupt an active selection tooltip
    if (activeMode === 'selection') return;

    if (hoverHideTimer) {
      clearTimeout(hoverHideTimer);
      hoverHideTimer = null;
    }
    if (hoverShowTimer) {
      clearTimeout(hoverShowTimer);
    }

    hoverShowTimer = setTimeout(() => {
      hoverShowTimer = null;
      const raw = target.dataset.timepeekRaw || target.textContent || '';
      // Also inspect small surrounding sentence context for date cues like "Tomorrow" or "Dec 20"
      const parentText = target.parentElement ? target.parentElement.textContent : '';
      let parseInput = raw;
      if (parentText && parentText.length <= 240) {
        // Extract date cue only if present, without pulling in unrelated times from parent
        const dateCueOnly = parentText.replace(raw, ' ').trim();
        const cueCheck = Parser.parseSelection(`${raw} ${dateCueOnly.match(/\b(tomorrow|yesterday|today|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:\s*,?\s*\d{4})?|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*)\b/i)?.[0] || ''}`, new Date());
        if (cueCheck.length > 0) {
          showTooltip(cueCheck, target.getBoundingClientRect(), 'hover');
          return;
        }
      }
      const entries = Parser.parseSelection(parseInput, new Date());
      if (entries.length > 0) {
        showTooltip(entries, target.getBoundingClientRect(), 'hover');
      }
    }, 70);
  });

  document.addEventListener('mouseout', (e) => {
    const target = e.target && e.target.closest ? e.target.closest('.timepeek-detected') : null;
    if (!target) return;
    if (hoverShowTimer) {
      clearTimeout(hoverShowTimer);
      hoverShowTimer = null;
    }
    if (activeMode === 'hover') {
      scheduleHoverHide();
    }
  });

  // Initialize
  loadSettings();
})();
