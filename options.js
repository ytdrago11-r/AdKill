const filterBox = document.getElementById('filterBox');
const saveBtn = document.getElementById('saveBtn');
const status = document.getElementById('status');

chrome.storage.sync.get(['customFilters'], (data) => {
  filterBox.value = data.customFilters || '';
});

saveBtn.addEventListener('click', () => {
  chrome.storage.sync.set({ customFilters: filterBox.value }, () => {
    status.textContent = '✓ Filters compiled and applied!';
    setTimeout(() => { status.textContent = ''; }, 2500);
  });
});
