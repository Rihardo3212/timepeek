<div align="center">

<img src="icons/icon128.png" width="88" alt="TimePeek logo">

# TimePeek

**See any timezone in your local time, right where you read it.**

A lightweight, zero-dependency Chromium extension that turns times like `2pm EST / 7pm GMT`
into your local time and a live countdown — just by highlighting them.

[![License: MIT](https://img.shields.io/badge/license-MIT-4ADE80.svg)](LICENSE)
![Platform: Chromium MV3](https://img.shields.io/badge/platform-Chromium%20MV3-6366F1.svg)
![Zero Dependencies](https://img.shields.io/badge/dependencies-zero-38BDF8.svg)

</div>

## What it does

When someone posts *"Tune in LIVE at 2pm EST / 7pm GMT"*, you shouldn't have to open a new tab or do timezone math in your head.
Highlight the time and TimePeek pops up a small tooltip with your local time and how long until it starts.

| | Feature | How |
|---|---|---|
| 🖱️ | **Highlight to convert** | Select any time with a timezone anywhere on a webpage — a clean floating tooltip shows your local time immediately |
| ✨ | **Deduplicates multi-zone text** | Highlight `2pm EST / 7pm GMT` (or a whole sentence) and TimePeek recognizes they're the same moment instead of showing duplicates |
| ⏱️ | **Live countdown** | Shows relative time right under the clock (`in 3h 25m`, `live now · ends in 1h 10m`, `2h ago`) and ticks automatically while open |
| 🔍 | **Optional auto-detect** | Toggle **Auto-detect on pages** in the popup to subtly underline times on pages (including X/Twitter, Discord and Reddit) and convert on hover |
| 🕒 | **12h / 24h format** | Matches your browser/system clock automatically (`Auto`), with a quick `12h` / `24h` switch in the popup |
| 🌍 | **Custom target timezone** | Auto-detects your local timezone by default, with a **Convert to** picker in the popup if your browser reports the wrong zone (or you want another one) |
| ⌨️ | **Quick convert box** | Type or paste a time straight into the popup when you see one in an image, stream overlay or video |

## Supported formats

TimePeek ignores plain numbers and times without a timezone (like `2:30` or `3 PT`) so normal reading never triggers false popups.

| Input | Example | Notes |
|---|---|---|
| Standard abbreviations | `2pm EST`, `7:30 PM PDT`, `19:00 GMT`, `14:00 CET` | Covers major Americas, Europe, Asia, Africa & Oceania zones |
| Compound times | `2pm EST / 7pm GMT`, `3pm PT \| 6pm ET` | Identical moments merge into one entry |
| DST-aware zones | `2pm ET`, `11am PT`, `7pm UK`, `4pm CT` | Automatically adjusts for Daylight Saving Time on the target date |
| Time ranges | `2pm - 4pm EST`, `2-4pm EST`, `11pm - 1am EST`, `14:00-16:30 CET` | Handles shared AM/PM, midnight rollover and live range status |
| Numeric offsets | `14:00 UTC+2`, `7pm GMT-4`, `10:30 UTC+05:30` | Supports full and half-hour offsets |
| ISO-8601 timestamps | `2026-12-19T19:00:00Z`, `2026-12-19T14:00:00-05:00` | Handy for logs, docs and GitHub |
| Date cues & keywords | `Tomorrow at 2pm EST`, `Dec 25, 7pm GMT`, `noon EST` | Shifts the converted date and shows a `Tomorrow` / `Yesterday` badge when crossing midnight |

## Principles

- **100% local.** Everything is parsed and converted in your browser with the built-in `Intl` API. No network requests, no analytics, no telemetry.
- **Minimal permissions.** Only requests `storage` to remember your popup toggles.
- **Doesn't break websites.** The tooltip renders inside an isolated Shadow DOM and adapts to your system light/dark mode automatically.
- **No build step.** Plain JavaScript and CSS — clone or download and load it straight into your browser.

## Install

Works in **Helium**, **Chrome**, **Brave**, **Edge**, **Vivaldi**, and other Chromium-based browsers.

1. Download or clone this repository:
   ```sh
   git clone https://github.com/Rihardo3212/timepeek.git
   ```
2. Open `chrome://extensions` in your browser.
3. Turn on **Developer mode** (toggle in the top-right corner).
4. Click **Load unpacked** and select the `timepeek` folder.
5. Refresh any open tab and highlight a time like `2pm EST / 7pm GMT` to test it.

Pin the **TimePeek** icon in your toolbar to toggle **Auto-detect on pages**, switch between **Auto / 12h / 24h**, pick a manual **Convert to** timezone (if auto-detect is off or spoofed), or use the **Quick convert** box.

## Project layout & tests

```
manifest.json           Manifest V3 extension configuration
src/timeParser.js       Zero-dependency time & timezone parsing engine
src/content.js          Selection listener, Shadow DOM tooltip & MutationObserver auto-detect
src/content.css         Subtle underline styling for auto-detect mode
popup/                  Extension settings popup & quick converter
icons/                  Extension icons (16, 32, 48, 128 px)
tests/timeParser.test.js  Node.js unit test suite
```

Run the parser tests (requires Node.js 18+):

```sh
node --test tests/timeParser.test.js
```

## License

TimePeek is released under the [MIT License](LICENSE).
