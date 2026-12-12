/**
 * Selects development locales from the page URL and cycles them with the L shortcut.
 */

import { loadPreviewMessages } from './chrome-i18n';

/**
 * Query parameter that selects a locale on a development page.
 */
const LOCALE_QUERY_PARAM = 'locale';

/**
 * Selects a locale for this page and registers its keyboard shortcut.
 */
export async function setupLocalePreview(
  source: readonly string[] | Record<string, unknown>,
  signal: AbortSignal,
) {
  const messagesByLocale = getMessagesByLocale(source);
  const locales = [...messagesByLocale.keys()];
  if (!locales.length) return;

  const url = new URL(window.location.href);
  const locale = findPreviewLocale(locales, url.searchParams.get(LOCALE_QUERY_PARAM) ?? '');
  const preview = locale
    ? {
        locale: normalizeLocale(locale),
        messages: await loadPreviewMessages(locale, messagesByLocale),
      }
    : undefined;
  if (signal.aborted) return;

  const previewLocales = [...new Set(locales.map(normalizeLocale))];
  const currentLocale = preview?.locale ?? chrome.i18n.getUILanguage();
  document.addEventListener(
    'keydown',
    (event) => cycleLocale(event, previewLocales, currentLocale),
    { signal },
  );
  return preview;
}

/**
 * Indexes provided messages or references to packaged messages by locale.
 */
function getMessagesByLocale(source: readonly string[] | Record<string, unknown>) {
  const messagesByLocale = new Map<string, unknown>();
  if (Array.isArray(source)) {
    for (const locale of source) messagesByLocale.set(locale, undefined);
    return messagesByLocale;
  }

  for (const [path, messages] of Object.entries(source)) {
    const locale = getLocaleFromPath(path);
    if (locale) messagesByLocale.set(locale, messages);
  }
  return messagesByLocale;
}

/**
 * Finds the last configured locale that matches the requested locale.
 */
function findPreviewLocale(locales: string[], requestedLocale: string) {
  const normalizedLocale = normalizeLocale(requestedLocale);
  return [...locales].reverse().find((locale) => normalizeLocale(locale) === normalizedLocale);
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
  url.searchParams.set(LOCALE_QUERY_PARAM, locales[(index + 1) % locales.length]);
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
 * Reads the locale from a messages.json path.
 */
function getLocaleFromPath(path: string) {
  return path.match(/(?:^|\/)_locales\/([^/]+)\/messages\.json$/)?.[1];
}

/**
 * Converts a locale to its hyphenated form.
 */
function normalizeLocale(locale: string) {
  return locale.replaceAll('_', '-');
}
