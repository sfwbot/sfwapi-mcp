import { z } from '@hono/zod-openapi';

export const LevelSchema = z
  .union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)])
  .openapi('Level', {
    description: '0 Everyday · 1 Revealing · 2 Implied nudity · 3 Explicit',
    example: 2,
  });

export const BlockLevelSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]).openapi({
  description: 'Block media at this level or above (1 Revealing, 2 Implied nudity, 3 Explicit)',
  example: 2,
});

export const ArtPolicySchema = z
  .enum(['same_as_photos', 'allow', 'block_from_1', 'block_from_2', 'block_from_3'])
  .openapi('ArtPolicy', {
    description:
      'How drawn/anime/stylised content is treated: like photos, never blocked, or blocked from a different level',
  });

export const PolicySchema = z
  .object({
    block_level: BlockLevelSchema,
    block_sex_objects: z.boolean().default(false).openapi({ description: 'Also block adult toys and objects' }),
    art: ArtPolicySchema.default('same_as_photos'),
  })
  .strict()
  .openapi('Policy', {
    description: 'The same policy engine the SfwBot Discord bot applies per server. Optional.',
    example: { block_level: 2, block_sex_objects: true, art: 'block_from_3' },
  });

export const MaxFramesSchema = z.number().int().min(1).max(32).openapi({
  description: 'Frames sampled evenly over a GIF or video (first and last always included). Default 5 for GIF, 10 for video. One credit per analysed frame.',
  example: 10,
});

const optionsShape = {
  max_frames: MaxFramesSchema.optional(),
  include_frames: z.boolean().default(false).openapi({ description: 'Return per-frame scores for GIF/video' }),
  policy: PolicySchema.optional(),
};

export const AnalyzeJsonRequestSchema = z
  .object({
    url: z
      .string()
      .max(2048)
      .url()
      .optional()
      .openapi({ description: 'Public http(s) URL of an image, GIF or video. Fetched by our servers; never stored.', example: 'https://example.com/photo.jpg' }),
    base64: z.string().min(1).optional().openapi({ description: 'Raw media bytes, base64 encoded (prefer multipart upload: base64 costs 33% more bandwidth)' }),
    ...optionsShape,
  })
  .strict()
  .refine((v) => (v.url ? 1 : 0) + (v.base64 ? 1 : 0) === 1, { message: 'Provide exactly one of "url" or "base64"' })
  .openapi('AnalyzeJsonRequest');

/** Multipart fields arrive as strings; coerce them. The file itself is handled by the gateway. */
export const AnalyzeFormFieldsSchema = z
  .object({
    max_frames: z.coerce.number().int().min(1).max(32).optional(),
    include_frames: z
      .enum(['true', 'false', '1', '0'])
      .transform((v) => v === 'true' || v === '1')
      .optional(),
    policy: z
      .string()
      .transform((s, ctx) => {
        try {
          return JSON.parse(s) as unknown;
        } catch {
          ctx.addIssue({ code: 'custom', message: 'policy must be a JSON object' });
          return z.NEVER;
        }
      })
      .pipe(PolicySchema)
      .optional(),
  })
  .strict();

export const AnalyzeMultipartRequestSchema = z
  .object({
    file: z.string().openapi({ type: 'string', format: 'binary', description: 'The image, GIF or video' }),
    max_frames: z.string().optional().openapi({ description: 'See max_frames', example: '10' }),
    include_frames: z.string().optional().openapi({ example: 'false' }),
    policy: z.string().optional().openapi({ description: 'JSON-encoded Policy object' }),
  })
  .openapi('AnalyzeMultipartRequest');

export type AnalyzeOptions = {
  max_frames?: number;
  include_frames: boolean;
  policy?: z.infer<typeof PolicySchema>;
};

export const ScoreSchema = z.number().min(0).max(100).openapi({ description: '0-100, calibrated so 50 is the decision threshold' });

export const LevelScoresSchema = z
  .object({
    revealing: ScoreSchema.openapi({ description: 'Level 1 or higher', example: 96.2 }),
    implied_nudity: ScoreSchema.openapi({ description: 'Level 2 or higher', example: 71.5 }),
    explicit: ScoreSchema.openapi({ description: 'Level 3', example: 8.1 }),
  })
  .openapi('LevelScores');

export const FlagSchema = z
  .object({ score: ScoreSchema, detected: z.boolean() })
  .openapi('Flag', { example: { score: 3.4, detected: false } });

export const FlagsSchema = z
  .object({
    art: FlagSchema.openapi({ description: 'Drawing, anime, painting, statue, stylised 3D' }),
    sex_object: FlagSchema.openapi({ description: 'Adult toy or object' }),
  })
  .openapi('Flags');

export const MediaKindSchema = z.enum(['image', 'gif', 'video']).openapi('MediaKind');

export const FrameSchema = z
  .object({
    index: z.number().int(),
    timestamp_ms: z.number().int().nullable(),
    level: LevelSchema,
    scores: LevelScoresSchema,
    flags: FlagsSchema,
  })
  .openapi('Frame');

export const PolicyResultSchema = z
  .object({
    blocked: z.boolean(),
    reason: z.enum(['level', 'sex_object', 'art_level']).nullable().openapi({
      description: 'Why it was blocked: a level at or above block_level, an adult object, or a level under the art policy',
    }),
    matched_level: LevelSchema.nullable().openapi({ description: 'Highest blocked level seen in any frame' }),
  })
  .openapi('PolicyResult');

export const AnalyzeResponseSchema = z
  .object({
    id: z.string().openapi({ example: 'an_01JD4Q0K7X3Y9Z8W2V1U0T9S8R' }),
    media: z.object({
      kind: MediaKindSchema,
      width: z.number().int().nullable(),
      height: z.number().int().nullable(),
      frames_analyzed: z.number().int(),
      duration_ms: z.number().int().nullable(),
    }),
    nudity: z.object({
      level: LevelSchema,
      scores: LevelScoresSchema,
    }),
    flags: FlagsSchema,
    policy: PolicyResultSchema.optional(),
    frames: z.array(FrameSchema).optional(),
    usage: z.object({
      credits: z.number().int().openapi({ description: 'Credits charged for this request' }),
      balance: z.number().int().openapi({ description: 'Credits remaining after this request' }),
    }),
    timing_ms: z.object({ upstream: z.number().int(), total: z.number().int() }),
  })
  .openapi('AnalyzeResponse');

export type AnalyzeJsonRequest = z.infer<typeof AnalyzeJsonRequestSchema>;
export type Policy = z.infer<typeof PolicySchema>;
export type ArtPolicy = z.infer<typeof ArtPolicySchema>;
export type AnalyzeResponse = z.infer<typeof AnalyzeResponseSchema>;
export type Frame = z.infer<typeof FrameSchema>;
export type PolicyResult = z.infer<typeof PolicyResultSchema>;
export type MediaKind = z.infer<typeof MediaKindSchema>;
