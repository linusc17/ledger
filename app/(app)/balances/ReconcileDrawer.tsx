"use client";

import { useEffect, useState } from "react";
import { Doc, Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";

type Balance = { accountId: Id<"accounts">; balance: number };

// Commas are how people type pesos ("12,500"); parseFloat would stop at them.
function parseBalance(raw: string): number {
  const n = parseFloat(raw.replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export function ReconcileDrawer({
  open,
  accounts,
  onReconcile,
  onClose,
}: {
  open: boolean;
  accounts: Doc<"accounts">[];
  onReconcile: (balances: Balance[]) => Promise<void>;
  onClose: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!open) return;
    const next: Record<string, string> = {};
    for (const a of accounts) next[a._id] = a.currentBalance.toLocaleString("en-US");
    setValues(next);
    setSaving(false);
    setError(false);
    // Prefill once per opening; live account updates must not wipe typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function handleOpenChange(o: boolean) {
    if (!o) onClose();
  }

  async function submit() {
    setSaving(true);
    setError(false);
    try {
      await onReconcile(accounts.map((a) => ({ accountId: a._id, balance: parseBalance(values[a._id] ?? "") })));
      onClose();
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer open={open} onOpenChange={handleOpenChange}>
      <DrawerContent>
        <div className="mx-auto w-full max-w-sm">
          <DrawerHeader>
            <DrawerTitle>Update balances</DrawerTitle>
            <DrawerDescription>Type what each account actually has right now.</DrawerDescription>
          </DrawerHeader>

          <div className="px-4 pb-2 space-y-4">
            {accounts.map((a) => (
              <label key={a._id} className="block">
                <span className="text-sm text-muted-foreground mb-1.5 flex items-center gap-2">
                  <span className="size-2.5 rounded-full" style={{ background: a.color }} />
                  {a.name}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-xl font-medium">₱</span>
                  <input
                    inputMode="decimal"
                    value={values[a._id] ?? ""}
                    onChange={(e) =>
                      setValues((v) => ({ ...v, [a._id]: e.target.value.replace(/[^0-9.,]/g, "") }))
                    }
                    className="flex-1 bg-transparent border-0 border-b-2 border-border px-1 py-2 text-2xl tabular-nums font-medium outline-none focus:border-foreground focus-visible:!outline-none transition-colors"
                  />
                </div>
              </label>
            ))}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                Couldn&rsquo;t save. Check your connection and try again.
              </p>
            )}
          </div>

          <DrawerFooter>
            <Button onClick={submit} disabled={saving || accounts.length === 0} size="lg">
              {saving ? "Saving…" : "Save balances"}
            </Button>
            <DrawerClose asChild>
              <Button variant="outline" size="lg">Cancel</Button>
            </DrawerClose>
          </DrawerFooter>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
