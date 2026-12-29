const currentHost = window.location.hostname;
let isAllowlisted = false;

function syncInjectorState(enabled) {
  window.postMessage({ type: 'ADKILL_SET_STATE', enabled }, '*');
}

function applyCosmeticFilters() {
  chrome.storage.sync.get(['allowlist'], (syncData) => {
    const allowlist = syncData.allowlist || [];
    isAllowlisted = allowlist.includes(currentHost);
    syncInjectorState(!isAllowlisted);

    if (isAllowlisted) {
      const existingStyle = document.getElementById('adkill-cosmetic-style');
      if (existingStyle) existingStyle.remove();
      return;
    }

    chrome.storage.local.get(['compiledCosmeticRules'], (localData) => {
      const rules = localData.compiledCosmeticRules || [];
      const matchingSelectors = rules
        .filter(r => r.domain === '*' || currentHost.endsWith(r.domain))
        .map(r => r.selector);

      if (matchingSelectors.length === 0) return;

      let styleTag = document.getElementById('adkill-cosmetic-style');
      if (!styleTag) {
        styleTag = document.createElement('style');
        styleTag.id = 'adkill-cosmetic-style';
        (document.head || document.documentElement).appendChild(styleTag);
      }

      styleTag.textContent = `${matchingSelectors.join(',\n')} {
        display: none !important;
        visibility: hidden !important;
        height: 0 !important;
        pointer-events: none !important;
      }`;
    });
  });
}

applyCosmeticFilters();

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.compiledCosmeticRules) {
    applyCosmeticFilters();
  }
  if (area === 'sync' && changes.allowlist) {
    applyCosmeticFilters();
  }
});

// ============================================================================
// Seamless Mid-Segment Video Ad Skipper & Overlay Cleaner
// ============================================================================
const SKIP_BUTTON_SELECTORS = [
  '.ytp-ad-skip-button',
  '.ytp-ad-skip-button-modern',
  '.ytp-skip-ad-button',
  '.videoAdUiSkipButton',
  '.ima-ad-container .skip-button',
  '[class*="skip-ad" i]',
  '[id*="skip-ad" i]',
  'button[aria-label*="Skip ad" i]'
].join(', ');

const AD_OVERLAY_SELECTORS = [
  '.ytp-ad-overlay-container',
  '.ytp-ad-text-overlay',
  '.ytp-ad-player-overlay',
  '.ytp-ad-action-interstitial',
  '.ima-ad-container',
  '.vjs-ad-playing .vjs-ad-control-bar'
].join(', ');

let savedPlaybackState = null;

function isAdPlayingInPlayer(video) {
  const playerContainer =
    video.closest('.html5-video-player, .video-js, .jwplayer, [class*="player" i]') ||
    video.parentElement;

  if (!playerContainer) return false;

  // Check common player ad-break classes and attributes
  if (
    playerContainer.classList.contains('ad-showing') ||
    playerContainer.classList.contains('ad-interrupting') ||
    playerContainer.classList.contains('vjs-ad-playing') ||
    playerContainer.classList.contains('jw-state-advertising') ||
    playerContainer.querySelector('.ytp-ad-player-overlay, .ytp-ad-preview-container, [class*="ad-badge" i]')
  ) {
    return true;
  }

  // Check if video src itself points to a known ad stream
  const src = video.currentSrc || video.src || '';
  if (/doubleclick\.net|googlesyndication\.com|\/pagead\/|oad=|adformat=/i.test(src)) {
    return true;
  }

  return false;
}

