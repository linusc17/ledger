import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// 10:00 UTC is 6:00 PM Philippine time — the evening bill check.
crons.daily(
  "bill due reminders",
  { hourUTC: 10, minuteUTC: 0 },
  internal.push.sendBillReminders,
  {},
);

// 12:00 UTC is 8:00 PM Philippine time, two hours clear of the bill pushes
// so iOS doesn't drop one of a near-simultaneous pair. It only sends on the
// last day of the month.
crons.daily(
  "month-end balance reminder",
  { hourUTC: 12, minuteUTC: 0 },
  internal.push.sendMonthEndReminder,
  {},
);

export default crons;
