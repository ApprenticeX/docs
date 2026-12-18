const SETTINGS_KEY = 'foliopdf_settings_v1';

export const DEFAULT_SETTINGS = {
  appTheme: 'system', // 'system' | 'light' | 'dark'
  readerDefaultBg: 'dark', // 'dark' | 'light'
  readerKeepAwake: true,
  readerGap: 'compact', // 'compact' | 'normal'
  scannerDefaultFilter: 'magic', // 'magic' | 'bw' | 'grayscale' | 'original'
  scannerAutoDetect: true,
};

/**
 * Load persisted FolioPDF settings from localStorage, merged with defaults.
 * @returns {typeof DEFAULT_SETTINGS}
 */
export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_SETTINGS };
    }
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/**
 * Persist FolioPDF settings to localStorage.
 * @param {typeof DEFAULT_SETTINGS} settings
 */
export function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (e) {
    console.warn('Could not persist settings to localStorage:', e);
  }
}

/**
 * Resolve and apply the active app theme to `document.documentElement`.
 * @param {'system' | 'light' | 'dark'} appTheme
 * @returns {'light' | 'dark'}
 */
export function applyAppTheme(appTheme) {
  let resolved = 'light';
  if (appTheme === 'dark') {
    resolved = 'dark';
  } else if (appTheme === 'light') {
    resolved = 'light';
  } else if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    resolved = 'dark';
  }

  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', resolved);
  }
  return resolved;
}
