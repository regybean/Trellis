import { describe, expect, it } from 'vitest';

import { retrievalContextSchema } from '../../../data-source';

const OWNER_ID = 'user_retrieval_context';

function context(filter: unknown, topK: unknown = 10) {
  return { filter, topK };
}

describe('retrievalContextSchema', () => {
  it('accepts an empty $in — "retrieve nothing" is a valid scope, not an error', () => {
    const parsed = retrievalContextSchema.safeParse(
      context({ owner_id: OWNER_ID, data_source_id: { $in: [] } }),
    );

    expect(parsed.success).toBe(true);
  });

  it('accepts a populated $in', () => {
    const parsed = retrievalContextSchema.safeParse(
      context({
        owner_id: OWNER_ID,
        data_source_id: { $in: [crypto.randomUUID(), crypto.randomUUID()] },
      }),
    );

    expect(parsed.success).toBe(true);
  });

  it('rejects a context with no topK', () => {
    const parsed = retrievalContextSchema.safeParse({
      filter: { owner_id: OWNER_ID, data_source_id: { $in: [] } },
    });

    expect(parsed.success).toBe(false);
  });

  it("rejects a context with no filter — this is what turns Mastra's worst fail-open hole into a crash", () => {
    expect(retrievalContextSchema.safeParse({}).success).toBe(false);
    expect(retrievalContextSchema.safeParse({ topK: 10 }).success).toBe(false);
  });

  it('rejects an empty owner_id — the privacy boundary cannot be a blank string', () => {
    const parsed = retrievalContextSchema.safeParse(
      context({ owner_id: '', data_source_id: { $in: [] } }),
    );

    expect(parsed.success).toBe(false);
  });

  it('rejects a non-uuid Source id', () => {
    const parsed = retrievalContextSchema.safeParse(
      context({ owner_id: OWNER_ID, data_source_id: { $in: ['not-a-uuid'] } }),
    );

    expect(parsed.success).toBe(false);
  });

  it('rejects a topK that is not a positive integer', () => {
    const filter = { owner_id: OWNER_ID, data_source_id: { $in: [] } };

    expect(retrievalContextSchema.safeParse(context(filter, 0)).success).toBe(
      false,
    );
    expect(retrievalContextSchema.safeParse(context(filter, 2.5)).success).toBe(
      false,
    );
  });
});
