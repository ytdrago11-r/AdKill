const tabBlockedCounts = {};

function incrementTabBadge(tabId, amount = 1) {
  if (tabId === undefined || tabId < 0) return;
  tabBlockedCounts[tabId] = (tabBlockedCounts[tabId] || 0) + amount;
  chrome.action.setBadgeText({ tabId, text: tabBlockedCounts[tabId].toString() });
  chrome.action.setBadgeBackgroundColor({ tabId, color: '#0284c7' });
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading') {
    tabBlockedCounts[tabId] = 0;
    chrome.action.setBadgeText({ tabId, text: '' });
  }
});

chrome.tabs.onRemoved.addListener((tabId) => delete tabBlockedCounts[tabId]);
