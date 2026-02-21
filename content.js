const TOKEN_REGEX = /([A-Za-z']+)|([^A-Za-z']+)/g;
const WORD_REGEX = /^[A-Za-z']+$/;
const SKIP_TAGS = new Set(["SCRIPT","STYLE","NOSCRIPT","TEXTAREA","INPUT","SELECT","CODE","PRE","KBD","SAMP"]);
const DENSITY_MAP = { 1: 0.1, 2: 0.15, 3: 0.2, 4: 0.25, 5: 0.33 };
const processedNodes = new WeakSet();

function injectHighlightStyle() {
  if (!document.head || document.getElementById("focal-highlight-style")) return;
  const style = document.createElement("style");
  style.id = "focal-highlight-style";
  style.textContent = `
    .focal-highlight {
      background: linear-gradient(120deg, #7bcf8f 0%, #2ea65a 100%);
      border-radius: 4px;
      padding: 0 3px;
      font-style: inherit;
      font-weight: inherit;
      font-size: inherit;
      color: #073b1f;
      position: relative;
      transition: filter 120ms ease;
    }
    .focal-highlight:hover { filter: brightness(1.06); }
    .focal-highlight:hover::after {
      content: attr(data-original-word);
      position: absolute;
      left: 50%;
      bottom: calc(100% + 8px);
      transform: translateX(-50%);
      background: #0b1f14;
      color: #f4fff7;
      border: 1px solid #2ea65a;
      border-radius: 8px;
      padding: 4px 8px;
      font-size: 11px;
      line-height: 1.2;
      white-space: nowrap;
      z-index: 2147483647;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
      pointer-events: none;
    }
  `;
  document.head.appendChild(style);
}

function hasHiddenAncestor(element) {
  let current = element;
  while (current) {
    const style = window.getComputedStyle(current);
    if (style.display === "none" || style.visibility === "hidden") return true;
    if (current.getAttribute("aria-hidden") === "true") return true;
    current = current.parentElement;
  }
  return false;
}

function isNodeProcessable(textNode) {
  if (!textNode || processedNodes.has(textNode) || !textNode.nodeValue.trim()) return false;
  const parent = textNode.parentElement;
  if (!parent) return false;
  if (SKIP_TAGS.has(parent.tagName)) return false;
  if (parent.isContentEditable || parent.closest("[contenteditable]")) return false;
  if (parent.closest("[role='textbox'], [role='searchbox']")) return false;
  if (parent.closest("script, style, noscript, textarea, input, select, code, pre, kbd, samp")) return false;
  if (hasHiddenAncestor(parent)) return false;
  return true;
}

function preserveCase(original, replacement) {
  if (original === original.toUpperCase()) return replacement.toUpperCase();
  if (original[0] === original[0].toUpperCase() && original.slice(1) === original.slice(1).toLowerCase()) {
    return replacement.charAt(0).toUpperCase() + replacement.slice(1).toLowerCase();
  }
  return replacement.toLowerCase();
}

function splitIntoSentences(text) {
  const parts = text.match(/[^.!?]+[.!?]*\s*|[.!?]+\s*/g);
  return parts && parts.length > 0 ? parts : [text];
}

function calculateWeight(entry) {
  if (!entry) return 1.0;
  const daysSinceLastSeen = (Date.now() - entry.lastSeen) / (1000 * 60 * 60 * 24);
  const timeFactor = Math.min(daysSinceLastSeen / 7, 1.0);
  const countPenalty = Math.max(0, 1 - entry.seenCount * 0.15);
  return Math.max(0.1, timeFactor * (0.5 + countPenalty * 0.5));
}

function pickWeightedIndex(weightedPool) {
  const totalWeight = weightedPool.reduce((sum, item) => sum + item.weight, 0);
  if (totalWeight <= 0) return weightedPool[weightedPool.length - 1];
  let random = Math.random() * totalWeight;
  for (const item of weightedPool) {
    random -= item.weight;
    if (random <= 0) return item;
  }
  return weightedPool[weightedPool.length - 1];
}

function processSentence(sentence, rate, wordsUntilEligible, wordHistory, replacedWords) {
  const tokens = sentence.match(TOKEN_REGEX) || [sentence];
  const eligibleIndices = [];
  let previewGap = wordsUntilEligible;

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (!WORD_REGEX.test(token)) continue;
    const translation = FOCAL_DICTIONARY[token.toLowerCase()];
    if (translation && previewGap === 0) eligibleIndices.push(i);
    if (previewGap > 0) previewGap -= 1;
  }

  let chosenIndex = -1;
  let chosenHistoryKey = "";
  let didReplace = false;

  if (eligibleIndices.length > 0 && Math.random() <= rate) {
    const weightedPool = eligibleIndices.map((index) => {
      const sourceWord = tokens[index].toLowerCase();
      const historyKey = FOCAL_DICTIONARY[sourceWord].toLowerCase();
      return { index, historyKey, weight: calculateWeight(wordHistory[historyKey]) };
    });
    const chosen = pickWeightedIndex(weightedPool);
    chosenIndex = chosen.index;
    chosenHistoryKey = chosen.historyKey;
  }

  const fragment = document.createDocumentFragment();
  let gap = wordsUntilEligible;

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];

    if (!WORD_REGEX.test(token)) {
      fragment.appendChild(document.createTextNode(token));
      continue;
    }

    const translated = FOCAL_DICTIONARY[token.toLowerCase()];
    if (i === chosenIndex && translated) {
      const mark = document.createElement("mark");
      mark.className = "focal-highlight";
      mark.dataset.originalWord = token;
      mark.textContent = preserveCase(token, translated);
      fragment.appendChild(mark);
      replacedWords.push(chosenHistoryKey);
      gap = 4;
      didReplace = true;
      continue;
    }

    fragment.appendChild(document.createTextNode(token));
    if (gap > 0) gap -= 1;
  }

  return { fragment, wordsUntilEligible: gap, didReplace };
}

