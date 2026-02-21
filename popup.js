const DENSITY_LABEL_MAP = {
  1: "Replacing approximately 1 in 10 words",
  2: "Replacing approximately 1 in 7 words",
  3: "Replacing approximately 1 in 5 words",
  4: "Replacing approximately 1 in 4 words",
  5: "Replacing approximately 1 in 3 words"
};

const toggle = document.getElementById("enabledToggle");
const blocklistEl = document.getElementById("blocklist");
const blockCurrentBtn = document.getElementById("blockCurrent");
const manualBlockForm = document.getElementById("manualBlockForm");
const manualDomainInput = document.getElementById("manualDomain");
const densitySlider = document.getElementById("densitySlider");
const densityLabel = document.getElementById("densityLabel");
const wordsEncounteredEl = document.getElementById("wordsEncountered");
const wordsRotationEl = document.getElementById("wordsRotation");
const resetHistoryBtn = document.getElementById("resetHistory");

async function getSettings() {
  const { enabled = true, density = 3, blocklist = [] } = await chrome.storage.sync.get(["enabled","density","blocklist"]);
  return { enabled, density, blocklist };
}

function normalizeDomain(domain) {
  const value = domain.trim().toLowerCase();
  if (!value) return "";
  const withProtocol = /^[a-z][a-z\d+\-.]*:\/\//i.test(value) ? value : `https://${value}`;

  try {
    const parsed = new URL(withProtocol);
    if (!parsed.hostname || /\s/.test(parsed.hostname)) return "";
    return parsed.hostname.replace(/\.$/, "");
  } catch {
    return "";
  }
}

async function saveBlocklist(blocklist) {
  const sorted = [...new Set(blocklist)].sort((a, b) => a.localeCompare(b));
  await chrome.storage.sync.set({ blocklist: sorted });
  renderBlocklist(sorted);
}

function renderBlocklist(blocklist) {
  blocklistEl.innerHTML = "";
  if (blocklist.length === 0) {
    const empty = document.createElement("li");
    empty.textContent = "No blocked sites.";
    blocklistEl.appendChild(empty);
    return;
  }

  for (const domain of blocklist) {
    const li = document.createElement("li");
    const label = document.createElement("span");
    label.textContent = domain;
    li.appendChild(label);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `Remove ${domain}`);
    remove.addEventListener("click", async () => {
      const { blocklist: current } = await getSettings();
      await saveBlocklist(current.filter((item) => item !== domain));
    });

    li.appendChild(remove);
    blocklistEl.appendChild(li);
  }
}

async function addDomain(domain) {
  const normalized = normalizeDomain(domain);
  if (!normalized) return;
  const { blocklist } = await getSettings();
  await saveBlocklist([...blocklist, normalized]);
}

function renderDensityLabel(value) {
  densityLabel.textContent = DENSITY_LABEL_MAP[value] || DENSITY_LABEL_MAP[3];
}

async function renderWordStats() {
  const { wordHistory = {} } = await chrome.storage.local.get("wordHistory");
  const entries = Object.values(wordHistory);
  const encountered = entries.length;
  const inRotation = entries.filter((entry) => (entry.seenCount || 0) >= 2).length;

  wordsEncounteredEl.textContent = `📖 ${encountered} words encountered`;
  wordsRotationEl.textContent = `🔁 ${inRotation} words in rotation`;
}

async function init() {
  const { enabled, density, blocklist } = await getSettings();
  toggle.checked = enabled;
  densitySlider.value = String(density);
  renderDensityLabel(density);
  renderBlocklist(blocklist);
  await renderWordStats();
}

toggle.addEventListener("change", async () => {
  await chrome.storage.sync.set({ enabled: toggle.checked });
});

densitySlider.addEventListener("input", () => {
  renderDensityLabel(Number(densitySlider.value));
});

densitySlider.addEventListener("change", async () => {
  const value = Number(densitySlider.value);
  await chrome.storage.sync.set({ density: value });
  renderDensityLabel(value);
});

blockCurrentBtn.addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url) return;
  try {
    await addDomain(new URL(tab.url).hostname);
  } catch {}
});

manualBlockForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await addDomain(manualDomainInput.value);
  manualDomainInput.value = "";
});

resetHistoryBtn.addEventListener("click", async () => {
  await chrome.storage.local.remove("wordHistory");
  await renderWordStats();
});

init();
