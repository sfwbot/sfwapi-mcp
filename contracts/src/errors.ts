import { z } from '@hono/zod-openapi';

export const ERROR_TYPES = [
  'invalid_request_error',
  'authentication_error',
  'permission_error',
  'billing_error',
  'rate_limit_error',
  'media_error',
  'upstream_error',
  'api_error',
] as const;

/** code → [HTTP status, type]. Failed requests are never charged. */
export const ERROR_CODES = {
  invalid_request: [400, 'invalid_request_error'],
  url_not_allowed: [400, 'invalid_request_error'],
  invalid_api_key: [401, 'authentication_error'],
  insufficient_credits: [402, 'billing_error'],
  key_revoked: [403, 'permission_error'],
  account_suspended: [403, 'permission_error'],
  email_not_verified: [403, 'permission_error'],
  session_required: [401, 'authentication_error'],
  csrf_rejected: [403, 'permission_error'],
  turnstile_failed: [403, 'permission_error'],
  quota_exceeded: [429, 'rate_limit_error'],
  not_implemented: [501, 'api_error'],
  not_found: [404, 'invalid_request_error'],
  media_too_large: [413, 'media_error'],
  unsupported_media: [415, 'media_error'],
  download_failed: [422, 'media_error'],
  decode_failed: [422, 'media_error'],
  rate_limited: [429, 'rate_limit_error'],
  concurrency_exceeded: [429, 'rate_limit_error'],
  internal_error: [500, 'api_error'],
  upstream_internal: [502, 'upstream_error'],
  unavailable: [503, 'upstream_error'],
  overloaded: [503, 'upstream_error'],
  bandwidth_limited: [503, 'upstream_error'],
  timeout: [504, 'upstream_error'],
} as const satisfies Record<string, readonly [number, (typeof ERROR_TYPES)[number]]>;

export type ErrorCode = keyof typeof ERROR_CODES;
export type ErrorType = (typeof ERROR_TYPES)[number];

export const ErrorResponseSchema = z
  .object({
    error: z.object({
      type: z.enum(ERROR_TYPES),
      code: z.enum(Object.keys(ERROR_CODES) as [ErrorCode, ...ErrorCode[]]),
      message: z.string(),
      doc_url: z.string().url(),
      request_id: z.string(),
      details: z.record(z.string(), z.unknown()).optional(),
    }),
  })
  .openapi('ErrorResponse', {
    example: {
      error: {
        type: 'billing_error',
        code: 'insufficient_credits',
        message: 'Your balance is 0 credits. Buy a pack or wait for the monthly free reset.',
        doc_url: 'https://sfwapi.dev/docs/errors#insufficient_credits',
        request_id: '01JD4Q0K7X3Y9Z8W2V1U0T9S8R',
      },
    },
  });

export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
