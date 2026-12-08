"use node";

import { v } from "convex/values";
import webpush from "web-push";
import { action, internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { getAuthUserId } from "@convex-dev/auth/server";
import type { ActionCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { addDaysIso, phTodayIso, shortDate } from "./dates";
import { isLastDayOfMonth } from "./monthMath";

type Payload = {
  title: string;
  body: string;
  url: string;
  tag: string;
};

function configureVapid(): boolean {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return false;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT ?? "mailto:notifications@tally.local",
    publicKey,
    privateKey,
  );
  return true;
}

// One entry per (payload, device) send attempt. `endpoint` keeps only the
// tail — enough to tell devices apart without logging the whole capability
// URL. Returned up through actions so `npx convex run` can show exactly
// what the push service said.
type SendOutcome = {
  tag: string;
  endpoint: string;
  status: number | null;
  dropped?: boolean;
};

async function deliver(
  ctx: ActionCtx,
  userId: Id<"users">,
  payload: Payload,
  opts?: { ttl?: number },
): Promise<{ sent: number; outcomes: SendOutcome[] }> {
  if (!configureVapid()) {
    console.error("VAPID keys missing — cannot send push");
    return { sent: 0, outcomes: [] };
  }

  const subscriptions = await ctx.runQuery(
    internal.notifications.subscriptionsForUser,
    { userId },
  );

  let sent = 0;
  const outcomes: SendOutcome[] = [];
  for (const sub of subscriptions) {
    const endpoint = sub.endpoint.slice(-10);
    try {
      const res = await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        JSON.stringify(payload),
        // High urgency asks the push service to deliver now instead of
        // batching for battery — the closest a web app gets to
        // time-sensitive delivery.
        { urgency: "high", ...(opts?.ttl !== undefined && { TTL: opts.ttl }) },
      );
      sent++;
      outcomes.push({ tag: payload.tag, endpoint, status: res.statusCode });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      // 404/410 mean the browser threw the subscription away — app deleted,
      // permission revoked, or a reinstall. Stop trying that endpoint.
      if (status === 404 || status === 410) {
        await ctx.runMutation(internal.notifications.dropSubscription, {
          endpoint: sub.endpoint,
        });
        outcomes.push({ tag: payload.tag, endpoint, status, dropped: true });
      } else {
        console.error("push failed", status, err);
        outcomes.push({ tag: payload.tag, endpoint, status: status ?? null });
      }
    }
  }
  return { sent, outcomes };
}

export const sendClockOutReminder = internalAction({
  args: { shiftId: v.id("shifts") },
  handler: async (ctx, { shiftId }) => {
    const details = await ctx.runQuery(
      internal.notifications.clockOutReminder,
      { shiftId },
    );
    if (!details) return;

    await deliver(ctx, details.userId, {
      title: "Time to clock out",
      body: `Your shift at ${details.clientName} is done.`,
      url: "/today",
      tag: `clock-out-${shiftId}`,
    });
  },
});

const REMINDER_LEAD_DAYS = 3;
// A reminder that can't be delivered by midnight (phone off) is dropped
// rather than arriving stale the next morning: 6 PM send + 6 h = 12 AM.
const BILL_REMINDER_TTL_SECONDS = 6 * 60 * 60;
// iOS delivers near-simultaneous web pushes best-effort: one of two
// back-to-back sends has been observed to vanish even after APNs said 201.
// Spacing the pair keeps them from racing.
const CONSECUTIVE_PUSH_GAP_MS = 15_000;

type DueBill = {
  userId: Id<"users">;
  name: string;
  amount: number;
  approximate: boolean;
};

function peso(n: number, approximate: boolean): string {
  return `${approximate ? "~" : ""}₱${n.toLocaleString("en-US")}`;
}

