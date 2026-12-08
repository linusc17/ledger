import { v } from "convex/values";
import { mutation, query, QueryCtx, MutationCtx } from "./_generated/server";
import { Id } from "./_generated/dataModel";
import { getAuthUserId } from "@convex-dev/auth/server";
import { phTodayIso } from "./dates";

const COLOR_PALETTE = [
  "#3e6b9a", "#3e9a8e", "#8a5fa5", "#d4a02d",
  "#c7542a", "#b54a6e", "#a0631f", "#8a7f75",
];

function nextColor(usedColors: string[]): string {
  for (const c of COLOR_PALETTE) {
    if (!usedColors.includes(c)) return c;
  }
  return COLOR_PALETTE[usedColors.length % COLOR_PALETTE.length];
}

async function activeAccounts(ctx: QueryCtx, userId: Id<"users">) {
  const all = await ctx.db
    .query("accounts")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  return all
    .filter((a) => !a.archivedAt)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

// Every check records each active account's balance, so the month view can
// tell a newly added account's money apart from money saved.
async function recordCheck(ctx: MutationCtx, userId: Id<"users">, date: string) {
  const accounts = await activeAccounts(ctx, userId);
  const netWorth = accounts.reduce((s, a) => s + a.currentBalance, 0);
  await ctx.db.insert("balanceChecks", {
    userId,
    checkDate: date,
    netWorth,
    balances: accounts.map((a) => ({ accountId: a._id, amount: a.currentBalance })),
  });
  return netWorth;
}

export const listAccounts = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];
    return await activeAccounts(ctx, userId);
  },
});

export const createAccount = mutation({
  args: { name: v.string(), currentBalance: v.number(), date: v.optional(v.string()) },
  handler: async (ctx, { name, currentBalance, date }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("not authenticated");
    const trimmed = name.trim();
    if (!trimmed) throw new Error("name required");
    const day = date ?? phTodayIso(Date.now());
    const active = await activeAccounts(ctx, userId);
    const sortOrder = active.reduce((m, a) => Math.max(m, a.sortOrder), 0) + 1;
    const color = nextColor(active.map((a) => a.color));
    const id = await ctx.db.insert("accounts", {
      userId,
      name: trimmed,
      color,
      sortOrder,
      currentBalance,
      balanceUpdatedAt: day,
    });
    await recordCheck(ctx, userId, day);
    return id;
  },
});

export const updateAccount = mutation({
  args: { accountId: v.id("accounts"), name: v.optional(v.string()), color: v.optional(v.string()) },
  handler: async (ctx, { accountId, name, color }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("not authenticated");
    const acct = await ctx.db.get(accountId);
    if (!acct || acct.userId !== userId) throw new Error("not found");
    const patch: Record<string, unknown> = {};
    if (name !== undefined) {
      const t = name.trim();
      if (!t) throw new Error("name required");
      patch.name = t;
    }
    if (color !== undefined) patch.color = color;
    if (Object.keys(patch).length) await ctx.db.patch(accountId, patch);
  },
});

// Archiving leaves past checks alone: the month math drops the account from
// months after this date and keeps it in the months it was part of.
export const archiveAccount = mutation({
  args: { accountId: v.id("accounts"), date: v.optional(v.string()) },
  handler: async (ctx, { accountId, date }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("not authenticated");
    const acct = await ctx.db.get(accountId);
    if (!acct || acct.userId !== userId) throw new Error("not found");
    if (acct.archivedAt) return;
    await ctx.db.patch(accountId, { archivedAt: date ?? phTodayIso(Date.now()) });
  },
});

export const reorder = mutation({
  args: { accountIds: v.array(v.id("accounts")) },
  handler: async (ctx, { accountIds }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("not authenticated");
    for (let i = 0; i < accountIds.length; i++) {
      const a = await ctx.db.get(accountIds[i]);
      if (!a || a.userId !== userId) continue;
      await ctx.db.patch(accountIds[i], { sortOrder: i });
    }
  },
});

export const reconcile = mutation({
  args: {
    balances: v.array(v.object({ accountId: v.id("accounts"), balance: v.number() })),
    date: v.optional(v.string()),
  },
  handler: async (ctx, { balances, date }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("not authenticated");
    const day = date ?? phTodayIso(Date.now());
    for (const b of balances) {
      const acct = await ctx.db.get(b.accountId);
      if (!acct || acct.userId !== userId) throw new Error("invalid account");
      await ctx.db.patch(b.accountId, { currentBalance: b.balance, balanceUpdatedAt: day });
    }
    const netWorth = await recordCheck(ctx, userId, day);
    return { netWorth };
  },
});
