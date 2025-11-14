// src/options/index.ts
var defaultWeights = {
  diversity: 1,
  evidence: 1,
  arousal: 1,
  attention: 1,
  agency: 1
};
var defaultThresholds = {
  bubbleHi: 0.75,
  evidenceLo: 0.3,
  evidenceHi: 0.6,
  attentionHi: 0.7,
  persuasionHi: 0.7,
  agencyHi: 0.6,
  diversityGood: 0.5
};
async function loadSettings() {
  const data = await chrome.storage.local.get(["cc:weights", "cc:thresholds", "cc:theme"]);
  return {
    weights: data["cc:weights"] ?? defaultWeights,
    thresholds: data["cc:thresholds"] ?? defaultThresholds,
    theme: data["cc:theme"] ?? "default"
  };
}
async function saveSettings(payload) {
  const existing = await loadSettings();
  const next = { ...existing, ...payload };
  await chrome.storage.local.set({
    "cc:weights": next.weights,
    "cc:thresholds": next.thresholds,
    "cc:theme": next.theme
  });
}
function renderSliders(root, weights, thresholds) {
  root.innerHTML = "";
  Object.entries(weights).forEach(([key, value]) => {
    const wrap = document.createElement("div");
    wrap.className = "slider-row";
    wrap.innerHTML = `<label>${key} <span>${value.toFixed(2)}</span></label><input type="range" min="0" max="2" step="0.05" value="${value}" data-key="${key}" />`;
    root.appendChild(wrap);
  });
  const tRoot = document.getElementById("thresholds");
  if (!tRoot) return;
  tRoot.innerHTML = "";
  Object.entries(thresholds).forEach(([key, value]) => {
    const wrap = document.createElement("div");
    wrap.className = "slider-row";
    wrap.innerHTML = `<label>${key} <span>${value.toFixed(2)}</span></label><input type="range" min="0" max="1" step="0.01" value="${value}" data-th="${key}" />`;
    tRoot.appendChild(wrap);
  });
}
async function init() {
  const state = await loadSettings();
  const weightRoot = document.getElementById("weights");
  const thresholdRoot = document.getElementById("thresholds");
  if (!weightRoot || !thresholdRoot) return;
  renderSliders(weightRoot, state.weights, state.thresholds);
  weightRoot.addEventListener("input", async (event) => {
    const target = event.target;
    if (!target.dataset.key) return;
    const weights = await loadSettings();
    weights.weights[target.dataset.key] = Number(target.value);
    target.previousElementSibling?.querySelector("span")?.replaceChildren(document.createTextNode(Number(target.value).toFixed(2)));
    await saveSettings({ weights: weights.weights });
  });
  thresholdRoot.addEventListener("input", async (event) => {
    const target = event.target;
    if (!target.dataset.th) return;
    const settings = await loadSettings();
    settings.thresholds[target.dataset.th] = Number(target.value);
    target.previousElementSibling?.querySelector("span")?.replaceChildren(document.createTextNode(Number(target.value).toFixed(2)));
    await saveSettings({ thresholds: settings.thresholds });
  });
  document.querySelectorAll('input[name="theme"]').forEach((input) => {
    const radio = input;
    radio.checked = radio.value === state.theme;
    radio.addEventListener("change", () => {
      saveSettings({ theme: radio.value });
    });
  });
  document.getElementById("export")?.addEventListener("click", async () => {
    const settings = await chrome.storage.local.get(null);
    const blob = new Blob([JSON.stringify(settings, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "context-compass-export.json";
    a.click();
    URL.revokeObjectURL(url);
  });
  document.getElementById("purge")?.addEventListener("click", async () => {
    if (!confirm("\u5168\u30C7\u30FC\u30BF\u3092\u524A\u9664\u3057\u307E\u3059\u304B\uFF1F")) return;
    await chrome.storage.local.clear();
    alert("\u524A\u9664\u3057\u307E\u3057\u305F");
    location.reload();
  });
}
init().catch((err) => console.error(err));
//# sourceMappingURL=index.js.map
