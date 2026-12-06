/**
 * Verifies the standard device fields delivered with events and exceptions.
 */
import { expect, test, vi } from 'vitest';
import { client, failures, requests } from './helpers';

test('simultaneous sends share the device lookup', async () => {
  let resolveHints!: (hints: { platformVersion: string }) => void;
  const pendingHints = new Promise<{ platformVersion: string }>((resolve) => {
    resolveHints = resolve;
  });
  vi.stubGlobal('navigator', {
    userAgentData: {
      platform: 'Windows',
      getHighEntropyValues: vi
        .fn(async () => ({ platformVersion: '15.0.0' }))
        .mockReturnValueOnce(pendingHints),
    },
  });
  const analytics = client();
  const event = analytics.sendEvent('opened');
  const exception = analytics.sendException(new Error('Example'));
  await vi.advanceTimersByTimeAsync(0);
  expect(requests).toEqual([]);

  resolveHints({ platformVersion: '10.0.0' });
  expect(await Promise.all([event, exception])).toEqual([true, true]);
  expect(requests.map(({ body }) => JSON.parse(body).device.operating_system_version)).toEqual([
    '10',
    '10',
  ]);
});

test.each([
  ['10.0.0', '10'],
  ['15.0.0', '11'],
  ['12.0.0', undefined],
])('reports Windows exceptions with platform hint %s', async (platformVersion, version) => {
  vi.stubGlobal('navigator', {
    userAgent: 'Mozilla/5.0 (Windows NT 10.0)',
    userAgentData: {
      platform: 'Windows',
      getHighEntropyValues: async () => ({ platformVersion }),
    },
  });

  expect(await client().sendException(new Error('Example'))).toBe(true);
  expect(JSON.parse(requests[0].body).device).toEqual({
    language: 'en-US',
    operating_system: 'Windows',
    ...(version && { operating_system_version: version }),
  });
});

test('reports the browser product and its full version', async () => {
  vi.stubGlobal('navigator', {
    userAgent: 'Mozilla/5.0 Chrome/136.0.0.0',
    userAgentData: {
      platform: 'macOS',
      brands: [
        { brand: 'Chromium', version: '136' },
        { brand: 'Microsoft Edge', version: '136' },
      ],
      getHighEntropyValues: async () => ({
        platformVersion: '14.5.0',
        fullVersionList: [
          { brand: 'Chromium', version: '136.0.7103.60' },
          { brand: 'Microsoft Edge', version: '136.0.3240.50' },
        ],
      }),
    },
  });

  expect(await client().sendEvent('opened')).toBe(true);
  expect(JSON.parse(requests[0].body).device).toEqual({
    language: 'en-US',
    operating_system: 'macOS',
    operating_system_version: '14.5.0',
    browser: 'Edge',
    browser_version: '136.0.3240.50',
  });
});

test('falls back to available browser and OS data when version hints fail', async () => {
  vi.stubGlobal('chrome', {
    ...chrome,
    runtime: { ...chrome.runtime, getPlatformInfo: async () => ({ os: 'win' }) },
  });
  vi.stubGlobal('navigator', {
    userAgent: 'Mozilla/5.0 (Windows NT 10.0) Firefox/130.0',
    userAgentData: {
      getHighEntropyValues: async () => {
        throw new Error('hints unavailable');
      },
    },
  });

  expect(await client().sendEvent('opened')).toBe(true);
  expect(JSON.parse(requests[0].body).device).toEqual({
    language: 'en-US',
    operating_system: 'Windows',
    browser: 'Firefox',
    browser_version: '130.0',
  });
  expect(failures).toEqual([]);
});

test('sends screen dimensions only from extension documents', async () => {
  vi.stubGlobal('screen', { width: 1440, height: 900 });
  const { sendEvent } = client();
  await sendEvent('opened');

  vi.stubGlobal('document', {});
  vi.stubGlobal('location', new URL('chrome-extension://example/options.html'));
  await sendEvent('opened');

  expect(requests.map(({ body }) => JSON.parse(body).device.screen_resolution)).toEqual([
    undefined,
    '1440x900',
  ]);
});
