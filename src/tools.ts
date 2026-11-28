import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import {
  AnalyzeResponseSchema,
  ArtPolicySchema,
  BalanceSchema,
  LEVELS,
  LimitsSchema,
  TierSchema,
  type AnalyzeResponse,
  type MeResponse,
  type Policy,
  type UsageResponse,
} from '@sfwapi/contracts';

export const SERVER_NAME = 'sfwapi';
export const SERVER_VERSION = '0.1.2';
export const DOCS_URL = 'https://sfwapi.dev/docs/mcp';

export interface AnalyzeToolOptions {
  maxFrames?: number;
  includeFrames?: boolean;
  policy?: Policy;
}

/** What the tools need from the API. The hosted endpoint and the local server each bring their own. */
export interface Backend {
  analyzeUrl(url: string, options: AnalyzeToolOptions): Promise<AnalyzeResponse>;
  /** Only where the server can read the caller's disk (the local stdio server). */
  analyzeFile?(path: string, options: AnalyzeToolOptions): Promise<AnalyzeResponse>;
  me(): Promise<MeResponse>;
  usage(): Promise<UsageResponse>;
}

/** An API error in the shape of the public envelope; backends throw it (the SDK's SfwApiError already matches). */
export class ToolError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly docUrl = '',
    readonly requestId = '',
  ) {
    super(message);
    this.name = 'ToolError';
  }
}

const LEVEL_LIST = LEVELS.map((l) => `${l.level} ${l.name}`).join(', ');
const COST = 'Costs 1 credit per image, or 1 per analysed frame for a GIF or video; failed calls are free.';
const PRIVACY = 'The media is processed in memory and never stored.';

const optionsShape = {
  block_level: z
    .union([z.literal(1), z.literal(2), z.literal(3)])
    .optional()
    .describe('Apply a policy: block at this level or above (1 Revealing, 2 Implied nudity, 3 Explicit). The result then carries policy.blocked.'),
  block_sex_objects: z.boolean().optional().describe('With block_level: also block adult toys and objects.'),
  art: ArtPolicySchema.optional().describe('With block_level: how drawings, anime and other stylised content are treated. Default same_as_photos.'),
  max_frames: z.number().int().min(1).max(32).optional().describe('Frames sampled from a GIF or video (default 5 for GIF, 10 for video). One credit per frame.'),
  include_frames: z.boolean().optional().describe('Return per-frame scores for a GIF or video.'),
};

type OptionArgs = {
  block_level?: 1 | 2 | 3 | undefined;
  block_sex_objects?: boolean | undefined;
  art?: Policy['art'] | undefined;
  max_frames?: number | undefined;
  include_frames?: boolean | undefined;
};

function toOptions(a: OptionArgs): AnalyzeToolOptions {
  const o: AnalyzeToolOptions = {};
  if (a.max_frames !== undefined) o.maxFrames = a.max_frames;
  if (a.include_frames) o.includeFrames = true;
  if (a.block_level !== undefined) {
    o.policy = { block_level: a.block_level, block_sex_objects: a.block_sex_objects ?? false, art: a.art ?? 'same_as_photos' };
  }
  return o;
}

const AccountSchema = z.object({
  tier: TierSchema,
  limits: LimitsSchema,
  balance: BalanceSchema,
  month: z.object({ from: z.string(), requests: z.number().int(), credits: z.number().int(), bytes_in: z.number().int() }),
});

const count = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** One line a person can read; the full result is in structuredContent. */
export function summarize(r: AnalyzeResponse): string {
  const name = LEVELS[r.nudity.level].name;
  const s = r.nudity.scores;
  const parts = [
    `Level ${r.nudity.level} (${name}).`,
    `Scores 0-100: revealing ${s.revealing}, implied nudity ${s.implied_nudity}, explicit ${s.explicit}.`,
  ];
  if (r.flags.art.detected) parts.push('Drawn or stylised content.');
  if (r.flags.sex_object.detected) parts.push('Adult toy or object detected.');
  if (r.policy) parts.push(r.policy.blocked ? `Blocked by the policy (${r.policy.reason ?? 'level'}).` : 'Allowed by the policy.');
  if (r.media.kind !== 'image') parts.push(`${r.media.kind === 'gif' ? 'GIF' : 'Video'}, ${count(r.media.frames_analyzed, 'frame')} analysed.`);
  parts.push(`${count(r.usage.credits, 'credit')} used, ${r.usage.balance} left.`);
  return parts.join(' ');
}

