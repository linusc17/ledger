import test from "node:test";
import assert from "node:assert/strict";
import {
  monthSummary,
  monthsWithData,
  shiftMonth,
  isLastDayOfMonth,
  type Check,
  type Flow,
  type Account,
} from "../convex/monthMath.ts";

const accounts: Account[] = [{ id: "a1" }, { id: "a2" }, { id: "a3" }];

const check = (date: string, at: number, a1: number, extra: Record<string, number> = {}): Check => {
  const map: Record<string, number> = { a1, a2: 30000, a3: 20000, ...extra };
  const balances = Object.entries(map).map(([accountId, amount]) => ({ accountId, amount }));
  return { date, at, netWorth: balances.reduce((s, b) => s + b.amount, 0), balances };
};

const legacy: Check = { date: "2026-10-31", at: 1, netWorth: 95000 };
const checks: Check[] = [
  legacy,
  check("2026-11-20", 2, 50000),
  check("2026-11-28", 3, 48000),
  check("2026-12-01", 5, 108000),
  check("2026-12-04", 8, 94000),
  check("2026-12-04", 7, 95000),
];
const income: Flow[] = [{ date: "2026-12-01", at: 4, amount: 60000 }];
const bills: Flow[] = [{ date: "2026-12-04", at: 6, amount: 10000 }];

const run = (over: Partial<Parameters<typeof monthSummary>[0]> = {}) =>
  monthSummary({ checks, accounts, income, bills, month: "2026-12", today: "2026-12-08", ...over });

test("per-account month: start before the 1st, later save on the same date wins", () => {
  const s = run();
  assert.equal(s.mode, "accounts");
  assert.equal(s.start, 98000);
  assert.equal(s.now, 144000);
  assert.equal(s.net, 46000);
  assert.equal(s.income, 60000);
  assert.equal(s.bills, 10000);
  assert.equal(s.other, 4000);
  assert.equal(s.hasData, true);
  assert.equal(s.stale, false);
  assert.equal(s.negativeOther, false);
});

test("switch-over month uses totals from the last legacy check", () => {
  const s = run({ month: "2026-11" });
  assert.equal(s.mode, "totals");
  assert.equal(s.start, 95000);
  assert.equal(s.now, 98000);
  assert.equal(s.net, 3000);
});

test("first month with no earlier check starts at its first check", () => {
  const s = run({ month: "2026-11", checks: checks.slice(1) });
  assert.equal(s.start, 100000);
  assert.equal(s.now, 98000);
  assert.equal(s.net, -2000);
});

test("account first seen mid-month does not move the net", () => {
  const s = run({
    accounts: [...accounts, { id: "a4" }],
    checks: [...checks, check("2026-12-06", 9, 94000, { a4: 5000 })],
  });
  assert.equal(s.start, 103000);
  assert.equal(s.now, 149000);
  assert.equal(s.net, 46000);
});

test("account archived before the month is left out; archived during it stays in", () => {
  const before = run({ accounts: [{ id: "a1" }, { id: "a2" }, { id: "a3", archivedAt: "2026-11-30" }] });
  assert.equal(before.start, 78000);
  assert.equal(before.now, 124000);
  const during = run({ accounts: [{ id: "a1" }, { id: "a2" }, { id: "a3", archivedAt: "2026-12-05" }] });
  assert.equal(during.start, 98000);
});

test("stale when income is marked after the latest balance check, current month only", () => {
  const late = [...income, { date: "2026-12-08", at: 10, amount: 5000 }];
  assert.equal(run({ income: late }).stale, true);
  assert.equal(run({ income: late, month: "2026-11" }).stale, false);
});

test("negativeOther when balances rose more than logged income", () => {
  const s = run({ checks: [...checks, check("2026-12-07", 9, 120000)] });
  assert.equal(s.other, -22000);
  assert.equal(s.negativeOther, true);
});

test("missing amounts count as zero", () => {
  const s = run({ income: [...income, { date: "2026-12-02", at: 4, amount: undefined as unknown as number }] });
  assert.equal(s.income, 60000);
});

test("no checks means no data", () => {
  const s = run({ checks: [] });
  assert.equal(s.hasData, false);
  assert.equal(s.net, 0);
});

test("monthsWithData runs newest first from the first check to today", () => {
  assert.deepEqual(monthsWithData(checks, "2027-01-02"), ["2027-01", "2026-12", "2026-11", "2026-10"]);
  assert.deepEqual(monthsWithData([], "2026-12-08"), ["2026-12"]);
});

test("month helpers", () => {
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(isLastDayOfMonth("2026-12-31"), true);
  assert.equal(isLastDayOfMonth("2027-02-28"), true);
  assert.equal(isLastDayOfMonth("2028-02-28"), false);
  assert.equal(isLastDayOfMonth("2026-12-30"), false);
});

test("onboarding: accounts added one check at a time don't count as saved", () => {
  const onboarding: Check[] = [
    { date: "2026-12-08", at: 1, netWorth: 50000, balances: [{ accountId: "a1", amount: 50000 }] },
    { date: "2026-12-08", at: 2, netWorth: 80000, balances: [{ accountId: "a1", amount: 50000 }, { accountId: "a2", amount: 30000 }] },
    { date: "2026-12-08", at: 3, netWorth: 100000, balances: [{ accountId: "a1", amount: 50000 }, { accountId: "a2", amount: 30000 }, { accountId: "a3", amount: 20000 }] },
  ];
  const s = run({ checks: onboarding, income: [], bills: [] });
  assert.equal(s.mode, "accounts");
  assert.equal(s.start, 100000);
  assert.equal(s.net, 0);
});
