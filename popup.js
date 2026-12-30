const fontLink = document.createElement('link');
fontLink.rel = 'stylesheet';
fontLink.href = [
  'https://',
  'fonts',
  '.googleapis',
  '.com',
  '/css2?family=Mona+Sans:wght@400;500;600;700;800&display=swap'
].join('');
document.head.appendChild(fontLink);

const patternLayer = document.querySelector('.silhouette-layer');
if (patternLayer) {
  patternLayer.style.opacity = '0.22';
  patternLayer.innerHTML = `
    <svg width="100%" height="100%" style="display:block;">
      <defs>
        <pattern id="ninja-silhouettes" width="156" height="156" patternUnits="userSpaceOnUse">
          <animateTransform attributeName="patternTransform" type="translate" from="0 0" to="156 156" dur="30s" repeatCount="indefinite" />
          <g fill="#ecfeff">
            <path d="M36 10
                     C23 10 17 19 18 32
                     C19 42 22 49 28 55
                     L36 62
                     L44 55
                     C50 49 53 42 54 32
                     C55 19 49 10 36 10 Z
                     M22.5 23.5 Q27.5 19.5 32.5 23.5 Q27.5 21.8 22.5 23.5 Z
                     M39.5 23.5 Q44.5 19.5 49.5 23.5 Q44.5 21.8 39.5 23.5 Z
                     M23 26.5 Q27.5 24 32 26.8 Q27.5 28.6 23 26.5 Z
                     M40 26.8 Q44.5 24 49 26.5 Q44.5 28.6 40 26.8 Z
                     M21.5 40 Q28.5 35.5 36 39.5 Q43.5 35.5 50.5 40 Q44 43.2 36 40.8 Q28 43.2 21.5 40 Z
                     M33.8 44.5 L38.2 44.5 L36 57.5 Z"/>
            <path d="M84 64 L94 54 L96.8 56.8 L86.8 66.8 Z"/>
            <rect x="92" y="51.5" width="9" height="2.6" rx="1.3" transform="rotate(45 96.5 52.8)"/>
            <path d="M97 51.5 Q116 33 138 11 L141.5 12.5 Q120 35.5 99.5 54 Z"/>
            <path d="M120 82 L124.2 93.8 L136 98 L124.2 102.2 L120 114 L115.8 102.2 L104 98 L115.8 93.8 Z"/>
            <circle cx="120" cy="98" r="2.6" fill="#065f46"/>
            <path d="M35 84 C35 84 20 98 20 107 C20 113 25 117 29.8 117 C32.1 117 33.8 115.7 34.2 114.2 L31.2 124 L38.8 124 L35.8 114.2 C36.2 115.7 37.9 117 40.2 117 C45 117 50 113 50 107 C50 98 35 84 35 84 Z"/>
            <path d="M82 98 L89 111 L82 119 L75 111 Z"/>
            <rect x="80.7" y="119" width="2.6" height="9" rx="1"/>
            <circle cx="82" cy="131.5" r="3.4" fill="none" stroke="#ecfeff" stroke-width="1.8"/>
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#ninja-silhouettes)" />
    </svg>
  `;
}

const api = typeof browser !== 'undefined' ? browser : chrome;
const EMPTY_STATS = { adsBlocked: 0, bytesSaved: 0, secondsSaved: 0 };

const adsEl = document.getElementById('adsBlocked');
const dataEl = document.getElementById('bandwidthSaved');
const timeEl = document.getElementById('timeSaved');
const stealthBtn = document.getElementById('stealthBtn');
const statusBadge = document.getElementById('statusBadge');
const resetStatsBtn = document.getElementById('resetStatsBtn');

let isEnabled = true;

function formatDataGB(bytes) {
  if (!bytes || bytes <= 0) return '0.00 GB';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1024) return `${(gb / 1024).toFixed(2)} TB`;
  return `${gb.toFixed(2)} GB`;
}

function formatCountK(num) {
  const n = Math.max(0, Math.floor(num || 0));
  if (n < 1000) return n.toString();
  if (n < 1_000_000) {
    return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
}

function formatTime(seconds) {
  if (!seconds || seconds <= 0) return '0m';
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m`;
}

function renderStats(stats = EMPTY_STATS) {
  adsEl.textContent = formatCountK(stats.adsBlocked);
  dataEl.textContent = formatDataGB(stats.bytesSaved);
  timeEl.textContent = formatTime(stats.secondsSaved);
}

function renderMasterState(enabled) {
  isEnabled = Boolean(enabled);
  stealthBtn.classList.toggle('off', !isEnabled);
  statusBadge.classList.toggle('off', !isEnabled);
  statusBadge.innerHTML = isEnabled
    ? '<span class="dot"></span>Active'
    : '<span class="dot"></span>Off';
}

api.storage.local.get({ enabled: true, stats: EMPTY_STATS }, (prefs) => {
  renderMasterState(prefs.enabled);
  renderStats(prefs.stats);
});

api.storage.onChanged.addListener((changes) => {
  if (changes.stats?.newValue) renderStats(changes.stats.newValue);
  if (changes.enabled) renderMasterState(changes.enabled.newValue);
});

stealthBtn.addEventListener('click', () => {
  const next = !isEnabled;
  renderMasterState(next);
  api.storage.local.set({ enabled: next });
});

resetStatsBtn.addEventListener('click', () => {
  renderStats(EMPTY_STATS);
  resetStatsBtn.textContent = 'Reset ✓';
  api.storage.local.set({ stats: { ...EMPTY_STATS } }, () => {
    api.runtime.sendMessage({ type: 'NINJA_RESET_STATS' });
  });
  setTimeout(() => {
    resetStatsBtn.textContent = 'Reset';
  }, 900);
});
