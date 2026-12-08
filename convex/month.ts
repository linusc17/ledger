import { v } from "convex/values";
import { query } from "./_generated/server";
import { getAuthUserId } from "@convex-dev/auth/server";
import { dueDateIso } from "./dates";
import { monthSummary, monthsWithData, type Check, type Flow } from "./monthMath";

const round = (x: number) => Math.round(x * 100) / 100;

// Everything the Month tab shows, recomputed from raw rows on every read.
// `today` comes from the device so month boundaries follow local time.
export const summary = query({
  args: { month: v.string(), today: v.string() },
  handler: async (ctx, { month, today }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    const [accountRows, checkRows, payRows, billRows, templates, otherRows] = await Promise.all([
      ctx.db.query("accounts").withIndex("by_user", (q) => q.eq("userId", userId)).collect(),
      ctx.db.query("balanceChecks").withIndex("by_user", (q) => q.eq("userId", userId)).collect(),
      ctx.db.query("payPeriods").withIndex("by_user", (q) => q.eq("userId", userId)).collect(),
      ctx.db.query("billPeriods").withIndex("by_user", (q) => q.eq("userId", userId)).collect(),
      ctx.db.query("billTemplates").withIndex("by_user", (q) => q.eq("userId", userId)).collect(),
      ctx.db.query("otherIncome").withIndex("by_user_date", (q) => q.eq("userId", userId)).collect(),
    ]);

    const checks: Check[] = checkRows.map((c) => ({
      date: c.checkDate,
      at: c._creationTime,
      netWorth: c.netWorth,
      balances: c.balances,
    }));
    const income: Flow[] = [
      ...payRows
        .filter((p) => p.received && p.receivedDate)
        .map((p) => ({ date: p.receivedDate!, at: p.receivedAt ?? 0, amount: p.amount ?? 0 })),
      ...otherRows.map((o) => ({ date: o.entryDate, at: o._creationTime, amount: o.amount })),
    ];
    const bills: Flow[] = billRows
      .filter((b) => b.paid && b.paidDate)
      .map((b) => ({ date: b.paidDate!, at: b.paidAt ?? 0, amount: b.amount ?? 0 }));
    const accounts = accountRows.map((a) => ({ id: a._id as string, archivedAt: a.archivedAt }));
    const base = { checks, accounts, income, bills, today };

    const months = monthsWithData(checks, today).map((m) => {
      const s = monthSummary({ ...base, month: m });
      return { month: m, net: s.net, income: s.income, spent: round(s.bills + Math.max(0, s.other)), hasData: s.hasData };
    });

    // Still to pay is a current-month figure. A template with no period row
    // yet counts as unpaid at its usual amount, as the reminder cron does.
    let toPay = 0;
    let toPayCount = 0;
    if (month === today.slice(0, 7)) {
      const [y, m] = month.split("-").map(Number);
      for (const t of templates) {
        const due = dueDateIso(y, m - 1, t.dueDay);
        const period = billRows.find((b) => b.templateId === t._id && b.dueDate === due);
        if (period?.paid) continue;
        toPay += period?.amount ?? t.amount;
        toPayCount++;
      }
    }

    return {
      summary: monthSummary({ ...base, month }),
      months,
      toPay: round(toPay),
      toPayCount,
      accounts: accountRows.filter((a) => !a.archivedAt).sort((a, b) => a.sortOrder - b.sortOrder),
    };
  },
});
