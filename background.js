const tabBlockedCounts = {};

function incrementTabBadge(tabId, amount = 1) {
  if (tabId === undefined || tabId < 0) return;
  tabBlockedCounts[tabId] = (tabBlockedCounts[tabId] || 0) + amount;
  chrome.action.setBadgeText({ tabId, text: tabBlockedCounts[tabId].toString() });
  chrome.action.setBadgeBackgroundColor({ tabId, color: '#dc2626' });
}

if (chrome.declarativeNetRequest.onRuleMatchedDebug) {
  chrome.declarativeNetRequest.onRuleMatchedDebug.addListener((info) => {
    incrementTabBadge(info.request.tabId, 1);
  });
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading') {
    tabBlockedCounts[tabId] = 0;
    chrome.action.setBadgeText({ tabId, text: '' });
  }
});

chrome.tabs.onRemoved.addListener((tabId) => delete tabBlockedCounts[tabId]);

function compileAndApplyFilters(rawFilterText, allowlist) {
  const lines = rawFilterText.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('!'));
  const networkRules = [];
  const cosmeticRules = [];
  let ruleId = 100;

  for (const line of lines) {
    if (line.includes('##')) {
      const [domainPart, selector] = line.split('##');
      if (selector) {
        cosmeticRules.push({
          domain: domainPart || '*',
          selector: selector.trim()
        });
      }
    } else {
      networkRules.push({
        id: ruleId++,
        priority: 2,
        action: { type: 'block' },
        condition: {
          urlFilter: line,
          resourceTypes: ['script', 'image', 'sub_frame', 'xmlhttprequest', 'ping', 'media']
        }
      });
    }
  }

  chrome.storage.local.set({ compiledCosmeticRules: cosmeticRules });

  const allowRules = allowlist.map((domain, idx) => ({
    id: 5000 + idx,
    priority: 10,
    action: { type: 'allowAllRequests' },
    condition: {
      initiatorDomains: [domain],
      resourceTypes: ['main_frame', 'sub_frame', 'script', 'image', 'xmlhttprequest', 'ping', 'media']
    }
  }));

  chrome.declarativeNetRequest.getDynamicRules((existing) => {
    const removeRuleIds = existing.map(r => r.id);
    chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds,
      addRules: [...networkRules, ...allowRules]
    });
  });
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && (changes.customFilters || changes.allowlist)) {
    chrome.storage.sync.get(['customFilters', 'allowlist'], (data) => {
      compileAndApplyFilters(data.customFilters || '', data.allowlist || []);
    });
  }
});

chrome.runtime.onInstalled.addListener(() => {
  const defaultCustomFilters = [
    '! Default Cosmetic Filters',
    '##.adsbygoogle',
    '##.ad-banner',
    '##.ad-container',
    '##[id^="div-gpt-ad"]',
    '##[aria-label="Advertisement"]',
    '! Default Mid-Roll & Video Ad Network Filters',
    '||googleapis.com^',
    '||googlevideo.com',
    '||googlevideo.com'
  ].join('\n');

  chrome.storage.sync.get(['customFilters', 'allowlist'], (data) => {
    const filters = data.customFilters !== undefined ? data.customFilters : defaultCustomFilters;
    chrome.storage.sync.set({ customFilters: filters });
    compileAndApplyFilters(filters, data.allowlist || []);
  });
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'GET_COUNT') {
    sendResponse({ count: tabBlockedCounts[msg.tabId] || 0 });
  } else if (msg.type === 'INCREMENT_BLOCK_COUNT') {
    if (sender.tab && sender.tab.id !== undefined) {
      incrementTabBadge(sender.tab.id, msg.count || 1);
    }
  } else if (msg.type === 'ADD_COSMETIC_RULE') {
    chrome.storage.sync.get(['customFilters'], (data) => {
      const updated = (data.customFilters || '') + `\n${msg.rule}`;
      chrome.storage.sync.set({ customFilters: updated });
    });
  }
});
