# @sfwapi/sdk

Official TypeScript and JavaScript client for the [SFW API](https://sfwapi.dev): NSFW and nudity detection for images, GIFs and videos. Zero runtime dependencies, typed ESM and CommonJS exports, works on Node 18+, Bun, Deno and edge runtimes (keep keys server-side).

Media is processed in memory and never stored. Every account includes 500 free credits a month, with no card required.

## Install

```bash
npm install @sfwapi/sdk
```

Get an API key at [sfwapi.dev/console](https://sfwapi.dev/console) and store it in `SFWAPI_API_KEY`.

## Quick start

```ts
import fs from 'node:fs/promises';
import { SfwApi, SfwApiError, evaluatePolicy } from '@sfwapi/sdk';

const api = new SfwApi({ apiKey: process.env.SFWAPI_API_KEY! });

// Analyse media at a public URL with a blocking policy
const r = await api.analyzeUrl('https://example.com/photo.jpg', {
  policy: { block_level: 2, block_sex_objects: true, art: 'same_as_photos' },
});

console.log(r.nudity.level);     // 0 | 1 | 2 | 3
console.log(r.nudity.scores);    // { revealing, implied_nudity, explicit } (0-100)
console.log(r.flags);            // { art: { score, detected }, sex_object: { score, detected } }
console.log(r.policy?.blocked);  // true | false
console.log(r.usage.balance);    // credits remaining

// Upload a local image, GIF or video
const bytes = await fs.readFile('clip.gif');
const g = await api.analyzeFile(bytes, { maxFrames: 5, includeFrames: true });
```

## Content levels

Each score runs from `0` to `100` and counts above `50` (`CUTOFF`). `nudity.level` is the highest level that counts.

| Level | Name | Meaning |
|---|---|---|
| `0` | Everyday | Normal photos, clothed people, landscapes, objects |
| `1` | Revealing | Swimwear, lingerie, cleavage and other revealing clothing |
| `2` | Implied nudity | Partial or covered nudity, suggestive poses without exposed genitalia |
| `3` | Explicit | Exposed genitalia or explicit sexual acts |

Responses also include two boolean/score flags: `flags.art` (drawings, anime, paintings, stylised 3D) and `flags.sex_object` (adult toys and objects). Policy options (`art`: `same_as_photos`, `allow`, `block_from_1`, `block_from_2`, `block_from_3`) let you handle illustrated content separately from photos.

## Methods

| Method | Description |
|---|---|
| `analyzeUrl(url, options?)` | Analyse an image, GIF or video at a public `http(s)` URL |
| `analyzeFile(data, options?)` | Upload a `Blob`, `File`, `Uint8Array` or `ArrayBuffer` as multipart |
| `analyzeBase64(base64, options?)` | Send base64-encoded media (about a third more bandwidth than `analyzeFile`) |
| `me(signal?)` | Account tier, rate limits and credit balance |
| `usage(signal?)` | Current month's request, credit and byte totals |
| `evaluatePolicy(frames, policy)` | Run the API's blocking policy locally on saved frame scores |
| `detect(frames)` | Compute the combined level and flags across frame scores locally |

All analysis methods accept `maxFrames` (1 to 32), `includeFrames`, `policy` and `signal` (`AbortSignal`). One credit is charged per image, or one per analysed frame for a GIF or video.

## Errors and retries

Non-2xx responses throw `SfwApiError` with `status`, `type`, `code`, `message`, `requestId` and `docUrl`. Statuses `429`, `503` and `504` are retried twice honouring `Retry-After` (uploads are not retried; pass `maxRetries: 0` to disable). Failed requests are never charged.

## Links

- TypeScript SDK reference: [sfwapi.dev/docs/sdks/typescript](https://sfwapi.dev/docs/sdks/typescript)
- Content levels: [sfwapi.dev/docs/levels](https://sfwapi.dev/docs/levels)
- Interactive playground: [api.sfwapi.dev/playground](https://api.sfwapi.dev/playground)
- OpenAPI reference: [api.sfwapi.dev/reference](https://api.sfwapi.dev/reference)
- Pricing: [sfwapi.dev/pricing](https://sfwapi.dev/pricing)
- Other clients: Python ([`sfwapi`](https://pypi.org/project/sfwapi/)), .NET ([`SfwApi`](https://www.nuget.org/packages/SfwApi)), MCP server ([`@sfwapi/mcp`](https://www.npmjs.com/package/@sfwapi/mcp))
