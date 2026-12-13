/**
 * Formats messages using Chrome localization syntax.
 */

export type MessageEntry = {
  message: string;
  placeholders?: Record<string, { content: string }>;
};
export type LocaleMessages = Record<string, MessageEntry>;
export type Substitutions = string | string[];

/**
 * Expands named and positional substitutions in a Chrome localization message.
 */
export function formatMessage(entry: MessageEntry, substitutions?: Substitutions) {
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
