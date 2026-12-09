"use client";

import dynamic from "next/dynamic";
import { LayoutGridIcon, PlusIcon, TableIcon, ZapIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useBoard, useSetHidden } from "@/lib/tracker/use-board";
import { ApiError, signOut } from "@/lib/core/client";
import { compareUseFirst, isOverdue, withoutHidden } from "@/lib/tracker/compute";
import { RequestsPanel } from "@/components/tracker/requests-panel";
import { AutoUsageBanner, needsAutoUsage } from "@/components/tracker/auto-usage-banner";
import { projectBills } from "@/lib/tracker/projection";
import { formatRelative, todayIstIso } from "@/lib/core/time";
import { formatTotals } from "@/lib/tracker/money";
import { TOOLS, TOOL_LABEL, type Board as BoardData, type DerivedAccount } from "@/lib/tracker/types";
import { AccountCard } from "@/components/tracker/account-card";
import { AccountsTable } from "@/components/tracker/accounts-table";
import { ActivitySheet } from "@/components/tracker/activity-sheet";
import { BillingTable } from "@/components/tracker/billing-table";
import { BoardUIContext, type Modal } from "@/components/tracker/board-ui";
import { DEFAULT_FILTERS, Filters, type FilterState } from "@/components/tracker/filters";
import { FindFreeDialog } from "@/components/tracker/find-free-dialog";
import { Header } from "@/components/tracker/header";
import { MyClaudeStrip } from "@/components/tracker/my-claude-strip";
import { SummaryStrip } from "@/components/tracker/summary-strip";
import { UsageEditor } from "@/components/tracker/usage-editor";


// Loaded when first opened, not with the page.
const SubscriptionDialog = dynamic(() => import("@/components/tracker/subscription-dialog").then((m) => m.SubscriptionDialog), { ssr: false });

// Loaded when first opened, not with the page.
const AutoUsageDialog = dynamic(() => import("@/components/tracker/auto-usage-dialog").then((m) => m.AutoUsageDialog), { ssr: false });
const AccountDialog = dynamic(() => import("@/components/tracker/account-dialog").then((m) => m.AccountDialog), { ssr: false });

function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

function applyFilters(accounts: DerivedAccount[], f: FilterState, meId: string | null) {
  const q = f.q.trim().toLowerCase();
  return accounts.filter(
    (a) =>
      (f.tool === "all" || a.tool === f.tool) &&
      (f.state === "all" || a.state === f.state) &&
      (!f.mine || (!!meId && a.members.some((m) => m.id === meId))) &&
      (!q || a.email.includes(q) || a.members.some((m) => m.name.toLowerCase().includes(q))),
  );
}

/** What other modules add to the board, passed in by the composition root (app/compose/tracker-root.tsx). */
export interface BoardExtras {
  /** Shown near the top, e.g. a heads-up about today's demos. */
  banner?: React.ReactNode;
  /** Extra tabs after Accounts / Billing, e.g. the demo roster. Rendered only while open. */
  tabs?: { id: string; label: string; render: () => React.ReactNode }[];
}

