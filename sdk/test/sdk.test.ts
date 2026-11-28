import { describe, expect, it } from 'vitest';
import { SfwApi, SfwApiError } from '../src/index.js';

const ok = { id: 'an_1', media: { kind: 'image', width: 1, height: 1, frames_analyzed: 1, duration_ms: null }, nudity: { level: 0, scores: { revealing: 1, implied_nudity: 0, explicit: 0 } }, flags: { art: { score: 0, detected: false }, sex_object: { score: 0, detected: false } }, usage: { credits: 1, balance: 9 }, timing_ms: { upstream: 5, total: 6 } };

function fakeFetch(responses: Array<{ status: number; body: unknown; headers?: Record<string, string> }>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const r = responses.shift()!;
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json', ...(r.headers ?? {}) } });
  }) as unknown as typeof fetch;
  return { f, calls };
}

describe('SfwApi', () => {
  it('sends the bearer key and options as JSON', async () => {
    const { f, calls } = fakeFetch([{ status: 200, body: ok }]);
    const api = new SfwApi({ apiKey: 'sk_live_x', fetch: f, baseUrl: 'https://api.test/' });
    const r = await api.analyzeUrl('https://e.com/a.png', { policy: { block_level: 2, block_sex_objects: false, art: 'allow' }, includeFrames: true });
    expect(r.nudity.level).toBe(0);
    expect(calls[0]!.url).toBe('https://api.test/v1/analyze');
    expect((calls[0]!.init.headers as Record<string, string>)['authorization']).toBe('Bearer sk_live_x');
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ url: 'https://e.com/a.png', include_frames: true, policy: { block_level: 2, block_sex_objects: false, art: 'allow' } });
  });

  it('retries 429 honouring Retry-After and throws SfwApiError otherwise', async () => {
    const { f, calls } = fakeFetch([
      { status: 429, body: { error: { type: 'rate_limit_error', code: 'rate_limited', message: 'slow down', doc_url: 'd', request_id: 'r' } }, headers: { 'retry-after': '0' } },
      { status: 200, body: ok },
    ]);
    const api = new SfwApi({ apiKey: 'k', fetch: f });
    await api.me();
    expect(calls).toHaveLength(2);

    const bad = fakeFetch([{ status: 402, body: { error: { type: 'billing_error', code: 'insufficient_credits', message: 'empty', doc_url: 'd', request_id: 'req' } } }]);
    const api2 = new SfwApi({ apiKey: 'k', fetch: bad.f });
    await expect(api2.usage()).rejects.toMatchObject({ status: 402, code: 'insufficient_credits', requestId: 'req' } satisfies Partial<SfwApiError>);
  });

  it('uploads bytes as multipart with form options', async () => {
    const { f, calls } = fakeFetch([{ status: 200, body: ok }]);
    const api = new SfwApi({ apiKey: 'k', fetch: f });
    await api.analyzeFile(new Uint8Array([1, 2, 3]), { maxFrames: 3 });
    const form = calls[0]!.init.body as FormData;
    expect(form.get('max_frames')).toBe('3');
    expect(form.get('file')).toBeInstanceOf(Blob);
  });
});
