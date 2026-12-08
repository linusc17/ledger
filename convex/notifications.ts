import { v } from "convex/values";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { getAuthUserId } from "@convex-dev/auth/server";
import { dueDateIso } from "./dates";
import type { Id } from "./_generated/dataModel";

// One row per device — your Mac and your iPhone subscribe independently.
export const saveSubscription = mutation({
  args: { endpoint: v.string(), p256dh: v.string(), auth: v.string() },
  handler: async (ctx, { endpoint, p256dh, auth }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("not authenticated");
    const existing = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_endpoint", (q) => q.eq("endpoint", endpoint))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, { userId, p256dh, auth });
      return;
    }
    await ctx.db.insert("pushSubscriptions", { userId, endpoint, p256dh, auth });
  },
});

export const removeSubscription = mutation({
  args: { endpoint: v.string() },
  handler: async (ctx, { endpoint }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("not authenticated");
    const existing = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_endpoint", (q) => q.eq("endpoint", endpoint))
      .first();
    if (existing && existing.userId === userId) {
      await ctx.db.delete(existing._id);
    }
  },
});

export const deviceCount = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return 0;
    const rows = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
    return rows.length;
  },
});

export const subscriptionsForUser = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    return await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
  },
});

export const dropSubscription = internalMutation({
  args: { endpoint: v.string() },
  handler: async (ctx, { endpoint }) => {
    const row = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_endpoint", (q) => q.eq("endpoint", endpoint))
      .first();
    if (row) await ctx.db.delete(row._id);
  },
});

// All bills falling due on `date`, across users, unless already paid. A
// missing billPeriods row counts as unpaid — reminders must not depend on
// the client having generated periods. Table scan is fine at this scale.
export const billsDueOn = internalQuery({
  args: { date: v.string() },
  handler: async (ctx, { date }) => {
    const [year, month] = date.split("-").map(Number);
    const templates = await ctx.db.query("billTemplates").collect();
    const due: Array<{
      userId: Id<"users">;
      name: string;
      amount: number;
      approximate: boolean;
    }> = [];
    for (const template of templates) {
      if (dueDateIso(year, month - 1, template.dueDay) !== date) continue;
      const period = await ctx.db
        .query("billPeriods")
        .withIndex("by_template_date", (q) =>
          q.eq("templateId", template._id).eq("dueDate", date),
        )
        .first();
      if (period?.paid) continue;
      due.push({
        userId: template.userId,
        name: template.name,
        amount: period?.amount ?? template.amount,
        approximate: template.variableAmount && period?.amount === undefined,
      });
    }
    return due;
  },
});

// Users with at least one active account who haven't updated balances on
// `date` — the month-end nudge skips anyone who already closed the month.
export const monthEndRecipients = internalQuery({
  args: { date: v.string() },
  handler: async (ctx, { date }) => {
    const accounts = await ctx.db.query("accounts").collect();
    const userIds = [...new Set(accounts.filter((a) => !a.archivedAt).map((a) => a.userId))];
    const out: Id<"users">[] = [];
    for (const userId of userIds) {
      const checks = await ctx.db
        .query("balanceChecks")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .collect();
      if (!checks.some((c) => c.checkDate === date)) out.push(userId);
    }
    return out;
  },
});

// Returns null when the reminder should be skipped — the usual case being
// that you already clocked out before the shift ran its length.
export const clockOutReminder = internalQuery({
  args: { shiftId: v.id("shifts") },
  handler: async (ctx, { shiftId }) => {
    const shift = await ctx.db.get(shiftId);
    if (!shift || shift.clockOutAt !== undefined) return null;
    const client = await ctx.db.get(shift.clientId);
    if (!client) return null;
    return { userId: shift.userId, clientName: client.name };
  },
});
