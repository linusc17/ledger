"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { shiftMonth } from "@/convex/monthMath";
import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/lib/cn";
import { IconArrow, IconPlus, IconSettings } from "@/components/icons";
import { pesoZero } from "@/lib/currency";
import { todayLocal, parseLocal, formatMonth, monthOf } from "@/lib/date";
import { SkeletonList } from "@/components/skeleton";
import { Button } from "@/components/ui/button";
import AnimatedList from "@/components/motion/animated-list";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { ReconcileDrawer } from "./ReconcileDrawer";
import { ManageAccountsDrawer } from "./ManageAccountsDrawer";

const whole = (n: number) => pesoZero(Math.round(n));
const signed = (n: number) => (Math.round(n) > 0 ? "+" : "") + whole(n);
const tone = (n: number) => (n > 0 ? "text-success" : n < 0 ? "text-destructive" : "");
const OTHER_STRIPES = "repeating-linear-gradient(135deg, var(--accent) 0 2px, transparent 2px 6px)";

function updatedLabel(iso: string, today: string): string {
  const d = Math.round((parseLocal(today).getTime() - parseLocal(iso).getTime()) / 86_400_000);
  if (d <= 0) return "Updated today";
  if (d === 1) return "Updated yesterday";
  return `Updated ${d} days ago`;
}

