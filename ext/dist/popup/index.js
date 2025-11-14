// src/popup/index.ts
async function loadSnapshot() {
  const data = await chrome.storage.local.get("cc:lastSnapshot");
  return data["cc:lastSnapshot"];
}
async function loadReadLater() {
  const data = await chrome.storage.local.get("cc:readLater");
  return data["cc:readLater"] ?? [];
}
function renderScores(container, scores) {
  const entries = Object.entries(scores).map(([key, value]) => `<div><strong>${key}</strong>: ${(value ?? 0).toFixed(2)}</div>`).join("");
  container.innerHTML = entries || "<div>\u30C7\u30FC\u30BF\u306A\u3057</div>";
}
function renderReadLater(listEl, items) {
  listEl.innerHTML = "";
  if (!items.length) {
    listEl.innerHTML = "<li>\u4FDD\u5B58\u3055\u308C\u305F\u8A18\u4E8B\u306F\u3042\u308A\u307E\u305B\u3093</li>";
    return;
  }
  items.forEach((item) => {
    const li = document.createElement("li");
    li.innerHTML = `<a href="${item.url}" target="_blank">${item.title}</a>`;
    listEl.appendChild(li);
  });
}
async function init() {
  const snapshot = await loadSnapshot();
  const readLater = await loadReadLater();
  const snapshotNode = document.getElementById("snapshot");
  const readLaterNode = document.getElementById("readLater");
  if (!snapshotNode || !readLaterNode) return;
  renderScores(snapshotNode, snapshot?.scores ?? {});
  renderReadLater(readLaterNode, readLater);
  document.getElementById("openOptions")?.addEventListener("click", () => {
    chrome.runtime.openOptionsPage();
  });
}
init().catch((err) => console.error(err));
//# sourceMappingURL=index.js.map
