import { CUTOFF as contractCutoff, LEVELS as contractLevels } from '@sfwapi/contracts/levels';
import { detect as contractDetect, evaluatePolicy as contractEvaluatePolicy } from '@sfwapi/contracts/policy';

/** 0 Everyday, 1 Revealing, 2 Implied nudity, 3 Explicit. */
export type Level = 0 | 1 | 2 | 3;

export interface LevelInfo {
  level: Level;
  name: string;
  description: string;
}

/** How drawn, anime and other stylised content is treated by a policy. */
export type ArtPolicy = 'same_as_photos' | 'allow' | 'block_from_1' | 'block_from_2' | 'block_from_3';

export interface Policy {
  /** Block media at this level or above. */
  block_level: 1 | 2 | 3;
  /** Also block adult toys and objects. */
  block_sex_objects: boolean;
  art: ArtPolicy;
}

export interface PolicyResult {
  blocked: boolean;
  /** Why it was blocked: a level at or above block_level, an adult object, or a level under the art policy. */
  reason: 'level' | 'sex_object' | 'art_level' | null;
  /** Highest blocked level seen in any frame. */
  matched_level: Level | null;
}

/** Scores are 0-100 and calibrated so 50 is the decision threshold. */
export interface LevelScores {
  revealing: number;
  implied_nudity: number;
  explicit: number;
}

export interface Flag {
  score: number;
  detected: boolean;
}

export interface Flags {
  /** Drawing, anime, painting, statue, stylised 3D. */
  art: Flag;
  /** Adult toy or object. */
  sex_object: Flag;
}

export interface Frame {
  index: number;
  timestamp_ms: number | null;
  level: Level;
  scores: LevelScores;
  flags: Flags;
}

export interface AnalyzeResponse {
  id: string;
  media: {
    kind: 'image' | 'gif' | 'video';
    width: number | null;
    height: number | null;
    frames_analyzed: number;
    duration_ms: number | null;
  };
  nudity: {
    level: Level;
    scores: LevelScores;
  };
  flags: Flags;
  /** Present when the request carried a policy. */
  policy?: PolicyResult | undefined;
  /** Present when per-frame scores were requested. */
  frames?: Frame[] | undefined;
  usage: {
    /** Credits charged for this request. */
    credits: number;
    /** Credits remaining after this request. */
    balance: number;
  };
  timing_ms: { upstream: number; total: number };
}

export interface Limits {
  requests_per_second: number;
  burst: number;
  max_inflight: number;
  max_media_bytes: number;
  video_allowed: boolean;
  bytes_per_day: number;
}

export interface Balance {
  free: number;
  paid: number;
  total: number;
  free_resets_at: string;
}

export interface MeResponse {
  account_id: string;
  /** The first characters of the key in use; enough to recognise it, not to use it. */
  key_prefix: string;
  tier: 'free' | 'paid' | 'pro' | 'enterprise';
  limits: Limits;
  balance: Balance;
}

export interface UsageResponse {
  month: {
    from: string;
    requests: number;
    credits: number;
    bytes_in: number;
  };
  balance: Balance;
}

/** The scores of one frame, as the policy functions take them. */
export interface FrameScores {
  revealing: number;
  implied_nudity: number;
  explicit: number;
  sex_object: number;
  art: number;
}

interface ErrorBody {
  error: {
    type: string;
    code: string;
    message: string;
    doc_url: string;
    request_id: string;
    details?: Record<string, unknown> | undefined;
  };
}

/** The four content levels with their names and descriptions, indexed by level. */
export const LEVELS: readonly [LevelInfo, LevelInfo, LevelInfo, LevelInfo] = contractLevels;

/** A score counts when it is above this value. */
export const CUTOFF: number = contractCutoff;

/** The decision the API makes for a policy, computed locally from frame scores. */
export function evaluatePolicy(frames: FrameScores[], policy: Policy): PolicyResult & { score: number } {
  return contractEvaluatePolicy(frames, policy);
}

/** Highest level over all frames, plus the flags when any frame shows them. */
export function detect(frames: FrameScores[]): { level: Level; sexObject: boolean; art: boolean } {
  return contractDetect(frames);
}

export interface AnalyzeOptions {
  /** Frames sampled from a GIF or video (1–32). One credit per analysed frame. */
  maxFrames?: number;
  /** Return per-frame scores for GIF/video. */
  includeFrames?: boolean;
  /** Evaluate a blocking policy server-side; the response then carries `policy.blocked`. */
  policy?: Policy;
  signal?: AbortSignal;
}

