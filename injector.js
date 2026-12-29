(() => {
  let adkillEnabled = true;

  // Listen for allowlist status from isolated content.js
  window.addEventListener('message', (event) => {
    if (event.source === window && event.data?.type === 'ADKILL_SET_STATE') {
      adkillEnabled = Boolean(event.data.enabled);
    }
  });

  // Strip mid-roll ad pods from JSON player configs (e.g., YouTube / generic players)
  function stripAdPodsFromObject(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    const adKeys = [
      'adPlacements',
      'playerAds',
      'adSlots',
      'adBreaks',
      'midrollAds',
      'vmap',
      'vast'
    ];
    for (const key of adKeys) {
      if (key in obj) {
        delete obj[key];
      }
    }
    return obj;
  }

  // Strip server-side stitched ad segments from HLS (.m3u8) manifests
  function cleanHlsManifest(text) {
    const lines = text.split('\n');
    const cleaned = [];
    let skippingAdSegment = false;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // Detect common SSAI ad markers in HLS playlists
      if (
        line.includes('#EXT-X-CUE-OUT') ||
        line.includes('X-AD-') ||
        line.includes('EXT-X-DATERANGE') && /CLASS=".*ad.*"/i.test(line) ||
        (line.includes('#EXT-X-DISCONTINUITY') &&
          lines[i + 1] &&
          /ad|promo|sponsor|vast|doubleclick|googlevideo\.com\/videoplayback.*oad/i.test(lines[i + 1]))
      ) {
        skippingAdSegment = true;
        continue;
      }

      if (line.includes('#EXT-X-CUE-IN') || (skippingAdSegment && line.includes('#EXT-X-DISCONTINUITY'))) {
        skippingAdSegment = false;
        continue;
      }

      if (!skippingAdSegment) {
        cleaned.push(line);
      }
    }

    return cleaned.join('\n');
  }

  // Override JSON.parse safely to strip ad payloads before player initialization
  const origParse = JSON.parse;
  JSON.parse = function (...args) {
    const data = origParse.apply(this, args);
    if (adkillEnabled && data && typeof data === 'object') {
      stripAdPodsFromObject(data);
    }
    return data;
  };

  // Intercept fetch() for player APIs and HLS manifests
  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const response = await origFetch.apply(this, args);
    if (!adkillEnabled) return response;

    try {
      const url = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
      const contentType = response.headers.get('content-type') || '';

      // Clean HLS playlists
      if (url.includes('.m3u8') || contentType.includes('mpegurl')) {
        const cloned = response.clone();
        const text = await cloned.text();
        const cleanedText = cleanHlsManifest(text);
        if (cleanedText !== text) {
          return new Response(cleanedText, {
            status: response.status,
            statusText: response.statusText,
            headers: response.headers
          });
        }
      }

      // Clean JSON player/ad-break responses
      if (
        contentType.includes('application/json') &&
        /player|watch|ad|break|midroll|config|manifest/i.test(url)
      ) {
        const cloned = response.clone();
        const json = await cloned.json();
        stripAdPodsFromObject(json);
        return new Response(JSON.stringify(json), {
          status: response.status,
          statusText: response.statusText,
          headers: response.headers
        });
      }
    } catch (_) {
      // Fallback safely to original response on opaque/CORS streams
    }

    return response;
  };
})();
