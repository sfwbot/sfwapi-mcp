import { describe, expectTypeOf, it } from 'vitest';
import type * as contracts from '@sfwapi/contracts';
import type { FrameScores as ContractFrameScores } from '@sfwapi/contracts/policy';
import type * as sdk from '../src/index.js';

/** The SDK ships its own plain types; each must stay identical to what the API contract infers. */
describe('public types match the API contract', () => {
  it('analyze', () => {
    expectTypeOf<sdk.AnalyzeResponse>().toEqualTypeOf<contracts.AnalyzeResponse>();
    expectTypeOf<sdk.Frame>().toEqualTypeOf<contracts.Frame>();
    expectTypeOf<sdk.Level>().toEqualTypeOf<contracts.Level>();
    expectTypeOf<sdk.Policy>().toEqualTypeOf<contracts.Policy>();
    expectTypeOf<sdk.ArtPolicy>().toEqualTypeOf<contracts.ArtPolicy>();
    expectTypeOf<sdk.PolicyResult>().toEqualTypeOf<contracts.PolicyResult>();
    expectTypeOf<sdk.FrameScores>().toEqualTypeOf<ContractFrameScores>();
  });

  it('account', () => {
    expectTypeOf<sdk.MeResponse>().toEqualTypeOf<contracts.MeResponse>();
    expectTypeOf<sdk.UsageResponse>().toEqualTypeOf<contracts.UsageResponse>();
  });
});
