/**
 * Provides typed Chrome localization, declarative DOM localization, and development locale previews.
 */

import { getChromeMessage, type LocaleMessages, type Substitutions } from './chrome-i18n';
import { applyDocumentTranslations, applyElementTranslations } from './dom';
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
    return getMessage(name, substitutions);
  }

  /**
   * Returns the locale used by this translator.
   */
  function getUILanguage() {
    return getPreviewLocale() ?? chrome.i18n.getUILanguage();
  }

  /**
   * Localizes marked elements in the given document or current page.
   */
  function localizeDocument(targetDocument = document) {
    applyDocumentTranslations(targetDocument, getUILanguage(), getMessage);
  }

  /**
   * Localizes the text and attributes declared on a single element.
   */
  function localizeElement(element: Element) {
    applyElementTranslations(element, getMessage);
  }

  /**
   * Looks up a message in Chrome or the current preview.
   */
  function getMessage(name: string, substitutions?: Substitutions) {
    return getPreviewMessage(name, substitutions) ?? getChromeMessage(name, substitutions);
  }

  return { t, getUILanguage, enableLocalePreview, localizeDocument, localizeElement };
}
