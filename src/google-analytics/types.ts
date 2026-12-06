/**
 * Defines the client options, failure details, and event type contracts.
 */
export type AnalyticsFailure = {
  category:
    | 'clientId'
    | 'contentGroup'
    | 'extensionVersion'
    | 'storage'
    | 'serialization'
    | 'network'
    | 'timeout'
    | 'http'
    | 'preprocessing';
  attempts: number;
  status?: number;
};

export type GoogleAnalyticsOptions = {
  measurementId: string;
  apiSecret: string;
  clientId: string | (() => Promise<string>);
  enabled?: boolean;
  debug?: boolean;
  retries?: number;
  sessionStorageKey?: string;
  onError?: (failure: AnalyticsFailure) => void | Promise<void>;
  preprocessExceptionMessage?: (message: string) => string;
};

type AnalyticsParameter = string | number | boolean | undefined;
export type AnalyticsParameters = Record<string, AnalyticsParameter>;
export type AnalyticsEvent = { name: string; params?: AnalyticsParameters };
export type EventArguments<Event extends AnalyticsEvent> = Event extends unknown
  ? 'params' extends keyof Event
    ? {} extends NonNullable<Event['params']>
      ? [name: Event['name'], params?: Event['params']]
      : undefined extends Event['params']
        ? [name: Event['name'], params?: Event['params']]
        : [name: Event['name'], params: Event['params']]
    : [name: Event['name'], params?: undefined]
  : never;
export type Configuration<Event extends AnalyticsEvent> = [Event] extends [never]
  ? never
  : 'exception' extends Event['name']
    ? never
    : GoogleAnalyticsOptions;

export type ExceptionEvent = {
  name: 'exception';
  params: {
    description: string;
    stack?: string;
    error_kind: 'caught_error' | 'uncaught_error' | 'unhandled_rejection';
    fatal: false;
  };
};
