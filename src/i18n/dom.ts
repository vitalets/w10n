/**
 * Applies declarative localization to text and attributes on DOM elements.
 */

/**
 * Marker for translated element text.
 */
const TEXT_MARKER = 'data-i18n';

/**
 * Attributes that can be translated with a data-i18n- marker.
 */
const TRANSLATABLE_ATTRIBUTES = ['aria-label', 'alt', 'placeholder', 'title'];

/**
 * Selects elements with text or supported attribute markers.
 */
const LOCALIZATION_SELECTOR = [
  `[${TEXT_MARKER}]`,
  ...TRANSLATABLE_ATTRIBUTES.map((attribute) => `[data-i18n-${attribute}]`),
].join(', ');

/**
 * Localizes marked elements and sets the document language.
 */
export function applyDocumentTranslations(
  targetDocument: Document,
  language: string,
  getMessage: (key: string) => string,
) {
  const elements = targetDocument.querySelectorAll(LOCALIZATION_SELECTOR);
  elements.forEach((element) => applyElementTranslations(element, getMessage));
  targetDocument.documentElement.lang = language;
}

/**
 * Applies an element's translations while preserving its markers.
 */
export function applyElementTranslations(element: Element, getMessage: (key: string) => string) {
  const text = getMarkedMessage(element, TEXT_MARKER, getMessage);
  if (text) element.textContent = text;

  for (const attribute of TRANSLATABLE_ATTRIBUTES) {
    const message = getMarkedMessage(element, `data-i18n-${attribute}`, getMessage);
    if (message) element.setAttribute(attribute, message);
  }
}

/**
 * Looks up a nonempty marker and falls back to its key.
 */
function getMarkedMessage(element: Element, marker: string, getMessage: (key: string) => string) {
  const key = element.getAttribute(marker);
  return key && (getMessage(key) || key);
}
