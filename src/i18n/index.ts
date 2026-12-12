/**
 * Provides typed Chrome localization, declarative DOM localization, and development locale previews.
 */

import { getPreviewMessage, type Catalog, type Preview, type Substitutions } from './chrome-i18n';
import { applyDocumentTranslations, applyElementTranslations } from './dom';
import { setupLocalePreview } from './locale-preview';

type MessageName<Messages> = Extract<keyof Messages, string>;
type MessageArguments<Messages> = {
  [Name in MessageName<Messages>]: Messages[Name] extends { placeholders: object }
    ? [name: Name, substitutions: Substitutions]
    : [name: Name];
}[MessageName<Messages>];

/**
 * Creates a translator typed from the extension's default locale catalog.
 */
export function createI18n<Messages extends Catalog>() {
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
   * Applies the URL's preview locale and enables cycling with the L shortcut.
   */
  async function enableLocalePreview(locales: readonly string[]) {
    previewSetup.abort();
    preview = undefined;
    if (typeof window === 'undefined' || !locales.length) return;

    previewSetup = new AbortController();
    const { signal } = previewSetup;
    const selectedPreview = await setupLocalePreview(locales, signal);
    if (!signal.aborted) preview = selectedPreview;
  }

  /**
   * Looks up a message in Chrome or the active preview catalogs.
   */
  function getMessage(name: string, substitutions?: Substitutions) {
    if (!preview) return chrome.i18n.getMessage(name, substitutions);

    return getPreviewMessage(preview, name, substitutions);
  }

  return { t, getUILanguage, enableLocalePreview, localizeDocument, localizeElement };
}
