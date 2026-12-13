# I18n

Localize extension pages with HTML markers and typed message lookups. Preview
locales in development using already-loaded messages.

## Install or update with agent

Give your agent the prompt:

```text
Incorporate the `i18n` module into the current project using the source at:
https://github.com/vitalets/w10n/tree/main/src/i18n.

1. Check whether the project already contains the module. Look under `src/w10n/` first.
2. Read the upstream module’s `README.md` for usage examples and guidance.
   Starting from the upstream `index.ts`, recursively follow relative imports
   and re-exports to identify the required TypeScript files. Skip `test/`.
3. If the module is missing, copy those files into `src/w10n/<module>/`
   relative to the project root, preserving their paths within the module.
4. If the module is already present, compare the upstream and local files
   and check how the project uses the module.
   Merge compatible upstream changes while preserving local customizations.
   If you find a conflict or breaking change, explain the impact
   and ask me how to proceed before making changes.
```

## Set up the i18n wrapper

Create `src/i18n.ts` and use your default locale messages to type translation
keys. In Vite, pass an eager glob to enable locale preview synchronously in
development. [Vite glob imports](https://vite.dev/guide/features.html#glob-import)

```ts
import type defaultMessages from '../_locales/en/messages.json';
import { createI18n } from './w10n/i18n';

const { t, getUILanguage, enableLocalePreview, localizeDocument, localizeElement } =
  createI18n<typeof defaultMessages>();

if (import.meta.env.DEV) {
  enableLocalePreview(
    import.meta.glob('/_locales/*/messages.json', { eager: true, import: 'default' }),
  );
}

export { t, getUILanguage, localizeDocument, localizeElement };
```

With another build tool, pass an object that maps each
`_locales/<locale>/messages.json` path to its imported messages.

## Translate a string

Define `itemCount` in the default locale's `messages.json`.

```json
{
  "itemCount": {
    "message": "Items: $COUNT$",
    "placeholders": {
      "count": { "content": "$1" }
    }
  }
}
```

```ts
import { t } from './i18n';

const count = 3;
const label = t('itemCount', count); // "Items: 3"
```

`t()` accepts names from the default locale's `messages.json`. For a message that declares
`placeholders`, pass a string, a number, or an array of strings and numbers.
Chrome resolves the active locale and fallback during regular extension use.

## Localize HTML document

Use `data-i18n` for element text and `data-i18n-<attribute>` for attributes.
The supported attributes are `aria-label`, `alt`, `placeholder`, and `title`.
Each marker takes a key from `messages.json`. To support another
attribute, add its name to `TRANSLATABLE_ATTRIBUTES` in your copy of `dom.ts`.

```html
<button
  id="save-button"
  data-i18n="saveButtonText"
  data-i18n-aria-label="saveButtonLabel"
  data-i18n-title="saveButtonTitle"
></button>
```

Call `localizeDocument()` in the page entry point once the markup is available.

```ts
import { localizeDocument } from './i18n';

localizeDocument();
```

The method defaults to the current document and sets the root element's `lang`
to the active locale. Pass a `Document` to localize it explicitly. Markers stay in
place so you can call the method again after the locale changes. The method
skips empty markers and uses the key when a message is missing.

`data-i18n` replaces all child content with plain text. Put it on an element
whose children can be replaced. Use HTML markers for messages without
substitutions, and call `t()` for dynamic text and messages with substitutions.

## Locale preview

Translators on the same page share a locale preview. Each call to
`enableLocalePreview()` replaces the previous setup.

Press **L** on the page to advance to the next locale. The page reloads, preserving
its other query parameters and fragment. You can also open a specific preview
directly with either `?locale=zh-CN` or `?locale=zh_CN`. Remove `locale` to return
to Chrome's locale. The shortcut ignores repeats, Alt/Ctrl/Meta shortcuts, and
editable fields.
Locales cycle in the order of the paths in the object passed to
`enableLocalePreview()`.

## Localize one element

Use `localizeElement(element)` to apply the markers on a single element. To
localize only the Save button from the HTML example, look it up once the markup
is available and pass it to `localizeElement()`. The method also works on an
element before you insert it into the page.

```ts
import { localizeElement } from './i18n';

const button = document.getElementById('save-button');
if (button) localizeElement(button);
```

## Requirements and behavior

Package each locale's messages as `_locales/<locale>/messages.json`, declare
`default_locale` in the manifest, and enable TypeScript JSON imports if needed.
The module uses the Chrome extension APIs and has no build-tool dependency.
[Chrome localization message formats](https://developer.chrome.com/docs/extensions/how-to/ui/localization-message-formats)

Include the manifest's default locale in the imported messages so the preview
can use it for missing translations. A message missing from both the preview
locale and its fallback returns an empty string from `t()`. An absent or unknown
`locale` uses Chrome. Call preview setup on extension pages. The translator
itself also works in a service worker.
