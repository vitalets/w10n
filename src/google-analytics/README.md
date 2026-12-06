# Google Analytics

A GA4 client for typed events and built-in exception reporting.

## Install or update with agent

Give your agent the prompt:

```text
Incorporate the `google-analytics` module into the project using the source at:
https://github.com/vitalets/w10n/tree/main/src/google-analytics.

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

## Usage

Create and export a client in `analytics.ts` so other files in the same
extension context can share it.

```ts
import { GoogleAnalyticsClient } from './w10n/google-analytics';
import type { AnalyticsEvent } from './analytics-events';

export const analytics = new GoogleAnalyticsClient<AnalyticsEvent>({
  measurementId: 'G-...',
  apiSecret: '...',
  clientId: installationId, // Supplied by the extension.
});
```

In `analytics-events.ts`, define `AnalyticsEvent` as a union of event objects,
each with a literal `name` and its own `params` shape when needed. For example,
`await analytics.sendEvent('options_opened')` sends a parameterless event, and
`await analytics.sendEvent('theme_changed', { theme: 'dark' })` sends an event
with a required `theme` string. You can omit the second argument for events
without required parameters. TypeScript checks event names and parameters at
compile time. Use strings, numbers, booleans, or `undefined` for parameter
values. The client omits `undefined` values from JSON. Keep application parameters
within GA4 limits, including space for automatic event parameters.

## Exceptions

`exception` is reserved for manual reporting and automatic capture. Keep it
outside the application event union. The exported `ExceptionEvent` type
describes exception fields before the client adds automatic fields.

Use `sendException(error, customParams?)` to report a caught error. Add a
custom parameter to record what the extension was doing.

```ts
try {
  // ...
} catch (error) {
  await analytics.sendException(error, { operation: 'save_settings' });
}
```

For an `Error`, the reporter uses its name, message, and extension stack locations.
Custom parameters are sent as GA4 event parameters. For example, `operation`
appears at `events[0].params.operation`, alongside `description`. Custom parameters
support the same primitive values as `sendEvent`. To type-check them, pass a
second type argument to `GoogleAnalyticsClient`, such as `{ operation: string }`.

The client owns `description`, `stack`, `error_kind`, `fatal`, and the fields
listed under [Automatic fields](#automatic-fields), including `debug_mode`.
If a custom parameter uses one of those names, the client ignores it. The client
omits `stack` when it has no extension frames and controls `debug_mode` through
the `debug` option.

Call `captureExceptions()` at startup to report uncaught errors and unhandled
promise rejections automatically.

```ts
analytics.captureExceptions();
```

Capture listens for `error` and `unhandledrejection`, ignoring resource errors
without an error or message and preserving normal browser reporting. Repeated
calls reuse the active registration. The returned cleanup function stops automatic
capture and is safe to call more than once. Manual reporting continues, and
capture may be enabled again. Runtimes without global event listener APIs receive
a no-op cleanup function.

Manual and automatic capture share the same reporter. Reports use `description`,
optional `stack`, `fatal: false`, and `error_kind` (`caught_error`, `uncaught_error`,
or `unhandled_rejection`). Descriptions and stacks are limited to 100 characters.
For Chromium error stacks, `stack` contains script paths and line and column
numbers from the current extension, one location per line. Paths are relative
to the extension root. The field is omitted when there are no matching frames.

Each client reports at most ten unique exceptions in its lifetime. Deduplication
uses error kind, final description, and final stack. Reports are recorded before
dispatch, so failures count toward the cap. Cleanup and capture restart do not
reset the cap or deduplication state.

## Preprocess exception messages

Configure a synchronous callback to replace tab IDs or other varying message text:

```ts
const analytics = new GoogleAnalyticsClient<AnalyticsEvent>({
  measurementId: 'G-...',
  apiSecret: '...',
  clientId: installationId,
  preprocessExceptionMessage: (message) => message.replace(/\d{6,}/g, 'XXXXXXXXX'),
});
```

This transforms `Error: No tab with id: 882489154.` into
`Error: No tab with id: XXXXXXXXX.`. It runs for all exception reports on the full
normalized description, before truncation and deduplication. Distinct final stack locations or error
kinds still produce distinct reports.

If preprocessing throws or returns a non-string, `onError` receives a
`preprocessing` failure and reporting continues with the original normalized
message. Normal truncation, deduplication, and caps apply. A subsequent sending
failure generates its own `onError` notification.

## Permissions

Declare storage access in the extension manifest:

```json
{
  "permissions": ["storage"]
}
```

The GA4 endpoint allows CORS requests, so analytics does not require a host
permission. Following [Chrome's GA4 example](https://developer.chrome.com/docs/extensions/how-to/integrate/google-analytics-4),
the module sends a JSON string body without an explicit `application/json` header,
avoiding a CORS preflight while retaining access to the HTTP response. If the
extension sets `connect-src` or `default-src` in its content security policy, allow
`https://www.google-analytics.com` there.

