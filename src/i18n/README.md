# I18n

Localize extension pages with HTML markers and type-check message lookups against your
extension's default locale messages.

## Install or update with agent

Give your agent the prompt:

```text
Incorporate the `i18n` module into the current project using the source at:
https://github.com/vitalets/w10n/tree/main/src/i18n.

1. Check whether the project already contains the module.
   Look under `src/w10n/` first.
2. Read the upstream module's README for usage examples and guidance.
   Follow relative imports and re-exports from the upstream `index.ts`
   to identify the required TypeScript files. Skip `test/`.
3. If the module is missing, copy those files into `src/w10n/i18n/`
   relative to the project root, preserving paths within the module.
4. If the module is already present, compare the upstream and local
   files and check how the project uses the module. Merge compatible
   changes while preserving local customizations. Ask before making
   a breaking change or resolving a conflict.
5. Use the extension's default locale messages to type translations. Enable
   the preview in the app's shared i18n wrapper in development.
   Import the wrapper from each extension page that uses translations.
   Use HTML markers and call localizeDocument() for static page content.
```

## Set up the i18n wrapper

Create `src/i18n.ts` with your default locale messages and enable locale preview
in development. Top-level `await` lets importing pages wait for the preview
locale before rendering. If the messages fail to load, the page still renders
using Chrome's locale.

```ts
import type defaultMessages from '../_locales/en/messages.json';
import { createI18n } from './w10n/i18n';

const { t, getUILanguage, enableLocalePreview, localizeDocument, localizeElement } =
  createI18n<typeof defaultMessages>();

const isDevelopment = false; // Replace with your project's development flag.

if (isDevelopment) {
  try {
    // Pass the list of locale directory names from _locales/.
    await enableLocalePreview(['en', 'zh_CN']);
  } catch (error) {
    console.error('Could not preview the locale', error);
  }
}

export { t, getUILanguage, localizeDocument, localizeElement };
```

If your bundler supports glob imports, you can discover locales at build time
and import their messages statically. In Vite, replace the array-based call
above with this call. `enableLocalePreview()` accepts the glob result directly
and uses the imported messages for the preview.
[Vite glob imports](https://vite.dev/guide/features.html#glob-import)

```ts
await enableLocalePreview(
  import.meta.glob('/_locales/*/messages.json', { eager: true, import: 'default' }),
);
```

## Translate a string

This example uses a message named `itemCount` that declares a placeholder in
the default locale's `messages.json`.

```ts
import { t } from './i18n';

const count = 3;
const label = t('itemCount', String(count));
```

`t()` accepts names from the default locale's `messages.json`. For a message that declares
`placeholders`, pass a string or an array of strings for its substitutions.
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
Importing the shared wrapper waits for its preview setup to finish.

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

When you pass an array, its order determines how the preview cycles through
locales. Keep underscores as they appear in `_locales/`, such as `zh_CN`.

Press **L** on the page to advance to the next locale. The page reloads, preserving
its other query parameters and fragment. You can also open a specific preview
directly with either `?locale=zh-CN` or `?locale=zh_CN`. Remove `locale` to return
to Chrome's locale. The shortcut ignores repeats, Alt/Ctrl/Meta shortcuts, and
editable fields.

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

The preview loads messages for the requested locale and uses the manifest's
default locale for missing messages. It uses imported messages when available
and fetches the packaged `messages.json` when needed. An absent or unknown `locale`
uses Chrome. If the messages fail to load, setup rejects and the translator uses
Chrome. Call preview setup on extension pages. The translator itself also works
in a service worker.
