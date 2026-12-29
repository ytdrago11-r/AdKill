const filterBox = document.getElementById('filterBox');
const saveBtn = document.getElementById('saveBtn');
const status = document.getElementById('status');
const listUrl = document.getElementById('listUrl');
const syncBtn = document.getElementById('syncBtn');
const syncStatus = document.getElementById('syncStatus');
const allowlistChips = document.getElementById('allowlistChips');

function renderAllowlist(list) {
  if (!allowlistChips) return;
  allowlistChips.innerHTML = '';

  if (!list || list.length === 0) {
    allowlistChips.innerHTML = '<p>No allowlisted sites yet.</p>';
    return;
  }

  list.forEach((domain) => {
    const chip = document.createElement('div');
    chip.className = 'chip';

    const label = document.createTextNode(`${domain} `);
    const removeBtn = document.createElement('span');
    removeBtn.title = 'Remove';
    removeBtn.textContent = '×';
    removeBtn.onclick = () => {
      const updated = list.filter((d) => d !== domain);
      chrome.storage.sync.set({ allowlist: updated }, () => renderAllowlist(updated));
    };

    chip.appendChild(label);
    chip.appendChild(removeBtn);
    allowlistChips.appendChild(chip);
  });
}

chrome.storage.sync.get(['customFilters', 'allowlist', 'remoteListUrl'], (data) => {
  if (filterBox) filterBox.value = data.customFilters || '';
  if (listUrl && data.remoteListUrl) listUrl.value = data.remoteListUrl;
  renderAllowlist(data.allowlist || []);
});

if (saveBtn && filterBox) {
  saveBtn.addEventListener('click', () => {
    chrome.storage.sync.set({ customFilters: filterBox.value }, () => {
      if (status) {
        status.textContent = '✓ Rules compiled and active';
        setTimeout(() => {
          status.textContent = '';
        }, 2400);
      }
    });
  });
}

if (syncBtn && listUrl) {
  syncBtn.addEventListener('click', () => {
    const url = listUrl.value.trim();
    if (!url) return;

    if (syncStatus) syncStatus.textContent = 'Downloading & compiling rules...';
    chrome.storage.sync.set({ remoteListUrl: url });

    chrome.runtime.sendMessage({ type: 'SYNC_REMOTE_LIST', url }, (res) => {
      if (!syncStatus) return;
      if (res?.ok) {
        syncStatus.textContent = `✓ Synced ${res.lines.toLocaleString()} filter lines`;
      } else {
        syncStatus.textContent = `⚠ Sync failed: ${res?.error || 'Network error'}`;
      }
    });
  });
}
