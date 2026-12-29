(() => {
  let state = {
    enabled: true,
    aggressive: false,
    fingerprintShield: true
  };

  window.addEventListener('message', (event) => {
    if (event.source === window && event.data?.type === 'NINJA_SET_STATE') {
      state = { ...state, ...event.data };
    }
  });

  // 1. Brave-Style Fingerprint & Telemetry Shield
  const origBeacon = navigator.sendBeacon?.bind(navigator);
  if (origBeacon) {
    navigator.sendBeacon = function (url, data) {
      if (state.enabled && (state.aggressive || /analytics|telemetry|log_event|stats\/ads|pagead/i.test(String(url)))) {
        return true;
      }
      return origBeacon(url, data);
    };
  }

  // Subtle canvas noise to prevent cross-site browser fingerprinting
  const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
  HTMLCanvasElement.prototype.toDataURL = function (...args) {
    if (state.enabled && state.fingerprintShield && this.width > 16 && this.height > 16) {
      try {
        const ctx = this.getContext('2d');
        if (ctx) {
          const img = ctx.getImageData(0, 0, 1, 1);
          img.data[0] = img.data[0] ^ 1;
          ctx.putImageData(img, 0, 0);
        }
      } catch (_) {}
    }
    return origToDataURL.apply(this, args);
  };

  // Block pop-under windows in Aggressive mode
  const origWindowOpen = window.open;
  window.open = function (url, target, features) {
    if (state.enabled && state.aggressive && (!url || url === 'about:blank')) {
      return null;
    }
    return origWindowOpen.call(this, url, target, features);
  };

  // Neutralize basic anti-adblock bait variables
  try {
    Object.defineProperty(window, 'canRunAds', { get: () => true, set: () => {} });
  } catch (_) {}

  // 2. YouTube & Video Ad JSON / Stream Sanitizer
  const AD_KEYS = new Set([
    'adPlacements',
    'playerAds',
    'adSlots',
    'adBreaks',
    'midrollAds',
    'vmap',
    'vast',
    'adInfoRenderer',
    'instreamVideoAdRenderer',
    'linearAdSequenceRenderer'
  ]);

  function stripAdPodsFromObject(obj, depth = 0) {
    if (!obj || typeof obj !== 'object' || depth > 7) return obj;
    if (Array.isArray(obj)) {
      for (let i = obj.length - 1; i >= 0; i--) {
        const item = obj[i];
        if (item && typeof item === 'object' && ('adSlotRenderer' in item || 'promotedSparklesWebRenderer' in item)) {
          obj.splice(i, 1);
        } else {
          stripAdPodsFromObject(item, depth + 1);
        }
      }
      return obj;
    }

    for (const key of Object.keys(obj)) {
      if (AD_KEYS.has(key)) {
        delete obj[key];
      } else if (typeof obj[key] === 'object') {
        stripAdPodsFromObject(obj[key], depth + 1);
      }
    }
    return obj;
  }

  let initialPlayerResp = window.ytInitialPlayerResponse;
  Object.defineProperty(window, 'ytInitialPlayerResponse', {
    configurable: true,
    get() { return initialPlayerResp; },
    set(val) {
      if (state.enabled && val && typeof val === 'object') stripAdPodsFromObject(val);
      initialPlayerResp = val;
    }
  });

  const origParse = JSON.parse;
  JSON.parse = function (...args) {
    const data = origParse.apply(this, args);
    if (state.enabled && data && typeof data === 'object') stripAdPodsFromObject(data);
    return data;
  };

  function cleanHlsManifest(text) {
    const lines = text.split('\n');
    const cleaned = [];
    let skipping = false;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (
        line.includes('#EXT-X-CUE-OUT') ||
        line.includes('X-AD-') ||
        (line.includes('EXT-X-DATERANGE') && /CLASS="[^"]*ad[^"]*"/i.test(line)) ||
        (line.includes('#EXT-X-DISCONTINUITY') &&
          lines[i + 1] &&
          /ad|promo|sponsor|vast|doubleclick|googlevideo\.com\/videoplayback.*oad/i.test(lines[i + 1]))
      ) {
        skipping = true;
        continue;
      }
      if (line.includes('#EXT-X-CUE-IN') || (skipping && line.includes('#EXT-X-DISCONTINUITY'))) {
        skipping = false;
        continue;
      }
      if (!skipping) cleaned.push(line);
    }
    return cleaned.join('\n');
  }

  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const response = await origFetch.apply(this, args);
    if (!state.enabled) return response;

    try {
      const url = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
      const contentType = response.headers.get('content-type') || '';

      if (url.includes('.m3u8') || contentType.includes('mpegurl')) {
        const text = await response.clone().text();
        const cleanedText = cleanHlsManifest(text);
        if (cleanedText !== text) {
          return new Response(cleanedText, {
            status: response.status,
            statusText: response.statusText,
            headers: response.headers
          });
        }
      }

      if (
        contentType.includes('application/json') &&
        /youtubei\/v1\/(player|next|browse|search)|watch|ad|break|midroll|config/i.test(url)
      ) {
        const json = await response.clone().json();
        stripAdPodsFromObject(json);
        return new Response(JSON.stringify(json), {
          status: response.status,
          statusText: response.statusText,
          headers: response.headers
        });
      }
    } catch (_) {}

    return response;
  };

  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this._ninjaUrl = typeof url === 'string' ? url : '';
    return origOpen.call(this, method, url, ...rest);
  };

  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (...args) {
    if (state.enabled && /youtubei\/v1\/(player|next)|get_midroll_info/i.test(this._ninjaUrl || '')) {
      this.addEventListener('readystatechange', function () {
        if (this.readyState === 4 && this.responseText) {
          try {
            const parsed = origParse(this.responseText);
            stripAdPodsFromObject(parsed);
            const cleanStr = JSON.stringify(parsed);
            Object.defineProperty(this, 'responseText', { value: cleanStr });
            Object.defineProperty(this, 'response', { value: cleanStr });
          } catch (_) {}
        }
      });
    }
    return origSend.apply(this, args);
  };
})();
