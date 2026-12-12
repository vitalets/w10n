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
  vi.unstubAllGlobals();
});

test('uses Chrome localization without a preview', () => {
  stubChrome('en');
  const { t, getUILanguage } = createI18n<Messages>();

  expect(t('label')).toBe('Foo');
  expect(t('detail', ['1', '2'])).toBe('1, 2');
  expect(getUILanguage()).toBe('en');
});

test.each(['es-419', 'es_419'])('previews the selected locale (%s)', async (locale) => {
  stubChrome('en', 'fr');
  stubPage(`${optionsUrl}?locale=${locale}`);
  stubLocaleMessages({
    es_419: { label: { message: 'Bar' } },
    fr: {
      detail: {
        message: 'Baz $VALUE$, $1, $$',
        placeholders: { value: { content: '($2)' } },
      },
    },
  });
  const { enableLocalePreview, getUILanguage, t } = createI18n<Messages>();

  await enableLocalePreview(['en', 'es_419']);

  expect(getUILanguage()).toBe('es-419');
  expect(t('label')).toBe('Bar');
  expect(t('detail', ['1', '2'])).toBe('Baz (2), 1, $');
});

test('previews the last configured locale when spellings match', async () => {
  stubChrome('en');
  stubPage(`${optionsUrl}?locale=es-419`);
  stubLocaleMessages({
    en: {},
    'es-419': { label: { message: 'Bar' } },
    es_419: { label: { message: 'Baz' } },
  });
  const { enableLocalePreview, t } = createI18n<Messages>();

  await enableLocalePreview(['es-419', 'es_419']);

  expect(t('label')).toBe('Baz');
});

test.each(['/_locales/es_419/messages.json', '../_locales/es_419/messages.json'])(
  'previews a locale discovered by globbing messages.json (%s)',
  async (messagesPath) => {
    stubChrome('en');
    stubPage(`${optionsUrl}?locale=es-419`);
    stubLocaleMessages({ en: {}, es_419: { label: { message: 'Bar' } } });
    const { enableLocalePreview, getUILanguage, t } = createI18n<Messages>();
    const importedMessages = { [messagesPath]: vi.fn() };

    await enableLocalePreview(importedMessages);

    expect(getUILanguage()).toBe('es-419');
    expect(t('label')).toBe('Bar');
    expect(importedMessages[messagesPath]).not.toHaveBeenCalled();
  },
);

test('previews imported messages and their imported default fallback', async () => {
  stubChrome('en');
  stubPage(`${optionsUrl}?locale=es-419`);
  const fetchMessages = stubLocaleMessages({});
  const { enableLocalePreview, getUILanguage, t } = createI18n<Messages>();

  await enableLocalePreview({
    '/_locales/es_419/messages.json': { label: { message: 'Bar' } },
    '/_locales/en/messages.json': { detail: { message: 'Baz $1' } },
  });

  expect(getUILanguage()).toBe('es-419');
  expect(t('label')).toBe('Bar');
  expect(t('detail', '2')).toBe('Baz 2');
  expect(fetchMessages).not.toHaveBeenCalled();
});

test('previews a JSON module with a default export', async () => {
  stubChrome('en');
  stubPage(`${optionsUrl}?locale=en`);
  stubLocaleMessages({});
  const { enableLocalePreview, t } = createI18n<Messages>();

  await enableLocalePreview({
    '/_locales/en/messages.json': { default: { label: { message: 'Bar' } } },
  });

  expect(t('label')).toBe('Bar');
});

test('uses the packaged default when it is missing from the imports', async () => {
  stubChrome('en');
  stubPage(`${optionsUrl}?locale=es-419`);
  stubLocaleMessages({ en: { label: { message: 'Bar' } } });
  const { enableLocalePreview, t } = createI18n<Messages>();

  await enableLocalePreview({ '/_locales/es_419/messages.json': {} });

  expect(t('label')).toBe('Bar');
});

