# Focal — Technical Specification

**Version:** 1.1.0
**Platform:** Chrome (Manifest V3)
**Language:** Irish (Gaeilge) ↔ English

---

## Overview

Focal is a Chrome browser extension that passively teaches users Irish vocabulary by substituting random English words with their Irish translations as the user browses. Highlighted words show a tooltip with the original English on hover. A weighted history system ensures recently seen words appear less frequently, gradually expanding the learner's vocabulary.

---

## Architecture

```
manifest.json        Extension entry point and permission declarations
background.js        Service worker — sets defaults on first install
prelude.js           Compatibility sentinel (declares END_DICTIONARY)
dictionary.js        FOCAL_DICTIONARY constant (~3,300 en→ga entries)
content.js           Core injection logic — runs on every page
popup.html           Extension popup UI shell
popup.css            Popup styles
popup.js             Popup controller (settings + stats)
rebuild-focal.ps1    Developer utility — copies files to a local extension dir
```

### Data Flow

```
[Page loads]
     │
     ▼
content.js::runFocal()
     ├── reads chrome.storage.sync  → { enabled, blocklist, density }
     ├── reads chrome.storage.local → { wordHistory }
     ├── checks enabled flag and blocklist
     ├── walks DOM text nodes (TreeWalker, SHOW_TEXT)
     │     └── filters via isNodeProcessable()
     ├── for each text node → replaceTextNode()
     │     └── splits into sentences → processSentence()
     │           ├── identifies eligible word positions
     │           ├── picks one word per sentence via weighted random
     │           └── wraps chosen word in <mark class="focal-highlight">
     └── updateWordHistory() → chrome.storage.local
```

---

## Files

### `manifest.json`

| Field | Value |
|---|---|
| Manifest version | 3 |
| Permissions | `storage`, `activeTab`, `tabs` |
| Host permissions | `<all_urls>` |
| Content scripts | `prelude.js`, `dictionary.js`, `content.js` (at `document_idle`) |
| Background | `background.js` (service worker) |
| Popup | `popup.html` |

### `background.js`

Runs once on first install (`details.reason === "install"`). Writes default settings to `chrome.storage.sync` only for keys that are not already set:

| Key | Default |
|---|---|
| `enabled` | `true` |
| `density` | `3` |
| `blocklist` | 32 predefined productivity/communication domains |

Does **not** run on extension update — existing settings are preserved across updates.

### `prelude.js`

Declares `var END_DICTIONARY` at global scope. This prevents a `ReferenceError` if a dictionary payload is pasted with a trailing bare `END_DICTIONARY;` token. Must be loaded before `dictionary.js`.

### `dictionary.js`

Defines `FOCAL_DICTIONARY`, a plain object mapping lowercase English words to their Irish base forms. ~3,300 entries organised into thematic groups (family, body, nature, verbs, etc.). Keys are always lowercase; values are the Irish base form (mutations and declensions are not applied).

### `content.js`

#### Constants

| Constant | Description |
|---|---|
| `TOKEN_REGEX` | Splits text into alternating word / non-word tokens |
| `WORD_REGEX` | Matches pure alphabetic words (including apostrophes) |
| `SKIP_TAGS` | Tags whose text nodes are never processed |
| `DENSITY_MAP` | Maps density level 1–5 to replacement probability |
| `processedNodes` | `WeakSet` — prevents re-processing a node within the same page load |

#### Density Map

| Level | Probability | Approx. ratio |
|---|---|---|
| 1 | 0.10 | 1 in 10 sentences |
| 2 | 0.15 | 1 in 7 sentences |
| 3 | 0.20 | 1 in 5 sentences |
| 4 | 0.25 | 1 in 4 sentences |
| 5 | 0.33 | 1 in 3 sentences |

The probability is evaluated once per sentence — at most one word is replaced per sentence.

#### Node Filtering (`isNodeProcessable`)

A text node is skipped if:
- Already processed (in `processedNodes`)
- Empty / whitespace-only
- Inside a tag in `SKIP_TAGS`
- Inside a `contenteditable` element or `[role="textbox"]` / `[role="searchbox"]`
- Inside `script`, `style`, `noscript`, `textarea`, `input`, `select`, `code`, `pre`, `kbd`, or `samp`
- Has any ancestor with `display: none`, `visibility: hidden`, or `aria-hidden="true"`

#### Sentence Processing (`processSentence`)