function handleMidSegmentAds() {
  if (isAllowlisted) return;

  // 1. Click any visible skip buttons immediately
  document.querySelectorAll(SKIP_BUTTON_SELECTORS).forEach((btn) => {
    if (btn && typeof btn.click === 'function' && btn.offsetParent !== null) {
      btn.click();
    }
  });

  // 2. Hide non-blocking mid-roll banner overlays
  document.querySelectorAll(AD_OVERLAY_SELECTORS).forEach((el) => {
    el.style.setProperty('display', 'none', 'important');
  });

  // 3. Fast-forward & mute active mid-roll video segments seamlessly
  document.querySelectorAll('video').forEach((video) => {
    if (isAdPlayingInPlayer(video)) {
      if (!savedPlaybackState) {
        savedPlaybackState = {
          muted: video.muted,
          volume: video.volume,
          playbackRate: video.playbackRate || 1
        };
      }

      video.muted = true;
      video.playbackRate = 16;

      if (Number.isFinite(video.duration) && video.duration > 0) {
        const targetTime = Math.max(0, video.duration - 0.1);
        if (video.currentTime < targetTime) {
          video.currentTime = targetTime;
        }
      }
    } else if (savedPlaybackState) {
      // Restore normal playback immediately when main content resumes
      video.muted = savedPlaybackState.muted;
      video.volume = savedPlaybackState.volume;
      video.playbackRate = savedPlaybackState.playbackRate;
      savedPlaybackState = null;
    }
  });
}

// Run high-frequency check during video playback + DOM mutations
const adObserver = new MutationObserver(() => handleMidSegmentAds());

function initVideoAdBlocker() {
  if (!document.body) {
    requestAnimationFrame(initVideoAdBlocker);
    return;
  }
  adObserver.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'src']
  });
  setInterval(handleMidSegmentAds, 250);
}

initVideoAdBlocker();

// ============================================================================
// Cross-platform Element Picker (Desktop Mouse + Android Touch)
// ============================================================================
let pickerActive = false;
let highlightBox = null;
let selectedElement = null;

function generateCssSelector(el) {
  if (el.id) return `#${CSS.escape(el.id)}`;
  if (el.className && typeof el.className === 'string') {
    const classes = el.className.trim().split(/\s+/).filter(c => c && !c.startsWith('adkill'));
    if (classes.length > 0) {
      return `${el.tagName.toLowerCase()}.${classes.map(c => CSS.escape(c)).join('.')}`;
    }
  }
  return el.tagName.toLowerCase();
}

function highlightTarget(el) {
  if (!el || el === highlightBox) return;
  selectedElement = el;
  const rect = el.getBoundingClientRect();
  Object.assign(highlightBox.style, {
    top: `${rect.top}px`,
    left: `${rect.left}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`
  });
}

function blockSelectedElement() {
  if (selectedElement) {
    const selector = generateCssSelector(selectedElement);
    const fullRule = `${currentHost}##${selector}`;
    chrome.runtime.sendMessage({ type: 'ADD_COSMETIC_RULE', rule: fullRule });
    selectedElement.style.setProperty('display', 'none', 'important');
  }
  stopPicker();
}

function startPicker() {
  if (pickerActive) return;
  pickerActive = true;
  selectedElement = null;

  highlightBox = document.createElement('div');
  Object.assign(highlightBox.style, {
    position: 'fixed',
    pointerEvents: 'none',
    backgroundColor: 'rgba(239, 68, 68, 0.35)',
    border: '2px solid #dc2626',
    zIndex: '2147483647',
    transition: 'all 0.05s ease'
  });
  document.body.appendChild(highlightBox);

  document.addEventListener('mousemove', onMouseMove, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('touchstart', onTouchStart, { capture: true, passive: false });
  document.addEventListener('keydown', onKeyDown, true);
}

function stopPicker() {
  pickerActive = false;
  selectedElement = null;
  if (highlightBox) highlightBox.remove();
  document.removeEventListener('mousemove', onMouseMove, true);
  document.removeEventListener('click', onClick, true);
  document.removeEventListener('touchstart', onTouchStart, true);
  document.removeEventListener('keydown', onKeyDown, true);
}

function onMouseMove(e) {
  highlightTarget(e.target);
}

function onClick(e) {
  e.preventDefault();
  e.stopPropagation();
  if (e.target !== selectedElement) highlightTarget(e.target);
  blockSelectedElement();
}

// On Android: 1st tap highlights the element in red, 2nd tap on the same element blocks it
function onTouchStart(e) {
  e.preventDefault();
  e.stopPropagation();
  const touched = e.touches[0].target;
  if (touched === selectedElement) {
    blockSelectedElement();
  } else {
    highlightTarget(touched);
  }
}

function onKeyDown(e) {
  if (e.key === 'Escape') stopPicker();
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'START_PICKER') startPicker();
});