function billPayload(
  bills: DueBill[],
  bucket: "due" | "soon",
  date: string,
): Payload {
  const when = bucket === "due" ? "today" : `in ${REMINDER_LEAD_DAYS} days`;
  const dateSuffix = bucket === "soon" ? ` · ${shortDate(date)}` : "";
  const tag = `bills-${bucket}-${date}`;
  if (bills.length === 1) {
    const bill = bills[0];
    return {
      title: `${bill.name} is due ${when}`,
      body: `${peso(bill.amount, bill.approximate)}${dateSuffix}`,
      url: "/bills",
      tag,
    };
  }
  const total = bills.reduce((sum, b) => sum + b.amount, 0);
  const anyApproximate = bills.some((b) => b.approximate);
  const list = bills
    .map((b) => `${b.name} ${peso(b.amount, b.approximate)}`)
    .join(" · ");
  return {
    title: `${bills.length} bills due ${when}`,
    body: `${list} — ${peso(total, anyApproximate)} total${dateSuffix}`,
    url: "/bills",
    tag,
  };
}

export const sendBillReminders = internalAction({
  args: { todayOverride: v.optional(v.string()) },
  handler: async (ctx, { todayOverride }) => {
    const today = todayOverride ?? phTodayIso(Date.now());
    const soon = addDaysIso(today, REMINDER_LEAD_DAYS);
    const dueToday = await ctx.runQuery(internal.notifications.billsDueOn, {
      date: today,
    });
    const dueSoon = await ctx.runQuery(internal.notifications.billsDueOn, {
      date: soon,
    });

    const byUser = new Map<Id<"users">, { due: DueBill[]; soon: DueBill[] }>();
    const bucketFor = (userId: Id<"users">) => {
      let bucket = byUser.get(userId);
      if (!bucket) {
        bucket = { due: [], soon: [] };
        byUser.set(userId, bucket);
      }
      return bucket;
    };
    for (const bill of dueToday) bucketFor(bill.userId).due.push(bill);
    for (const bill of dueSoon) bucketFor(bill.userId).soon.push(bill);

    const outcomes: SendOutcome[] = [];
    for (const [userId, buckets] of byUser) {
      if (buckets.due.length > 0) {
        const result = await deliver(
          ctx,
          userId,
          billPayload(buckets.due, "due", today),
          { ttl: BILL_REMINDER_TTL_SECONDS },
        );
        outcomes.push(...result.outcomes);
      }
      if (buckets.soon.length > 0) {
        if (buckets.due.length > 0) {
          await new Promise((resolve) =>
            setTimeout(resolve, CONSECUTIVE_PUSH_GAP_MS),
          );
        }
        const result = await deliver(
          ctx,
          userId,
          billPayload(buckets.soon, "soon", soon),
          { ttl: BILL_REMINDER_TTL_SECONDS },
        );
        outcomes.push(...result.outcomes);
      }
    }
    return outcomes;
  },
});

// Sent on the evening of a month's last day so the month closes on real
// balances. Dropped at midnight if undelivered: a late nudge is wrong-month.
const MONTH_END_TTL_SECONDS = 4 * 60 * 60;

export const sendMonthEndReminder = internalAction({
  args: { todayOverride: v.optional(v.string()) },
  handler: async (ctx, { todayOverride }) => {
    const today = todayOverride ?? phTodayIso(Date.now());
    if (!isLastDayOfMonth(today)) return [];
    const monthName = new Date(`${today}T00:00:00Z`).toLocaleDateString("en-US", {
      month: "long",
      timeZone: "UTC",
    });
    const userIds = await ctx.runQuery(internal.notifications.monthEndRecipients, { date: today });
    const outcomes: SendOutcome[] = [];
    for (const userId of userIds) {
      const result = await deliver(
        ctx,
        userId,
        {
          title: `Close out ${monthName}`,
          body: `Update your balances so ${monthName} ends on the right number.`,
          url: "/balances?update=1",
          tag: `month-end-${today.slice(0, 7)}`,
        },
        { ttl: MONTH_END_TTL_SECONDS },
      );
      outcomes.push(...result.outcomes);
    }
    return outcomes;
  },
});

export const sendTest = action({
  args: {},
  handler: async (ctx): Promise<{ sent: number }> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("not authenticated");
    const { sent } = await deliver(ctx, userId, {
      title: "Notifications are on",
      body: "This is what a reminder will look like.",
      url: "/today",
      tag: "tally-test",
    });
    return { sent };
  },
});
