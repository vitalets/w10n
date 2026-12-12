/**
 * Selects development locales from the page URL and cycles them with the L shortcut.
 */

import { loadPreview } from './chrome-i18n';

/**
 * Query parameter that selects a locale on a development page.
 */
const LOCALE_PARAM = 'locale';

/**
 * Selects a locale for this page and registers its keyboard shortcut.
 */
export async function setupLocalePreview(locales: readonly string[], signal: AbortSignal) {
  const directories = new Map(locales.map((locale) => [toLanguageTag(locale), locale]));
  const url = new URL(window.location.href);
  const language = url.searchParams.get(LOCALE_PARAM) ?? '';
  const directory = directories.get(language);
  const preview = directory ? await loadPreview(language, directory) : undefined;
  if (signal.aborted) return;

  const languages = [...directories.keys()];
  const currentLanguage = preview?.language ?? chrome.i18n.getUILanguage();
  document.addEventListener('keydown', (event) => cycleLocale(event, languages, currentLanguage), {
    signal,
  });
  return preview;
}

/**
 * Reloads the page with the next preview locale when L is pressed.
 */
function cycleLocale(event: KeyboardEvent, languages: string[], currentLanguage: string) {
  if (!isLocaleShortcut(event)) return;

  const current = toLanguageTag(currentLanguage).toLowerCase();
  const base = current.split('-')[0];
  const exactIndex = languages.findIndex((language) => language.toLowerCase() === current);
  const index =
    exactIndex >= 0
      ? exactIndex
      : languages.findIndex((language) => language.toLowerCase().split('-')[0] === base);

  const url = new URL(window.location.href);
  url.searchParams.set(LOCALE_PARAM, languages[(index + 1) % languages.length]);
  window.location.replace(url.href);
}

/**
 * Keeps locale cycling out of text editing and other keyboard shortcuts.
 */
function isLocaleShortcut(event: KeyboardEvent) {
  const { altKey, ctrlKey, metaKey, defaultPrevented, repeat, isComposing } = event;
  const blocked = [altKey, ctrlKey, metaKey, defaultPrevented, repeat, isComposing].some(Boolean);
  return event.key.toLowerCase() === 'l' && !blocked && !isEditable(event.composedPath()[0]);
}

/**
 * Identifies form controls and editable content that receive typed input.
 */
function isEditable(target: EventTarget) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || Boolean(target.closest('input, textarea, select')))
  );
}

/**
 * Converts a Chrome locale directory to a language tag for the page URL.
 */
function toLanguageTag(locale: string) {
  return locale.replaceAll('_', '-');
}
