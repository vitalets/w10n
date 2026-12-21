# w10n

> `w10n` is a numeronym for “webextension”

A collection of reusable WebExtension TypeScript source modules.

Modules are copied into consumer repositories. The installed source is intended to be inspected,
modified, and maintained locally by AI agents.

## Modules

- [Storage](src/storage/README.md) — typed storage items with serialized updates.
- [Logger](src/logger/README.md) — always-on errors and configurable console logging.
- [Errors](src/errors/README.md) — preserve call sites when async operations fail.
- [Google Analytics](src/google-analytics/README.md) — type-safe GA4 event tracking.
- [Context Menu](src/context-menu/README.md) — create or update context-menu items across restarts.
- [Debug Context Menu](src/debug-context-menu/README.md) — run debug commands from the extension toolbar.
- [Migration](src/migration/README.md) — run upgrade steps in order, even across skipped releases.
- [Alarms](src/alarms/README.md) — register alarms without resetting existing schedules.
- [Closed Tabs](src/closed-tabs/README.md) — receive the last known details of a tab when it closes.
- [I18n](src/i18n/README.md) — localize extension pages with HTML markers, typed message lookups, and locale previews.

## Example extension

The [example extension](example/README.md) uses all modules with vanilla TypeScript
and CRXJS. See its README for setup and usage.

## Principles

- Keep each module as self-contained as practical.
- Avoid dependencies between w10n modules.
- Prefer a small amount of duplication over a shared internal dependency graph.
- Avoid third-party runtime dependencies unless they provide substantial value.
- Use development-only dependencies in this repository when useful.
- Do not add abstraction or tooling before there is a concrete need for it.

## License

[MIT License](LICENSE)
