/**
 * Localizes extension pages and enables locale previews in development.
 */
import type defaultMessages from '../_locales/en/messages.json';
import { createI18n } from './w10n/i18n';

const { t, getUILanguage, enableLocalePreview } = createI18n<typeof defaultMessages>();

if (import.meta.env.MODE === 'development') {
  enableLocalePreview(
    import.meta.glob('/_locales/*/messages.json', { eager: true, import: 'default' }),
  );
}

export { t, getUILanguage };
