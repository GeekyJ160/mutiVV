import test from 'node:test';
import assert from 'node:assert/strict';
import { AiError, callOpenAi } from '../server/openai.ts';

const messages = [{ role: 'user' as const, content: 'diagnose' }];

// A fetch whose headers arrive immediately but whose body never does.
// Real fetch ties the abort signal to the body stream, so the mock errors
// the stream on abort exactly like undici would.
function stallingBodyFetch(status: number): typeof fetch {
  return (async (_url: unknown, init?: RequestInit) => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        init?.signal?.addEventListener('abort', () => {
          controller.error(new DOMException('The operation was aborted', 'AbortError'));
        });
      },
    });
    return new Response(stream, {
      status,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
}

function isAiTimeout(err: unknown): boolean {
  assert.ok(err instanceof AiError, `expected AiError, got ${String(err)}`);
  assert.equal(err.code, 'ai_timeout');
  assert.equal(err.status, 504);
  return true;
}

test('stalled success body hits the deadline instead of hanging', async () => {
  const started = Date.now();
  await assert.rejects(
    callOpenAi(messages, {
      apiKey: 'test-key',
      model: 'test-model',
      timeoutMs: 50,
      fetchImpl: stallingBodyFetch(200),
    }),
    isAiTimeout
  );
  assert.ok(Date.now() - started < 2_000, 'must fail at the deadline, not hang');
});

test('stalled error body hits the deadline instead of hanging', async () => {
  await assert.rejects(
    callOpenAi(messages, {
      apiKey: 'test-key',
      model: 'test-model',
      timeoutMs: 50,
      fetchImpl: stallingBodyFetch(500),
    }),
    isAiTimeout
  );
});

test('slow body that completes within the deadline still succeeds', async () => {
  const fetchImpl = (async () => {
    const payload = JSON.stringify({
      choices: [{ message: { content: '  nominal  ' } }],
    });
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        setTimeout(() => {
          controller.enqueue(new TextEncoder().encode(payload));
          controller.close();
        }, 20);
      },
    });
    return new Response(stream, {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
  const text = await callOpenAi(messages, {
    apiKey: 'test-key',
    model: 'test-model',
    timeoutMs: 2_000,
    fetchImpl,
  });
  assert.equal(text, 'nominal');
});

test('error status with a readable body still maps by status', async () => {
  const fetchImpl = (async () =>
    new Response('nope', { status: 429 })) as typeof fetch;
  await assert.rejects(
    callOpenAi(messages, {
      apiKey: 'test-key',
      model: 'test-model',
      timeoutMs: 2_000,
      fetchImpl,
    }),
    (err: unknown) => {
      assert.ok(err instanceof AiError);
      assert.equal(err.code, 'ai_rate_limited');
      return true;
    }
  );
});
