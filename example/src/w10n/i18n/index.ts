/**
 * Provides typed Chrome localization and locale previews for development pages.
 */

import { getPreviewMessage, type Catalog, type Preview, type Substitutions } from './chrome-i18n';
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
    if (!preview) return chrome.i18n.getMessage(name, substitutions);

    return getPreviewMessage(preview, name, substitutions);
  }

  /**
   * Returns the UI language used by this translator.
   */
  function getUILanguage() {
    return preview?.language ?? chrome.i18n.getUILanguage();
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

  return { t, getUILanguage, enableLocalePreview };
}
