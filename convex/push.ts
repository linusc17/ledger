"use node";

import { v } from "convex/values";
import webpush from "web-push";
import { action, internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { getAuthUserId } from "@convex-dev/auth/server";
import type { ActionCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { addDaysIso, phTodayIso, shortDate } from "./dates";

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

async function deliver(
  ctx: ActionCtx,
  userId: Id<"users">,
  payload: Payload,
  opts?: { ttl?: number },
): Promise<number> {
  if (!configureVapid()) {
    console.error("VAPID keys missing — cannot send push");
    return 0;
  }

  const subscriptions = await ctx.runQuery(
    internal.notifications.subscriptionsForUser,
    { userId },
  );

  let sent = 0;
  for (const sub of subscriptions) {
    try {
      await webpush.sendNotification(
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
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      // 404/410 mean the browser threw the subscription away — app deleted,
      // permission revoked, or a reinstall. Stop trying that endpoint.
      if (status === 404 || status === 410) {
        await ctx.runMutation(internal.notifications.dropSubscription, {
          endpoint: sub.endpoint,
        });
      } else {
        console.error("push failed", status, err);
      }
    }
  }
  return sent;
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

    for (const [userId, buckets] of byUser) {
      if (buckets.due.length > 0) {
        await deliver(ctx, userId, billPayload(buckets.due, "due", today), {
          ttl: BILL_REMINDER_TTL_SECONDS,
        });
      }
      if (buckets.soon.length > 0) {
        await deliver(ctx, userId, billPayload(buckets.soon, "soon", soon), {
          ttl: BILL_REMINDER_TTL_SECONDS,
        });
      }
    }
  },
});

export const sendTest = action({
  args: {},
  handler: async (ctx): Promise<{ sent: number }> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("not authenticated");
    const sent = await deliver(ctx, userId, {
      title: "Notifications are on",
      body: "This is what a reminder will look like.",
      url: "/today",
      tag: "tally-test",
    });
    return { sent };
  },
});
