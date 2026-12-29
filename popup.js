const powerBtn = document.getElementById('powerBtn');
const domainLabel = document.getElementById('currentDomain');
const countLabel = document.getElementById('blockedCount');
const timeSavedLabel = document.getElementById('timeSaved');
const pickerBtn = document.getElementById('pickerBtn');
const optionsBtn = document.getElementById('optionsBtn');

const segButtons = document.querySelectorAll('.seg-btn');
const aggressiveWarn = document.getElementById('aggressiveWarn');
const toggleBlockScripts = document.getElementById('toggleBlockScripts');
const toggleCookies = document.getElementById('toggleCookies');
const toggleFingerprint = document.getElementById('toggleFingerprint');
const toggleSponsors = document.getElementById('toggleSponsors');
const toggleIntrosOutros = document.getElementById('toggleIntrosOutros');

let currentDomain = '';
let currentTabId = null;
let currentShieldLevel = 'standard';

function formatDuration(sec) {
  if (!sec || sec < 60) return `${sec || 0}s`;
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `${mins}m ${sec % 60}s`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m`;
}

function updateShieldUI(level) {
  currentShieldLevel = level;
  segButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.level === level);
  });
  if (aggressiveWarn) {
    aggressiveWarn.classList.toggle('show', level === 'aggressive');
  }
}

chrome.storage.sync.get(['settings', 'secondsSaved'], (result) => {
  if (timeSavedLabel) {
    timeSavedLabel.textContent = formatDuration(result.secondsSaved || 0);
  }
  const s = {
    shieldLevel: 'standard',
    blockCookieBanners: true,
    blockFingerprint: true,
    blockSocialWidgets: true,
    hideEndScreens: true,
    skipSponsors: true,
    skipIntrosOutros: true,
    ...(result.settings || {})
  };
  updateShieldUI(s.shieldLevel);
  if (toggleCookies) toggleCookies.checked = s.blockCookieBanners;
  if (toggleFingerprint) toggleFingerprint.checked = s.blockFingerprint;
  if (toggleSponsors) toggleSponsors.checked = s.skipSponsors;
  if (toggleIntrosOutros) toggleIntrosOutros.checked = s.skipIntrosOutros;
});

chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  const tab = tabs[0];
  if (!tab || !tab.url || !tab.url.startsWith('http')) {
    if (domainLabel) domainLabel.textContent = 'System Page';
    if (powerBtn) {
      powerBtn.disabled = true;
      powerBtn.classList.add('off');
    }
    if (pickerBtn) pickerBtn.disabled = true;
    if (toggleBlockScripts) toggleBlockScripts.disabled = true;
    return;
  }

  currentTabId = tab.id;
  currentDomain = new URL(tab.url).hostname;
  if (domainLabel) domainLabel.textContent = currentDomain;

  chrome.runtime.sendMessage({ type: 'GET_COUNT', tabId: currentTabId }, (res) => {
    if (res && countLabel) countLabel.textContent = res.count;
  });

  chrome.storage.sync.get(['allowlist', 'scriptBlockList'], (result) => {
    if (powerBtn && (result.allowlist || []).includes(currentDomain)) {
      powerBtn.classList.add('off');
    }
    if (toggleBlockScripts && (result.scriptBlockList || []).includes(currentDomain)) {
      toggleBlockScripts.checked = true;
    }
  });
});

function saveSettings() {
  chrome.storage.sync.set({
    settings: {
      shieldLevel: currentShieldLevel,
      blockCookieBanners: toggleCookies ? toggleCookies.checked : true,
      blockSocialWidgets: toggleCookies ? toggleCookies.checked : true,
      blockFingerprint: toggleFingerprint ? toggleFingerprint.checked : true,
      skipSponsors: toggleSponsors ? toggleSponsors.checked : true,
      skipIntrosOutros: toggleIntrosOutros ? toggleIntrosOutros.checked : true,
      hideEndScreens: toggleIntrosOutros ? toggleIntrosOutros.checked : true
    }
  });
}

segButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    updateShieldUI(btn.dataset.level);
    saveSettings();
    if (currentTabId) chrome.tabs.reload(currentTabId);
  });
});

if (toggleBlockScripts) {
  toggleBlockScripts.addEventListener('change', () => {
    if (!currentDomain) return;
    chrome.storage.sync.get(['scriptBlockList'], (result) => {
      let list = result.scriptBlockList || [];
      if (toggleBlockScripts.checked) {
        if (!list.includes(currentDomain)) list.push(currentDomain);
      } else {
        list = list.filter((d) => d !== currentDomain);
      }
      chrome.storage.sync.set({ scriptBlockList: list }, () => {
        if (currentTabId) chrome.tabs.reload(currentTabId);
      });
    });
  });
}

[toggleCookies, toggleFingerprint, toggleSponsors, toggleIntrosOutros].forEach((el) => {
  if (el) el.addEventListener('change', saveSettings);
});

if (powerBtn) {
  powerBtn.addEventListener('click', () => {
    if (!currentDomain) return;
    chrome.storage.sync.get(['allowlist'], (result) => {
      let allowlist = result.allowlist || [];
      if (allowlist.includes(currentDomain)) {
        allowlist = allowlist.filter((d) => d !== currentDomain);
        powerBtn.classList.remove('off');
      } else {
        allowlist.push(currentDomain);
        powerBtn.classList.add('off');
      }
      chrome.storage.sync.set({ allowlist }, () => {
        if (currentTabId) chrome.tabs.reload(currentTabId);
      });
    });
  });
}

if (pickerBtn) {
  pickerBtn.addEventListener('click', () => {
    if (!currentTabId) return;
    chrome.tabs.sendMessage(currentTabId, { type: 'START_PICKER' });
    window.close();
  });
}

if (optionsBtn) {
  optionsBtn.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });
}
