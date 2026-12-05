/**
 * Verifies event payloads and fixed configuration.
 */
import { expect, test, vi } from 'vitest';
import { GoogleAnalyticsClient, type GoogleAnalyticsOptions } from '../index';
import {
  client,
  payload,
  config,
  requests,
  failures,
  fetchMock,
  getStorage,
  setStorage,
  stubTimeZone,
  type Events,
} from './helpers';

test('sends a typed event with a configured string ID and extension metadata', async () => {
  stubTimeZone('Europe/Madrid');
  const { sendEvent } = client();
  expect(await sendEvent('changed', { value: true, omitted: undefined })).toBe(true);
  expect(JSON.parse(requests[0].body)).toEqual({
    client_id: '123.456',
    user_agent: 'Example Browser',
    device: { language: 'en-US' },
    events: [
      {
        name: 'changed',
        params: {
          value: true,
          content_group: 'background',
          extension_version: '1.2.3',
          time_zone: 'Europe/Madrid',
          session_id: '1800000000000',
          engagement_time_msec: 100,
        },
      },
    ],
  });
  expect(new URL(requests[0].url).searchParams.get('api_secret')).toBe('secret');
});

test('uses a simple CORS request without requiring host permission', async () => {
  await client().sendEvent('opened');
  const [url, init] = fetchMock.mock.calls[0];
  const request = new Request(url, init);
  expect(request.method).toBe('POST');
  expect(request.mode).toBe('cors');
  expect([...request.headers]).toEqual([['content-type', 'text/plain;charset=UTF-8']]);
});

test('includes time zone in document exceptions', async () => {
  stubTimeZone('Europe/Madrid');
  vi.stubGlobal('document', {});
  vi.stubGlobal('location', new URL('chrome-extension://example/options/index.html'));
  await client().sendException('example');
  expect(payload().time_zone).toBe('Europe/Madrid');
});

test('sends unknown time zone when detection returns an empty value', async () => {
  stubTimeZone('');
  expect(await client().sendEvent('opened')).toBe(true);
  expect(payload().time_zone).toBe('unknown');
  expect(failures).toEqual([]);
});

test('sends unknown time zone when detection throws', async () => {
  stubTimeZone(new Error('Unavailable'));
  expect(await client().sendEvent('opened')).toBe(true);
  expect(payload().time_zone).toBe('unknown');
  expect(failures).toEqual([]);
});

test.each(['measurementId', 'apiSecret', 'clientId'] as const)(
  'rejects invalid %s during creation',
  (key) => {
    for (const value of [undefined, '', '  ', 123]) {
      expect(() => client({ [key]: value } as Partial<GoogleAnalyticsOptions>)).toThrow(key);
    }
    expect(requests).toEqual([]);
    expect(getStorage).not.toHaveBeenCalled();
  },
);

test('disabled clients skip ID lookup, storage, and network work', async () => {
  const clientId = vi.fn(async () => '123.456');
  const analytics = client({ enabled: false, clientId });
  expect(await analytics.sendEvent('opened')).toBe(false);
  expect(await analytics.sendException('foo', { count: 1 })).toBe(false);
  expect(clientId).not.toHaveBeenCalled();
  expect(getStorage).not.toHaveBeenCalled();
  expect(setStorage).not.toHaveBeenCalled();
  expect(requests).toEqual([]);
  expect(failures).toEqual([]);
});

test('groups document events and exceptions by pathname without adding page location', async () => {
  vi.stubGlobal('document', {});
  vi.stubGlobal('location', new URL('chrome-extension://example/options/index.html?foo=bar#baz'));
  const analytics = client();
  await analytics.sendEvent('opened');
  await analytics.sendException('example');
  expect(payload()).toHaveProperty('content_group', '/options/index.html');
  expect(payload(1)).toHaveProperty('content_group', '/options/index.html');
  expect(payload()).not.toHaveProperty('page_location');
  expect(payload(1)).not.toHaveProperty('page_location');
  expect(payload()).not.toHaveProperty('page_path');
});

test('preserves the full page-view URL while grouping by pathname', async () => {
  const url = 'chrome-extension://example/options/index.html?tab=general#theme';
  vi.stubGlobal('document', {});
  vi.stubGlobal('location', new URL(url));
  const analytics = new GoogleAnalyticsClient<{
    name: 'page_view';
    params: { page_location: string; page_title: string };
  }>(config);
  await analytics.sendEvent('page_view', {
    page_location: url,
    page_title: 'Options',
  });
  expect(payload()).toMatchObject({
    page_location: url,
    page_title: 'Options',
    content_group: '/options/index.html',
  });
});

test('keeps the last 100 characters of the content group pathname', async () => {
  const path = '/' + 'a'.repeat(150) + '/index.html';
  vi.stubGlobal('document', {});
  vi.stubGlobal('location', new URL(`chrome-extension://example${path}`));
  await client().sendEvent('opened');
  expect(payload().content_group).toBe('a'.repeat(89) + '/index.html');
});

test('module metadata overrides caller values including disabled debug mode', async () => {
  stubTimeZone('Europe/Madrid');
  const analytics = new GoogleAnalyticsClient<{
    name: 'opened';
    params: Record<string, string | number | boolean>;
  }>(config);
  await analytics.sendEvent('opened', {
    content_group: 'other',
    session_id: 'other',
    extension_version: 'other',
    time_zone: 'other',
    engagement_time_msec: 50,
    debug_mode: true,
  });
  expect(payload()).toMatchObject({
    content_group: 'background',
    extension_version: '1.2.3',
    time_zone: 'Europe/Madrid',
    engagement_time_msec: 100,
  });
  expect(payload().session_id).not.toBe('other');
  expect(payload().debug_mode).toBeUndefined();
});

test('debug mode uses the normal endpoint and snapshots configuration', async () => {
  const options = { ...config, debug: true };
  const analytics = new GoogleAnalyticsClient<Events>(options);
  options.debug = false;
  options.clientId = 'other';
  await analytics.sendEvent('opened');
  expect(requests[0].url).toContain('/mp/collect?');
  expect(payload().debug_mode).toBe(true);
  expect(JSON.parse(requests[0].body).client_id).toBe('123.456');
});
