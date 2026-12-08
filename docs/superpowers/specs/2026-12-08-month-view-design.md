# Month view — design (approved 2026-12-08)

## Intent
Tally's spending and "saved" numbers don't feel truthful. The user no longer logs expenses; they log
income (Income tab) and bills (Bills tab) and update bank balances each time. Show, in real time,
whether the month is positive or negative, derived from balances, with nothing derived ever stored.
Ported from the "Monthly Money" artifact (same math, already tested there).

## Goals
- Balances tab becomes "Month": signed month net, started/now totals, money in vs out
  (bills + other spending derived), still-to-pay for the current month, accounts, month-by-month list.
- Income and Bills tabs unchanged except: after marking received/paid, offer "Update balances".
- Spending tab removed from the bottom bar; old spend entries and "Untracked" rows are ignored.
- Each balance update stores every active account's balance; all month figures recomputed on read.
- Dates from the device (client passes today); server fallback is Philippine date.
- Month-end push on the last day of the month, evening, unless balances were already updated that day.

## Non-goals
One-off bills, expense logging, categories, editing past balance updates, deploying.

## Math (pure, `convex/monthMath.ts`)
- income(M) = received payPeriods with receivedDate in M + otherIncome entryDate in M.
- bills(M) = paid billPeriods with paidDate in M.
- Per-account mode (a check with per-account balances exists dated before M): as Monthly Money —
  start = each account's latest balance before M (accounts first seen in M use their first in-M
  balance); now = latest balance dated ≤ end of M; accounts archived before M are excluded.
- Totals mode (no per-account check before M — the switch-over month and older history):
  start = netWorth of latest check before M (else first check in M); now = latest check ≤ end of M.
- net = now − start; other = income − bills − net.
- stale (current month only): an income/bill marked after the latest balance check.
- negativeOther: other < 0.

## Constraints
- Next 16 / Convex / Tailwind v4; keep Tally's look (bg-card, rounded-xl, AnimatedNumber, Drawer).
- Schema changes additive only (optional fields) so existing rows stay valid.
- No commits, no pushes, no Convex/Vercel deploys without the user's say.

## Approaches considered
Fix the old gap math (rejected: order-sensitive, bakes errors in); standalone artifact (built, but
not a PWA); port into Tally reusing its Income/Bills data (chosen).

## Known limitations (accepted)
In the switch-over month (totals mode), adding or archiving an account shows as a jump in that month.

## Left to the builder
Copy, layout details, nudge styling.
