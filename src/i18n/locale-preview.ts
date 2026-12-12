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
export async function setupLocalePreview(
  localeDirectories: readonly string[],
  signal: AbortSignal,
) {
  const directories = new Map(
    localeDirectories.map((directory) => [normalizeLocale(directory), directory]),
  );
  const url = new URL(window.location.href);
  const locale = normalizeLocale(url.searchParams.get(LOCALE_PARAM) ?? '');
  const directory = directories.get(locale);
  const preview = directory ? await loadPreview(locale, directory) : undefined;
  if (signal.aborted) return;

  const locales = [...directories.keys()];
  const currentLocale = preview?.locale ?? chrome.i18n.getUILanguage();
  document.addEventListener('keydown', (event) => cycleLocale(event, locales, currentLocale), {
    signal,
  });
  return preview;
}

/**
 * Reloads the page with the next preview locale when L is pressed.
 */
function cycleLocale(event: KeyboardEvent, locales: string[], currentLocale: string) {
  if (!isLocaleShortcut(event)) return;

  const normalizedLocale = normalizeLocale(currentLocale).toLowerCase();
  const baseLocale = normalizedLocale.split('-')[0];
  const exactIndex = locales.findIndex((locale) => locale.toLowerCase() === normalizedLocale);
  const index =
    exactIndex >= 0
      ? exactIndex
      : locales.findIndex((locale) => locale.toLowerCase().split('-')[0] === baseLocale);

  const url = new URL(window.location.href);
  url.searchParams.set(LOCALE_PARAM, locales[(index + 1) % locales.length]);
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
 * Converts a locale to its hyphenated form.
 */
function normalizeLocale(locale: string) {
  return locale.replaceAll('_', '-');
}
