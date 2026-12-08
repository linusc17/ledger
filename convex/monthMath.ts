// Month figures derived from balance checks. Nothing here is stored: the
// month view recomputes it on every read, so a late or corrected entry fixes
// every number it touches. No imports — the Node test runner loads this file
// directly (tests/monthMath.test.ts).

export type Check = {
  date: string;
  at: number;
  netWorth: number;
  balances?: { accountId: string; amount: number }[];
};
export type Flow = { date: string; at: number; amount: number };
export type Account = { id: string; archivedAt?: string };

export type MonthSummary = {
  start: number;
  now: number;
  net: number;
  income: number;
  bills: number;
  other: number;
  hasData: boolean;
  stale: boolean;
  negativeOther: boolean;
  mode: "accounts" | "totals";
};

const pad = (n: number) => String(n).padStart(2, "0");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const round = (x: number) => Math.round(x * 100) / 100;

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

function lastDay(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${pad(new Date(y, m, 0).getDate())}`;
}

export function isLastDayOfMonth(date: string): boolean {
  return date === lastDay(date.slice(0, 7));
}

const byTime = (a: Check, b: Check) =>
  a.date < b.date ? -1 : a.date > b.date ? 1 : a.at - b.at;

// Latest balance per account across checks already in time order.
function latestPerAccount(checks: Check[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of checks) for (const b of c.balances ?? []) out.set(b.accountId, num(b.amount));
  return out;
}

const sumIn = (flows: Flow[], first: string, last: string) =>
  round(flows.filter((f) => f.date >= first && f.date <= last).reduce((t, f) => t + num(f.amount), 0));

export function monthSummary(input: {
  checks: Check[];
  accounts: Account[];
  income: Flow[];
  bills: Flow[];
  month: string;
  today: string;
}): MonthSummary {
  const { accounts, month, today } = input;
  const first = `${month}-01`;
  const last = lastDay(month);
  const sorted = [...input.checks].sort(byTime);
  const before = sorted.filter((c) => c.date < first);
  const upToEnd = sorted.filter((c) => c.date <= last);

  // Per-account checks only began with the month view. A month that starts
  // from one of the old Balances tab's checks (a total, no per-account
  // balances) can only be worked out in totals.
  const lastBefore = before[before.length - 1];
  const mode = (lastBefore ? lastBefore.balances : upToEnd.some((c) => c.balances)) ? "accounts" : "totals";
  let start = 0;
  let now = 0;
  let hasData = false;

  if (mode === "accounts") {
    const startMap = latestPerAccount(before);
    const endMap = latestPerAccount(upToEnd);
    const inMonth = upToEnd.filter((c) => c.date >= first);
    const ids = accounts.filter((a) => !a.archivedAt || a.archivedAt >= first).map((a) => a.id);
    for (const id of ids) {
      const end = endMap.get(id);
      if (end === undefined) continue;
      hasData = true;
      // An account first seen this month starts at its first balance, so
      // money that was already there doesn't count as saved.
      let s = startMap.get(id);
      if (s === undefined) {
        const firstSeen = inMonth.flatMap((c) => c.balances ?? []).find((b) => b.accountId === id);
        s = firstSeen ? num(firstSeen.amount) : end;
      }
      start += s;
      now += end;
    }
  } else {
    const end = upToEnd[upToEnd.length - 1];
    if (end) {
      hasData = true;
      const base = before[before.length - 1] ?? upToEnd.find((c) => c.date >= first) ?? end;
      start = num(base.netWorth);
      now = num(end.netWorth);
    }
  }

  const income = sumIn(input.income, first, last);
  const bills = sumIn(input.bills, first, last);
  const net = round(now - start);
  const other = round(income - bills - net);

  let stale = false;
  if (month === today.slice(0, 7) && sorted.length > 0) {
    const lastAt = Math.max(...sorted.map((c) => c.at));
    stale = [...input.income, ...input.bills].some((f) => f.at > lastAt);
  }

  return {
    start: round(start),
    now: round(now),
    net,
    income,
    bills,
    other,
    hasData,
    stale,
    negativeOther: hasData && other < 0,
    mode,
  };
}

// Newest first, from the month of the earliest check through today's month.
export function monthsWithData(checks: Check[], today: string): string[] {
  const current = today.slice(0, 7);
  let oldest = current;
  for (const c of checks) if (c.date.slice(0, 7) < oldest) oldest = c.date.slice(0, 7);
  const out: string[] = [];
  for (let m = current; m >= oldest; m = shiftMonth(m, -1)) out.push(m);
  return out;
}
