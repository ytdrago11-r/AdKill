const powerBtn = document.getElementById('powerBtn');
const domainLabel = document.getElementById('currentDomain');
const countLabel = document.getElementById('blockedCount');
const pickerBtn = document.getElementById('pickerBtn');
const optionsBtn = document.getElementById('optionsBtn');

let currentDomain = '';
let currentTabId = null;

chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  const tab = tabs[0];
  if (!tab || !tab.url || !tab.url.startsWith('http')) {
    domainLabel.textContent = 'System Page';
    powerBtn.disabled = true;
    pickerBtn.disabled = true;
    powerBtn.classList.add('off');
    return;
  }

  currentTabId = tab.id;
  currentDomain = new URL(tab.url).hostname;
  domainLabel.textContent = currentDomain;

  chrome.runtime.sendMessage({ type: 'GET_COUNT', tabId: currentTabId }, (res) => {
    if (res) countLabel.textContent = res.count;
  });

  chrome.storage.sync.get(['allowlist'], (result) => {
    if ((result.allowlist || []).includes(currentDomain)) {
      powerBtn.classList.add('off');
    }
  });
});

powerBtn.addEventListener('click', () => {
  if (!currentDomain) return;
  chrome.storage.sync.get(['allowlist'], (result) => {
    let allowlist = result.allowlist || [];
    if (allowlist.includes(currentDomain)) {
      allowlist = allowlist.filter(d => d !== currentDomain);
      powerBtn.classList.remove('off');
    } else {
      allowlist.push(currentDomain);
      powerBtn.classList.add('off');
    }
    chrome.storage.sync.set({ allowlist }, () => chrome.tabs.reload(currentTabId));
  });
});

pickerBtn.addEventListener('click', () => {
  if (!currentTabId) return;
  chrome.tabs.sendMessage(currentTabId, { type: 'START_PICKER' });
  window.close();
});

optionsBtn.addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});