export default function MonthPage() {
  const router = useRouter();
  const today = todayLocal();
  const current = monthOf(today);
  const [month, setMonth] = useState(current);
  const data = useQuery(api.month.summary, { month, today });
  const reconcile = useMutation(api.accounts.reconcile);
  const createAccount = useMutation(api.accounts.createAccount);
  const updateAccount = useMutation(api.accounts.updateAccount);
  const archiveAccount = useMutation(api.accounts.archiveAccount);

  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);

  const loading = data === undefined;
  const accounts = data?.accounts ?? [];
  const hasAccounts = accounts.length > 0;
  const s = data?.summary;
  const months = data?.months ?? [];
  const isCurrent = month === current;
  const oldest = months[months.length - 1]?.month ?? current;

  // The month-end push and the Income/Bills nudge link here with ?update=1,
  // which opens the balance drawer until it's closed.
  const wantsUpdate = useSearchParams().get("update") === "1";
  const drawerOpen = reconcileOpen || (wantsUpdate && hasAccounts);
  function closeReconcile() {
    setReconcileOpen(false);
    if (wantsUpdate) router.replace("/balances");
  }

  const other = Math.max(0, s?.other ?? 0);
  const out = (s?.bills ?? 0) + other;
  const max = Math.max(s?.income ?? 0, out) || 1;

  return (
    <main className="mx-auto max-w-xl px-5 pt-6 pb-10 sm:px-8 sm:pt-10">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Month</h1>
        <button
          type="button"
          onClick={() => setManageOpen(true)}
          aria-label="Manage accounts"
          className="flex items-center justify-center size-9 rounded-full bg-card text-ink hover:opacity-80 transition-opacity"
        >
          <IconSettings width={16} height={16} strokeWidth={1.5} />
        </button>
      </header>

      {loading ? (
        <SkeletonList />
      ) : !hasAccounts ? (
        <div className="flex flex-col items-center justify-center py-16 gap-4 text-center">
          <p className="text-muted max-w-[280px]">
            Add your accounts and what each has right now. Update them whenever you get paid or
            pay a bill, and Tally works out what you spent and saved.
          </p>
          <Button size="lg" onClick={() => setManageOpen(true)}>
            <IconPlus width={14} height={14} strokeWidth={1.6} />
            Add an account
          </Button>
        </div>
      ) : (
        <>
          <div className="mb-6 flex items-center justify-between bg-bg-2 rounded-xl px-3 py-2">
            <button
              type="button"
              onClick={() => setMonth((m) => shiftMonth(m, -1))}
              disabled={month <= oldest}
              aria-label="Previous month"
              className="size-8 flex items-center justify-center text-muted hover:text-foreground transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <IconArrow width={14} height={14} strokeWidth={1.5} className="rotate-180" />
            </button>
            <span className="text-sm font-medium">{formatMonth(`${month}-01`)}</span>
            <button
              type="button"
              onClick={() => setMonth((m) => shiftMonth(m, 1))}
              disabled={isCurrent}
              aria-label="Next month"
              className="size-8 flex items-center justify-center text-muted hover:text-foreground transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <IconArrow width={14} height={14} strokeWidth={1.5} />
            </button>
          </div>

          <section className="fade-in mb-4 bg-card rounded-xl p-5 text-center">
            <p className="text-xs text-muted-foreground mb-1">
              {isCurrent ? "This month so far" : "This month"}
            </p>
            {s!.hasData ? (
              <>
                <AnimatedNumber
                  value={s!.net}
                  format={signed}
                  className={cn("block text-4xl font-semibold tabular-nums mb-2", tone(s!.net))}
                />
                <p className="text-xs text-muted-foreground tabular-nums">
                  Started at {whole(s!.start)} · {isCurrent ? "now" : "ended at"} {whole(s!.now)}
                </p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground py-2">No balance updates yet for this month.</p>
            )}
          </section>

          <section className="fade-in fade-in-1 mb-4 bg-card rounded-xl p-5">
            <ul className="space-y-3 text-sm">
              <li className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-center gap-3">
                <span className="text-muted-foreground">Money in</span>
                <span className="h-6 bg-bg-2 rounded-sm overflow-hidden flex">
                  <span className="h-full bg-success transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${((s!.income) / max) * 100}%` }} />
                </span>
                <span className="tabular-nums font-medium text-right min-w-[5.5rem]">{whole(s!.income)}</span>
              </li>
              <li className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-center gap-3">
                <span className="text-muted-foreground">Money out</span>
                <span className="h-6 bg-bg-2 rounded-sm overflow-hidden flex">
                  <span className="h-full bg-accent transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${(s!.bills / max) * 100}%` }} />
                  <span className="h-full transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${(other / max) * 100}%`, background: OTHER_STRIPES }} />
                </span>
                <span className="tabular-nums font-medium text-right min-w-[5.5rem]">{whole(out)}</span>
              </li>
            </ul>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground sm:pl-[6.25rem]">
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm bg-accent" />
                Bills <span className="tabular-nums text-foreground">{whole(s!.bills)}</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm" style={{ background: OTHER_STRIPES }} />
                Other spending <span className="tabular-nums text-foreground">{whole(s!.other)}</span>
              </span>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Other spending is worked out, not logged: income − bills − the change in your balances.
            </p>
          </section>

          {isCurrent && s!.stale && (
            <section className="fade-in mb-4 bg-bg-2 rounded-xl px-4 py-3 text-sm">
              You marked income or a bill after your last balance update, so these numbers are behind.{" "}
              <button type="button" onClick={() => setReconcileOpen(true)} className="font-medium underline underline-offset-2">
                Update balances
              </button>
            </section>
          )}
          {s!.negativeOther && (
            <section className="fade-in mb-4 bg-bg-2 rounded-xl px-4 py-3 text-sm">
              Your balances went up by more than the income you marked. Did you miss marking a
              payday or adding other income?
            </section>
          )}

          {isCurrent && data!.toPayCount > 0 && (
            <Link
              href="/bills"
              className="tap fade-in fade-in-2 mb-6 flex items-center justify-between bg-card rounded-xl px-4 py-3.5 hover:opacity-80 transition-opacity"
            >
              <span className="text-sm">
                Still to pay this month
                <span className="block text-xs text-muted-foreground">
                  {data!.toPayCount} {data!.toPayCount === 1 ? "bill" : "bills"}
                </span>
              </span>
              <span className="flex items-center gap-2 text-sm tabular-nums font-medium">
                {whole(data!.toPay)}
                <IconArrow width={12} height={12} strokeWidth={1.5} />
              </span>
            </Link>
          )}

          <section className="fade-in fade-in-2 mb-6">
            <h2 className="text-xs font-medium text-muted uppercase tracking-wider mb-2">Accounts</h2>
            <ul className="bg-card rounded-xl divide-y divide-border/30">
              <AnimatedList as="li">
                {accounts.map((a) => (
                  <div key={a._id} className="flex items-center gap-3 px-4 py-3.5">
                    <span className="size-2.5 rounded-full shrink-0" style={{ background: a.color }} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-medium">{a.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {updatedLabel(a.balanceUpdatedAt, today)}
                      </span>
                    </span>
                    <span className="text-sm tabular-nums">{whole(a.currentBalance)}</span>
                  </div>
                ))}
              </AnimatedList>
            </ul>
          </section>

          <Button size="lg" className="w-full mb-8" onClick={() => setReconcileOpen(true)}>
            Update balances
          </Button>

          <section className="fade-in fade-in-3">
            <h2 className="text-xs font-medium text-muted uppercase tracking-wider mb-2">Month by month</h2>
            <ul className="bg-card rounded-xl divide-y divide-border/30">
              {months.map((m) => (
                <li key={m.month}>
                  <button
                    type="button"
                    onClick={() => setMonth(m.month)}
                    aria-current={m.month === month ? "true" : undefined}
                    className={cn(
                      "tap w-full flex items-center justify-between gap-3 px-4 py-3 text-left transition-colors",
                      m.month === month ? "bg-bg-2" : "hover:opacity-80",
                    )}
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">
                        {formatMonth(`${m.month}-01`)}
                        {m.month === current && " (so far)"}
                      </span>
                      <span className="block text-xs text-muted-foreground tabular-nums">
                        Income {whole(m.income)} · spent {whole(m.spent)}
                      </span>
                    </span>
                    <span className={cn("text-sm tabular-nums font-medium", tone(m.net))}>
                      {m.hasData ? signed(m.net) : "—"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      <ReconcileDrawer
        open={drawerOpen}
        accounts={accounts}
        onReconcile={async (balances) => { await reconcile({ balances, date: todayLocal() }); }}
        onClose={closeReconcile}
      />

      <ManageAccountsDrawer
        open={manageOpen}
        accounts={accounts}
        onCreate={async (name, currentBalance) => { await createAccount({ name, currentBalance, date: todayLocal() }); }}
        onRename={async (id: Id<"accounts">, name) => { await updateAccount({ accountId: id, name }); }}
        onArchive={async (id: Id<"accounts">) => { await archiveAccount({ accountId: id, date: todayLocal() }); }}
        onClose={() => setManageOpen(false)}
      />
    </main>
  );
}
