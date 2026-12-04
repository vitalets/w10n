/**
 * Validates client options and applies defaults.
 */
import type { GoogleAnalyticsOptions } from './types';

/**
 * Snapshots the options, validates fixed values, and supplies defaults.
 */
export function resolveOptions(options: GoogleAnalyticsOptions) {
  const config = { ...options };
  validateCredentials(config);
  return {
    ...config,
    retries: resolveRetries(config.retries),
    enabled: config.enabled !== false,
    debug: config.debug ?? false,
    sessionStorageKey: config.sessionStorageKey ?? 'googleAnalyticsSession',
  };
}

/**
 * Requires a nonempty installation ID from either configuration or the provider.
 */
export function validateClientId(clientId: string) {
  if (typeof clientId !== 'string' || !clientId.trim()) {
    throw new Error('Missing or invalid analytics clientId');
  }
  return clientId;
}

/**
 * Requires nonempty analytics destination and client credentials.
 */
function validateCredentials(config: GoogleAnalyticsOptions) {
  for (const key of ['measurementId', 'apiSecret'] as const) {
    if (typeof config[key] !== 'string' || !config[key].trim()) {
      throw new Error(`Missing or invalid analytics ${key}`);
    }
  }
  if (typeof config.clientId !== 'function') validateClientId(config.clientId);
}

/**
 * Supplies the default retry count and rejects invalid counts.
 */
function resolveRetries(retries: number | undefined) {
  const count = retries ?? 3;
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new Error('Invalid analytics retries: expected a non-negative safe integer');
  }
  return count;
}
