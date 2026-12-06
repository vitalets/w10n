# Context Menu

Create or update context-menu items with stable IDs across extension and
service-worker restarts.

## Register a context-menu item

Use a stable string ID so the same call can update an item left behind by an
earlier service-worker instance:

```ts
import { upsertContextMenu } from './w10n/context-menu';

// ...

const menuId = 'open-dashboard';

chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId === menuId) {
    // ...
  }
});

await upsertContextMenu(menuId, {
  title: 'Open dashboard',
  contexts: ['action'],
});
```

The properties exclude `id`, which is supplied separately, and `onclick`,
which is unavailable in extension service workers. Register click behavior
through `chrome.contextMenus.onClicked` instead.

An existing item retains any properties omitted from a later call. Calls made
sequentially are idempotent, but the module does not serialize simultaneous
first-time registrations for the same ID.

## Install or update with agent

Give your agent the prompt:

```text
Incorporate the `context-menu` module into the current project using the source at:
https://github.com/vitalets/w10n/tree/main/src/context-menu.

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

## Permissions

Declare the `contextMenus` permission in the extension manifest:

```json
{
  "permissions": ["contextMenus"]
}
```

The module uses the Promise form of `chrome.contextMenus.update()`, which
requires Manifest V3 and Chrome 123 or newer. It uses the callback form of
`chrome.contextMenus.create()` because that method reports some creation
failures only through `chrome.runtime.lastError` in its callback.
