/**
 * Reads and formats Chrome localization messages for a selected locale.
 */

type MessageEntry = {
  message: string;
  placeholders?: Record<string, { content: string }>;
};
export type Catalog = Record<string, MessageEntry>;
export type Substitutions = string | string[];
export type Preview = {
  language: string;
  catalogs: ReadonlyMap<string, MessageEntry>[];
};

/**
 * Loads the chosen locale and the manifest's fallback catalog.
 */
export async function loadPreview(language: string, directory: string) {
  const defaultLocale = chrome.runtime.getManifest().default_locale;
  const directories =
    defaultLocale && defaultLocale !== directory ? [directory, defaultLocale] : [directory];
  const catalogs = await Promise.all(directories.map(loadCatalog));
  return { language, catalogs };
}

/**
 * Looks up a preview message in the selected locale or its fallback.
 */
export function getPreviewMessage(preview: Preview, name: string, substitutions?: Substitutions) {
  for (const catalog of preview.catalogs) {
    const entry = catalog.get(name.toLowerCase());
    if (entry) return formatMessage(entry, substitutions);
  }

  return '';
}

/**
 * Reads a packaged extension catalog for case-insensitive lookup.
 */
async function loadCatalog(directory: string) {
  const response = await fetch(chrome.runtime.getURL(`_locales/${directory}/messages.json`));
  if (!response.ok) {
    throw new Error(`Could not load locale "${directory}" (HTTP ${response.status}).`);
  }
  const catalog: Catalog = await response.json();
  return new Map(Object.entries(catalog).map(([name, entry]) => [name.toLowerCase(), entry]));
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
