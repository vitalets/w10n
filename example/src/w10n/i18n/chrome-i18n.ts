/**
 * Reads Chrome localization messages and formats their substitutions.
 */

export type MessageEntry = {
  message: string;
  placeholders?: Record<string, { content: string }>;
};
export type LocaleMessages = Record<string, MessageEntry>;
export type Substitutions = string | number | (string | number)[];

/**
 * Looks up a Chrome message with string or numeric substitutions.
 */
export function getChromeMessage(name: string, substitutions?: Substitutions) {
  const chromeSubstitutions = typeof substitutions === 'number' ? [substitutions] : substitutions;
  return chrome.i18n.getMessage(name, chromeSubstitutions);
}

/**
 * Expands named and positional substitutions in a Chrome localization message.
 */
export function formatMessage(entry: MessageEntry, substitutions?: Substitutions) {
  const values = (Array.isArray(substitutions) ? substitutions : [substitutions]).map((value) =>
    String(value ?? ''),
  );
  const placeholders = Object.entries(entry.placeholders ?? {});

  return entry.message.replace(
    /\$\$|\$([a-z0-9_]+)\$|\$([1-9])/gi,
    (token, name?: string, position?: string) => {
      if (position) return values[Number(position) - 1] ?? '';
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
function formatPlaceholder(content: string, values: string[]) {
  return content.replace(/\$\$|\$([1-9])/g, (_, position?: string) =>
    position ? (values[Number(position) - 1] ?? '') : '$',
  );
}
