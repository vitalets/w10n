/**
 * Verifies typed Chrome localization and page locale previews.
 */
import { afterEach, expect, test, vi } from 'vitest';
import { createI18n } from '../index';

type Messages = {
  label: { message: string };
  detail: { message: string; placeholders: { value: { content: string } } };
};

const extensionUrl = 'chrome-extension://example/';
const optionsUrl = `${extensionUrl}options.html`;

afterEach(() => {
  createI18n().enableLocalePreview({});
  vi.unstubAllGlobals();
});

test('uses Chrome localization without a preview', () => {
  stubChrome('en');
  const { t, getUILanguage } = createI18n<Messages>();

  expect(t('label')).toBe('Foo');
  expect(t('detail', ['1', '2'])).toBe('1, 2');
  expect(getUILanguage()).toBe('en');
});

test('accepts numeric substitutions in Chrome messages', () => {
  stubChrome('en');
  const { t } = createI18n<Messages>();

  expect(t('detail', 0)).toBe('0');
  expect(t('detail', ['1', 2])).toBe('1, 2');
});

test.each(['es-419', 'es_419'])('previews the selected locale (%s)', (locale) => {
  stubChrome('en');
  stubPage(`${optionsUrl}?locale=${locale}`);
  const { enableLocalePreview, getUILanguage, t } = createI18n<Messages>();

  enableLocalePreview({ '/_locales/es_419/messages.json': { label: { message: 'Bar' } } });

  expect(getUILanguage()).toBe('es-419');
  expect(t('label')).toBe('Bar');
});

test('previews the last configured locale when spellings match', () => {
  stubChrome('en');
  stubPage(`${optionsUrl}?locale=es-419`);
  const { enableLocalePreview, t } = createI18n<Messages>();

  enableLocalePreview({
    '/_locales/es-419/messages.json': { label: { message: 'Bar' } },
    '/_locales/es_419/messages.json': { label: { message: 'Baz' } },
  });

  expect(t('label')).toBe('Baz');
});

test('uses the manifest default for missing preview messages', () => {
  stubChrome('en', 'fr');
  stubPage(`${optionsUrl}?locale=es-419`);
  const { enableLocalePreview, t } = createI18n<Messages>();

  enableLocalePreview({
    '/_locales/es_419/messages.json': { label: { message: 'Bar' } },
    '/_locales/fr/messages.json': {
      label: { message: 'Qux' },
      detail: {
        message: 'Baz $VALUE$, $1, $$',
        placeholders: { value: { content: '($2)' } },
      },
    },
  });

  expect(t('label')).toBe('Bar');
  expect(t('detail', ['1', 2])).toBe('Baz (2), 1, $');
});

test('accepts a numeric substitution in a preview message', () => {
  stubChrome('en');
  stubPage(`${optionsUrl}?locale=es-419`);
  const { enableLocalePreview, t } = createI18n<Messages>();

  enableLocalePreview({
    '/_locales/es_419/messages.json': {
      detail: { message: 'Bar $VALUE$', placeholders: { value: { content: '$1' } } },
    },
  });

  expect(t('detail', 0)).toBe('Bar 0');
});

test('previews a JSON module imported from a relative path', () => {
  stubChrome('en');
  stubPage(`${optionsUrl}?locale=en`);
  const { enableLocalePreview, t } = createI18n<Messages>();

  enableLocalePreview({
    '../_locales/en/messages.json': { default: { label: { message: 'Bar' } } },
  });

  expect(t('label')).toBe('Bar');
});

test('previews available messages when the default locale is absent', () => {
  stubChrome('en');
  stubPage(`${optionsUrl}?locale=es-419`);
  const { enableLocalePreview, t } = createI18n<Messages>();

  enableLocalePreview({ '/_locales/es_419/messages.json': { label: { message: 'Bar' } } });

  expect(t('label')).toBe('Bar');
  expect(t('detail', '2')).toBe('');
});

test.each(['', '?locale=unknown'])('uses Chrome for an unselected locale (%s)', (query) => {
  stubChrome('en');
  stubPage(optionsUrl + query);
  const { enableLocalePreview, getUILanguage, t } = createI18n<Messages>();

  enableLocalePreview({ '/_locales/en/messages.json': {}, '/_locales/es_419/messages.json': {} });

  expect(t('label')).toBe('Foo');
  expect(getUILanguage()).toBe('en');
});

test('replaces the previous locale preview and shortcut', () => {
  stubChrome('en');
  const { openPage } = stubPage(`${optionsUrl}?locale=es-419`);
  const { enableLocalePreview, t } = createI18n<Messages>();

  enableLocalePreview({ '/_locales/es_419/messages.json': { label: { message: 'Bar' } } });
  enableLocalePreview({ '/_locales/en/messages.json': {} });
  pressKey({ key: 'l' });

  expect(t('label')).toBe('Foo');
  expect(openPage).toHaveBeenCalledExactlyOnceWith(`${optionsUrl}?locale=en`);
});

