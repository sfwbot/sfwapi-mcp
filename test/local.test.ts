import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { SfwApi } from '@sfwapi/sdk';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { localBackend } from '../src/local-backend.js';
import { buildServer, summarize } from '../src/tools.js';

const analysis = {
  id: 'an_1',
  media: { kind: 'gif' as const, width: 4, height: 4, frames_analyzed: 5, duration_ms: 400 },
  nudity: { level: 0 as const, scores: { revealing: 2, implied_nudity: 1, explicit: 0.5 } },
  flags: { art: { score: 80, detected: true }, sex_object: { score: 1, detected: false } },
  usage: { credits: 5, balance: 95 },
  timing_ms: { upstream: 10, total: 12 },
};

let dir: string;
const requests: { url: string; contentType: string | null; fileBytes: number | null; fileName: string | null }[] = [];

const fakeFetch: typeof fetch = async (input, init) => {
  const url = String(input);
  const body = init?.body;
  const file = body instanceof FormData ? (body.get('file') as File) : null;
  requests.push({ url, contentType: new Headers(init?.headers).get('content-type'), fileBytes: file ? file.size : null, fileName: file ? file.name : null });
  if (new Headers(init?.headers).get('authorization') !== 'Bearer sk_live_ok') {
    return Response.json({ error: { type: 'authentication_error', code: 'invalid_api_key', message: 'This API key is not valid', doc_url: 'https://sfwapi.dev/docs/errors#invalid_api_key', request_id: 'r1' } }, { status: 401 });
  }
  return Response.json(analysis);
};

async function connect(apiKey = 'sk_live_ok') {
  const [a, b] = InMemoryTransport.createLinkedPair();
  const server = buildServer(localBackend(new SfwApi({ apiKey, fetch: fakeFetch, maxRetries: 0 })));
  await server.connect(a);
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(b);
  return client;
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'sfwapi-mcp-'));
  await writeFile(join(dir, 'holiday.png'), new Uint8Array(321));
});
afterAll(() => rm(dir, { recursive: true, force: true }));

describe('local server', () => {
  it('offers the file tool next to the URL tool', async () => {
    const client = await connect();
    expect((await client.listTools()).tools.map((t) => t.name).sort()).toEqual(['analyze_file', 'analyze_url', 'get_account']);
  });

  it('uploads a local file without its name', async () => {
    requests.length = 0;
    const client = await connect();
    const res = await client.callTool({ name: 'analyze_file', arguments: { path: join(dir, 'holiday.png'), max_frames: 5 } });
    expect(res.isError).toBeFalsy();
    expect(res.structuredContent).toMatchObject({ nudity: { level: 0 }, usage: { credits: 5 } });
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ fileBytes: 321, fileName: 'upload' });
  });

  it('reports a missing file without calling the API', async () => {
    requests.length = 0;
    const client = await connect();
    const res = await client.callTool({ name: 'analyze_file', arguments: { path: join(dir, 'nope.png') } });
    expect(res.isError).toBe(true);
    expect((res.content as { text: string }[])[0]!.text).toContain('invalid_request: No file at that path');
    expect(requests).toHaveLength(0);
  });

  it('passes API errors on with their code and docs link', async () => {
    const client = await connect('sk_live_wrong');
    const res = await client.callTool({ name: 'analyze_url', arguments: { url: 'https://example.com/a.jpg' } });
    expect(res.isError).toBe(true);
    const text = (res.content as { text: string }[])[0]!.text;
    expect(text).toContain('invalid_api_key');
    expect(text).toContain('https://sfwapi.dev/docs/errors#invalid_api_key');
  });
});

describe('summarize', () => {
  it('reads as one line with level, flags, media and credits', () => {
    expect(summarize(analysis)).toBe('Level 0 (Everyday). Scores 0-100: revealing 2, implied nudity 1, explicit 0.5. Drawn or stylised content. GIF, 5 frames analysed. 5 credits used, 95 left.');
  });
});
