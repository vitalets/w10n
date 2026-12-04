/**
 * Normalizes exception descriptions and reports stack locations from the current extension.
 */
import type { ExceptionEvent } from './types';

type ExceptionKind = ExceptionEvent['params']['error_kind'];

type PreprocessingOptions = {
  preprocess?: (message: string) => string;
  onPreprocessingFailure?: () => void;
};

type ReporterOptions<ExceptionParams> = PreprocessingOptions & {
  enabled: boolean;
  send: (
    name: 'exception',
    params: ExceptionEvent['params'],
    customParams?: ExceptionParams,
  ) => Promise<boolean>;
};

/**
 * Retains exception limits and listener ownership for one analytics client.
 */
export class ExceptionReporter<ExceptionParams> {
  private reported = new Set<string>();
  private stopCapture: (() => void) | undefined;

  constructor(private options: ReporterOptions<ExceptionParams>) {}

  /**
   * Registers one pair of automatic listeners until their cleanup is invoked.
   */
  captureExceptions() {
    if (this.stopCapture) return this.stopCapture;
    if (
      typeof globalThis.addEventListener !== 'function' ||
      typeof globalThis.removeEventListener !== 'function'
    ) {
      return ignoreResult;
    }
    const onError = this.onError.bind(this);
    const onRejection = this.onRejection.bind(this);
    globalThis.addEventListener('error', onError);
    globalThis.addEventListener('unhandledrejection', onRejection);
    let active = true;
    /**
     * Removes this registration without affecting manual reporting or later capture.
     */
    this.stopCapture = () => {
      if (!active) return;
      active = false;
      globalThis.removeEventListener('error', onError);
      globalThis.removeEventListener('unhandledrejection', onRejection);
      this.stopCapture = undefined;
    };
    return this.stopCapture;
  }

  /**
   * Normalizes and records a unique exception before dispatching it.
   */
  async sendException(
    reason: unknown,
    customParams?: ExceptionParams,
    kind: ExceptionKind = 'caught_error',
  ) {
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
      return await this.options.send('exception', params, customParams);
    } catch {
      return false;
    }
  }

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
  private onError(event: ErrorEvent) {
    if (event.error == null && !event.message) return;
    void this.sendException(event.error ?? event.message, undefined, 'uncaught_error');
  }

  /**
   * Reports unhandled rejections without marking them as handled in the browser.
   */
  private onRejection(event: PromiseRejectionEvent) {
    void this.sendException(event.reason, undefined, 'unhandled_rejection');
  }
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