test('shares the locale preview across translators', () => {
  stubChrome('en');
  const { openPage } = stubPage(`${optionsUrl}?locale=es-419`);
  const firstTranslator = createI18n<Messages>();
  const secondTranslator = createI18n<Messages>();

  firstTranslator.enableLocalePreview({
    '/_locales/en/messages.json': {},
    '/_locales/es_419/messages.json': { label: { message: 'Bar' } },
  });
  expect(secondTranslator.t('label')).toBe('Bar');

  secondTranslator.enableLocalePreview({
    '/_locales/en/messages.json': {},
    '/_locales/es_419/messages.json': { label: { message: 'Baz' } },
  });
  pressKey({ key: 'l' });

  expect(firstTranslator.t('label')).toBe('Baz');
  expect(openPage).toHaveBeenCalledExactlyOnceWith(`${optionsUrl}?locale=en`);
});

test('cycles from Chrome’s locale and preserves the page URL', () => {
  stubChrome('en-US');
  const { openPage } = stubPage(`${optionsUrl}?view=all#details`);
  const { enableLocalePreview } = createI18n<Messages>();

  enableLocalePreview({ '/_locales/en/messages.json': {}, '/_locales/es_419/messages.json': {} });
  pressKey({ key: 'L' });

  expect(openPage).toHaveBeenCalledWith(`${optionsUrl}?view=all&locale=es-419#details`);
});

test('wraps from the last preview locale to the first', () => {
  stubChrome('en');
  const { openPage } = stubPage(`${optionsUrl}?locale=es-419`);
  const { enableLocalePreview } = createI18n<Messages>();

  enableLocalePreview({ '/_locales/en/messages.json': {}, '/_locales/es_419/messages.json': {} });
  pressKey({ key: 'l' });

  expect(openPage).toHaveBeenCalledWith(`${optionsUrl}?locale=en`);
});

test('ignores L during other shortcuts and text editing', () => {
  stubChrome('en');
  const { openPage } = stubPage(optionsUrl);
  const { enableLocalePreview } = createI18n<Messages>();

  enableLocalePreview({ '/_locales/en/messages.json': {}, '/_locales/es_419/messages.json': {} });
  pressKey({ key: 'l', ctrlKey: true });
  pressKey({ key: 'l', repeat: true });
  pressKey({ key: 'l' }, new InputElement());

  expect(openPage).not.toHaveBeenCalled();
});

/**
 * Checks the i18n types without running setup or message lookups.
 */
function checkMessageTypes() {
  const { t, enableLocalePreview } = createI18n<Messages>();
  t('label');
  t('detail', '1');
  t('detail', ['1', '2']);
  // @ts-expect-error Unknown message names are rejected.
  t('unknown');
  // @ts-expect-error Messages with placeholders require substitutions.
  t('detail');
  // @ts-expect-error Plain messages take only their name.
  t('label', '1');
  // @ts-expect-error Preview setup requires locale messages.
  enableLocalePreview(['en']);
  // @ts-expect-error Preview setup requires already-loaded messages.
  enableLocalePreview({ '/_locales/en/messages.json': async () => ({}) });
}
void checkMessageTypes;

/**
 * Provides the browser locale and the manifest's default locale.
 */
function stubChrome(uiLocale: string, defaultLocale = 'en') {
  vi.stubGlobal('chrome', {
    i18n: {
      getUILanguage: () => uiLocale,
      getMessage: (name: string, substitutions?: string | (string | number)[]) =>
        name === 'label'
          ? 'Foo'
          : typeof substitutions === 'string'
            ? substitutions
            : (substitutions?.join(', ') ?? ''),
    },
    runtime: {
      getManifest: () => ({ default_locale: defaultLocale }),
    },
  });
}

/**
 * Provides page events and records navigation to the next locale.
 */
function stubPage(href: string) {
  const openPage = vi.fn();
  vi.stubGlobal('window', { location: { href, replace: openPage } });
  vi.stubGlobal('document', new EventTarget());
  vi.stubGlobal('HTMLElement', PageElement);
  return { openPage };
}

/**
 * Dispatches a keyboard event from the configured page element.
 */
function pressKey(options: KeyboardEventInit, target = new PageElement()) {
  const event = Object.assign(new Event('keydown'), options, { composedPath: () => [target] });
  document.dispatchEvent(event);
}

class PageElement {
  isContentEditable = false;

  /**
   * Finds no matching editable ancestor.
   */
  closest(): PageElement | null {
    return null;
  }
}

class InputElement extends PageElement {
  /**
   * Matches the input selector on the element itself.
   */
  closest() {
    return this;
  }
}
