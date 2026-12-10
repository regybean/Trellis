import { describe, expect, it } from 'vitest';

import { unlimitedEntitlements } from '../../../unlimited';

describe('unlimitedEntitlements.refund', () => {
  it('resolves to void without throwing', async () => {
    await expect(
      unlimitedEntitlements.refund('user-1', 'Pro', 5),
    ).resolves.toBeUndefined();
  });

  it('is a no-op: the resolved balance is unchanged after a refund', async () => {
    const before = await unlimitedEntitlements.resolve('user-1');
    await unlimitedEntitlements.refund('user-1', 'Pro', 42);
    const after = await unlimitedEntitlements.resolve('user-1');

    expect(after.credits).toEqual(before.credits);
  });
});
