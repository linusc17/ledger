# Month View Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Tally's Balances tab with a month view whose net, income, bills and other spending are derived from balance snapshots.

**Architecture:** Pure math in `convex/monthMath.ts` (tested with `node --test`), one Convex query `month.summary` that feeds it from existing tables, a rewritten Balances page, small changes to pay/bill/account mutations, and a month-end cron push.

**Tech Stack:** Next 16, React 19, Convex, Tailwind v4, Node 22 test runner (type stripping).

**Spec:** `docs/superpowers/specs/2026-12-08-month-view-design.md`

## Global Constraints
- No git commits/pushes; no `convex dev`/`convex deploy`/Vercel actions. (User rule overrides the skill's commit steps.)
- Schema: optional fields only.
- Client passes `todayLocal()` dates; server fallback `phTodayIso(Date.now())`.
- Keep Tally's visual language; amounts via `lib/currency.ts`.

## Review Focus
1. Switch-over month (only legacy checks before the 1st) → totals mode, no crash, start = last legacy netWorth.
2. No checks at all → `hasData: false`, page shows "add accounts" state.
3. Two checks on the same date → later `_creationTime` wins.
4. Account archived before M → excluded from M in per-account mode.
5. Income/bill with missing `amount` → counts as 0, never NaN.

---

### Task 1: Pure month math

**Files:** Create `convex/monthMath.ts`, `tests/monthMath.test.ts`; Modify `tsconfig.json` (exclude `tests`), `package.json` (`"test": "node --test tests/"`).

**Produces:**
```ts
type Check = { date: string; at: number; netWorth: number; balances?: { accountId: string; amount: number }[] };
type Flow = { date: string; at: number; amount: number };
type Account = { id: string; archivedAt?: string };
monthSummary(i: { checks: Check[]; accounts: Account[]; income: Flow[]; bills: Flow[]; month: string; today: string })
  -> { start: number; now: number; net: number; income: number; bills: number; other: number; hasData: boolean; stale: boolean; negativeOther: boolean; mode: "accounts" | "totals" }
monthsWithData(checks: Check[], today: string) -> string[]   // newest first, first check's month .. today's month
shiftMonth(month: string, delta: number) -> string
isLastDayOfMonth(date: string) -> boolean
```
- [ ] Step 1: tests — per-account start/now/net/other (values from the artifact suite: start 98000, now 144000, net 46000, other 4000); account first seen mid-month doesn't move net; archived-before-month excluded; totals mode for switch-over month and first month; same-date order by `at`; stale only current month; negativeOther; missing amounts → 0; `monthsWithData`; `isLastDayOfMonth("2026-12-31")` true, `("2027-02-28")` true, `("2028-02-28")` false.
- [ ] Step 2: `npm test` → FAIL (module missing).
- [ ] Step 3: implement.
- [ ] Step 4: `npm test` → all pass.

### Task 2: Backend

**Files:** Modify `convex/schema.ts`, `convex/accounts.ts`, `convex/pay.ts`, `convex/bills.ts`, `convex/crons.ts`, `convex/push.ts`, `convex/notifications.ts`; Create `convex/month.ts`; Delete `convex/reconcileMath.ts`.

**Consumes:** Task 1 exports. **Produces:**
- `api.month.summary({ month, today })` → `{ summary, months: {month, net, income, spent}[], toPay: number, toPayCount: number, accounts: Doc<"accounts">[] }` (`toPay` only for `month === monthOf(today)`, else 0).
- `api.accounts.reconcile({ balances, date })` → `{ netWorth }` (stores `balances` on the check; no Untracked rows).
- `api.accounts.createAccount({ name, currentBalance, date? })` inserts a full check; `archiveAccount({ accountId, date? })` sets `archivedAt`, no check patch.
- `pay.markReceived` / `bills.markPaid` set `receivedAt`/`paidAt = Date.now()`, default date `phTodayIso`; undo clears them.
- `internal.push.sendMonthEndReminder` on cron `{hourUTC: 12}` (8 PM PH): only when `isLastDayOfMonth(phToday)`, to users with an active account and no check dated today; payload url `/balances?update=1`, tag `month-end-YYYY-MM`.
- [ ] Step 1: schema optional fields: `balanceChecks.balances`, `payPeriods.receivedAt`, `billPeriods.paidAt`.
- [ ] Step 2: implement the above; remove `accounts.summary` and gap code.
- [ ] Step 3: `npx convex codegen` then `npx tsc --noEmit` → no errors; `npm test` still green.

### Task 3: Frontend

**Files:** Modify `app/(app)/balances/page.tsx`, `app/(app)/balances/ReconcileDrawer.tsx`, `app/(app)/balances/ManageAccountsDrawer.tsx` (if signature changes), `app/(app)/income/page.tsx`, `app/(app)/bills/page.tsx`, `app/(app)/WarmQueries.tsx`, `lib/tabs.ts`, `app/(app)/onboarding/page.tsx` (one line of copy); Create `components/update-balances-nudge.tsx`.

- [ ] Step 1: tabs — drop Spending, label Balances "Month"; WarmQueries — drop spending queries, warm `month.summary` for current month.
- [ ] Step 2: Month page — month nav, signed net (AnimatedNumber, success/destructive), started → now, money in/out bars + legend, stale/negative notes, still to pay → `/bills` (current month), accounts + Update balances, month-by-month list; `?update=1` opens the drawer.
- [ ] Step 3: ReconcileDrawer passes `date: todayLocal()`, closes on save.
- [ ] Step 4: Income/Bills pass `todayLocal()` and show the nudge after receive/paid/other income.
- [ ] Step 5: `npx tsc --noEmit`, `npm run lint`, `npx next build` → clean.
