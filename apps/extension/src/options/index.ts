type Prefs = {
  goalTags: string[];
  prefTags: string[];
  mode: 'explore' | 'compare' | 'decide';
  mentalEnergy: 'low' | 'mid' | 'high';
};

const form = document.getElementById('prefs-form') as HTMLFormElement;
const goalInput = document.getElementById('goalTags') as HTMLInputElement;
const prefInput = document.getElementById('prefTags') as HTMLInputElement;
const modeSelect = document.getElementById('mode') as HTMLSelectElement;
const mentalSelect = document.getElementById('mental') as HTMLSelectElement;
const statusEl = document.getElementById('status');

init();

async function init() {
  const prefs = await sendMessage<Prefs>({ type: 'GET_PREFS' });
  goalInput.value = prefs.goalTags.join(', ');
  prefInput.value = prefs.prefTags.join(', ');
  modeSelect.value = prefs.mode;
  mentalSelect.value = prefs.mentalEnergy;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const prefs: Prefs = {
    goalTags: parseList(goalInput.value),
    prefTags: parseList(prefInput.value),
    mode: modeSelect.value as Prefs['mode'],
    mentalEnergy: mentalSelect.value as Prefs['mentalEnergy']
  };
  await sendMessage({ type: 'UPDATE_PREFS', payload: prefs });
  if (statusEl) {
    statusEl.textContent = '保存しました';
    setTimeout(() => (statusEl.textContent = ''), 1500);
  }
});

function parseList(value: string): string[] {
  return value
    .split(',')
    .map((chunk) => chunk.trim())
    .filter(Boolean);
}

function sendMessage<T>(message: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      const err = chrome.runtime.lastError;
      if (err) {
        reject(err);
        return;
      }
      resolve(response as T);
    });
  });
}
