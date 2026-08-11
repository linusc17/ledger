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

export default crons;