test.each(['', '?locale=unknown'])('uses Chrome for an unselected locale (%s)', async (query) => {
  stubChrome('en');
  stubPage(optionsUrl + query);
  const fetchMessages = stubLocaleMessages({});
  const { enableLocalePreview, getUILanguage, t } = createI18n<Messages>();

  await enableLocalePreview(['en', 'es_419']);

  expect(t('label')).toBe('Foo');
  expect(getUILanguage()).toBe('en');
  expect(fetchMessages).not.toHaveBeenCalled();
});

test('retains Chrome localization when locale messages fail to load', async () => {
  stubChrome('en');
  stubPage(`${optionsUrl}?locale=es-419`);
  stubLocaleMessages({ en: {} });
  const { enableLocalePreview, getUILanguage, t } = createI18n<Messages>();

  await expect(enableLocalePreview(['en', 'es_419'])).rejects.toThrow(/es_419.*404/);
  expect(t('label')).toBe('Foo');
  expect(getUILanguage()).toBe('en');
});

test('keeps the most recently enabled locale preview', async () => {
  stubChrome('en');
  stubPage(`${optionsUrl}?locale=es-419`);
  stubLocaleMessages({ en: {}, es_419: { label: { message: 'Bar' } } });
  const { enableLocalePreview, t } = createI18n<Messages>();

  const firstPreview = enableLocalePreview(['en', 'es_419']);
  await enableLocalePreview(['en']);
  await firstPreview;

  expect(t('label')).toBe('Foo');
});

test('cycles from Chrome’s locale and preserves the page URL', async () => {
  stubChrome('en-US');
  const { openPage } = stubPage(`${optionsUrl}?view=all#details`);
  const { enableLocalePreview } = createI18n<Messages>();

  await enableLocalePreview(['en', 'es_419']);
  pressKey({ key: 'L' });

  expect(openPage).toHaveBeenCalledWith(`${optionsUrl}?view=all&locale=es-419#details`);
});

test('wraps from the last preview locale to the first', async () => {
  stubChrome('en');
  const { openPage } = stubPage(`${optionsUrl}?locale=es-419`);
  stubLocaleMessages({ en: {}, es_419: {} });
  const { enableLocalePreview } = createI18n<Messages>();

  await enableLocalePreview(['en', 'es_419']);
  pressKey({ key: 'l' });

  expect(openPage).toHaveBeenCalledWith(`${optionsUrl}?locale=en`);
});

test('ignores L during other shortcuts and text editing', async () => {
  stubChrome('en');
  const { openPage } = stubPage(optionsUrl);
  const { enableLocalePreview } = createI18n<Messages>();

  await enableLocalePreview(['en', 'es_419']);
  pressKey({ key: 'l', ctrlKey: true });
  pressKey({ key: 'l', repeat: true });
  pressKey({ key: 'l' }, new InputElement());

  expect(openPage).not.toHaveBeenCalled();
});

/**
 * Checks the typed message contract without performing any lookups.
 */
function checkMessageTypes() {
  const { t } = createI18n<Messages>();
  t('label');
  t('detail', '1');
  t('detail', ['1', '2']);
  // @ts-expect-error Unknown message names are rejected.
  t('unknown');
  // @ts-expect-error Messages with placeholders require substitutions.
  t('detail');
  // @ts-expect-error Plain messages take only their name.
  t('label', '1');
}
void checkMessageTypes;

/**
 * Provides the configured browser locale and packaged extension URL.
 */
function stubChrome(uiLocale: string, defaultLocale = 'en') {
  vi.stubGlobal('chrome', {
    i18n: {
      getUILanguage: () => uiLocale,
      getMessage: (name: string, substitutions?: string[]) =>
        name === 'label' ? 'Foo' : substitutions?.join(', '),
    },
    runtime: {
      getManifest: () => ({ default_locale: defaultLocale }),
      getURL: (path: string) => extensionUrl + path,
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
 * Serves the configured extension messages for each locale.
 */
function stubLocaleMessages(messagesByLocale: Record<string, unknown>) {
  const fetchMessages = vi.fn(async (url: string) => {
    const locale = new URL(url).pathname.split('/')[2];
    return Object.hasOwn(messagesByLocale, locale)
      ? Response.json(messagesByLocale[locale])
      : new Response(null, { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMessages);
  return fetchMessages;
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
