/**
 * Normalizes exception descriptions and reports stack locations from the current extension.
 */
export type ExceptionEvent = {
  name: 'exception';
  params: {
    description: string;
    stack?: string;
    error_kind: 'caught_error' | 'uncaught_error' | 'unhandled_rejection';
    fatal: false;
  };
};
type ExceptionKind = ExceptionEvent['params']['error_kind'];

type PreprocessingOptions = {
  preprocess?: (message: string) => string;
  onPreprocessingFailure?: () => void;
};

type ReporterOptions<Context> = PreprocessingOptions & {
  enabled: boolean;
  send: (
    name: 'exception',
    params: ExceptionEvent['params'],
    context?: Context,
  ) => Promise<boolean>;
};

/**
 * Creates one exception reporter whose limits persist across capture registrations.
 */
export function createExceptionReporter<Context = undefined>(options: ReporterOptions<Context>) {
  const reporter = new ExceptionReporter(options);
  return {
    sendException: reporter.sendException,
    captureExceptions: reporter.captureExceptions,
    reportException: reporter.reportException,
  };
}

/**
 * Retains exception limits and listener ownership for one analytics client.
 */
class ExceptionReporter<Context> {
  private reported = new Set<string>();
  private stopCapture: (() => void) | undefined;

  constructor(private options: ReporterOptions<Context>) {}

  /**
   * Reports a manually caught value using the client's shared exception limits.
   */
  sendException = (reason: unknown) => {
    return this.reportException('caught_error', reason);
  };

  /**
   * Registers one pair of automatic listeners until their cleanup is invoked.
   */
  captureExceptions = () => {
    if (this.stopCapture) return this.stopCapture;
    if (
      typeof globalThis.addEventListener !== 'function' ||
      typeof globalThis.removeEventListener !== 'function'
    ) {
      return ignoreResult;
    }
    globalThis.addEventListener('error', this.onError);
    globalThis.addEventListener('unhandledrejection', this.onRejection);
    let active = true;
    /**
     * Removes this registration without affecting manual reporting or later capture.
     */
    this.stopCapture = () => {
      if (!active) return;
      active = false;
      globalThis.removeEventListener('error', this.onError);
      globalThis.removeEventListener('unhandledrejection', this.onRejection);
      this.stopCapture = undefined;
    };
    return this.stopCapture;
  };

  /**
   * Normalizes and records a unique exception before dispatching it.
   */
  reportException = async (kind: ExceptionKind, reason: unknown, context?: Context) => {
    if (!this.options.enabled) return false;
    try {
      let description = getDescription(reason);
      const stack = getStack(reason, description);
      description = preprocessDescription(description, this.options).slice(0, 100);
      const key = JSON.stringify([kind, description, stack]);
      if (!this.reserveReport(key)) return false;
      const params: ExceptionEvent['params'] = {
        description,
        ...(stack ? { stack } : {}),
        error_kind: kind,
        fatal: false,
      };
      return await this.options.send('exception', params, context);
    } catch {
      return false;
    }
  };

  /**
   * Reserves a unique exception within the client's lifetime report limit.
   */
  private reserveReport(key: string) {
    if (this.reported.has(key) || this.reported.size >= 10) return false;
    this.reported.add(key);
    return true;
  }

  /**
   * Reports uncaught errors without intercepting normal browser error handling.
   */
  private onError = (event: ErrorEvent) => {
    if (event.error == null && !event.message) return;
    void this.reportException('uncaught_error', event.error ?? event.message);
  };

  /**
   * Reports unhandled rejections without marking them as handled in the browser.
   */
  private onRejection = (event: PromiseRejectionEvent) => {
    void this.reportException('unhandled_rejection', event.reason);
  };
}

/**
 * Applies optional message preprocessing while preserving the original on failure.
 */
function preprocessDescription(description: string, options: PreprocessingOptions) {
  if (!options.preprocess) return description;
  try {
    const replacement = options.preprocess(description);
    if (typeof replacement === 'string') return replacement;
    // Also contain an accidentally asynchronous JavaScript callback.
    void Promise.resolve(replacement).catch(ignoreResult);
    throw new Error('Invalid preprocessing result');
  } catch {
    options.onPreprocessingFailure?.();
    return description;
  }
}

/**
 * Extracts stack locations without repeating the original exception description.
 */
function getStack(reason: unknown, description: string) {
  try {
    const stack = reason instanceof Error ? reason.stack : undefined;
    if (typeof stack !== 'string') return;
    const header = `${description}\n`;
    const frames = stack.startsWith(header) ? stack.slice(header.length) : stack;
    return normalizeStack(frames, chrome.runtime.getURL('/'));
  } catch {
    return undefined;
  }
}

/**
 * Keeps only extension-relative stack locations within the event budget.
 */
function normalizeStack(stack: string, extensionRoot: string) {
  const locations = stack.split('\n').flatMap((frame) => {
    const location = getExtensionFrameLocation(frame, extensionRoot);
    return location ? [location] : [];
  });
  return locations.join('\n').slice(0, 100) || undefined;
}

/**
 * Reads the script location from a named or anonymous Chromium frame.
 */
function getExtensionFrameLocation(frame: string, extensionRoot: string) {
  const match = /^\s*at (?:async )?(?:[^()]+ \(([^()\s]+)\)|([^()\s]+))$/.exec(frame);
  const location = match?.[1] ?? match?.[2];
  if (!location?.startsWith(extensionRoot)) return;

  const relativeLocation = location.slice(extensionRoot.length);
  if (/^[^?#:]+:\d+:\d+$/.test(relativeLocation)) return relativeLocation;
}

/**
 * Converts any caught value to a stable description without trusting conversions.
 */
function getDescription(reason: unknown) {
  try {
    if (reason instanceof Error) return `${reason.name}: ${reason.message}`;
    if (typeof reason === 'string') return reason;
    return JSON.stringify(reason) ?? String(reason);
  } catch {
    return stringifyReason(reason);
  }
}

/**
 * Falls back to a safe description when JSON conversion fails.
 */
function stringifyReason(reason: unknown) {
  try {
    return String(reason);
  } catch {
    return 'Unknown error';
  }
}

/**
 * Provides a no-op cleanup or rejection handler.
 */
function ignoreResult() {}
