/**
 * Initializes optional background analytics with a persistent installation identity.
 */
import { GoogleAnalyticsClient } from '../w10n/google-analytics';
import { logger } from '../w10n/logger';
import { storage } from '../w10n/storage';

/**
 * Persists the installation identity used by optional analytics.
 */
const installationId = new storage.local.Item('analyticsClientId', '');

type OptionsOpenedEvent = { name: 'options_opened'; params: { source: 'context_menu' } };

/**
 * Shares the optional analytics client with event handlers.
 */
export const analytics = initAnalytics();

/**
 * Enables analytics only when local configuration supplies both credentials.
 */
function initAnalytics() {
  const measurementId = import.meta.env.VITE_GA_MEASUREMENT_ID?.trim();
  const apiSecret = import.meta.env.VITE_GA_API_SECRET?.trim();
  if (!measurementId || !apiSecret) return;
  try {
    const analytics = new GoogleAnalyticsClient<OptionsOpenedEvent>({
      measurementId,
      apiSecret,
      clientId: () => installationId.set((current) => current || crypto.randomUUID()),
      onError: (failure) => logger.warn('Analytics delivery failed', failure),
    });
    analytics.captureExceptions();
    return analytics;
  } catch (error) {
    logger.error('Could not initialize analytics', error);
  }
}
