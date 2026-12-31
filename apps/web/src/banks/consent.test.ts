import { assert, describe, it } from "@effect/vitest";
import { DateTime, Duration } from "effect";
import { consentLabel, hasUnlinked, isRenewable } from "./consent.ts";
import { connection } from "./testing/fixtures.ts";

const daysBefore = (days: number) =>
  DateTime.toEpochMillis(DateTime.makeUnsafe("2027-01-31T00:00:00Z")) -
  Duration.toMillis(Duration.days(days));

const pending = { ...connection, status: "pending" as const };

const expired = { ...connection, status: "expired" as const };

describe("a consent", () => {
  it("says how many days are left, counting a started day whole", () => {
    assert.include(consentLabel(connection, daysBefore(20)), "(20 days)");
    assert.include(consentLabel(connection, daysBefore(19.5)), "(20 days)");
    assert.strictEqual(
      consentLabel({ ...connection, validUntil: null }, daysBefore(1)),
      "Consent active",
    );
    assert.strictEqual(consentLabel(pending, daysBefore(1)), "Waiting for your approval");
    assert.strictEqual(consentLabel(expired, daysBefore(1)), "Consent ended");
  });

  it("can be renewed in its last two weeks and after it ended, not while it waits", () => {
    assert.isFalse(isRenewable(connection, daysBefore(15)));
    assert.isTrue(isRenewable(connection, daysBefore(13)));
    assert.isTrue(isRenewable(expired, daysBefore(100)));
    assert.isFalse(isRenewable(pending, daysBefore(1)));
  });

  it("offers linking while an account it covers feeds nothing", () => {
    assert.isTrue(hasUnlinked(connection, 1));
    assert.isFalse(hasUnlinked(connection, 2));
    assert.isFalse(hasUnlinked(expired, 0));
  });
});
