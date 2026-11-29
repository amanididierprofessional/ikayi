import { expect, it } from "vitest";
import { canSync, syncPlanForExpiry } from "@/lib/sync-plan";

it("reminds for three days and allows sync for exactly two overdue days", () => {
  const expiry = Date.parse("2027-01-01T00:00:00Z");
  const day = 86_400_000;
  expect(syncPlanForExpiry(expiry, expiry - 3 * day - 1).status).toBe("active");
  expect(syncPlanForExpiry(expiry, expiry - 3 * day).status).toBe("renew-soon");
  expect(syncPlanForExpiry(expiry, expiry).status).toBe("grace");
  expect(canSync(syncPlanForExpiry(expiry, expiry + 2 * day - 1))).toBe(true);
  expect(canSync(syncPlanForExpiry(expiry, expiry + 2 * day))).toBe(false);
});
