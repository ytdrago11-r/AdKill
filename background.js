const api = typeof browser !== 'undefined' ? browser : chrome;

const DEFAULT_STATS = {
  adsBlocked: 0,
  bytesSaved: 0,
  secondsSaved: 0
};

api.runtime.onInstalled.addListener(() => {
  api.storage.local.get({ enabled: true, stats: DEFAULT_STATS }, (stored) => {
    const enabled = stored.enabled !== false;
    const stats = { ...DEFAULT_STATS, ...(stored.stats || {}) };
    api.storage.local.set({ enabled, stats });
    syncRuleset(enabled);
  });
});

api.storage.onChanged.addListener((changes) => {
  if (changes.enabled) {
    syncRuleset(Boolean(changes.enabled.newValue));
  }
});

function syncRuleset(isEnabled) {
  if (!api.declarativeNetRequest) return;
  api.declarativeNetRequest
    .updateEnabledRulesets({
      enableRulesetIds: isEnabled ? ['ninja_ruleset'] : [],
      disableRulesetIds: isEnabled ? [] : ['ninja_ruleset']
    })
    .catch(() => {});
}

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

let statsQueue = Promise.resolve();

api.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'NINJA_RECORD_STAT') {
    statsQueue = statsQueue.then(
      () =>
        new Promise((resolve) => {
          api.storage.local.get({ stats: DEFAULT_STATS }, (res) => {
            const current = { ...DEFAULT_STATS, ...(res.stats || {}) };
            current.adsBlocked += msg.count || 1;
            current.bytesSaved += msg.bytes || 2_400_000;
            current.secondsSaved += msg.seconds || 15;
            api.storage.local.set({ stats: current }, resolve);
          });
        })
    );
    return false;
  }

  if (msg?.type === 'NINJA_RESET_STATS') {
    statsQueue = statsQueue.then(
      () =>
        new Promise((resolve) => {
          api.storage.local.set({ stats: { ...DEFAULT_STATS } }, () => {
            sendResponse({ ok: true, stats: { ...DEFAULT_STATS } });
            resolve();
          });
        })
    );
    return true;
  }

  if (msg?.type === 'FETCH_SEGMENTS' && msg.videoId) {
    (async () => {
      try {
        const hash = await sha256Hex(msg.videoId);
        const prefix = hash.slice(0, 4);
        const cats = encodeURIComponent(
          JSON.stringify([
            'sponsor',
            'selfpromo',
            'interaction',
            'exclusive_access',
            'intro',
            'outro'
          ])
        );
        const actions = encodeURIComponent(JSON.stringify(['skip', 'full']));
        const endpoint = [
          'https://',
          'sponsor',
          '.ajay',
          '.app',
          '/api/skipSegments/',
          prefix,
          '?categories=',
          cats,
          '&actionTypes=',
          actions
        ].join('');

        const r = await fetch(endpoint);
        if (!r.ok) {
          sendResponse({ segments: [] });
          return;
        }
        const entries = await r.json();
        const match = Array.isArray(entries)
          ? entries.find((e) => e.videoID === msg.videoId)
          : null;
        sendResponse({ segments: match?.segments || [] });
      } catch (_) {
        sendResponse({ segments: [] });
      }
    })();
    return true;
  }
});
