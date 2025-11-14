import type { Scores, ReadLaterItem } from '../common/types';

type SnapshotPayload = {
  updatedAt: number;
  scores: Scores;
};

async function loadSnapshot(): Promise<SnapshotPayload | undefined> {
  const data = await chrome.storage.local.get('cc:lastSnapshot');
  return data['cc:lastSnapshot'] as SnapshotPayload | undefined;
}

async function loadReadLater(): Promise<ReadLaterItem[]> {
  const data = await chrome.storage.local.get('cc:readLater');
  return (data['cc:readLater'] as ReadLaterItem[]) ?? [];
}

function renderScores(container: HTMLElement, scores: Scores) {
  const entries = Object.entries(scores)
    .map(([key, value]) => `<div><strong>${key}</strong>: ${(value ?? 0).toFixed(2)}</div>`)
    .join('');
  container.innerHTML = entries || '<div>データなし</div>';
}

function renderReadLater(listEl: HTMLElement, items: ReadLaterItem[]) {
  listEl.innerHTML = '';
  if (!items.length) {
    listEl.innerHTML = '<li>保存された記事はありません</li>';
    return;
  }
  items.forEach((item) => {
    const li = document.createElement('li');
    li.innerHTML = `<a href="${item.url}" target="_blank">${item.title}</a>`;
    listEl.appendChild(li);
  });
}

async function init() {
  const snapshot = await loadSnapshot();
  const readLater = await loadReadLater();
  const snapshotNode = document.getElementById('snapshot');
  const readLaterNode = document.getElementById('readLater');
  if (!snapshotNode || !readLaterNode) return;
  renderScores(snapshotNode, snapshot?.scores ?? ({} as Scores));
  renderReadLater(readLaterNode, readLater);
  document.getElementById('openOptions')?.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });
}

init().catch((err) => console.error(err));
