/**
 * 5-Tier Multi-CDN Webfont Lazy Loader backed by `guohub8080/guohub-fonts`.
 *
 * Tier priority (identical immutable assets across all mirrors, unicode-range chunked `.woff2`):
 *   1. Cloudflare R2 custom domain (`https://assets.guohub.top/font/`) — China-friendly & edge-cached
 *   2. jsDelivr Fastly China-optimized mirror (`@v1.6`)
 *   3. jsDelivr global CDN (`@v1.6`)
 *   4. Cloudflare Pages (`https://guohub-fonts.pages.dev/`)
 *   5. GitHub Pages (`https://guohub8080.github.io/guohub-fonts/`)
 *
 * Non-blocking (`font-display: swap`): falls back gracefully to system fonts if all mirrors are offline.
 */

const GUOHUB_FONTS_TAG = 'v1.6';

const CDN_PREFIXES: readonly string[] = [
  'https://assets.guohub.top/font/',
  `https://fastly.jsdelivr.net/gh/guohub8080/guohub-fonts@${GUOHUB_FONTS_TAG}/`,
  `https://cdn.jsdelivr.net/gh/guohub8080/guohub-fonts@${GUOHUB_FONTS_TAG}/`,
  'https://guohub-fonts.pages.dev/',
  'https://guohub8080.github.io/guohub-fonts/',
];

interface WebfontSpec {
  id: string;
  relCss: string;
  /** Optional external fallback URL if a newly added tag hasn't been synced to R2/Pages yet */
  extraFallbackUrl?: string;
}

const STUDIO_WEBFONTS: readonly WebfontSpec[] = [
  {
    id: 'google-sans-v',
    relCss: 'english/google-sans-v/google-sans-v.css',
    extraFallbackUrl: 'https://fonts.googleapis.com/css2?family=Google+Sans:opsz,wght@17..18,400..700&display=swap',
  },
  {
    id: 'google-sans-code-v',
    relCss: 'english/google-sans-code-v/google-sans-code-v.css',
    extraFallbackUrl: 'https://fonts.googleapis.com/css2?family=Google+Sans+Code:wght@400..600&display=swap',
  },
  {
    id: 'minsans-v',
    relCss: 'cjk/minsans/result.css',
  },
];

const started = new Set<string>();

function loadWithFallback(id: string, urls: string[]): void {
  if (typeof document === 'undefined' || started.has(id) || urls.length === 0) return;
  started.add(id);

  const tryIndex = (idx: number) => {
    if (idx >= urls.length) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.crossOrigin = 'anonymous';
    link.dataset.webfontId = id;
    link.dataset.webfontTier = String(idx + 1);
    link.href = urls[idx];
    link.onerror = () => {
      link.remove();
      tryIndex(idx + 1);
    };
    document.head.appendChild(link);
  };

  tryIndex(0);
}

/** Initialize studio webfonts (`Google Sans` + `Google Sans Code` + `MiSans`) via 5-tier CDN fallback */
export function initStudioWebfonts(): void {
  for (const font of STUDIO_WEBFONTS) {
    const urls = CDN_PREFIXES.map((prefix) => `${prefix}${font.relCss}`);
    if (font.extraFallbackUrl) {
      urls.push(font.extraFallbackUrl);
    }
    loadWithFallback(font.id, urls);
  }
}
