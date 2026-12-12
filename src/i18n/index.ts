/**
 * Provides typed Chrome localization, declarative DOM localization, and development locale previews.
 */

import {
  getPreviewMessage,
  type LocaleMessages,
  type Preview,
  type Substitutions,
} from './chrome-i18n';
import { applyDocumentTranslations, applyElementTranslations } from './dom';
import { setupLocalePreview } from './locale-preview';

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
  let preview: Preview | undefined;
  let previewSetup = new AbortController();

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
    return preview?.locale ?? chrome.i18n.getUILanguage();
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
   * Enables previews from a list of locales or a glob result for locale messages.
   */
  async function enableLocalePreview(locales: readonly string[] | Record<string, unknown>) {
    previewSetup.abort();
    preview = undefined;
    if (typeof window === 'undefined') return;

    previewSetup = new AbortController();
    const { signal } = previewSetup;
    const selectedPreview = await setupLocalePreview(locales, signal);
    if (!signal.aborted) preview = selectedPreview;
  }

  /**
   * Looks up a message in Chrome or the current preview.
   */
  function getMessage(name: string, substitutions?: Substitutions) {
    if (!preview) return chrome.i18n.getMessage(name, substitutions);

    return getPreviewMessage(preview, name, substitutions);
  }

  return { t, getUILanguage, enableLocalePreview, localizeDocument, localizeElement };
}