export interface SfwApiOptions {
  apiKey: string;
  /** Default https://api.sfwapi.dev */
  baseUrl?: string;
  /** Retries on 429/503/504 honouring Retry-After (default 2, max wait 10 s). 0 disables. */
  maxRetries?: number;
  fetch?: typeof fetch;
}

export class SfwApiError extends Error {
  constructor(
    readonly status: number,
    readonly type: string,
    readonly code: string,
    message: string,
    readonly requestId: string,
    readonly docUrl: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'SfwApiError';
  }
}

export class SfwApi {
  private readonly baseUrl: string;
  private readonly maxRetries: number;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly opts: SfwApiOptions) {
    if (!opts.apiKey) throw new Error('apiKey is required');
    this.baseUrl = (opts.baseUrl ?? 'https://api.sfwapi.dev').replace(/\/+$/, '');
    this.maxRetries = opts.maxRetries ?? 2;
    this.fetchImpl = opts.fetch ?? globalThis.fetch;
  }

  /** Analyse media at a public URL. Our servers download it; nothing is stored. */
  analyzeUrl(url: string, options: AnalyzeOptions = {}): Promise<AnalyzeResponse> {
    return this.request<AnalyzeResponse>('/v1/analyze', { method: 'POST', json: { url, ...this.body(options) } }, options.signal);
  }

  /** Analyse raw bytes (Blob, File, Uint8Array or ArrayBuffer) as a multipart upload. */
  analyzeFile(data: Blob | Uint8Array | ArrayBuffer, options: AnalyzeOptions = {}): Promise<AnalyzeResponse> {
    const blob = data instanceof Blob ? data : new Blob([data instanceof Uint8Array ? new Uint8Array(data) : new Uint8Array(data)]);
    const form = new FormData();
    form.append('file', blob, 'upload');
    const b = this.body(options);
    if (b.max_frames !== undefined) form.append('max_frames', String(b.max_frames));
    if (b.include_frames) form.append('include_frames', 'true');
    if (b.policy) form.append('policy', JSON.stringify(b.policy));
    return this.request<AnalyzeResponse>('/v1/analyze', { method: 'POST', form }, options.signal);
  }

  /** Analyse base64-encoded bytes (costs about a third more bandwidth than analyzeFile). */
  analyzeBase64(base64: string, options: AnalyzeOptions = {}): Promise<AnalyzeResponse> {
    return this.request<AnalyzeResponse>('/v1/analyze', { method: 'POST', json: { base64, ...this.body(options) } }, options.signal);
  }

  me(signal?: AbortSignal): Promise<MeResponse> {
    return this.request<MeResponse>('/v1/me', { method: 'GET' }, signal);
  }

  usage(signal?: AbortSignal): Promise<UsageResponse> {
    return this.request<UsageResponse>('/v1/usage', { method: 'GET' }, signal);
  }

  private body(o: AnalyzeOptions): { max_frames?: number; include_frames?: boolean; policy?: Policy } {
    const b: { max_frames?: number; include_frames?: boolean; policy?: Policy } = {};
    if (o.maxFrames !== undefined) b.max_frames = o.maxFrames;
    if (o.includeFrames) b.include_frames = true;
    if (o.policy) b.policy = o.policy;
    return b;
  }

  private async request<T>(path: string, init: { method: string; json?: unknown; form?: FormData }, signal?: AbortSignal): Promise<T> {
    const headers: Record<string, string> = { authorization: `Bearer ${this.opts.apiKey}`, accept: 'application/json', 'user-agent': 'sfwapi-sdk-ts/0.1.2' };
    let body: BodyInit | undefined;
    if (init.json !== undefined) {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(init.json);
    } else if (init.form) body = init.form;

    for (let attempt = 0; ; attempt++) {
      const res = await this.fetchImpl(`${this.baseUrl}${path}`, { method: init.method, headers, ...(body !== undefined ? { body } : {}), ...(signal ? { signal } : {}) });
      if (res.ok) return (await res.json()) as T;
      const retryable = (res.status === 429 || res.status === 503 || res.status === 504) && attempt < this.maxRetries && !init.form;
      const errBody = (await res.json().catch(() => null)) as ErrorBody | null;
      if (retryable) {
        const after = Math.min(10, Number(res.headers.get('retry-after') ?? 1) || 1);
        await new Promise((r) => setTimeout(r, after * 1000));
        continue;
      }
      const e = errBody?.error;
      throw new SfwApiError(res.status, e?.type ?? 'api_error', e?.code ?? 'internal_error', e?.message ?? `HTTP ${res.status}`, e?.request_id ?? res.headers.get('x-request-id') ?? '', e?.doc_url ?? '', e?.details);
    }
  }
}

export default SfwApi;