type ToolResult = { content: { type: 'text'; text: string }[]; structuredContent?: Record<string, unknown>; isError?: boolean };

function failure(err: unknown): ToolResult {
  const e = err as { code?: unknown; message?: unknown; docUrl?: unknown; requestId?: unknown } | null;
  const code = typeof e?.code === 'string' ? e.code : 'internal_error';
  const message = typeof e?.message === 'string' && typeof e?.code === 'string' ? e.message : 'The request failed; try again shortly.';
  const lines = [`${code}: ${message}`];
  if (typeof e?.docUrl === 'string' && e.docUrl) lines.push(`Docs: ${e.docUrl}`);
  if (typeof e?.requestId === 'string' && e.requestId) lines.push(`Request id: ${e.requestId}`);
  return { content: [{ type: 'text', text: lines.join('\n') }], isError: true };
}

async function analysis(run: () => Promise<AnalyzeResponse>): Promise<ToolResult> {
  try {
    const r = await run();
    return { content: [{ type: 'text', text: summarize(r) }], structuredContent: r };
  } catch (err) {
    return failure(err);
  }
}

export function buildServer(backend: Backend): McpServer {
  const server = new McpServer(
    { name: SERVER_NAME, title: 'SFW API', version: SERVER_VERSION, websiteUrl: 'https://sfwapi.dev/mcp' },
    {
      instructions: `NSFW and nudity detection for images, GIFs and videos. Levels: ${LEVEL_LIST}. Scores are 0-100 and count above 50. Pass block_level to get a blocked/allowed decision instead of comparing scores yourself. Reference: ${DOCS_URL}`,
    },
  );
  const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

  server.registerTool(
    'analyze_url',
    {
      title: 'Analyze media at a URL',
      description: `Detect nudity in an image, GIF or video at a public http(s) URL. Returns the content level (${LEVEL_LIST}), a score per level, and flags for drawn content and adult objects. ${COST} ${PRIVACY}`,
      inputSchema: z.object({ url: z.string().url().max(2048).describe('Public http(s) URL of the image, GIF or video.'), ...optionsShape }),
      outputSchema: AnalyzeResponseSchema,
      annotations,
    },
    ({ url, ...rest }) => analysis(() => backend.analyzeUrl(url, toOptions(rest))),
  );

  const analyzeFile = backend.analyzeFile?.bind(backend);
  if (analyzeFile) {
    server.registerTool(
      'analyze_file',
      {
        title: 'Analyze a local file',
        description: `Detect nudity in a local image, GIF or video file. The file is uploaded to the SFW API and analysed; the result has the same shape as analyze_url. ${COST} ${PRIVACY}`,
        inputSchema: z.object({ path: z.string().min(1).describe('Path of the file on this machine, absolute or relative to the working directory.'), ...optionsShape }),
        outputSchema: AnalyzeResponseSchema,
        annotations,
      },
      ({ path, ...rest }) => analysis(() => analyzeFile(path, toOptions(rest))),
    );
  }

  server.registerTool(
    'get_account',
    {
      title: 'Credits and limits',
      description: 'Show the credit balance, the plan and its limits, and this month\'s usage for the API key in use. Free; does not use credits.',
      outputSchema: AccountSchema,
      annotations: { ...annotations, openWorldHint: false },
    },
    async (): Promise<ToolResult> => {
      try {
        const [me, usage] = await Promise.all([backend.me(), backend.usage()]);
        const out = { tier: me.tier, limits: me.limits, balance: me.balance, month: usage.month };
        const text = `${count(me.balance.total, 'credit')} left (${me.balance.free} free, ${me.balance.paid} paid). Plan: ${me.tier}. This month: ${count(usage.month.requests, 'request')}, ${count(usage.month.credits, 'credit')}. Free credits reset on ${me.balance.free_resets_at.slice(0, 10)}.`;
        return { content: [{ type: 'text', text }], structuredContent: out };
      } catch (err) {
        return failure(err);
      }
    },
  );

  return server;
}
