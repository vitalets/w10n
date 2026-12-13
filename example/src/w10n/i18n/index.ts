/**
 * Provides typed Chrome localization and locale previews for development pages.
 */

import { getChromeMessage, type LocaleMessages, type Substitutions } from './chrome-i18n';
import { enableLocalePreview, getPreviewLocale, getPreviewMessage } from './locale-preview';

export type { LocaleMessageImports } from './locale-preview';

type MessageName<Messages> = Extract<keyof Messages, string>;
type MessageArguments<Messages> = {
  [Name in MessageName<Messages>]: Messages[Name] extends { placeholders: object }
    ? [name: Name, substitutions: Substitutions]
    : [name: Name];
}[MessageName<Messages>];

/**
 * Creates a translator typed from the extension's default locale messages.
 */
export function createI18n<Messages extends LocaleMessages>() {
  /**
   * Looks up a localized message with any required substitutions.
   */
  function t(...[name, substitutions]: MessageArguments<Messages>) {
    return getPreviewMessage(name, substitutions) ?? getChromeMessage(name, substitutions);
  }

  /**
   * Returns the locale used by this translator.
   */
  function getUILanguage() {
    return getPreviewLocale() ?? chrome.i18n.getUILanguage();
  }

  return { t, getUILanguage, enableLocalePreview };
}
