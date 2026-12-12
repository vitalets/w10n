# I18n

Type-check Chrome localization calls against your extension's default locale catalog.

## Translate a string

Import the default locale catalog as a type when creating the translator. This
example assumes that `src/i18n.ts` sits one level below `_locales/` and that the
default catalog defines a plain message named `optionsTitle`.

```ts
import type defaultMessages from '../_locales/en/messages.json';
import { createI18n } from './w10n/i18n';

export const { t, getUILanguage } = createI18n<typeof defaultMessages>();
```

`t()` accepts names from the default catalog. For a message that declares
`placeholders`, pass a string or an array of strings for its substitutions.
Chrome resolves the active locale and fallback during regular extension use.

## Enable development previews for every page that imports i18n

Define the preview once in your app's `src/i18n.ts` wrapper. Top-level
`await` lets importing pages wait for the preview locale before rendering.
If a catalog fails to load, the page still renders using Chrome's locale.

```ts
import type defaultMessages from '../_locales/en/messages.json';
import { createI18n } from './w10n/i18n';

const { t, getUILanguage, enableLocalePreview } = createI18n<typeof defaultMessages>();

if (import.meta.env.MODE === 'development') {
  try {
    // Keep this list in sync with _locales/, or use your bundler to discover the
    // locale directories at build time, for example with Vite's import.meta.glob().
    await enableLocalePreview(['en', 'es_419']);
  } catch (error) {
    console.error('Could not preview the locale', error);
  }
}

export { t, getUILanguage };
```

Page entry points import from the app wrapper as usual:

```ts
import { getUILanguage, t } from './i18n';

document.documentElement.lang = getUILanguage();
document.title = t('optionsTitle');
```

With another build tool, use your project's development flag and a build target
that supports top-level await.

The array defines the order in which the preview cycles through locales. In Vite,
you can discover the directories with `import.meta.glob('/_locales/*/messages.json')`.
Use the directory name from each result key, such as `es_419` from
`/_locales/es_419/messages.json`, to build the list passed to
`enableLocalePreview()`. [Vite glob imports](https://vite.dev/guide/features.html#glob-import)

Press **L** on the page to advance to the next locale. The page reloads, preserving
its other query parameters and fragment. You can also open a specific preview
directly with a query such as `?locale=es-419`. Remove `locale` to return to Chrome's
locale. The shortcut ignores repeats, Alt/Ctrl/Meta shortcuts, and editable fields.

## Requirements and behavior

Package each catalog as `_locales/<locale>/messages.json`, declare
`default_locale` in the manifest, and enable TypeScript JSON imports if needed.
The module uses the Chrome extension APIs and has no build-tool dependency.
[Chrome localization message formats](https://developer.chrome.com/docs/extensions/how-to/ui/localization-message-formats)

The preview loads the requested catalog and falls back message by message to the
manifest's default catalog. An absent or unknown `locale` uses Chrome. If a
catalog fails to load, setup rejects and the translator uses Chrome. Call preview
setup on extension pages. The translator itself also works in a service worker.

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
5. Use the extension's default catalog to type translations. Enable
   the preview in the app's shared i18n wrapper in development.
   Import the wrapper from each extension page that uses translations.
```
