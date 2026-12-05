/**
 * Sends typed analytics events and exceptions through the GA4 Measurement Protocol.
 */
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
  metadata: ReturnType<typeof getMetadata>;
  userAgent: string;
  language: string;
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
   * Collects the browser metadata, client ID, and session needed for delivery.
   */
  async #prepareSendContext() {
    const browserContext = this.#readBrowserContext();
    if (!browserContext) return;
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
    return { ...browserContext, clientId, sessionId };
  }

  /**
   * Reads browser metadata before preparing the client ID or session.
   */
  #readBrowserContext() {
    try {
      return {
        metadata: getMetadata(),
        userAgent: navigator.userAgent,
        language: chrome.i18n.getUILanguage(),
      };
    } catch {
      this.#reportPreparationFailure('metadata');
    }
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
      client_id: context.clientId,
      user_agent: context.userAgent,
      device: { language: context.language },
      events: [
        {
          name,
          params: {
            ...eventParams,
            ...context.metadata,
            session_id: context.sessionId,
            engagement_time_msec: 100,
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
 * Captures extension-owned context metadata at the start of a logical send.
 */
function getMetadata() {
  const isBackground = typeof document === 'undefined';
  return {
    content_group: isBackground ? 'background' : location.pathname.slice(-100),
    extension_version: chrome.runtime.getManifest().version,
    time_zone: getTimeZone(),
  };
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
 * Contains a completed operation without retaining its result.
 */
function ignoreResult() {}
