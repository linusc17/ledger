/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as accounts from "../accounts.js";
import type * as auth from "../auth.js";
import type * as bills from "../bills.js";
import type * as clients from "../clients.js";
import type * as crons from "../crons.js";
import type * as dates from "../dates.js";
import type * as http from "../http.js";
import type * as logs from "../logs.js";
import type * as month from "../month.js";
import type * as monthMath from "../monthMath.js";
import type * as notifications from "../notifications.js";
import type * as otherIncome from "../otherIncome.js";
import type * as pay from "../pay.js";
import type * as profile from "../profile.js";
import type * as push from "../push.js";
import type * as reconcileMath from "../reconcileMath.js";
import type * as shifts from "../shifts.js";
import type * as spending from "../spending.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  accounts: typeof accounts;
  auth: typeof auth;
  bills: typeof bills;
  clients: typeof clients;
  crons: typeof crons;
  dates: typeof dates;
  http: typeof http;
  logs: typeof logs;
  month: typeof month;
  monthMath: typeof monthMath;
  notifications: typeof notifications;
  otherIncome: typeof otherIncome;
  pay: typeof pay;
  profile: typeof profile;
  push: typeof push;
  reconcileMath: typeof reconcileMath;
  shifts: typeof shifts;
  spending: typeof spending;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
