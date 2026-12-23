import { useMemo, useState } from "react";
import { Bell, BookOpen, HandCoins, Plus, Receipt, Trash2, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { Empty, Field, Modal, fmtDate, fmtDateTime, npr, titleCase, type Mutate, type Workspace } from "./ui";

type Run = (op: string, payload: Record<string, unknown>, msg: string) => Promise<void>;
function useRun(mutate: Mutate, notify: (m: string) => void, setError: (m: string) => void): Run {
  return async (op, payload, msg) => {
    try { await mutate(op, payload); notify(msg); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); }
  };
}

const EXPENSE_CATEGORIES = ["Rent", "Utilities", "Ingredients", "Salaries", "Transport", "Marketing", "Maintenance", "Misc"];

export function Finance({ ws, mutate, notify }: { ws: Workspace; mutate: Mutate; notify: (m: string) => void }) {
  const [error, setError] = useState("");
  const run = useRun(mutate, notify, setError);
  const [tab, setTab] = useState<"overview" | "expenses" | "debtors" | "creditors">("overview");
  const [expenseForm, setExpenseForm] = useState<null | { id: string; title: string; category: string; amount: string; method: string; note: string }>(null);
  const [khataForm, setKhataForm] = useState<null | { kind: string; name: string; phone: string; amount: string; due: string; note: string }>(null);
  const [payForm, setPayForm] = useState<null | { id: string; name: string; balance: number; amount: string }>(null);

  const revenue = ws.orders.filter((o) => o.status !== "cancelled").reduce((t, o) => t + o.paidPaisa, 0);
  const expensesTotal = ws.expenses.reduce((t, e) => t + e.amountPaisa, 0);
  const byMethod = useMemo(() => {
    const map = new Map<string, number>();
    ws.payments.forEach((p) => map.set(p.method, (map.get(p.method) ?? 0) + p.amountPaisa));
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [ws.payments]);
  const debtors = ws.khata.filter((k) => k.kind === "debtor");
  const creditors = ws.khata.filter((k) => k.kind === "creditor");
  const owedToUs = debtors.reduce((t, k) => t + (k.amountPaisa - k.paidPaisa), 0);
  const weOwe = creditors.reduce((t, k) => t + (k.amountPaisa - k.paidPaisa), 0);

  const tabs = [
    { id: "overview" as const, label: "Overview" },
    { id: "expenses" as const, label: "Expenses" },
    { id: "debtors" as const, label: `Debtors (Udharo)` },
    { id: "creditors" as const, label: "Creditors" },
  ];

  const khataList = (rows: Workspace["khata"], kind: string) => (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-[var(--dim)]">
          {kind === "debtor" ? <>Customers who owe you: <strong className="text-[var(--text)]">{npr(owedToUs)}</strong> outstanding</>
            : <>You owe suppliers/vendors: <strong className="text-[var(--text)]">{npr(weOwe)}</strong> outstanding</>}
        </p>
        <button type="button" className="btn btn-primary" onClick={() => setKhataForm({ kind, name: "", phone: "", amount: "", due: "", note: "" })}>
          <Plus size={15} /> Add {kind === "debtor" ? "debtor" : "creditor"}
        </button>
      </div>
      {rows.length ? (
        <div className="card divide-y divide-[var(--border)]">
          {rows.map((k) => {
            const balance = k.amountPaisa - k.paidPaisa;
            const overdue = balance > 0 && k.dueAt > 0 && k.dueAt < Date.now();
            return (
              <div key={k.id} className="flex flex-wrap items-center gap-3 px-4 py-3.5 text-sm">
                <div className="min-w-40 flex-1">
                  <p className="font-bold">{k.name} {k.phone && <span className="font-medium text-[var(--dim)]">· {k.phone}</span>}</p>
                  <p className="text-xs text-[var(--dim)]">
                    {fmtDate(k.createdAt)}{k.dueAt ? ` · due ${fmtDate(k.dueAt)}` : ""}{k.note ? ` · ${k.note}` : ""}
                    {overdue && <span className="ml-1 font-bold text-[var(--danger)]">Overdue</span>}
                  </p>
                </div>
                <span className="tnum text-[var(--dim)]">{npr(k.paidPaisa)} / {npr(k.amountPaisa)}</span>
                {balance > 0
                  ? <span className="chip bg-amber-50 font-bold text-amber-700">{npr(balance)} due</span>
                  : <span className="chip bg-[var(--mint)] font-bold text-[var(--accent-dark)]">Settled</span>}
                {balance > 0 && (
                  <button type="button" className="btn btn-mint px-3 py-1.5 text-[13px]" onClick={() => setPayForm({ id: k.id, name: k.name, balance, amount: String(balance / 100) })}>
                    <HandCoins size={14} /> Record payment
                  </button>
                )}
                <button type="button" aria-label={`Delete ${k.name}`} className="btn btn-danger px-2.5 py-1.5" onClick={() => run("khata.delete", { id: k.id }, "Khata entry deleted.")}><Trash2 size={14} /></button>
              </div>
            );
          })}
        </div>
      ) : <Empty title={kind === "debtor" ? "No debtors yet" : "No creditors yet"} hint={kind === "debtor" ? "Track udharo credit given to regular customers here." : "Track money owed to suppliers and vendors here."} />}
    </div>
  );

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-extrabold">Finance</h2>
        <p className="mt-0.5 text-sm text-[var(--dim)]">Revenue, expenses, profit and your khata credit book.</p>
      </div>
      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-[var(--danger)]">{error}</p>}
      <div className="card flex flex-wrap gap-1 p-1.5">
        {tabs.map((t) => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)}
            className={`rounded-xl px-4 py-2 text-sm font-bold ${tab === t.id ? "bg-[var(--mint)] text-[var(--accent-dark)]" : "text-[var(--dim)] hover:bg-[var(--bg)]"}`}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Revenue collected", value: npr(revenue), icon: TrendingUp, tone: "text-[var(--accent-dark)] bg-[var(--mint)]" },
              { label: "Total expenses", value: npr(expensesTotal), icon: TrendingDown, tone: "text-[var(--danger)] bg-red-50" },
              { label: "Net (revenue − expenses)", value: npr(revenue - expensesTotal), icon: Wallet, tone: "text-[var(--accent-dark)] bg-[var(--mint)]" },
              { label: "Khata outstanding", value: `${npr(owedToUs)} in · ${npr(weOwe)} out`, icon: BookOpen, tone: "text-amber-700 bg-amber-50" },
            ].map((c) => (
              <div key={c.label} className="card p-4">
                <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${c.tone}`}><c.icon size={20} /></div>
                <p className="tnum mt-3 text-xl font-extrabold">{c.value}</p>
                <p className="text-sm text-[var(--dim)]">{c.label}</p>
              </div>
            ))}
          </div>
          <section className="card p-5">
            <h3 className="font-extrabold">Revenue by payment method</h3>
            <ul className="mt-3 space-y-2 text-sm">
              {byMethod.map(([method, amount]) => (
                <li key={method} className="flex items-center gap-3">
                  <span className="w-36 font-medium">{method}</span>
                  <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--bg)]">
                    <span className="block h-full rounded-full bg-[var(--accent)]" style={{ width: `${revenue ? Math.max(2, (amount / revenue) * 100) : 0}%` }} />
                  </span>
                  <span className="tnum font-bold">{npr(amount)}</span>
                </li>
              ))}
              {!byMethod.length && <li className="text-[var(--dim)]">Payments will appear here once orders are paid.</li>}
            </ul>
          </section>
          <section className="card p-5">
            <h3 className="font-extrabold">Recent expenses</h3>
            <ul className="mt-3 divide-y divide-[var(--border)] text-sm">
              {ws.expenses.slice(0, 8).map((e) => (
                <li key={e.id} className="flex items-center justify-between py-2.5">
                  <span><strong>{e.title}</strong> <span className="text-[var(--dim)]">· {e.category} · {fmtDate(e.spentAt)}</span></span>
                  <span className="tnum font-bold text-[var(--danger)]">−{npr(e.amountPaisa)}</span>
                </li>
              ))}
              {!ws.expenses.length && <li className="py-2 text-[var(--dim)]">No expenses recorded yet — add rent, utilities, ingredients and salaries in the Expenses tab.</li>}
            </ul>
          </section>
        </>
      )}

      {tab === "expenses" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm text-[var(--dim)]">Total recorded: <strong className="text-[var(--text)]">{npr(expensesTotal)}</strong></p>
            <button type="button" className="btn btn-primary" onClick={() => setExpenseForm({ id: "", title: "", category: "Misc", amount: "", method: "Cash", note: "" })}>
              <Plus size={15} /> Add expense
            </button>
          </div>
          {ws.expenses.length ? (
            <div className="card divide-y divide-[var(--border)]">
              {ws.expenses.map((e) => (
                <div key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-3.5 text-sm">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-50 text-[var(--danger)]"><Receipt size={18} /></div>
                  <div className="min-w-40 flex-1">
                    <p className="font-bold">{e.title}</p>
                    <p className="text-xs text-[var(--dim)]">{e.category} · {e.method} · {fmtDate(e.spentAt)}{e.note ? ` · ${e.note}` : ""}</p>
                  </div>
                  <span className="tnum font-extrabold text-[var(--danger)]">−{npr(e.amountPaisa)}</span>
                  <button type="button" aria-label={`Delete expense ${e.title}`} className="btn btn-danger px-2.5 py-1.5" onClick={() => run("expense.delete", { id: e.id }, "Expense deleted.")}><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
          ) : <Empty title="No expenses yet" hint="Record rent, utilities, ingredients, salaries and other costs to see true profit." />}
        </div>
      )}

      {tab === "debtors" && khataList(debtors, "debtor")}
      {tab === "creditors" && khataList(creditors, "creditor")}

      {expenseForm && (
        <Modal title="Add expense" onClose={() => setExpenseForm(null)}>
          <div className="space-y-3">
            <Field label="Title"><input aria-label="Expense title" className="inp" placeholder="e.g. Shop rent — Poush" value={expenseForm.title} onChange={(e) => setExpenseForm({ ...expenseForm, title: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Category">
                <select aria-label="Expense category" className="inp" value={expenseForm.category} onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })}>
                  {EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </Field>
              <Field label="Amount (Rs)"><input aria-label="Expense amount" type="number" min="0" className="inp" value={expenseForm.amount} onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })} /></Field>
            </div>
            <Field label="Paid via">
              <select aria-label="Expense method" className="inp" value={expenseForm.method} onChange={(e) => setExpenseForm({ ...expenseForm, method: e.target.value })}>
                {["Cash", "Bank transfer", "eSewa (recorded)", "Khalti (recorded)"].map((m) => <option key={m}>{m}</option>)}
              </select>
            </Field>
            <Field label="Note"><input aria-label="Expense note" className="inp" value={expenseForm.note} onChange={(e) => setExpenseForm({ ...expenseForm, note: e.target.value })} /></Field>
            <button type="button" className="btn btn-primary w-full py-3" onClick={async () => {
              await run("expense.save", { title: expenseForm.title, category: expenseForm.category, amountPaisa: Math.round(parseFloat(expenseForm.amount || "0") * 100), method: expenseForm.method, note: expenseForm.note }, "Expense recorded.");
              setExpenseForm(null);
            }}>Save expense</button>
          </div>
        </Modal>
      )}

      {khataForm && (
        <Modal title={khataForm.kind === "debtor" ? "Add debtor (udharo given)" : "Add creditor (amount owed)"} onClose={() => setKhataForm(null)}>
          <div className="space-y-3">
            <Field label="Name"><input aria-label="Khata name" className="inp" value={khataForm.name} onChange={(e) => setKhataForm({ ...khataForm, name: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Phone"><input aria-label="Khata phone" className="inp" value={khataForm.phone} onChange={(e) => setKhataForm({ ...khataForm, phone: e.target.value })} /></Field>
              <Field label="Amount (Rs)"><input aria-label="Khata amount" type="number" min="0" className="inp" value={khataForm.amount} onChange={(e) => setKhataForm({ ...khataForm, amount: e.target.value })} /></Field>
            </div>
            <Field label="Due date"><input aria-label="Khata due date" type="date" className="inp" value={khataForm.due} onChange={(e) => setKhataForm({ ...khataForm, due: e.target.value })} /></Field>
            <Field label="Note"><input aria-label="Khata note" className="inp" placeholder="e.g. Weekly lunch credit" value={khataForm.note} onChange={(e) => setKhataForm({ ...khataForm, note: e.target.value })} /></Field>
            <button type="button" className="btn btn-primary w-full py-3" onClick={async () => {
              await run("khata.save", { kind: khataForm.kind, name: khataForm.name, phone: khataForm.phone, amountPaisa: Math.round(parseFloat(khataForm.amount || "0") * 100), dueAt: khataForm.due ? new Date(khataForm.due).getTime() : 0, note: khataForm.note }, "Khata entry saved.");
              setKhataForm(null);
            }}>Save entry</button>
          </div>
        </Modal>
      )}

      {payForm && (
        <Modal title={`Record payment · ${payForm.name}`} onClose={() => setPayForm(null)}>
          <div className="space-y-3">
            <p className="text-sm text-[var(--dim)]">Outstanding balance: <strong className="text-[var(--text)]">{npr(payForm.balance)}</strong></p>
            <Field label="Amount received / paid (Rs)"><input aria-label="Khata payment amount" type="number" min="0" className="inp" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} /></Field>
            <button type="button" className="btn btn-primary w-full py-3" onClick={async () => {
              await run("khata.pay", { id: payForm.id, amountPaisa: Math.round(parseFloat(payForm.amount || "0") * 100) }, "Khata payment recorded.");
              setPayForm(null);
            }}>✓ Confirm payment</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

const NOTIF_LABELS: Record<string, { label: string; kind: string; icon: string }> = {
  "order.created": { label: "New order", kind: "orders", icon: "🧾" },
  "order.status": { label: "Order update", kind: "orders", icon: "🔄" },
  "order.cancelled": { label: "Order cancelled", kind: "orders", icon: "🚫" },
  "payment.recorded": { label: "Payment received", kind: "orders", icon: "💵" },
  "order.discount": { label: "Discount applied", kind: "orders", icon: "🏷️" },
  "waiter.call": { label: "Waiter call", kind: "waiter", icon: "🔔" },
  "expense.recorded": { label: "Expense recorded", kind: "system", icon: "📉" },
  "khata.recorded": { label: "Khata entry", kind: "system", icon: "📒" },
  "khata.payment": { label: "Khata payment", kind: "system", icon: "🤝" },
};

export function Notifications({ ws }: { ws: Workspace }) {
  const [filter, setFilter] = useState("all");
  const [lastRead, setLastRead] = useState(() => Number(localStorage.getItem("khaja-notif-read") ?? 0));
  const lowStock = ws.ingredients.filter((i) => i.stockQty <= i.threshold);
  const items = [
    ...ws.auditLogs.map((a) => {
      const meta = NOTIF_LABELS[a.action] ?? { label: titleCase(a.action.replace(/[._]/g, " ")), kind: "system", icon: "•" };
      let detail = a.detail.replace(/_/g, " ");
      if (a.action === "waiter.call") {
        const table = ws.tables.find((x) => x.id === a.detail);
        detail = table ? `Table ${table.name.replace(/^T(?=\d)/i, "")} needs a waiter` : a.detail.startsWith("Table") ? `${a.detail} needs a waiter` : "A guest needs a waiter";
      }
      return { id: a.id, ...meta, label: a.action === "waiter.call" ? "Waiter called" : meta.label, detail, actor: a.actorName, at: a.createdAt };
    }),
    ...lowStock.map((i) => ({
      id: `low-${i.id}`, label: "Low stock alert", kind: "system", icon: "⚠️",
      detail: `${i.name}: ${i.stockQty} ${i.unit} left (min ${i.threshold})`, actor: "Inventory", at: Date.now(),
    })),
  ].sort((a, b) => b.at - a.at);
  const unread = items.filter((i) => i.at > lastRead).length;
  const visible = items.filter((i) =>
    filter === "all" ? true : filter === "unread" ? i.at > lastRead : i.kind === filter);
  const markAllRead = () => {
    const now = Date.now();
    localStorage.setItem("khaja-notif-read", String(now));
    setLastRead(now);
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1">
          <h2 className="flex items-center gap-2 text-2xl font-extrabold"><Bell className="text-[var(--accent)]" /> Notifications</h2>
          <p className="mt-0.5 text-sm text-[var(--dim)]">{unread ? `${unread} unread` : "All caught up"} · orders, waiter calls and system alerts.</p>
        </div>
        <button type="button" className="btn btn-ghost" onClick={markAllRead}>Mark all read</button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {[["all", "All"], ["unread", "Unread"], ["orders", "Orders"], ["waiter", "Waiter Calls"], ["system", "System"]].map(([id, label]) => (
          <button key={id} type="button" onClick={() => setFilter(id ?? "all")}
            className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ${filter === id ? "bg-[var(--accent)] text-white" : "border border-[var(--border)] bg-white text-[var(--dim)]"}`}>
            {label}
          </button>
        ))}
      </div>
      {visible.length ? (
        <div className="card divide-y divide-[var(--border)]">
          {visible.slice(0, 100).map((n) => (
            <div key={n.id} className="flex items-start gap-3 px-4 py-3.5 text-sm">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--mint)] text-lg">{n.icon}</span>
              <div className="min-w-0 flex-1">
                <p className="font-bold">{n.label}{n.detail ? <span className="font-medium text-[var(--dim)]"> — {n.detail}</span> : null}</p>
                <p className="text-xs text-[var(--dim)]">{n.actor} · {fmtDateTime(n.at)}</p>
              </div>
              {n.at > lastRead && <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--accent)]" aria-label="Unread" />}
            </div>
          ))}
        </div>
      ) : <Empty title="No notifications" hint="New orders, waiter calls, payments and low-stock alerts will appear here." />}
    </div>
  );
}
