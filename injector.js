(() => {
  'use strict';

  let enabled = true;
  let cleanPlayer = true;

  try {
    const cached = JSON.parse(localStorage.getItem('ninja_ext_cfg'));
    if (cached) {
      enabled = cached.enabled !== false;
      cleanPlayer = cached.cleanPlayer !== false;
    }
  } catch (_) {}

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.data?.source !== 'NINJA_EXT_CONFIG') return;
    const cfg = event.data.payload || {};
    enabled = cfg.enabled !== false;
    cleanPlayer = cfg.cleanPlayer !== false;
  });

  function notifyPruned(count) {
    if (!count || count <= 0) return;
    window.postMessage(
      {
        source: 'NINJA_MAIN_STAT',
        count,
        bytes: count * 2_450_000,
        seconds: count * 16
      },
      '*'
    );
  }

  const AD_KEYS = [
    'adPlacements',
    'playerAds',
    'adSlots',
    'adBreakHeartbeatParams',
    'adBreakParams'
  ];

  function pruneAdData(obj, depth = 0) {
    if (!enabled || !cleanPlayer || !obj || typeof obj !== 'object' || depth > 6) return obj;

    let prunedCount = 0;

    for (const key of AD_KEYS) {
      if (key in obj) {
        if (Array.isArray(obj[key])) {
          prunedCount += obj[key].length;
        } else if (obj[key]) {
          prunedCount += 1;
        }
        delete obj[key];
      }
    }

    if (obj.auxiliaryUi?.messageRenderers?.enforcementMessageViewModel) {
      delete obj.auxiliaryUi.messageRenderers.enforcementMessageViewModel;
      prunedCount += 1;
    }

    if (obj.playerResponse && typeof obj.playerResponse === 'object') {
      pruneAdData(obj.playerResponse, depth + 1);
    }

    if (Array.isArray(obj.onResponseReceivedEndpoints)) {
      const before = obj.onResponseReceivedEndpoints.length;
      obj.onResponseReceivedEndpoints = obj.onResponseReceivedEndpoints.filter(
        (ep) => !ep?.openPopupAction?.popup?.enforcementMessageViewModel
      );
      prunedCount += before - obj.onResponseReceivedEndpoints.length;
    }

    if (depth === 0 && prunedCount > 0) {
      notifyPruned(prunedCount);
    }

    return obj;
  }

  let _ytInitialPlayerResponse = window.ytInitialPlayerResponse;
  if (_ytInitialPlayerResponse) pruneAdData(_ytInitialPlayerResponse);

  try {
    Object.defineProperty(window, 'ytInitialPlayerResponse', {
      configurable: true,
      get() {
        return _ytInitialPlayerResponse;
      },
      set(val) {
        _ytInitialPlayerResponse = pruneAdData(val);
      }
    });
  } catch (_) {}

  const origParse = JSON.parse;
  JSON.parse = function (...args) {
    const result = origParse.apply(this, args);
    if (result && typeof result === 'object') {
      if (
        result.adPlacements ||
        result.playerAds ||
        result.adSlots ||
        result.playerResponse ||
        result.auxiliaryUi
      ) {
        pruneAdData(result);
      }
    }
    return result;
  };

  const origJson = Response.prototype.json;
  Response.prototype.json = function (...args) {
    return origJson.apply(this, args).then((data) => {
      if (data && typeof data === 'object') {
        pruneAdData(data);
      }
      return data;
    });
  };

  const xhrDesc = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, 'responseText');
  if (xhrDesc && xhrDesc.get) {
    Object.defineProperty(XMLHttpRequest.prototype, 'responseText', {
      configurable: true,
      get() {
        const text = xhrDesc.get.call(this);
        if (
          enabled &&
          cleanPlayer &&
          typeof text === 'string' &&
          (text.includes('"adPlacements"') || text.includes('"playerAds"') || text.includes('"adSlots"'))
        ) {
          try {
            return JSON.stringify(pruneAdData(origParse(text)));
          } catch (_) {
            return text;
          }
        }
        return text;
      }
    });
  }
})();
