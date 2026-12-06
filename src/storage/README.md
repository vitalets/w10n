# Storage

Read and update WebExtension storage items with defaults and change subscriptions.
Updates through a shared item instance run in order to prevent lost changes.

## Usage

Use `storage.local`, `storage.session`, or `storage.sync`. Create and export one
shared item instance per key in each extension context:

```ts
import { storage } from './w10n/storage';

interface Group {
  id: string;
  title: string;
}

export const groups = new storage.sync.Item<Group[]>('groups', []);
```

The default is a non-persisted fallback. It is snapshotted when the item is
constructed and freshly cloned whenever the key is absent:

```ts
await groups.get(); // [] when the key is absent
```

`set()` accepts only a synchronous transformation. The whole read-transform-write
operation runs in the item's queue, and the promise resolves with the resulting
value:

```ts
const updatedGroups = await groups.set((currentGroups) => [
  ...currentGroups,
  { id: crypto.randomUUID(), title: 'Inbox' },
]);
```

Returning `undefined` skips the write and resolves with the current value. Returning
the configured default stores that value normally. Removal is always explicit:

```ts
await groups.set((currentGroups) => {
  if (currentGroups.every((group) => group.title !== 'Inbox')) return;
  return currentGroups.filter((group) => group.title !== 'Inbox');
});

await groups.remove();
await groups.get(); // []
```

`null` is an ordinary stored value when included in the item type.

## Changes

`onChange()` forwards the selected area's native change object for the item's key.
It does not emit the current value when subscribed, substitute the fallback, or
filter equal values:

```ts
const unsubscribe = groups.onChange(({ newValue, oldValue }) => {
  console.log({ newValue, oldValue });
});

unsubscribe();
```

## Collections

Store a collection as an array in one item. Queued transformations serialize
read-modify-write operations performed through the shared item instance:

```ts
const groups = new storage.local.Item<Group[]>('groups', []);
```

## Install or update with agent

Give your agent the prompt:

```text
Incorporate the `storage` module into the current project using the source at:
https://github.com/vitalets/w10n/tree/main/src/storage.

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

Add the `storage` permission to the extension manifest:

```json
{
  "permissions": ["storage"]
}
```

## Concurrency boundary

The queue belongs to one item instance in one JavaScript realm. It protects
overlapping handlers only when they share that instance. Separate item instances,
popups, content scripts, options pages, and service workers do not share queues.
Coordinate cross-context writes separately when they can target the same key.

Failed reads, transformations, writes, and removals reject their individual calls;
later queued operations continue. Change callbacks follow the browser's native event
timing and do not run through the item queue.

Defaults must be valid structured-cloneable WebExtension storage values. The module
supports writable areas only; managed storage remains available through the native
read-only API.

## Comparison with WXT Storage

w10n makes **updating stored arrays and objects safer**. You can add or remove
collection entries and change object fields without overlapping updates losing
each other's changes, provided they use `set()` transformations on the same shared
item instance. Updates from separate extension contexts still need coordination.

[WXT Storage](https://wxt.dev/storage.html) supports arrays and objects too, but
preventing those lost updates requires your own coordination. It offers more
built-in features, including migrations, initialization, and bulk operations.
w10n focuses on safer updates through a small, dependency-free module you own.

See the [research notes](../../docs/research/wxt-storage-comparison.md) for the
comparison against `@wxt-dev/storage` 1.2.9 and supporting sources.