export function Board({ extras }: { extras?: BoardExtras } = {}) {
  const query = useBoard();
  const board = query.data;
  const meId = board?.me.id ?? "";
  const isAdmin = board?.me.is_admin ?? false;
  const now = useNow(10_000);
  const [modal, setModal] = useState<Modal | null>(null);
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [showExpired, setShowExpired] = useState(false);
  const [tab, setTab] = useState("accounts");
  const [view, setView] = useState<"table" | "cards">("table");
  useEffect(() => {
    // Remembered per device; phones start on cards, everything else on the table.
    try {
      const saved = window.localStorage.getItem("accountsView");
      if (saved === "table" || saved === "cards") setView(saved);
      else if (window.innerWidth < 768) setView("cards");
    } catch {
      // storage blocked — fall back to the default
    }
  }, []);
  // "Use first" sort: on by default for admins, off for everyone else; a person's own choice is
  // remembered per device and wins over the default.
  const [useFirstChoice, setUseFirstChoice] = useState<boolean | null>(null);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("accountsUseFirst");
      if (saved === "1" || saved === "0") setUseFirstChoice(saved === "1");
    } catch {
      // storage blocked — fall back to the default
    }
  }, []);
  const useFirst = useFirstChoice ?? isAdmin;
  const changeUseFirst = (on: boolean) => {
    setUseFirstChoice(on);
    try {
      window.localStorage.setItem("accountsUseFirst", on ? "1" : "0");
    } catch {
      // ignore
    }
  };
  const changeView = (v: "table" | "cards") => {
    setView(v);
    try {
      window.localStorage.setItem("accountsView", v);
    } catch {
      // ignore
    }
  };
  const setHidden = useSetHidden();
  const ui = useMemo(
    () => ({
      open: (m: Modal) => setModal(m),
      close: () => setModal(null),
      meId,
      isAdmin,
      setHidden,
      canEdit: (a: DerivedAccount) => isAdmin || a.members.some((m) => m.id === meId),
    }),
    [meId, isAdmin, setHidden],
  );

  if (!board) {
    return (
      <BoardUIContext.Provider value={ui}>
        <main className="mx-auto flex min-h-dvh max-w-screen-2xl items-center justify-center px-4">
          {query.error instanceof ApiError && query.error.status === 403 ? (
            <div className="max-w-md rounded-xl border bg-card p-6 text-sm">
              <h1 className="mb-2 font-semibold">No access yet</h1>
              <p className="text-muted-foreground">{query.error.message}</p>
              <p className="mt-2 text-xs text-muted-foreground">This page rechecks every 10 seconds, so it opens by itself once an admin adds you.</p>
              <Button className="mt-4" variant="outline" onClick={() => void signOut()}>
                Sign out
              </Button>
            </div>
          ) : query.isError && !query.isPaused ? (
            <div className="max-w-md rounded-xl border bg-card p-6 text-sm">
              <h1 className="mb-2 font-semibold">Couldn&apos;t load the board</h1>
              <p className="text-muted-foreground">{query.error.message}</p>
              <Button className="mt-4" onClick={() => void query.refetch()}>
                Try again
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Loading accounts…</p>
          )}
        </main>
      </BoardUIContext.Provider>
    );
  }

  // Hidden accounts (hidden by hand, or more than 7 days past renewal) stay out until "Show all" is on.
  // Searching, or filtering State to "Expired", always finds them.
  const { board: trimmed, hiddenCount, hiddenInUse } = withoutHidden(board);
  // Only admins can bring hidden accounts back into view. A member still sees a hidden account they are on.
  const reveal = isAdmin && (showExpired || filters.state === "expired" || filters.q.trim() !== "");
  const kept = new Set(trimmed.accounts.map((a) => a.id));
  const ownHidden = isAdmin ? [] : board.accounts.filter((a) => !kept.has(a.id) && a.members.some((m) => m.id === meId));
  const shown = reveal ? board : ownHidden.length > 0 ? { ...trimmed, accounts: [...trimmed.accounts, ...ownHidden] } : trimmed;

  const visible = applyFilters(shown.accounts, filters, meId);
  const overdueCount = shown.accounts.filter((a) => isOverdue(a.renewalStatus)).length;
  const dueSoonCount = shown.accounts.filter((a) => a.renewalStatus === "due_soon").length;
  const tools = TOOLS.filter((t) => filters.tool === "all" || filters.tool === t);

  const updatedText = query.isError
    ? "Offline — retrying…"
    : query.isFetching
      ? "Updating…"
      : `Updated ${formatRelative(new Date(query.dataUpdatedAt), now)}`;

  return (
    <BoardUIContext.Provider value={ui}>
      <Header me={board.me} showAutoUsage={needsAutoUsage(board.autoUsage)} />
      <main className="mx-auto grid max-w-screen-2xl grid-cols-[minmax(0,1fr)] gap-4 px-4 py-4">
        <SummaryStrip billText={isAdmin ? formatTotals(projectBills(board.subscriptions, todayIstIso(new Date(board.serverNow)), 1).months[1].totals) : null} summary={shown.summary} overdue={overdueCount} dueSoon={dueSoonCount} updatedText={updatedText} />

        {extras?.banner}

        <MyClaudeStrip accounts={board.accounts} meId={meId} now={now} />

        <AutoUsageBanner status={board.autoUsage} onSetUp={() => ui.open({ kind: "autoUsage", memberId: board.me.id })} />

        <RequestsPanel board={board} now={now} />

        <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <TabsList>
              <TabsTrigger value="accounts">Accounts</TabsTrigger>
              {isAdmin && <TabsTrigger value="billing">Billing</TabsTrigger>}
              {extras?.tabs?.map((t) => (
                <TabsTrigger key={t.id} value={t.id}>
                  {t.label}
                </TabsTrigger>
              ))}
            </TabsList>
            {tab === "accounts" && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border p-0.5" role="group" aria-label="View">
                  <Button
                    variant={view === "table" ? "secondary" : "ghost"}
                    size="sm"
                    aria-pressed={view === "table"}
                    onClick={() => changeView("table")}
                  >
                    <TableIcon /> Table
                  </Button>
                  <Button
                    variant={view === "cards" ? "secondary" : "ghost"}
                    size="sm"
                    aria-pressed={view === "cards"}
                    onClick={() => changeView("cards")}
                  >
                    <LayoutGridIcon /> Cards
                  </Button>
                </div>
                {view === "table" && (
                  <>
                    <Button variant="outline" size="sm" onClick={() => ui.open({ kind: "findFree", tool: null })}>
                      <ZapIcon /> Find free
                    </Button>
                    {isAdmin && (
                      <Button size="sm" onClick={() => ui.open({ kind: "account", accountId: null })}>
                        <PlusIcon /> Add account
                      </Button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {extras?.tabs?.map((t) => (
            <TabsContent key={t.id} value={t.id}>
              {tab === t.id && t.render()}
            </TabsContent>
          ))}

          <TabsContent value="accounts" className="grid gap-6">
            <Filters
              value={filters}
              onChange={setFilters}
              // Hidden accounts are an admin matter: members never get the Show all switch.
              expired={isAdmin ? { count: hiddenCount, inUse: hiddenInUse, show: showExpired, onChange: setShowExpired } : undefined}
              useFirst={{ on: useFirst, onChange: changeUseFirst }}
            />
            {view === "table" && <AccountsTable accounts={visible} now={now} meId={meId} useFirst={useFirst} onUseFirstChange={changeUseFirst} />}
            {view === "cards" && tools.map((tool) => {
              const list = visible.filter((a) => a.tool === tool);
              if (useFirst) list.sort(compareUseFirst);
              const total = shown.accounts.filter((a) => a.tool === tool).length;
              return (
                <section key={tool} className="grid gap-3" aria-labelledby={`section-${tool}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 id={`section-${tool}`} className="mr-auto text-base font-semibold">
                      {TOOL_LABEL[tool]}{" "}
                      <span className="text-sm font-normal text-muted-foreground">
                        {list.length === total ? total : `${list.length} of ${total}`}
                      </span>
                    </h2>
                    <Button variant="outline" size="sm" onClick={() => ui.open({ kind: "findFree", tool })}>
                      <ZapIcon /> Find free
                    </Button>
                    {isAdmin && (
                      <Button variant="ghost" size="sm" onClick={() => ui.open({ kind: "account", accountId: null, tool })}>
                        <PlusIcon /> Add
                      </Button>
                    )}
                  </div>
                  {list.length === 0 ? (
                    <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                      {total === 0 ? `No ${TOOL_LABEL[tool]} accounts yet.` : "No accounts match these filters."}
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                      {list.map((a) => (
                        <AccountCard key={a.id} account={a} now={now} meId={meId} />
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </TabsContent>

          {isAdmin && (
            <TabsContent value="billing">
              <BillingTable board={board} />
            </TabsContent>
          )}
        </Tabs>
      </main>

      <Modals board={board} modal={modal} now={now} onClose={ui.close} />
    </BoardUIContext.Provider>
  );
}

function Modals({
  board,
  modal,
  now,
  onClose,
}: {
  board: BoardData;
  modal: Modal | null;
  now: Date;
  onClose: () => void;
}) {
  if (!modal) return null;
  // `key` remounts dialogs so their form state starts fresh for each target.
  switch (modal.kind) {
    case "account":
      return (
        <AccountDialog
          key={`account:${modal.accountId}`}
          board={board}
          accountId={modal.accountId}
          initialTool={modal.tool}
          onClose={onClose}
        />
      );
    case "subscription":
      return (
        <SubscriptionDialog key={`sub:${modal.subscriptionId}`} board={board} subscriptionId={modal.subscriptionId} onClose={onClose} />
      );
    case "findFree":
      return (
        <FindFreeDialog
          key={`free:${modal.tool}:${modal.targetId}`}
          board={board}
          initialTool={modal.tool}
          targetId={modal.targetId}
          now={now}
          onClose={onClose}
        />
      );
    case "autoUsage":
      return <AutoUsageDialog memberId={modal.memberId} onClose={onClose} />;
    case "activity":
      return <ActivitySheet key={`act:${modal.accountId}`} board={board} accountId={modal.accountId} onClose={onClose} />;
    case "usage": {
      const account = board.accounts.find((a) => a.id === modal.accountId);
      if (!account) return null;
      return (
        <Dialog open onOpenChange={(o) => !o && onClose()}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Update usage</DialogTitle>
            </DialogHeader>
            <UsageEditor account={account} onDone={onClose} />
          </DialogContent>
        </Dialog>
      );
    }
  }
}