function replaceTextNode(textNode, rate, wordHistory, replacedWords) {
  const text = textNode.nodeValue;
  const sentences = splitIntoSentences(text);
  const nodeFragment = document.createDocumentFragment();
  let changed = false;
  let wordsUntilEligible = 0;

  for (const sentence of sentences) {
    const result = processSentence(sentence, rate, wordsUntilEligible, wordHistory, replacedWords);
    nodeFragment.appendChild(result.fragment);
    wordsUntilEligible = result.wordsUntilEligible;
    changed = changed || result.didReplace;
  }

  processedNodes.add(textNode);
  if (changed) textNode.replaceWith(nodeFragment);
}

async function updateWordHistory(replacedWords) {
  if (replacedWords.length === 0) return;
  const { wordHistory = {} } = await chrome.storage.local.get("wordHistory");
  const now = Date.now();

  for (const word of replacedWords) {
    const existing = wordHistory[word] || { seenCount: 0, lastSeen: 0, weight: 1 };
    const updated = { seenCount: existing.seenCount + 1, lastSeen: now };
    updated.weight = calculateWeight(updated);
    wordHistory[word] = updated;
  }

  await chrome.storage.local.set({ wordHistory });
}

function isBlockedHost(hostname, blocklist) {
  return blocklist.some((blocked) => hostname === blocked || hostname.endsWith(`.${blocked}`));
}

async function runFocal() {
  if (!document.body) return;

  const settings = await chrome.storage.sync.get(["enabled", "blocklist", "density"]);
  const { wordHistory = {} } = await chrome.storage.local.get("wordHistory");

  const enabled = typeof settings.enabled === "boolean" ? settings.enabled : true;
  const blocklist = Array.isArray(settings.blocklist) ? settings.blocklist : [];
  const density = Number.isInteger(settings.density) ? settings.density : 3;
  const rate = DENSITY_MAP[density] ?? 0.2;

  if (!enabled || isBlockedHost(window.location.hostname, blocklist)) return;

  injectHighlightStyle();

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) {
    if (isNodeProcessable(walker.currentNode)) nodes.push(walker.currentNode);
  }

  const replacedWords = [];
  for (const node of nodes) {
    replaceTextNode(node, rate, wordHistory, replacedWords);
  }

  await updateWordHistory(replacedWords);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", runFocal, { once: true });
} else {
  runFocal();
}
