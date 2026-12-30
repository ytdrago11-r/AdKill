(() => {
  const api = typeof browser !== 'undefined' ? browser : chrome;

  let enabled = true;
  let currentVideoId = null;
  let activeSegments = [];
  let lastSkippedUUID = null;
  let lastSkipTimestamp = 0;
  let wasMutedBeforeAd = null;
  let countedSSAIAd = false;

  const IN_AD_CATS = new Set(['sponsor', 'selfpromo', 'interaction', 'exclusive_access']);
  const REPETITIVE_CATS = new Set(['intro', 'outro']);

  function syncSettings() {
    api.storage.local.get({ enabled: true }, (prefs) => {
      enabled = prefs.enabled !== false;
      try {
        localStorage.setItem(
          'ninja_ext_cfg',
          JSON.stringify({ enabled, cleanPlayer: enabled })
        );
      } catch (_) {}
      window.postMessage(
        { source: 'NINJA_EXT_CONFIG', payload: { enabled, cleanPlayer: enabled } },
        '*'
      );
      applyStyles();
      drawTimelineMarkers();
    });
  }

  window.addEventListener('message', (event) => {
    if (event.source === window && event.data?.source === 'NINJA_MAIN_STAT') {
      api.runtime.sendMessage({
        type: 'NINJA_RECORD_STAT',
        count: event.data.count,
        bytes: event.data.bytes,
        seconds: event.data.seconds
      });
    }
  });

  function applyStyles() {
    let style = document.getElementById('ninja-ui-styles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'ninja-ui-styles';
      (document.head || document.documentElement).appendChild(style);
    }

    if (!enabled) {
      style.textContent = '';
      return;
    }

    style.textContent = `
      ytd-ad-slot-renderer,
      ytd-banner-promo-renderer,
      ytd-in-feed-ad-layout-renderer,
      ytd-promoted-sparkles-web-renderer,
      ytd-statement-banner-renderer,
      ytd-enforcement-message-view-model,
      tp-yt-paper-dialog:has(ytd-enforcement-message-view-model),
      #masthead-ad,
      #player-ads,
      .ytp-ad-overlay-container,
      .ytp-ad-message-container {
        display: none !important;
      }

      .ytp-progress-bar,
      .ytp-progress-list {
        overflow: visible !important;
      }

      #ninja-segment-bar {
        position: absolute;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
        z-index: 999;
      }

      @keyframes ninjaBarAurora {
        0%   { background-position: 0% 50%; }
        50%  { background-position: 100% 50%; }
        100% { background-position: 0% 50%; }
      }

      /* Matching Emerald -> Jade -> Teal -> Cyan Aurora for In-Ad & Repetitive Segments */
      .ninja-seg-aurora {
        position: absolute;
        top: -1px;
        height: calc(100% + 2px);
        min-width: 5px;
        border-radius: 3px;
        background: linear-gradient(
          90deg,
          #059669,
          #34d399,
          #22d3ee,
          #10b981,
          #0d9488
        ) !important;
        background-size: 260% 260% !important;
        animation: ninjaBarAurora 4s ease-in-out infinite !important;
        box-shadow: 0 0 8px rgba(52, 211, 153, 0.9), 0 0 4px rgba(34, 211, 238, 0.75);
      }

      #ninja-skip-toast {
        position: absolute;
        bottom: 62px;
        left: 16px;
        background: linear-gradient(130deg, rgba(2, 44, 34, 0.95), rgba(8, 145, 178, 0.9));
        color: #f3fcf9;
        font-size: 12px;
        font-weight: 700;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        padding: 7px 13px;
        border-radius: 12px;
        border: 1px solid rgba(165, 243, 252, 0.35);
        box-shadow: 0 6px 20px rgba(2, 20, 18, 0.45);
        z-index: 9999;
        pointer-events: auto;
        cursor: pointer;
      }
    `;
  }

  function getVideoId() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('v')) return params.get('v');
    const m = window.location.pathname.match(/\/shorts\/([a-zA-Z0-9_-]{11})/);
    return m ? m[1] : null;
  }

  async function sha256Hex(str) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  // Fallback detector: scans YouTube video chapters for explicit Sponsor / Intro / Outro markers
  function scanChapterSegments(duration) {
    const found = [];
    if (!duration || isNaN(duration)) return found;

    const chapterEls = document.querySelectorAll(
      'ytd-macro-markers-list-item-renderer a#endpoint'
    );
    const parsed = [];

    chapterEls.forEach((el) => {
      const titleEl = el.querySelector('h4.macro-markers, #details h4');
      const timeEl = el.querySelector('#time');
      if (!titleEl || !timeEl) return;

      const title = titleEl.textContent.trim().toLowerCase();
      const parts = timeEl.textContent.trim().split(':').map(Number);
      if (parts.some(isNaN)) return;

      let sec = 0;
      if (parts.length === 3) sec = parts[0] * 3600 + parts[1] * 60 + parts[2];
      else if (parts.length === 2) sec = parts[0] * 60 + parts[1];
      parsed.push({ title, start: sec });
    });

    for (let i = 0; i < parsed.length; i++) {
      const cur = parsed[i];
      const end = i + 1 < parsed.length ? parsed[i + 1].start : duration;
      const len = end - cur.start;
      if (len < 4) continue;

      if (/\b(sponsor|sponsored|ad\s*read|promo|promotion|partner|brought to you by)\b/.test(cur.title)) {
        found.push({
          UUID: `chap-sponsor-${cur.start}`,
          category: 'sponsor',
          segment: [cur.start, end]
        });
      } else if (/\b(intro|opening)\b/.test(cur.title) && cur.start <= 120) {
        found.push({
          UUID: `chap-intro-${cur.start}`,
          category: 'intro',
          segment: [cur.start, end]
        });
      } else if (/\b(outro|ending|credits|subscribe)\b/.test(cur.title) && cur.start >= duration * 0.65) {
        found.push({
          UUID: `chap-outro-${cur.start}`,
          category: 'outro',
          segment: [cur.start, end]
        });
      }
    }

    return found;
  }

  function filterRepetitiveSegments(list) {
    if (!Array.isArray(list)) return [];
    return list.filter((seg) => {
      if (!seg?.segment || seg.category === 'preview') return false;
      const [start, end] = seg.segment;
      const len = end - start;
      if (IN_AD_CATS.has(seg.category)) return len >= 1;
      if (REPETITIVE_CATS.has(seg.category)) return len >= 4;
      return false;
    });
  }

  async function loadSegments(videoId) {
    activeSegments = [];
    drawTimelineMarkers();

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

    try {
      const hash = await sha256Hex(videoId);
      const prefix = hash.slice(0, 4);
      const url = [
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

      const res = await fetch(url);
      if (res.ok) {
        const entries = await res.json();
        const match = Array.isArray(entries)
          ? entries.find((e) => e.videoID === videoId)
          : null;
        if (getVideoId() === videoId && match?.segments) {
          activeSegments = filterRepetitiveSegments(match.segments);
          drawTimelineMarkers();
          return;
        }
      }
    } catch (_) {}

    // Background fallback + Chapter scan fallback
    api.runtime.sendMessage({ type: 'FETCH_SEGMENTS', videoId }, (res) => {
      if (getVideoId() !== videoId) return;
      const filtered = filterRepetitiveSegments(res?.segments);
      if (filtered.length) {
        activeSegments = filtered;
      } else {
        const video = document.querySelector('video.html5-main-video');
        activeSegments = scanChapterSegments(video?.duration);
      }
      drawTimelineMarkers();
    });
  }

  function drawTimelineMarkers() {
    const container =
      document.querySelector('.ytp-progress-list') ||
      document.querySelector('.ytp-progress-bar');
    const video = document.querySelector('video.html5-main-video');

    if (
      !enabled ||
      !activeSegments.length ||
      !container ||
      !video ||
      !video.duration ||
      isNaN(video.duration)
    ) {
      document.getElementById('ninja-segment-bar')?.remove();
      return;
    }

    let bar = document.getElementById('ninja-segment-bar');
    if (!bar || !container.contains(bar)) {
      bar?.remove();
      bar = document.createElement('div');
      bar.id = 'ninja-segment-bar';
      container.appendChild(bar);
    }

    bar.innerHTML = '';
    const duration = video.duration;

    for (const seg of activeSegments) {
      const [start, end] = seg.segment;
      if (end <= start || start >= duration) continue;

      const clampedEnd = Math.min(end, duration);
      const leftPct = (start / duration) * 100;
      const widthPct = ((clampedEnd - start) / duration) * 100;

      const marker = document.createElement('div');
      marker.className = 'ninja-seg-aurora';
      marker.style.left = `${leftPct}%`;
      marker.style.width = `${widthPct}%`;
      bar.appendChild(marker);
    }
  }

  function showSkipToast(category, rewindTo) {
    const player = document.querySelector('#movie_player');
    const video = document.querySelector('video.html5-main-video');
    if (!player || !video) return;

    document.getElementById('ninja-skip-toast')?.remove();

    const labels = {
      sponsor: 'Sponsor Ad',
      selfpromo: 'Promo Segment',
      exclusive_access: 'Brand Integration',
      interaction: 'Reminder',
      intro: 'Repetitive Intro',
      outro: 'Repetitive Outro'
    };
    const toast = document.createElement('div');
    toast.id = 'ninja-skip-toast';
    toast.textContent = `Ninja Skipped ${labels[category] || 'Segment'} • Undo`;

    toast.onclick = (e) => {
      e.stopPropagation();
      lastSkipTimestamp = Date.now() + 6000;
      video.currentTime = rewindTo;
      toast.remove();
    };

    player.appendChild(toast);
    setTimeout(() => toast.remove(), 3500);
  }

  setInterval(() => {
    const vid = getVideoId();
    if (vid && vid !== currentVideoId) {
      currentVideoId = vid;
      lastSkippedUUID = null;
      loadSegments(vid);
    } else if (!vid && currentVideoId) {
      currentVideoId = null;
      activeSegments = [];
      drawTimelineMarkers();
    }

    if (!enabled) return;

    const video = document.querySelector('video.html5-main-video');
    const player = document.querySelector('#movie_player');
    if (!video) return;

    // Retry chapter scan once video duration & chapters finish rendering
    if (!activeSegments.length && video.duration > 0) {
      const chapterSegs = scanChapterSegments(video.duration);
      if (chapterSegs.length) {
        activeSegments = chapterSegs;
        drawTimelineMarkers();
      }
    }

    if (activeSegments.length && !document.getElementById('ninja-segment-bar')) {
      drawTimelineMarkers();
    }

    const isAdShowing = Boolean(
      player?.classList.contains('ad-showing') ||
      player?.classList.contains('ad-interrupting')
    );

    if (isAdShowing) {
      if (wasMutedBeforeAd === null) wasMutedBeforeAd = video.muted;
      video.muted = true;
      video.playbackRate = 16;
      if (isFinite(video.duration) && video.duration > 0) {
        if (!countedSSAIAd) {
          countedSSAIAd = true;
          const dur = Math.max(5, Math.round(video.duration));
          api.runtime.sendMessage({
            type: 'NINJA_RECORD_STAT',
            count: 1,
            bytes: dur * 400_000,
            seconds: dur
          });
        }
        video.currentTime = video.duration;
      }
      const skipBtn = document.querySelector(
        '.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-ad-overlay-close-button'
      );
      if (skipBtn) skipBtn.click();
      return;
    } else if (wasMutedBeforeAd !== null) {
      video.muted = wasMutedBeforeAd;
      video.playbackRate = 1;
      wasMutedBeforeAd = null;
      countedSSAIAd = false;
    }

    if (activeSegments.length && !video.paused) {
      const now = video.currentTime;
      for (const seg of activeSegments) {
        const [start, end] = seg.segment;
        const triggerStart = Math.max(0, start - 0.15);
        if (now >= triggerStart && now < end - 0.2) {
          if (lastSkippedUUID === seg.UUID && Date.now() - lastSkipTimestamp < 1500) {
            break;
          }
          lastSkippedUUID = seg.UUID;
          lastSkipTimestamp = Date.now();
          const savedSec = Math.max(1, Math.round(end - now));
          video.currentTime = end;
          showSkipToast(seg.category, start);
          api.runtime.sendMessage({
            type: 'NINJA_RECORD_STAT',
            count: 1,
            bytes: savedSec * 350_000,
            seconds: savedSec
          });
          break;
        }
      }
    }
  }, 80);

  window.addEventListener('yt-navigate-finish', syncSettings);

  api.storage.onChanged.addListener((changes) => {
    if (changes.enabled) {
      syncSettings();
    }
  });

  syncSettings();
})();
