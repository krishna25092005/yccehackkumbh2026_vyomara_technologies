export interface SiteLanguage {
  code: string;
  name: string;
  native: string;
}

/**
 * English + 21 major Indian languages supported by both Google Translate
 * and the OPaS AI backend assistant.
 */
export const INDIAN_LANGUAGES: SiteLanguage[] = [
  { code: 'en', name: 'English', native: 'English' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी' },
  { code: 'bn', name: 'Bengali', native: 'বাংলা' },
  { code: 'te', name: 'Telugu', native: 'తెలుగు' },
  { code: 'mr', name: 'Marathi', native: 'मराठी' },
  { code: 'ta', name: 'Tamil', native: 'தமிழ்' },
  { code: 'ur', name: 'Urdu', native: 'اردو' },
  { code: 'gu', name: 'Gujarati', native: 'ગુજરાતી' },
  { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ' },
  { code: 'or', name: 'Odia', native: 'ଓଡ଼ିଆ' },
  { code: 'ml', name: 'Malayalam', native: 'മലയാളം' },
  { code: 'pa', name: 'Punjabi', native: 'ਪੰਜਾਬੀ' },
  { code: 'as', name: 'Assamese', native: 'অসমীয়া' },
  { code: 'mai', name: 'Maithili', native: 'मैथिली' },
  { code: 'sa', name: 'Sanskrit', native: 'संस्कृतम्' },
  { code: 'ne', name: 'Nepali', native: 'नेपाली' },
  { code: 'kok', name: 'Konkani', native: 'कोंकणी' },
  { code: 'sd', name: 'Sindhi', native: 'سنڌي' },
  { code: 'doi', name: 'Dogri', native: 'डोगरी' },
  { code: 'mni-Mtei', name: 'Manipuri', native: 'ꯃꯅꯤꯄꯨꯔꯤ' },
  { code: 'bho', name: 'Bhojpuri', native: 'भोजपुरी' },
  { code: 'lus', name: 'Mizo', native: 'Mizo' },
];

const STORAGE_KEY = 'opas_language';
const VALID_CODES = new Set(INDIAN_LANGUAGES.map((l) => l.code));

declare global {
  interface Window {
    googleTranslateElementInit?: () => void;
    google?: {
      translate?: {
        TranslateElement?: {
          new (
            options: {
              pageLanguage: string;
              includedLanguages: string;
              autoDisplay?: boolean;
            },
            elementId: string,
          ): unknown;
        };
      };
    };
  }
}

let scriptPromise: Promise<void> | null = null;

export function getLanguageMeta(code: string): SiteLanguage {
  return INDIAN_LANGUAGES.find((l) => l.code === code) ?? INDIAN_LANGUAGES[0];
}

export function getStoredLanguage(): string {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && VALID_CODES.has(saved)) return saved;
  } catch {
    // Ignore storage access errors in restricted contexts.
  }

  const match = document.cookie.match(/(?:^|;\s*)googtrans=\/en\/([^;]+)/);
  if (match?.[1] && VALID_CODES.has(match[1])) {
    return match[1];
  }
  return 'en';
}

function setGoogTransCookie(code: string): void {
  const host = window.location.hostname;
  if (code === 'en') {
    const expired = 'expires=Thu, 01 Jan 1970 00:00:00 UTC';
    document.cookie = `googtrans=; ${expired}; path=/; SameSite=Lax`;
    if (host && host !== 'localhost') {
      document.cookie = `googtrans=; ${expired}; path=/; domain=${host}; SameSite=Lax`;
    }
    return;
  }

  const value = `/en/${code}`;
  document.cookie = `googtrans=${value}; path=/; SameSite=Lax`;
  if (host && host !== 'localhost') {
    document.cookie = `googtrans=${value}; path=/; domain=${host}; SameSite=Lax`;
  }
}

