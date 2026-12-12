/**
 * Reads and formats Chrome localization messages for a selected locale.
 */

type MessageEntry = {
  message: string;
  placeholders?: Record<string, { content: string }>;
};
export type LocaleMessages = Record<string, MessageEntry>;
export type Substitutions = string | string[];
export type Preview = {
  locale: string;
  messages: ReadonlyMap<string, MessageEntry>[];
};

/**
 * Prepares messages for the chosen locale and the manifest's fallback locale.
 */
export function loadPreviewMessages(
  locale: string,
  providedMessages: ReadonlyMap<string, unknown>,
) {
  const defaultLocale = chrome.runtime.getManifest().default_locale;
  const locales = defaultLocale && defaultLocale !== locale ? [locale, defaultLocale] : [locale];
  return Promise.all(
    locales.map(
      async (locale) =>
        prepareProvidedMessages(providedMessages.get(locale)) ?? fetchLocaleMessages(locale),
    ),
  );
}

/**
 * Looks up a preview message in the selected locale or its fallback.
 */
export function getPreviewMessage(preview: Preview, name: string, substitutions?: Substitutions) {
  for (const messages of preview.messages) {
    const entry = messages.get(name.toLowerCase());
    if (entry) return formatMessage(entry, substitutions);
  }

  return '';
}

/**
 * Fetches the extension's packaged messages for a locale.
 */
async function fetchLocaleMessages(locale: string) {
  const response = await fetch(chrome.runtime.getURL(`_locales/${locale}/messages.json`));
  if (!response.ok) {
    throw new Error(`Could not load locale "${locale}" (HTTP ${response.status}).`);
  }
  const messages: LocaleMessages = await response.json();
  return indexMessages(messages);
}

/**
 * Prepares provided messages, including a JSON module's default export.
 */
function prepareProvidedMessages(value: unknown) {
  if (typeof value !== 'object' || value === null) return;
  if ('default' in value && isLocaleMessages(value.default)) return indexMessages(value.default);
  if (isLocaleMessages(value)) return indexMessages(value);
}

/**
 * Expands named and positional substitutions in a preview message.
 */
function formatMessage(entry: MessageEntry, substitutions?: Substitutions) {
  const values = typeof substitutions === 'string' ? [substitutions] : substitutions;
  const placeholders = Object.entries(entry.placeholders ?? {});

  return entry.message.replace(
    /\$\$|\$([a-z0-9_]+)\$|\$([1-9])/gi,
    (token, name?: string, position?: string) => {
      if (position) return values?.[Number(position) - 1] ?? '';
      if (!name) return '$';

      const placeholder = placeholders.find(
        ([key]) => key.toLowerCase() === name.toLowerCase(),
      )?.[1];
      return placeholder ? formatPlaceholder(placeholder.content, values) : token;
    },
  );
}

/**
 * Expands positional substitutions inside a named placeholder.
 */
function formatPlaceholder(content: string, values?: string[]) {
  return content.replace(/\$\$|\$([1-9])/g, (_, position?: string) =>
    position ? (values?.[Number(position) - 1] ?? '') : '$',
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