1. Tokenise the sentence with `TOKEN_REGEX`.
2. Walk tokens, skipping non-word tokens and tokens within the minimum-gap window (`wordsUntilEligible`). Collect indices of words that have dictionary entries.
3. If any eligible indices exist and `Math.random() <= rate`, pick one using weighted random selection (see Weighting).
4. Rebuild the sentence as a `DocumentFragment`, replacing the chosen token with a `<mark class="focal-highlight">` element bearing `data-original-word`.
5. Enforce a post-replacement gap of 4 words before the next sentence is eligible.

#### Weighting (`calculateWeight`)

Words that have been seen recently or frequently are deprioritised:

```
timeFactor  = min(daysSinceLastSeen / 7, 1.0)
countPenalty = max(0, 1 − seenCount × 0.15)
weight       = max(0.1, timeFactor × (0.5 + countPenalty × 0.5))
```

A brand-new word (no history entry) defaults to weight `1.0`.

#### Highlight Styling

Replacements use a green gradient `<mark>` tag. On hover, a dark tooltip shows the original English word via a CSS `::after` pseudo-element reading `data-original-word`. The tooltip uses `z-index: 2147483647` to appear above page content.

#### Word History (`updateWordHistory`)

After all nodes are processed, `chrome.storage.local` is updated:
- `seenCount` incremented
- `lastSeen` set to current timestamp
- `weight` recalculated and stored

Storage key: `"wordHistory"` → `{ [irishWord]: { seenCount, lastSeen, weight } }`

#### Blocklist Matching (`isBlockedHost`)

A hostname is blocked if it exactly equals a blocklist entry or ends with `.<entry>`. This correctly blocks subdomains (e.g. `mail.google.com` matches `mail.google.com`, and `sub.example.com` matches `example.com`).

### `popup.js`

Manages the extension popup. Reads and writes `chrome.storage.sync` for settings and `chrome.storage.local` for word history stats.

| Feature | Behaviour |
|---|---|
| Enable toggle | Saves `enabled` boolean to sync storage |
| Density slider | `input` event updates label; `change` event saves to sync storage |
| Blocked sites list | Rendered from `blocklist` array; sorted alphabetically; deduplicated |
| Block current site | Queries active tab URL, extracts hostname, adds to blocklist |
| Add domain manually | Parses input with `URL` API; handles entries with or without protocol |
| Reset word history | Removes `wordHistory` key from local storage |
| Stats panel | Shows total words encountered and words seen ≥ 2 times ("in rotation") |

`normalizeDomain` strips protocol, path, query string, and trailing dots; rejects hostnames containing whitespace.

---

## Storage Schema

### `chrome.storage.sync`

```
{
  enabled:   boolean,         // whether the extension is active
  density:   1 | 2 | 3 | 4 | 5,
  blocklist: string[]         // sorted, deduplicated hostname list
}
```

### `chrome.storage.local`

```
{
  wordHistory: {
    [irishWord: string]: {
      seenCount: number,
      lastSeen:  number,   // Unix timestamp (ms)
      weight:    number    // cached, recalculated on each update
    }
  }
}
```

---

## Permissions

| Permission | Usage |
|---|---|
| `storage` | `chrome.storage.sync` (settings) and `chrome.storage.local` (history) |
| `activeTab` | Activated when the user clicks the toolbar button (popup); enables `tabs` URL access for the current tab |
| `tabs` | `chrome.tabs.query` in `popup.js` to retrieve the active tab's URL for block-current-site |
| `host_permissions: <all_urls>` | Required to inject `content.js` on all pages |

---

## Developer Setup

The extension is loaded unpacked:

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked** and select the `Focal` directory

### Rebuilding

`rebuild-focal.ps1` copies all required extension files from the source repo to a deployment directory (`~/Desktop/Focal` by default). Run from PowerShell:

```powershell
.\rebuild-focal.ps1
# or with explicit paths:
.\rebuild-focal.ps1 -SourceDir C:\path\to\repo -TargetDir C:\path\to\output
```

The script validates all required files exist before copying and will throw if any are missing.

---

## Known Limitations

- **No SPA re-scan:** `content.js` runs once at `document_idle`. Pages that load content dynamically after the initial parse (SPAs, infinite scroll) will not have new content translated.
- **Base-form translations only:** Irish grammar (lenition, eclipsis, declension) is not applied. Translations are dictionary base forms and may not be grammatically correct in context.
- **Sentence splitting is approximate:** The regex splits on `.!?` and does not handle abbreviations (Mr., Dr.) or ellipses gracefully. This is intentional — the splits only serve as gap-reset boundaries, not linguistic sentence detection.
- **Sync storage quota:** `chrome.storage.sync` has a 100 KB quota. Large blocklists could approach this limit, though typical usage is well within bounds.
