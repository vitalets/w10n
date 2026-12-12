/**
 * Verifies declarative page localization through the i18n wrapper.
 */
import { afterEach, expect, test, vi } from 'vitest';
import { createI18n } from '../index';

afterEach(() => {
  vi.unstubAllGlobals();
});

test('replaces element content with translated text', () => {
  stubChrome();
  const heading = createElement({ 'data-i18n': 'label' }, 'Bar');
  vi.stubGlobal('document', createPageDocument(heading));
  const { localizeDocument } = createI18n();

  localizeDocument();

  expect(heading.textContent).toBe('Foo');
  expect(document.documentElement.lang).toBe('en');
});

test('localizes text and multiple attributes on the same element', () => {
  stubChrome();
  const button = createElement({
    'data-i18n': 'label',
    'data-i18n-title': 'tip',
    'data-i18n-aria-label': 'description',
  });
  const { localizeDocument } = createI18n();

  localizeDocument(createPageDocument(button));

  expect(button.textContent).toBe('Foo');
  expect(button.getAttribute('title')).toBe('Bar');
  expect(button.getAttribute('aria-label')).toBe('Baz');
});

test('localizes attributes on elements without text markers', () => {
  stubChrome();
  const image = createElement({ 'data-i18n-alt': 'description' });
  const input = createElement({ 'data-i18n-placeholder': 'tip' });
  const { localizeDocument } = createI18n();

  localizeDocument(createPageDocument(image, input));

  expect(image.getAttribute('alt')).toBe('Baz');
  expect(input.getAttribute('placeholder')).toBe('Bar');
});

test('localizes a single element before insertion', () => {
  stubChrome();
  const button = createElement({ 'data-i18n': 'label', 'data-i18n-title': 'tip' });
  const { localizeElement } = createI18n();

  localizeElement(button as unknown as Element);

  expect(button.textContent).toBe('Foo');
  expect(button.getAttribute('title')).toBe('Bar');
});

test('uses message keys when translations are missing', () => {
  stubChrome();
  const button = createElement({ 'data-i18n': 'foo', 'data-i18n-title': 'bar' });
  const { localizeDocument } = createI18n();

  localizeDocument(createPageDocument(button));

  expect(button.textContent).toBe('foo');
  expect(button.getAttribute('title')).toBe('bar');
});

test('skips empty markers', () => {
  stubChrome();
  const button = createElement({ 'data-i18n': '', 'data-i18n-title': '', title: 'Bar' }, 'Foo');
  const { localizeDocument } = createI18n();

  localizeDocument(createPageDocument(button));

  expect(button.textContent).toBe('Foo');
  expect(button.getAttribute('title')).toBe('Bar');
});

test('ignores unsupported attribute markers', () => {
  stubChrome();
  const button = createElement({
    'data-i18n': 'label',
    'data-i18n-data-custom': 'tip',
    'data-custom': 'Baz',
  });
  const { localizeDocument } = createI18n();

  localizeDocument(createPageDocument(button));

  expect(button.getAttribute('data-custom')).toBe('Baz');
});

test('relocalizes the same document after the locale changes', async () => {
  stubChrome();
  const button = createElement({ 'data-i18n': 'label', 'data-i18n-aria-label': 'description' });
  vi.stubGlobal('document', createPageDocument(button));
  stubPreview('es_419', { label: { message: 'Bar' }, description: { message: 'Qux' } });
  const { enableLocalePreview, localizeDocument } = createI18n();

  localizeDocument();

  expect(button.textContent).toBe('Foo');

  await enableLocalePreview(['en', 'es_419']);
  localizeDocument();

  expect(button.textContent).toBe('Bar');
  expect(button.getAttribute('aria-label')).toBe('Qux');
  expect(document.documentElement.lang).toBe('es-419');
});

/**
 * Provides Chrome messages and the packaged extension URL.
 */
function stubChrome() {
  const messages = new Map([
    ['label', 'Foo'],
    ['tip', 'Bar'],
    ['description', 'Baz'],
  ]);
  vi.stubGlobal('chrome', {
    i18n: {
      getUILanguage: () => 'en',
      getMessage: (name: string) => messages.get(name) ?? '',
    },
    runtime: {
      getManifest: () => ({}),
      getURL: (path: string) => `chrome-extension://example/${path}`,
    },
  });
}

/**
 * Selects a preview locale and serves its messages.
 */
function stubPreview(locale: string, messages: Record<string, { message: string }>) {
  vi.stubGlobal('window', {
    location: { href: `chrome-extension://example/options.html?locale=${locale}` },
  });
  vi.stubGlobal('fetch', async () => Response.json(messages));
}

/**
 * Provides the page elements and language used by document localization.
 */
function createPageDocument(...elements: ReturnType<typeof createElement>[]) {
  const documentElement = createElement({});
  return Object.assign(new EventTarget(), {
    documentElement,
    /**
     * Finds elements that have any of the requested attributes.
     */
    querySelectorAll(selector: string) {
      const attributes = selector.split(', ').map((part) => part.slice(1, -1));
      return [documentElement, ...elements].filter((element) =>
        attributes.some((attribute) => element.getAttribute(attribute) !== null),
      );
    },
  }) as unknown as Document;
}

/**
 * Creates an element with writable text and attributes.
 */
function createElement(attributes: Record<string, string>, textContent = '') {
  return {
    lang: '',
    textContent,
    /**
     * Reads an attribute's value.
     */
    getAttribute(name: string) {
      return attributes[name] ?? null;
    },
    /**
     * Writes an attribute's value.
     */
    setAttribute(name: string, value: string) {
      attributes[name] = value;
    },
  };
}
