import assert from "node:assert/strict";
import {
  correctedCredit,
  appendCreditTopup,
  availableFromRegisteredCredit,
  creditTopupLedger,
  encodePrepaidSyncStatus,
  hasRegisteredCreditTopup,
  insightSpendToCents,
  mergeOrgLowBalanceFlag,
  metaCreditAlertState,
  readCreditTopup,
  readPrepaidSyncStatus,
  resolveCreditTopup,
  todayDate,
  topupSinceDate,
} from "./meta-credit-topup";

assert.equal(availableFromRegisteredCredit(10000, 1000), 9000);
assert.equal(availableFromRegisteredCredit(10000, 15000), 0);
assert.equal(availableFromRegisteredCredit(0, 1000), 0);
assert.equal(availableFromRegisteredCredit(10000, 0), 10000);

const ledger = creditTopupLedger(20000, "2026-10-07T15:00:00.000Z");
assert.equal(ledger.creditedCents, 20000);
assert.equal(ledger.manualCredit, true);
assert.deepEqual(readCreditTopup(ledger), { cents: 20000, at: "2026-10-07T15:00:00.000Z" });
assert.equal(hasRegisteredCreditTopup(ledger), true);
assert.deepEqual(appendCreditTopup(null, 10000, "2026-11-09T12:00:00.000Z"), {
  cents: 10000,
  at: "2026-11-09T12:00:00.000Z",
});
assert.deepEqual(
  appendCreditTopup({ cents: 20000, at: "2026-10-07T15:00:00.000Z" }, 10000, "2026-11-09T12:00:00.000Z"),
  { cents: 30000, at: "2026-10-07T15:00:00.000Z" },
);
assert.equal(availableFromRegisteredCredit(30000, 15757), 14243);
assert.equal(hasRegisteredCreditTopup({ manualCredit: true, entries: [] }), false);
assert.equal(readCreditTopup(null), null);

assert.equal(insightSpendToCents("10.50"), 1050);
assert.equal(insightSpendToCents("10,50"), 1050);
assert.equal(insightSpendToCents(10.5), 1050);
assert.equal(insightSpendToCents("10"), 1000);
assert.equal(insightSpendToCents(""), 0);

assert.equal(topupSinceDate("2026-10-07T15:00:00.000Z", "UTC"), "2026-10-07");
assert.equal(todayDate("UTC", Date.parse("2026-10-29T12:00:00.000Z")), "2026-10-29");

assert.deepEqual(
  metaCreditAlertState({ topup: null, availableCents: null, paymentError: false }),
  { missingTopup: true, balanceLow: false, paymentError: false, low: true },
);
assert.deepEqual(
  metaCreditAlertState({
    topup: { cents: 20000, at: "2026-10-07T15:00:00.000Z" },
    availableCents: 8551,
    paymentError: false,
  }),
  { missingTopup: false, balanceLow: false, paymentError: false, low: false },
);
assert.deepEqual(
  metaCreditAlertState({
    topup: { cents: 20000, at: "2026-10-07T15:00:00.000Z" },
    availableCents: 4000,
    paymentError: false,
  }),
  { missingTopup: false, balanceLow: true, paymentError: false, low: true },
);
assert.deepEqual(
  metaCreditAlertState({
    topup: { cents: 20000, at: "2026-10-07T15:00:00.000Z" },
    availableCents: 20000,
    paymentError: true,
  }),
  { missingTopup: false, balanceLow: false, paymentError: true, low: true },
);

assert.equal(encodePrepaidSyncStatus(15000, "2026-10-30T12:00:00.000Z"), "prepaid:15000:2026-10-30T12:00:00.000Z");
assert.deepEqual(readPrepaidSyncStatus("prepaid:15000:2026-10-30T12:00:00.000Z"), {
  cents: 15000,
  at: "2026-10-30T12:00:00.000Z",
});
assert.equal(readPrepaidSyncStatus("synced"), null);
assert.deepEqual(
  resolveCreditTopup(null, "prepaid:15000:2026-10-30T12:00:00.000Z"),
  { cents: 15000, at: "2026-10-30T12:00:00.000Z" },
);

assert.deepEqual(mergeOrgLowBalanceFlag(undefined, false), { checked: true, low: false });
assert.deepEqual(mergeOrgLowBalanceFlag(undefined, true), { checked: true, low: true });
assert.deepEqual(mergeOrgLowBalanceFlag({ checked: true, low: false }, true), {
  checked: true,
  low: true,
});
assert.deepEqual(mergeOrgLowBalanceFlag({ checked: true, low: true }, false), {
  checked: true,
  low: true,
});

console.log("meta-credit-topup tests ok");

const at = "2026-10-07T15:00:00.000Z";
const adjusted = correctedCredit(1234, 900, at);
assert.equal(availableFromRegisteredCredit(adjusted.cents, 900), 1234);
assert.equal(availableFromRegisteredCredit(adjusted.cents, 1000), 1134);
assert.equal(availableFromRegisteredCredit(appendCreditTopup(adjusted, 500).cents, 1000), 1634);
assert.deepEqual(readCreditTopup(creditTopupLedger(0, at)), { cents: 0, at });
assert.deepEqual(readPrepaidSyncStatus(encodePrepaidSyncStatus(0, at)), { cents: 0, at });
assert.throws(() => correctedCredit(-1, 0, at));
assert.throws(() => correctedCredit(1.5, 0, at));
assert.throws(() => appendCreditTopup(adjusted, 0));
