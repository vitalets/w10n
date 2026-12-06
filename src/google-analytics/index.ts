/**
 * Sends typed analytics events and exceptions through the GA4 Measurement Protocol.
 */
import { collectDeviceInfo } from './device';
import { ExceptionReporter } from './exceptions';
import { resolveOptions, validateClientId } from './options';
import { refreshSession } from './session';
import { transmit } from './transport';
import type {
  AnalyticsEvent,
  AnalyticsFailure,
  AnalyticsParameters,
  Configuration,
  EventArguments,
  GoogleAnalyticsOptions,
} from './types';

/**
 * Receives GA4 Measurement Protocol events.
 */
const GA_ENDPOINT = 'https://www.google-analytics.com/mp/collect';
export type { AnalyticsFailure, ExceptionEvent, GoogleAnalyticsOptions } from './types';

type SendContext = {
  clientId: string;
  contentGroup: string;
  extensionVersion: string;
  timeZone: string;
  device: Awaited<ReturnType<typeof collectDeviceInfo>>;
  sessionId: string;
};

/**
 * Sends typed events and exceptions from one extension context.
 */
export class GoogleAnalyticsClient<
  Event extends AnalyticsEvent = never,
  ExceptionParams extends AnalyticsParameters = AnalyticsParameters,
> {
  #config: ReturnType<typeof resolveOptions>;
  #reporter: ExceptionReporter<ExceptionParams>;
  #sessionTail = Promise.resolve();
  #clientIdLookup?: Promise<string>;
  #deviceInfoLookup?: ReturnType<typeof collectDeviceInfo>;
  #url: string;

  constructor(options: Configuration<Event>) {
    const config = resolveOptions(options);
    this.#config = config;
    this.#url = getCollectionUrl(config);
    this.#reporter = new ExceptionReporter<ExceptionParams>({
      enabled: config.enabled,
      send: (name, params, customParams) =>
        this.#send(name, { ...customParams, ...params, stack: params.stack }),
      preprocess: config.preprocessExceptionMessage,
      onPreprocessingFailure: () =>
        this.#reportAnalyticsFailure({ category: 'preprocessing', attempts: 0 }),
    });
    this.sendEvent = this.sendEvent.bind(this);
    this.sendException = this.sendException.bind(this);
    this.captureExceptions = this.captureExceptions.bind(this);
  }

  /**
   * Sends an application event with correlated name and parameter types.
   */
  sendEvent(...args: EventArguments<Event>) {
    return this.#send(args[0], args[1]);
  }

  /**
   * Sends a caught exception with optional custom event parameters.
   */
  sendException(reason: unknown, customParams?: ExceptionParams) {
    return this.#reporter.sendException(reason, customParams);
  }

  /**
   * Enables automatic capture of uncaught errors and unhandled rejections.
   */
  captureExceptions() {
    return this.#reporter.captureExceptions();
  }

  /**
   * Prepares a logical send once and contains all preparation and transport failures.
   */
  async #send(name: string, params?: AnalyticsParameters) {
    if (!this.#config.enabled) return false;
    const context = await this.#prepareSendContext();
    if (!context) return false;
    try {
      return await transmit(this.#url, this.#serialize({ name, params }, context), {
        retries: this.#config.retries,
        onFailure: (failure) => this.#reportAnalyticsFailure(failure),
      });
    } catch {
      this.#reportPreparationFailure('serialization');
      return false;
    }
  }

  /**
   * Gathers event context, device information, and identifiers for delivery.
   */
  async #prepareSendContext() {
    const contentGroup = getContentGroup();
    if (contentGroup === undefined) {
      this.#reportPreparationFailure('contentGroup');
      return;
    }
    const extensionVersion = getExtensionVersion();
    if (!extensionVersion) {
      this.#reportPreparationFailure('extensionVersion');
      return;
    }
    const timeZone = getTimeZone();
    const deviceInfoLookup = this.#resolveDeviceInfo();
    const configuredId = this.#config.clientId;
    const clientId =
      typeof configuredId === 'string'
        ? configuredId
        : await this.#resolveClientId(configuredId).catch(() =>
            this.#reportPreparationFailure('clientId'),
          );
    if (clientId === undefined) return;
    const sessionId = await this.#refreshSession().catch(() =>
      this.#reportPreparationFailure('storage'),
    );
    if (sessionId === undefined) return;
    const device = await deviceInfoLookup;
    return { contentGroup, extensionVersion, timeZone, device, clientId, sessionId };
  }

  /**
   * Shares the ID lookup across sends and clears failed lookups for the next send.
   */
  #resolveClientId(provider: () => Promise<string>) {
    this.#clientIdLookup ??= Promise.resolve()
      .then(() => provider())
      .then(validateClientId)
      .catch((error: unknown) => {
        this.#clientIdLookup = undefined;
        throw error;
      });
    return this.#clientIdLookup;
  }

  /**
   * Shares an in-flight device lookup while letting later sends refresh device fields.
   */
  #resolveDeviceInfo() {
    this.#deviceInfoLookup ??= collectDeviceInfo()
      .catch(() => undefined)
      .finally(() => {
        this.#deviceInfoLookup = undefined;
      });
    return this.#deviceInfoLookup;
  }

  /**
   * Queues session activity without letting failed storage work block later sends.
   */
  #refreshSession() {
    const session = this.#sessionTail.then(() => refreshSession(this.#config.sessionStorageKey));
    this.#sessionTail = session.then(ignoreResult, ignoreResult);
    return session;
  }

  /**
   * Serializes an event with captured context and authoritative module parameters.
   */
  #serialize({ name, params }: AnalyticsEvent, context: SendContext) {
    const eventParams = { ...params };
    delete eventParams.debug_mode;
    return JSON.stringify({
      // Standard GA4 field: https://developers.google.com/analytics/devguides/collection/protocol/ga4/reference?client_type=gtag#client_id
      client_id: context.clientId,
      // Standard GA4 field: https://developers.google.com/analytics/devguides/collection/protocol/ga4/reference?client_type=gtag#device_information
      device: context.device,
      // Standard GA4 field: https://developers.google.com/analytics/devguides/collection/protocol/ga4/reference?client_type=gtag#events
      events: [
        {
          // Standard GA4 field: https://developers.google.com/analytics/devguides/collection/protocol/ga4/reference?client_type=gtag#eventsname
          name,
          // Standard GA4 container: https://developers.google.com/analytics/devguides/collection/protocol/ga4/reference?client_type=gtag#eventsparams
          params: {
            // Caller-provided parameters can be standard or custom, depending on the event.
            ...eventParams,
            // Standard GA4 parameter: https://support.google.com/analytics/answer/11523339
            content_group: context.contentGroup,
            // Custom parameter for the installed extension version.
            extension_version: context.extensionVersion,
            // Custom parameter for the runtime's IANA time zone.
            time_zone: context.timeZone,
            // Standard GA4 parameter: https://developers.google.com/analytics/devguides/collection/protocol/ga4/reference?client_type=gtag#session_id
            session_id: context.sessionId,
            // Standard GA4 parameter: https://developers.google.com/analytics/devguides/collection/protocol/ga4/reference?client_type=gtag#engagement_time_msec
            engagement_time_msec: 100,
            // Standard GA4 parameter: https://developers.google.com/analytics/devguides/collection/protocol/ga4/verify-implementation?client_type=gtag#check_debugview
            ...(this.#config.debug ? { debug_mode: true } : {}),
          },
        },
      ],
    });
  }

  /**
   * Reports a failure before any transport attempts have been made.
   */
  #reportPreparationFailure(category: AnalyticsFailure['category']) {
    this.#reportAnalyticsFailure({ category, attempts: 0 });
  }

  /**
   * Calls the configured error handler and contains any errors it raises.
   */
  #reportAnalyticsFailure(failure: AnalyticsFailure) {
    try {
      void Promise.resolve(this.#config.onError?.(failure)).catch(ignoreResult);
    } catch {
      // Error callbacks must not interrupt analytics or create recursive reports.
    }
  }
}

/**
 * Builds the collection URL for a fixed analytics destination.
 */
function getCollectionUrl(config: GoogleAnalyticsOptions) {
  const url = new URL(GA_ENDPOINT);
  url.searchParams.set('measurement_id', config.measurementId);
  url.searchParams.set('api_secret', config.apiSecret);
  return url.href;
}

/**
 * Classifies the extension context by background worker or document path.
 */
function getContentGroup() {
  if (typeof document === 'undefined') return 'background';
  return globalThis.location?.pathname?.slice(-100);
}

/**
 * Reads the runtime's IANA time zone with a fallback when unavailable.
 */
function getTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'unknown';
  } catch {
    return 'unknown';
  }
}

/**
 * Reads the installed extension version from its manifest.
 */
function getExtensionVersion() {
  try {
    return chrome.runtime.getManifest().version;
  } catch {
    return undefined;
  }
}

/**
 * Contains a completed operation without retaining its result.
 */
function ignoreResult() {}
