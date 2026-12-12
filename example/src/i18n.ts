/**
 * Localizes extension pages and enables locale previews in development.
 */
import type defaultMessages from '../_locales/en/messages.json';
import { createI18n } from './w10n/i18n';
import { logger } from './w10n/logger';

const { t, getUILanguage, enableLocalePreview } = createI18n<typeof defaultMessages>();

if (import.meta.env.MODE === 'development') {
  try {
    // Keep this list in sync with _locales/, or use your bundler to discover the
    // locale directories at build time, for example with Vite's import.meta.glob().
    await enableLocalePreview(['en', 'es_419']);
  } catch (error) {
    logger.error('Could not preview the locale', error);
  }
}

export { t, getUILanguage };
