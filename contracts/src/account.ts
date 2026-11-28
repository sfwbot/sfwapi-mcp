import { z } from '@hono/zod-openapi';

export const TierSchema = z.enum(['free', 'paid', 'pro', 'enterprise']).openapi('Tier');

export const LimitsSchema = z
  .object({
    requests_per_second: z.number(),
    burst: z.number().int(),
    max_inflight: z.number().int(),
    max_media_bytes: z.number().int().openapi({ description: 'Largest accepted upload / base64 / URL image' }),
    video_allowed: z.boolean(),
    bytes_per_day: z.number().int(),
  })
  .openapi('Limits');

export const BalanceSchema = z
  .object({
    free: z.number().int(),
    paid: z.number().int(),
    total: z.number().int(),
    free_resets_at: z.string().datetime(),
  })
  .openapi('Balance');

export const MeResponseSchema = z
  .object({
    account_id: z.string(),
    key_prefix: z.string().openapi({ example: 'sk_live_a1B2c3D4' }),
    tier: TierSchema,
    limits: LimitsSchema,
    balance: BalanceSchema,
  })
  .openapi('MeResponse');

export const UsageResponseSchema = z
  .object({
    month: z.object({
      from: z.string().datetime(),
      requests: z.number().int(),
      credits: z.number().int(),
      bytes_in: z.number().int(),
    }),
    balance: BalanceSchema,
  })
  .openapi('UsageResponse');

export const StatusResponseSchema = z
  .object({
    status: z.enum(['ok', 'degraded', 'down']),
    replicas_ready: z.number().int(),
    replicas_total: z.number().int(),
  })
  .openapi('StatusResponse');

export type MeResponse = z.infer<typeof MeResponseSchema>;
export type UsageResponse = z.infer<typeof UsageResponseSchema>;
