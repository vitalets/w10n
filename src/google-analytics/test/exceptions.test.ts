/**
 * Verifies exception normalization and preprocessing.
 */
import { expect, test } from 'vitest';
import { GoogleAnalyticsClient } from '../index';
import { client, config, payload, failures, fetchMock, type Events } from './helpers';

test('sends custom parameters with a normalized exception', async () => {
  const analytics = new GoogleAnalyticsClient<
    Events,
    { mode: 'auto' | 'manual'; strategy: string }
  >(config);
  const reason = new Error('foo');
  reason.stack = 'Error: foo\n    at chrome-extension://example-id/background.js:1:2';
  expect(analytics).not.toHaveProperty('reportException');
  expect(
    await analytics.sendException(reason, {
      mode: 'auto',
      strategy: 'domain',
    }),
  ).toBe(true);
  expect(payload()).toMatchObject({
    mode: 'auto',
    strategy: 'domain',
    description: 'Error: foo',
    stack: 'background.js:1:2',
    error_kind: 'caught_error',
    fatal: false,
  });
  expect(await analytics.sendException(reason)).toBe(false);
});

test('protects exception fields and metadata from custom parameters', async () => {
  await client().sendException('foo', {
    description: 'bar',
    stack: 'background.js:1:2',
    error_kind: 'uncaught_error',
    fatal: true,
    content_group: 'baz',
    debug_mode: true,
  });

  expect(payload()).toMatchObject({
    description: 'foo',
    error_kind: 'caught_error',
    fatal: false,
    content_group: 'background',
  });
  expect(payload()).not.toHaveProperty('stack');
  expect(payload()).not.toHaveProperty('debug_mode');
});

test('preprocesses messages before truncation and deduplication', async () => {
  const analytics = client({
    preprocessExceptionMessage: (message) => message.replace(/\d{6,}/g, 'XXXXXXXXX'),
  });
  const first = new Error('No tab with id: 882489154.');
  first.stack = `${first.name}: ${first.message}\n    at run (chrome-extension://example-id/background.js:1:2)`;
  const second = new Error('No tab with id: 882489155.');
  second.stack = `${second.name}: ${second.message}\n    at run (chrome-extension://example-id/background.js:1:2)`;
  expect(await analytics.sendException(first)).toBe(true);
  expect(await analytics.sendException(second)).toBe(false);
  expect(payload()).toMatchObject({
    description: 'Error: No tab with id: XXXXXXXXX.',
    stack: 'background.js:1:2',
    extension_version: '1.2.3',
    fatal: false,
    error_kind: 'caught_error',
  });
});

test('limits descriptions and stacks after preprocessing', async () => {
  const reason = new Error('a'.repeat(150));
  reason.stack = `Error: ${reason.message}\n${'    at chrome-extension://example-id/assets/background.js:12:34\n'.repeat(6)}`;
  await client({ preprocessExceptionMessage: (message) => message + 'c' }).sendException(reason);
  expect(payload().description).toBe(`Error: ${'a'.repeat(150)}c`.slice(0, 100));
  expect(payload().stack).toBe(
    'assets/background.js:12:34\nassets/background.js:12:34\nassets/background.js:12:34\nassets/background.j',
  );
});

test('reports only script locations from this extension', async () => {
  const reason = new Error('Example\n    at chrome-extension://example-id/message.js:1:2');
  reason.stack = [
    `Error: ${reason.message}`,
    '    at run (https://example.com/page.js:2:3)',
    '    at chrome-extension://other-id/content.js:3:4',
    '    at chrome-extension://example-id/options.js?foo=bar:4:5',
    '    at async open (chrome-extension://example-id/assets/options.js:5:6)',
    '    at chrome-extension://example-id/worker.js:7:8',
    '    at Array.map (<anonymous>)',
  ].join('\n');

  expect(await client().sendException(reason)).toBe(true);
  expect(payload().stack).toBe('assets/options.js:5:6\nworker.js:7:8');
});

test('omits stacks without extension frames', async () => {
  const reason = new Error('Example');
  reason.stack = 'Error: Example\n    at https://example.com/page.js:1:2';

  expect(await client().sendException(reason)).toBe(true);
  expect(payload()).not.toHaveProperty('stack');
});

test('reports the same description from different extension locations', async () => {
  const analytics = client();
  const first = new Error('Example');
  first.stack = 'Error: Example\n    at chrome-extension://example-id/worker.js:1:2';
  const second = new Error('Example');
  second.stack = 'Error: Example\n    at chrome-extension://example-id/worker.js:3:4';

  expect(await analytics.sendException(first)).toBe(true);
  expect(await analytics.sendException(second)).toBe(true);
  expect(await analytics.sendException(first)).toBe(false);
  expect(payload(0).stack).toBe('worker.js:1:2');
  expect(payload(1).stack).toBe('worker.js:3:4');
});

test.each([undefined, null, 'example', { value: 1 }, 42])(
  'normalizes caught values %j',
  async (value) => {
    expect(await client().sendException(value)).toBe(true);
    expect(typeof payload().description).toBe('string');
  },
);

test('contains circular values and throwing conversions', async () => {
  const circular: Record<string, unknown> = {};
  circular.self = circular;
  expect(await client().sendException(circular)).toBe(true);
  expect(payload().description).toBe('[object Object]');
  const reason = {
    toJSON() {
      throw new Error();
    },
    toString() {
      throw new Error();
    },
  };
  expect(await client().sendException(reason)).toBe(true);
  expect(payload(1).description).toBe('Unknown error');
});

test.each(['throw', 'invalid', 'reject'])(
  'falls back after preprocessing failure: %s',
  async (mode) => {
    const preprocessExceptionMessage = (() => {
      if (mode === 'reject') return Promise.reject(new Error('private preprocessing error'));
      if (mode === 'invalid') return undefined;
      throw new Error('private preprocessing error');
    }) as unknown as (message: string) => string;
    expect(await client({ preprocessExceptionMessage }).sendException('original')).toBe(true);
    expect(payload().description).toBe('original');
    expect(failures).toEqual([{ category: 'preprocessing', attempts: 0 }]);
  },
);

test('notifies separately when preprocessing and fallback sending fail', async () => {
  fetchMock.mockResolvedValue(new Response(null, { status: 400 }));
  expect(
    await client({
      preprocessExceptionMessage: () => {
        throw new Error();
      },
    }).sendException('original'),
  ).toBe(false);
  expect(failures).toEqual([
    { category: 'preprocessing', attempts: 0 },
    { category: 'http', attempts: 1, status: 400 },
  ]);
});

test('fallback reporting survives error callback rejection', async () => {
  const analytics = client({
    preprocessExceptionMessage: () => {
      throw new Error();
    },
    onError: async () => {
      throw new Error();
    },
  });
  expect(await analytics.sendException('original')).toBe(true);
  expect(payload().description).toBe('original');
});