## Requirements

Use in Manifest V3 background workers and extension-owned document pages. Content
scripts and ordinary websites are outside scope. Each supported context creates
its own client and sends directly. The module uses Promise-based `chrome` APIs
and `chrome.storage.session`; test compatibility before targeting other browsers.

Supply a GA4 measurement ID, Measurement Protocol API secret, and a stable client
ID. The extension owns client-ID creation and persistence. Use a client ID accepted
by [GA4 Measurement Protocol](https://developers.google.com/analytics/devguides/collection/protocol/ga4/reference?client_type=gtag).

## Configuration

| Option                       | Default                  | Purpose                                             |
| ---------------------------- | ------------------------ | --------------------------------------------------- |
| `measurementId`              | Required                 | GA4 stream identifier                               |
| `apiSecret`                  | Required                 | Measurement Protocol credential                     |
| `clientId`                   | Required                 | Installation ID string or async provider            |
| `enabled`                    | `true`                   | Enables sending                                     |
| `debug`                      | `false`                  | Adds `debug_mode` on the normal collection endpoint |
| `retries`                    | `3`                      | Retries after the initial network attempt           |
| `sessionStorageKey`          | `googleAnalyticsSession` | Shared session storage key                          |
| `onError`                    | Optional                 | Receives sanitized failure details                  |
| `preprocessExceptionMessage` | Optional                 | Transforms normalized exception descriptions        |

Configuration is copied at creation and fixed for the client lifetime. The
measurement ID, API secret, and any fixed client ID must be nonblank strings.
Invalid configuration throws synchronously, including for disabled clients.
`retries` must be a non-negative safe integer. Set `retries: 0` to disable
retries. Disabled sends return false and skip ID lookup, storage, and network operations.

### Load the client ID on demand

In the background worker, pass an async function as `clientId` to reuse an ID
from `chrome.storage.local` or create one on first use. You can enable exception
capture immediately at startup.

```ts
export const analytics = new GoogleAnalyticsClient<AnalyticsEvent>({
  measurementId: 'G-...',
  apiSecret: '...',
  clientId: getOrCreateClientId,
});

analytics.captureExceptions();

async function getOrCreateClientId() {
  const { analyticsClientId } = await chrome.storage.local.get('analyticsClientId');
  if (typeof analyticsClientId === 'string' && analyticsClientId.trim()) {
    return analyticsClientId;
  }

  const clientId = crypto.randomUUID();
  await chrome.storage.local.set({ analyticsClientId: clientId });
  return clientId;
}
```

The first enabled send starts the lookup. Concurrent events and exceptions wait
for the same lookup, and the client reuses a successful ID for its lifetime. If
the provider fails or returns an invalid ID, waiting sends resolve to `false`
and a later send can try again. The extension owns ID creation and persistence.

## Automatic fields

| Parameter              | Background worker | Extension document                         |
| ---------------------- | ----------------- | ------------------------------------------ |
| `content_group`        | `background`      | Last 100 characters of `location.pathname` |
| `extension_version`    | Manifest version  | Manifest version                           |
| `time_zone`            | Runtime time zone | Runtime time zone                          |
| `session_id`           | Managed session   | Managed session                            |
| `engagement_time_msec` | `100`             | `100`                                      |

`time_zone` contains the runtime's IANA time zone (for example, `Europe/Madrid`)
for events and exceptions. It is read once per logical send; retries reuse that
value. If detection returns an empty value or throws, it is `'unknown'` and
delivery continues normally.

Events and exceptions use GA4's standard `device` fields for browser UI language,
operating system, browser, and their versions when available. OS detection
prefers Client Hints and falls back to the extension platform API for the name.
On Windows, recognized version hints distinguish Windows 10 from Windows 11
without reporting patch versions. Screen dimensions are sent from extension
documents only.

Unknown fields are omitted without blocking delivery. The raw user agent is used
only as a local fallback for browser detection and is not included in the
payload. Retries reuse the device fields captured for the original send.

The document content group excludes query strings and fragments; for example,
`/options/index.html`. Pathnames longer than 100 characters are truncated from the
start, keeping the end of the path. Caller parameters cannot override
module-owned parameters, including `debug_mode`. The fixed engagement value is a
minimal event value, not a measurement of time spent on a page. There are no
automatic page views.

For explicit page views, include a `page_view` event in the application's event
union and send the full URL as `page_location`:

```ts
type PageViewEvent = { name: 'page_view'; params: { page_location: string } };

// Include PageViewEvent in the client's event union.
await analytics.sendEvent('page_view', { page_location: location.href });
```

The module omits `page_location` by default. An explicit value is preserved as
supplied, including any query string or fragment. `content_group` already carries
the document pathname.

## Sessions and delivery

Session state contains `{ sessionId, timestamp }` in `chrome.storage.session`.
Clients using the same storage key share session activity. Sessions expire after
more than 30 idle minutes; malformed state is recreated. Activity refreshes once
per logical send. Session operations are serialized within a client; simultaneous
initialization across contexts remains best-effort.

Session storage survives worker restarts, but is cleared by browser restart or
extension reload, update, or disable. No persistent event queue is maintained.

`sendEvent` and `sendException` resolve to `true` on HTTP success and `false` when skipped
or failed. Preparation and sending failures never reject. HTTP success does not
guarantee GA processing. Network errors and ten-second request timeouts receive
up to three retries by default (four attempts total), with one-, two-, and
three-second waits. The `retries` option controls this limit; each successive
retry waits one second longer. Retries reuse the serialized
payload and may produce duplicates. HTTP failures, including 429 and 5xx, are not
retried; `Retry-After` is ignored.

Delivery, promise completion, and final callbacks depend on the sending context
remaining alive. Worker termination or document closure may interrupt reporting
without a result or callback. There are no keepalives, alarms, batching, or queues.

`onError` receives an `AnalyticsFailure` with `category`, `attempts`, and an HTTP
`status` when available. Categories are `clientId`, `contentGroup`, `extensionVersion`,
`storage`, `serialization`, `network`, `timeout`, `http`, and `preprocessing`.
Preparation failures have zero attempts. Final transport failure notifies once;
skipping alone does not notify.
Details exclude credentials, request URLs, payloads, and thrown values. Callback
exceptions and rejections are contained, and transport failures are never reported
as analytics events.

## Differences from WXT Analytics

[WXT Analytics](https://wxt.dev/analytics.html) is a provider-based analytics package
that works with or without WXT. This module focuses on typed GA4 events and bounded
exception reporting through source you copy into your project.

| Area               | This module                                                                                   | WXT Analytics                                                                                           |
| ------------------ | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Distribution       | Source copied into your project with no runtime dependencies                                  | `@wxt-dev/analytics` npm package, with optional WXT module integration                                  |
| Providers          | GA4 Measurement Protocol only                                                                 | GA4 Measurement Protocol, Moderok, PostHog, Umami, and custom providers                                 |
| Tracking API       | `sendEvent` with an application-defined union correlating event names and parameters          | `track`, `page`, `identify`, and `autoTrack` for UI clicks                                              |
| Extension contexts | Background workers and extension-owned pages send directly; content scripts are outside scope | Supports content-script UI tracking and requires background initialization when used without WXT        |
| Identity           | The extension supplies and persists `clientId`                                                | `identify` manages user ID and properties, stored in local storage by default with customizable storage |
| Enablement         | Enabled by default; `enabled` is fixed for each client's lifetime                             | Disabled by default; runtime changes through `setEnabled`                                               |

This module also provides exception normalization, deduplication, a per-client
reporting cap, and configurable retries for network errors and timeouts. See
[Exceptions](#exceptions) and [Sessions and delivery](#sessions-and-delivery) for
the exact behavior and limits.
