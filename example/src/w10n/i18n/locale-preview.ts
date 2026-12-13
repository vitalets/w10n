/**
 * Applies locale previews from imported messages and cycles them with the L shortcut.
 */

import {
  formatMessage,
  type LocaleMessages,
  type MessageEntry,
  type Substitutions,
} from './chrome-i18n';

/**
 * Query parameter that selects a locale on a development page.
 */
const LOCALE_QUERY_PARAM = 'locale';

type LocaleMessageImport = LocaleMessages | { default: LocaleMessages };
export type LocaleMessageImports = Record<string, LocaleMessageImport>;
type Preview = {
  locale: string;
  messages: ReadonlyMap<string, MessageEntry>[];
};

let localePreview: Preview | undefined;
let previewSetup: AbortController | undefined;

/**
 * Enables previews from imported messages and replaces the keyboard shortcut.
 */
export function enableLocalePreview(source: LocaleMessageImports) {
  previewSetup?.abort();
  previewSetup = undefined;
  localePreview = undefined;
  if (typeof window === 'undefined') return;

  const messagesByLocale = getMessagesByLocale(source);
  const locales = [...messagesByLocale.keys()];
  if (!locales.length) return;

  const url = new URL(window.location.href);
  const locale = findPreviewLocale(locales, url.searchParams.get(LOCALE_QUERY_PARAM) ?? '');
  const preview = locale
    ? {
        locale: normalizeLocale(locale),
        messages: indexPreviewMessages(locale, messagesByLocale),
      }
    : undefined;

  const previewLocales = [...new Set(locales.map(normalizeLocale))];
  const currentLocale = preview?.locale ?? chrome.i18n.getUILanguage();
  previewSetup = new AbortController();
  document.addEventListener(
    'keydown',
    (event) => cycleLocale(event, previewLocales, currentLocale),
    { signal: previewSetup.signal },
  );
  localePreview = preview;
}

/**
 * Returns the active preview locale when one is selected.
 */
export function getPreviewLocale() {
  return localePreview?.locale;
}

/**
 * Looks up a preview message in the selected locale or its fallback.
 */
export function getPreviewMessage(name: string, substitutions?: Substitutions) {
  if (!localePreview) return;

  for (const messages of localePreview.messages) {
    const entry = messages.get(name.toLowerCase());
    if (entry) return formatMessage(entry, substitutions);
  }

  return '';
}

/**
 * Maps imported messages to their locale directories.
 */
function getMessagesByLocale(source: LocaleMessageImports) {
  const messagesByLocale = new Map<string, LocaleMessageImport>();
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
 * Prepares messages for the chosen locale and the manifest's fallback locale.
 */
function indexPreviewMessages(
  locale: string,
  messagesByLocale: ReadonlyMap<string, LocaleMessageImport>,
) {
  const defaultLocale = chrome.runtime.getManifest().default_locale;
  const locales = defaultLocale && defaultLocale !== locale ? [locale, defaultLocale] : [locale];
  const indexedMessages = [];
  for (const locale of locales) {
    const messages = indexImportedMessages(messagesByLocale.get(locale));
    if (messages) indexedMessages.push(messages);
  }
  return indexedMessages;
}

/**
 * Indexes imported messages, including a JSON module's default export.
 */
function indexImportedMessages(value: unknown) {
  if (typeof value !== 'object' || value === null) return;
  if ('default' in value && isLocaleMessages(value.default)) return indexMessages(value.default);
  if (isLocaleMessages(value)) return indexMessages(value);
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
 * Identifies Chrome locale messages by their entries.
 */
function isLocaleMessages(value: unknown): value is LocaleMessages {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const entries: unknown[] = Object.values(value);
  return entries.every(
    (entry) =>
      entry !== null &&
      typeof entry === 'object' &&
      'message' in entry &&
      typeof entry.message === 'string',
  );
}

/**
 * Indexes messages for case-insensitive lookup.
 */
function indexMessages(messages: LocaleMessages) {
  return new Map(Object.entries(messages).map(([name, entry]) => [name.toLowerCase(), entry]));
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