function waitForComboElement(timeoutMs = 3000): Promise<HTMLSelectElement | null> {
  const existing = document.querySelector<HTMLSelectElement>('select.goog-te-combo');
  if (existing) return Promise.resolve(existing);

  const container = document.getElementById('google_translate_element');
  if (!container) return Promise.resolve(null);

  return new Promise((resolve) => {
    let settled = false;
    const done = (el: HTMLSelectElement | null) => {
      if (settled) return;
      settled = true;
      observer.disconnect();
      window.clearTimeout(timer);
      resolve(el);
    };

    const observer = new MutationObserver(() => {
      const combo = document.querySelector<HTMLSelectElement>('select.goog-te-combo');
      if (combo) done(combo);
    });
    observer.observe(container, { childList: true, subtree: true });

    const timer = window.setTimeout(() => {
      done(document.querySelector<HTMLSelectElement>('select.goog-te-combo'));
    }, timeoutMs);
  });
}

function ensureGoogleTranslateLoaded(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (document.querySelector('select.goog-te-combo')) {
    return Promise.resolve();
  }
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<void>((resolve) => {
    const finish = () => resolve();

    window.googleTranslateElementInit = () => {
      try {
        const container = document.getElementById('google_translate_element');
        const TranslateElement = window.google?.translate?.TranslateElement;
        if (container && TranslateElement && !container.hasChildNodes()) {
          new TranslateElement(
            {
              pageLanguage: 'en',
              includedLanguages: INDIAN_LANGUAGES.map((l) => l.code).join(','),
              autoDisplay: false,
            },
            'google_translate_element',
          );
        }
      } catch {
        // Ignore widget init errors when offline or blocked.
      } finally {
        void waitForComboElement(2500).then(finish);
      }
    };

    const existing = document.getElementById('opas-google-translate-script');
    if (existing) {
      void waitForComboElement(2000).then(finish);
      return;
    }

    const script = document.createElement('script');
    script.id = 'opas-google-translate-script';
    script.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
    script.async = true;
    script.onerror = () => finish();
    document.head.appendChild(script);

    window.setTimeout(finish, 3500);
  });

  return scriptPromise;
}

/**
 * Warm up Google Translate in the background on app load so switching
 * languages from the navbar happens with zero script-download delay.
 */
export function preloadGoogleTranslate(): void {
  if (typeof window === 'undefined') return;
  void ensureGoogleTranslateLoaded();
}

function triggerComboChange(combo: HTMLSelectElement | null, code: string): boolean {
  if (!combo) return false;
  const targetValue = code === 'en' ? 'en' : code;
  const hasOption = Array.from(combo.options).some((opt) => opt.value === targetValue);
  combo.value = hasOption ? targetValue : code === 'en' ? '' : code;
  combo.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

function tryInstantRestoreEnglish(): boolean {
  try {
    const bannerFrame = document.querySelector<HTMLIFrameElement>('iframe.goog-te-banner-frame, iframe.skiptranslate');
    const restoreBtn = bannerFrame?.contentDocument?.querySelector<HTMLButtonElement>('button[id$=".restore"]');
    if (restoreBtn) {
      restoreBtn.click();
      return true;
    }
  } catch {
    // Cross-origin frame access may throw; fall through to combo/reload.
  }
  const combo = document.querySelector<HTMLSelectElement>('select.goog-te-combo');
  return triggerComboChange(combo, 'en');
}

/**
 * Persist the chosen language and synchronize Google Translate across the DOM.
 */
export async function applySiteLanguage(rawCode: string): Promise<string> {
  const code = VALID_CODES.has(rawCode) ? rawCode : 'en';

  try {
    window.localStorage.setItem(STORAGE_KEY, code);
  } catch {
    // Ignore storage errors.
  }

  setGoogTransCookie(code);

  if (code === 'en') {
    const isTranslated =
      document.documentElement.classList.contains('translated-ltr') ||
      document.documentElement.classList.contains('translated-rtl');
    if (isTranslated) {
      tryInstantRestoreEnglish();
      window.setTimeout(() => {
        if (
          document.documentElement.classList.contains('translated-ltr') ||
          document.documentElement.classList.contains('translated-rtl')
        ) {
          window.location.reload();
        }
      }, 60);
    }
    return code;
  }

  // Fast path: widget is already preloaded in the DOM.
  const immediateCombo = document.querySelector<HTMLSelectElement>('select.goog-te-combo');
  if (immediateCombo) {
    triggerComboChange(immediateCombo, code);
    return code;
  }

  await ensureGoogleTranslateLoaded();
  const combo = await waitForComboElement(2000);
  triggerComboChange(combo, code);
  return code;
}
