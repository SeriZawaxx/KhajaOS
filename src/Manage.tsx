import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Download, Pencil, Plus, Trash2 } from "lucide-react";
import { api } from "./api";
import {
  Empty, Field, Modal, ROLE_LABELS, StatusChip, dayKey, downloadCsv, fmtDate, fmtDateTime, npr, startOfDay, titleCase,
  type Mutate, type Workspace,
} from "./ui";

type Run = (op: string, payload: Record<string, unknown>, msg: string) => Promise<void>;
function useRun(mutate: Mutate, notify: (m: string) => void, setError: (m: string) => void): Run {
  return async (op, payload, msg) => {
    try { await mutate(op, payload); notify(msg); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); }
  };
}
function ErrorBar({ error }: { error: string }) {
  return error ? <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-[var(--danger)]">{error}</p> : null;
}

export function Inventory({ ws, mutate, notify }: { ws: Workspace; mutate: Mutate; notify: (m: string) => void }) {
  const [error, setError] = useState("");
  const run = useRun(mutate, notify, setError);
  const [ingForm, setIngForm] = useState<Record<string, string> | null>(null);
  const [supForm, setSupForm] = useState<Record<string, string> | null>(null);
  const [adjust, setAdjust] = useState<{ id: string; name: string; type: string; qty: string; note: string } | null>(null);
  const [purchase, setPurchase] = useState({ ingredientId: "", supplierId: "", qty: "", totalNpr: "", note: "" });
  const [recipeItem, setRecipeItem] = useState("");
  const [recipeLines, setRecipeLines] = useState<{ ingredientId: string; qty: string }[]>([]);
  const valuation = ws.ingredients.reduce((t, i) => t + i.stockQty * i.costPaisa, 0);
  const low = ws.ingredients.filter((i) => i.stockQty <= i.threshold);
  const openRecipe = (itemId: string) => {
    setRecipeItem(itemId);
    setRecipeLines(ws.recipes.filter((r) => r.menuItemId === itemId).map((r) => ({ ingredientId: r.ingredientId, qty: String(r.qty) })));
  };
  return (
    <div className="space-y-5">
      <ErrorBar error={error} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[["Stock items", String(ws.ingredients.length)], ["Inventory valuation", npr(Math.round(valuation))],
          ["Low-stock alerts", String(low.length)], ["Purchases recorded", String(ws.purchases.length)]].map(([label, value]) => (
          <div key={label} className="card p-4"><p className="tnum text-xl font-extrabold">{value}</p><p className="text-xs font-medium text-[var(--dim)]">{label}</p></div>
        ))}
      </div>
      {low.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">
          <AlertTriangle size={17} /> Low stock: {low.map((i) => `${i.name} (${i.stockQty} ${i.unit})`).join(" · ")}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" onClick={() => setIngForm({ id: "", name: "", unit: "kg", stockQty: "0", threshold: "0", costNpr: "0", supplierId: "" })}><Plus size={16} /> Add ingredient</button>
        <button type="button" className="btn btn-ghost" onClick={() => setSupForm({ id: "", name: "", phone: "", email: "", address: "" })}><Plus size={16} /> Add supplier</button>
      </div>

      <section className="card overflow-hidden">
        <h3 className="px-5 pt-4 font-extrabold">Ingredients & stock</h3>
        <div className="divide-y divide-[var(--border)]">
          {ws.ingredients.map((i) => (
            <div key={i.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
              <div className="min-w-36 flex-1">
                <p className="font-bold">{i.name} {i.stockQty <= i.threshold && <span className="chip bg-amber-50 text-amber-700">Low</span>}</p>
                <p className="text-xs text-[var(--dim)]">{ws.suppliers.find((s) => s.id === i.supplierId)?.name ?? "No supplier"} · cost {npr(i.costPaisa)}/{i.unit} · alert at {i.threshold} {i.unit}</p>
              </div>
              <span className="tnum font-extrabold">{i.stockQty} {i.unit}</span>
              <span className="tnum text-[var(--dim)]">{npr(Math.round(i.stockQty * i.costPaisa))}</span>
              <button type="button" className="btn btn-mint px-3 py-1.5 text-[13px]" onClick={() => setAdjust({ id: i.id, name: i.name, type: "adjustment", qty: "", note: "" })}>Adjust</button>
              <button type="button" className="btn btn-ghost px-3 py-1.5 text-[13px]" onClick={() => setAdjust({ id: i.id, name: i.name, type: "wastage", qty: "", note: "" })}>Wastage</button>
              <button type="button" aria-label={`Edit ${i.name}`} className="btn btn-ghost px-2.5" onClick={() => setIngForm({ id: i.id, name: i.name, unit: i.unit, stockQty: String(i.stockQty), threshold: String(i.threshold), costNpr: String(i.costPaisa / 100), supplierId: i.supplierId })}><Pencil size={15} /></button>
              <button type="button" aria-label={`Delete ${i.name}`} className="btn btn-danger px-2.5" onClick={() => run("ingredient.delete", { id: i.id }, "Ingredient deleted.")}><Trash2 size={15} /></button>
            </div>
          ))}
          {!ws.ingredients.length && <p className="p-6 text-sm text-[var(--dim)]">No ingredients yet. Add stock items, then link them to menu recipes for automatic deduction.</p>}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <h3 className="font-extrabold">Record purchase</h3>
          <div className="mt-3 space-y-3">
            <Field label="Ingredient">
              <select aria-label="Purchase ingredient" className="inp" value={purchase.ingredientId} onChange={(e) => setPurchase({ ...purchase, ingredientId: e.target.value })}>
                <option value="">Choose…</option>
                {ws.ingredients.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
              </select>
            </Field>
            <Field label="Supplier">
              <select aria-label="Purchase supplier" className="inp" value={purchase.supplierId} onChange={(e) => setPurchase({ ...purchase, supplierId: e.target.value })}>
                <option value="">Choose…</option>
                {ws.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Quantity"><input aria-label="Purchase quantity" type="number" step="0.01" className="inp" value={purchase.qty} onChange={(e) => setPurchase({ ...purchase, qty: e.target.value })} /></Field>
              <Field label="Total cost (NPR)"><input aria-label="Purchase total NPR" type="number" className="inp" value={purchase.totalNpr} onChange={(e) => setPurchase({ ...purchase, totalNpr: e.target.value })} /></Field>
            </div>
            <button type="button" className="btn btn-primary w-full" onClick={async () => {
              await run("purchase.create", { ingredientId: purchase.ingredientId, supplierId: purchase.supplierId, qty: parseFloat(purchase.qty || "0"), totalPaisa: Math.round(parseFloat(purchase.totalNpr || "0") * 100), note: purchase.note }, "Purchase recorded and stock updated.");
              setPurchase({ ingredientId: "", supplierId: "", qty: "", totalNpr: "", note: "" });
            }}>Record purchase</button>
          </div>
          <h4 className="mt-5 text-sm font-bold">Recent purchases</h4>
          <ul className="mt-2 space-y-1.5 text-sm">
            {ws.purchases.slice(0, 6).map((p) => (
              <li key={p.id} className="flex justify-between"><span>{ws.ingredients.find((i) => i.id === p.ingredientId)?.name ?? "Item"} · {p.qty}</span><span className="tnum font-semibold">{npr(p.totalPaisa)}</span></li>
            ))}
            {!ws.purchases.length && <li className="text-[var(--dim)]">No purchases yet.</li>}
          </ul>
        </section>

        <section className="card p-5">
          <h3 className="font-extrabold">Recipes — automatic deduction</h3>
          <p className="mt-1 text-sm text-[var(--dim)]">When an item sells, its recipe quantities are deducted from stock. Cancelling restores them.</p>
          <Field label="Menu item">
            <select aria-label="Recipe menu item" className="inp mt-3" value={recipeItem} onChange={(e) => openRecipe(e.target.value)}>
              <option value="">Choose a menu item…</option>
              {ws.items.map((i) => <option key={i.id} value={i.id}>{i.name}{ws.recipes.some((r) => r.menuItemId === i.id) ? " ✓" : ""}</option>)}
            </select>
          </Field>
          {recipeItem && (
            <div className="mt-3 space-y-2">
              {recipeLines.map((line, idx) => (
                <div key={idx} className="flex gap-2">
                  <select aria-label="Recipe ingredient" className="inp" value={line.ingredientId} onChange={(e) => setRecipeLines(recipeLines.map((l, j) => j === idx ? { ...l, ingredientId: e.target.value } : l))}>
                    <option value="">Ingredient…</option>
                    {ws.ingredients.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
                  </select>
                  <input aria-label="Recipe quantity per serving" type="number" step="0.01" className="inp w-28" placeholder="Qty" value={line.qty} onChange={(e) => setRecipeLines(recipeLines.map((l, j) => j === idx ? { ...l, qty: e.target.value } : l))} />
                  <button type="button" aria-label="Remove recipe line" className="btn btn-danger px-2.5" onClick={() => setRecipeLines(recipeLines.filter((_, j) => j !== idx))}><Trash2 size={15} /></button>
                </div>
              ))}
              <button type="button" className="btn btn-ghost" onClick={() => setRecipeLines([...recipeLines, { ingredientId: "", qty: "" }])}><Plus size={15} /> Add ingredient</button>
              <button type="button" className="btn btn-primary w-full" onClick={() => run("recipe.set", {
                menuItemId: recipeItem,
                lines: recipeLines.map((l) => ({ ingredientId: l.ingredientId, qty: parseFloat(l.qty || "0") })),
              }, "Recipe saved. Future sales will deduct stock.")}>Save recipe</button>
            </div>
          )}
          <h4 className="mt-5 text-sm font-bold">Suppliers</h4>
          <ul className="mt-2 space-y-1.5 text-sm">
            {ws.suppliers.map((s) => (
              <li key={s.id} className="flex items-center justify-between">
                <span><strong>{s.name}</strong> <span className="text-[var(--dim)]">{s.phone} {s.address}</span></span>
                <span className="flex gap-1">
                  <button type="button" aria-label={`Edit supplier ${s.name}`} className="btn btn-ghost px-2" onClick={() => setSupForm({ id: s.id, name: s.name, phone: s.phone, email: s.email, address: s.address })}><Pencil size={14} /></button>
                  <button type="button" aria-label={`Delete supplier ${s.name}`} className="btn btn-danger px-2" onClick={() => run("supplier.delete", { id: s.id }, "Supplier deleted.")}><Trash2 size={14} /></button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="card p-5">
        <h3 className="font-extrabold">Stock movement history</h3>
        <ul className="mt-3 space-y-1.5 text-sm">
          {ws.inventoryTxns.slice(0, 12).map((t) => (
            <li key={t.id} className="flex flex-wrap justify-between gap-2">
              <span>{ws.ingredients.find((i) => i.id === t.ingredientId)?.name ?? "Item"} · {titleCase(t.type)}{t.note ? ` · ${t.note}` : ""}</span>
              <span className="tnum font-semibold">{t.qty > 0 ? "+" : ""}{t.qty}</span>
              <span className="text-[var(--dim)]">{fmtDateTime(t.createdAt)}</span>
            </li>
          ))}
          {!ws.inventoryTxns.length && <li className="text-[var(--dim)]">Purchases, consumption, adjustments and wastage will appear here.</li>}
        </ul>
      </section>

      {ingForm && (
        <Modal title={ingForm.id ? "Edit ingredient" : "Add ingredient"} onClose={() => setIngForm(null)}>
          <div className="space-y-3">
            <Field label="Name"><input aria-label="Ingredient name" className="inp" value={ingForm.name} onChange={(e) => setIngForm({ ...ingForm, name: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Unit">
                <select aria-label="Unit" className="inp" value={ingForm.unit} onChange={(e) => setIngForm({ ...ingForm, unit: e.target.value })}>
                  {["kg", "g", "L", "ml", "pcs", "dozen", "packet"].map((u) => <option key={u}>{u}</option>)}
                </select>
              </Field>
              <Field label="Current stock"><input aria-label="Current stock" type="number" step="0.01" className="inp" value={ingForm.stockQty} onChange={(e) => setIngForm({ ...ingForm, stockQty: e.target.value })} /></Field>
              <Field label="Low-stock threshold"><input aria-label="Low stock threshold" type="number" step="0.01" className="inp" value={ingForm.threshold} onChange={(e) => setIngForm({ ...ingForm, threshold: e.target.value })} /></Field>
              <Field label="Cost per unit (NPR)"><input aria-label="Cost per unit NPR" type="number" step="0.01" className="inp" value={ingForm.costNpr} onChange={(e) => setIngForm({ ...ingForm, costNpr: e.target.value })} /></Field>
            </div>
            <Field label="Supplier">
              <select aria-label="Ingredient supplier" className="inp" value={ingForm.supplierId} onChange={(e) => setIngForm({ ...ingForm, supplierId: e.target.value })}>
                <option value="">None</option>
                {ws.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <button type="button" className="btn btn-primary w-full" onClick={async () => {
              await run("ingredient.save", { id: ingForm.id, name: ingForm.name, unit: ingForm.unit, stockQty: parseFloat(ingForm.stockQty || "0"), threshold: parseFloat(ingForm.threshold || "0"), costPaisa: Math.round(parseFloat(ingForm.costNpr || "0") * 100), supplierId: ingForm.supplierId }, "Ingredient saved.");
              setIngForm(null);
            }}>Save ingredient</button>
          </div>
        </Modal>
      )}
      {supForm && (
        <Modal title={supForm.id ? "Edit supplier" : "Add supplier"} onClose={() => setSupForm(null)}>
          <div className="space-y-3">
            {(["name", "phone", "email", "address"] as const).map((k) => (
              <Field key={k} label={titleCase(k)}><input aria-label={`Supplier ${k}`} className="inp" value={supForm[k]} onChange={(e) => setSupForm({ ...supForm, [k]: e.target.value })} /></Field>
            ))}
            <button type="button" className="btn btn-primary w-full" onClick={async () => { await run("supplier.save", supForm, "Supplier saved."); setSupForm(null); }}>Save supplier</button>
          </div>
        </Modal>
      )}
      {adjust && (
        <Modal title={`${adjust.type === "wastage" ? "Record wastage" : "Adjust stock"} — ${adjust.name}`} onClose={() => setAdjust(null)}>
          <div className="space-y-3">
            <Field label={adjust.type === "wastage" ? "Quantity wasted" : "Change (+ add / − remove)"}>
              <input aria-label="Adjustment quantity" type="number" step="0.01" className="inp" value={adjust.qty} onChange={(e) => setAdjust({ ...adjust, qty: e.target.value })} />
            </Field>
            <Field label="Note"><input aria-label="Adjustment note" className="inp" value={adjust.note} onChange={(e) => setAdjust({ ...adjust, note: e.target.value })} /></Field>
            <button type="button" className="btn btn-primary w-full" onClick={async () => {
              const qty = parseFloat(adjust.qty || "0");
              await run("ingredient.adjust", { id: adjust.id, type: adjust.type, delta: adjust.type === "wastage" ? -Math.abs(qty) : qty, note: adjust.note }, "Stock updated.");
              setAdjust(null);
            }}>Save</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

const MODULES = ["dashboard", "menu", "pos", "tables", "kds", "orders", "inventory", "staff", "reports", "settings", "qr"];
export function Staff({ ws, mutate, notify }: { ws: Workspace; mutate: Mutate; notify: (m: string) => void }) {
  const [error, setError] = useState("");
  const run = useRun(mutate, notify, setError);
  const [form, setForm] = useState<{ id: string; name: string; email: string; role: string; branchId: string; password: string; permissions: string[] } | null>(null);
  const today = startOfDay();
  const waiterStats = ws.members.filter((m) => m.role === "waiter").map((m) => {
    const orders = ws.orders.filter((o) => o.waiterId === m.id && o.status === "completed");
    return { member: m, orders: orders.length, revenue: orders.reduce((t, o) => t + o.total, 0) };
  });
  return (
    <div className="space-y-5">
      <ErrorBar error={error} />
      <button type="button" className="btn btn-primary" onClick={() => setForm({ id: "", name: "", email: "", role: "waiter", branchId: ws.branches[0]?.id ?? "", password: "", permissions: [] })}><Plus size={16} /> Add employee</button>
      <section className="card overflow-hidden">
        <h3 className="px-5 pt-4 font-extrabold">Team</h3>
        <div className="divide-y divide-[var(--border)]">
          {ws.members.map((m) => {
            const openShift = ws.attendance.find((a) => a.memberId === m.id && !a.checkOut && a.checkIn >= today);
            return (
              <div key={m.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--mint)] font-extrabold text-[var(--accent-dark)]">{m.name.slice(0, 1)}</span>
                <div className="min-w-40 flex-1">
                  <p className="font-bold">{m.name}</p>
                  <p className="text-xs text-[var(--dim)]">{ROLE_LABELS[m.role] ?? m.role} · {ws.branches.find((b) => b.id === m.branchId)?.name ?? "All branches"} · {m.email || "roster only"}</p>
                  {m.permissions.length > 0 && <p className="text-xs text-[var(--dim)]">Custom: {m.permissions.join(", ")}</p>}
                </div>
                <span className={`chip ${openShift ? "bg-[var(--mint)] text-[var(--accent-dark)]" : "bg-[var(--bg)] text-[var(--dim)]"}`}>{openShift ? "On shift" : "Off shift"}</span>
                <button type="button" className="btn btn-mint px-3 py-1.5 text-[13px]" onClick={() => run("attendance.toggle", { memberId: m.id }, openShift ? `${m.name} checked out.` : `${m.name} checked in.`)}>
                  {openShift ? "Check out" : "Check in"}
                </button>
                <button type="button" aria-label={`Edit ${m.name}`} className="btn btn-ghost px-2.5" onClick={() => setForm({ id: m.id, name: m.name, email: m.email, role: m.role, branchId: m.branchId, password: "", permissions: m.permissions })}><Pencil size={15} /></button>
                {m.role !== "owner" && <button type="button" aria-label={`Remove ${m.name}`} className="btn btn-danger px-2.5" onClick={() => run("member.delete", { id: m.id }, "Employee removed.")}><Trash2 size={15} /></button>}
              </div>
            );
          })}
        </div>
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <h3 className="font-extrabold">Waiter performance</h3>
          <ul className="mt-3 space-y-2 text-sm">
            {waiterStats.map((w) => (
              <li key={w.member.id} className="flex justify-between"><span className="font-medium">{w.member.name}</span><span className="tnum">{w.orders} orders · {npr(w.revenue)}</span></li>
            ))}
            {!waiterStats.length && <li className="text-[var(--dim)]">Add waiters to see performance here.</li>}
          </ul>
          <h3 className="mt-5 font-extrabold">Attendance</h3>
          <ul className="mt-2 space-y-1.5 text-sm">
            {ws.attendance.slice(0, 8).map((a) => (
              <li key={a.id} className="flex justify-between"><span>{ws.members.find((m) => m.id === a.memberId)?.name ?? "Staff"}</span><span className="text-[var(--dim)]">{fmtDateTime(a.checkIn)} → {a.checkOut ? fmtDateTime(a.checkOut) : "on shift"}</span></li>
            ))}
            {!ws.attendance.length && <li className="text-[var(--dim)]">No attendance recorded yet.</li>}
          </ul>
        </section>
        <section className="card p-5">
          <h3 className="font-extrabold">Staff activity (audit log)</h3>
          <ul className="mt-3 space-y-2 text-sm">
            {ws.auditLogs.slice(0, 12).map((a) => (
              <li key={a.id}><span className="font-semibold">{a.actorName}</span> <span className="text-[var(--dim)]">{a.action.replace(/\./g, " · ")}{a.detail ? ` — ${a.detail}` : ""}</span>
                <span className="block text-xs text-[var(--dim)]">{fmtDateTime(a.createdAt)}</span></li>
            ))}
            {!ws.auditLogs.length && <li className="text-[var(--dim)]">Actions like payments, cancellations and menu edits are audit logged here.</li>}
          </ul>
        </section>
      </div>
      {form && (
        <Modal title={form.id ? "Edit employee" : "Add employee"} onClose={() => setForm(null)} wide>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Full name"><input aria-label="Employee name" className="inp" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Email (for login)"><input aria-label="Employee email" type="email" className="inp" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label="Role">
              <select aria-label="Employee role" className="inp" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                {["owner", "manager", "cashier", "waiter", "kitchen", "inventory"].map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
              </select>
            </Field>
            <Field label="Branch">
              <select aria-label="Employee branch" className="inp" value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })}>
                <option value="">All branches</option>
                {ws.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </Field>
            {!form.id && <Field label="Temporary password (6+ chars)"><input aria-label="Temporary password" type="text" className="inp" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>}
          </div>
          <p className="lbl mt-4">Custom permissions (leave empty to use role defaults)</p>
          <div className="flex flex-wrap gap-2">
            {MODULES.map((mod) => (
              <button key={mod} type="button" aria-pressed={form.permissions.includes(mod)}
                onClick={() => setForm({ ...form, permissions: form.permissions.includes(mod) ? form.permissions.filter((x) => x !== mod) : [...form.permissions, mod] })}
                className={`chip px-3 py-1.5 ${form.permissions.includes(mod) ? "bg-[var(--accent)] text-white" : "bg-[var(--mint)] text-[var(--accent-dark)]"}`}>{titleCase(mod)}</button>
            ))}
          </div>
          <button type="button" className="btn btn-primary mt-5 w-full" onClick={async () => { await run("member.save", { ...form }, "Employee saved."); setForm(null); }}>Save employee</button>
        </Modal>
      )}
    </div>
  );
}

export function Reports({ ws, branchId }: { ws: Workspace; branchId: string }) {
  const [range, setRange] = useState(30);
  const from = startOfDay() - (range - 1) * 86400000;
  const orders = ws.orders.filter((o) => o.createdAt >= from && (!branchId || o.branchId === branchId) && o.status !== "cancelled").sort((a, b) => b.createdAt - a.createdAt);
  const completed = orders.filter((o) => o.status === "completed" || o.status === "served" || o.paidPaisa >= o.total);
  const revenue = completed.reduce((t, o) => t + o.total, 0);
  const taxTotal = completed.reduce((t, o) => t + o.tax, 0);
  const serviceTotal = completed.reduce((t, o) => t + o.serviceCharge, 0);

  const daily = useMemo(() => {
    const map = new Map<string, { orders: number; revenue: number }>();
    for (const o of completed) {
      const k = dayKey(o.createdAt);
      const cur = map.get(k) ?? { orders: 0, revenue: 0 };
      cur.orders++; cur.revenue += o.total; map.set(k, cur);
    }
    return [...map.entries()].sort().map(([day, v]) => ({ day, ...v }));
  }, [completed]);
  const byProduct = useMemo(() => {
    const ids = new Set(completed.map((o) => o.id));
    const map = new Map<string, { qty: number; revenue: number }>();
    for (const i of ws.orderItems.filter((x) => ids.has(x.orderId))) {
      const cur = map.get(i.name) ?? { qty: 0, revenue: 0 };
      cur.qty += i.qty; cur.revenue += i.qty * i.unitPrice; map.set(i.name, cur);
    }
    return [...map.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.revenue - a.revenue);
  }, [ws.orderItems, completed]);
  const byCategory = useMemo(() => {
    const itemCat = new Map(ws.items.map((i) => [i.id, ws.categories.find((c) => c.id === i.categoryId)?.name ?? "Other"]));
    const ids = new Set(completed.map((o) => o.id));
    const map = new Map<string, number>();
    for (const i of ws.orderItems.filter((x) => ids.has(x.orderId))) {
      const cat = itemCat.get(i.menuItemId) ?? "Other";
      map.set(cat, (map.get(cat) ?? 0) + i.qty * i.unitPrice);
    }
    return [...map.entries()].map(([name, revenue]) => ({ name, revenue })).sort((a, b) => b.revenue - a.revenue);
  }, [ws.items, ws.categories, ws.orderItems, completed]);
  const byPayment = useMemo(() => {
    const map = new Map<string, { count: number; amount: number }>();
    const branchOrderIds = branchId ? new Set(ws.orders.filter((o) => o.branchId === branchId).map((o) => o.id)) : null;
    for (const p of ws.payments.filter((x) => x.createdAt >= from && (!branchOrderIds || branchOrderIds.has(x.orderId)))) {
      const cur = map.get(p.method) ?? { count: 0, amount: 0 };
      cur.count++; cur.amount += p.amountPaisa; map.set(p.method, cur);
    }
    return [...map.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.amount - a.amount);
  }, [ws.payments, from, branchId, ws.orders]);
  const byBranch = ws.branches.map((b) => {
    const rows = completed.filter((o) => o.branchId === b.id);
    return { name: b.name, orders: rows.length, revenue: rows.reduce((t, o) => t + o.total, 0) };
  });
  const byStaff = ws.members.map((m) => {
    const rows = completed.filter((o) => o.waiterId === m.id);
    return { name: m.name, role: ROLE_LABELS[m.role] ?? m.role, orders: rows.length, revenue: rows.reduce((t, o) => t + o.total, 0) };
  }).filter((r) => r.orders > 0);
  const purchasesTotal = ws.purchases.filter((p) => p.createdAt >= from).reduce((t, p) => t + p.totalPaisa, 0);
  const valuation = ws.ingredients.reduce((t, i) => t + i.stockQty * i.costPaisa, 0);
  const now = new Date();
  const monthRevenue = ws.orders.filter((o) => (o.status === "completed" || o.status === "served" || o.paidPaisa >= o.total) && new Date(o.createdAt).getMonth() === now.getMonth() && new Date(o.createdAt).getFullYear() === now.getFullYear()).reduce((t, o) => t + o.total, 0);
  const yearRevenue = ws.orders.filter((o) => (o.status === "completed" || o.status === "served" || o.paidPaisa >= o.total) && new Date(o.createdAt).getFullYear() === now.getFullYear()).reduce((t, o) => t + o.total, 0);

  const table = (title: string, head: string[], rows: (string | number)[][], file: string) => (
    <section className="card overflow-hidden">
      <div className="flex items-center justify-between px-5 pt-4">
        <h3 className="font-extrabold">{title}</h3>
        <button type="button" className="btn btn-ghost px-3 py-1.5 text-[13px]" onClick={() => downloadCsv(file, [head, ...rows])}><Download size={14} /> CSV</button>
      </div>
      <div className="overflow-x-auto p-2">
        <table className="w-full text-sm">
          <thead><tr>{head.map((h) => <th key={h} className="px-3 py-2 text-left text-xs font-semibold text-[var(--dim)]">{h}</th>)}</tr></thead>
          <tbody>
            {rows.slice(0, 15).map((r, i) => (
              <tr key={i} className="border-t border-[var(--border)]">{r.map((c, j) => <td key={j} className={`px-3 py-2 ${j > 0 ? "tnum" : "font-medium"}`}>{c}</td>)}</tr>
            ))}
            {!rows.length && <tr><td className="px-3 py-4 text-[var(--dim)]" colSpan={head.length}>No data in this period yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {[["7 days", 7], ["30 days", 30], ["90 days", 90], ["12 months", 365]].map(([label, v]) => (
          <button key={label} type="button" onClick={() => setRange(v as number)} className={`btn ${range === v ? "btn-primary" : "btn-ghost"}`}>{label}</button>
        ))}
        <button type="button" className="btn btn-ghost ml-auto" onClick={() => window.print()}>Print / save PDF</button>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[["Sales (period)", npr(revenue)], ["This month", npr(monthRevenue)], ["This year", npr(yearRevenue)],
          ["Orders (period)", String(orders.length)], ["VAT collected", npr(taxTotal)], ["Service charge", npr(serviceTotal)],
          ["Purchases (period)", npr(purchasesTotal)], ["Inventory valuation", npr(Math.round(valuation))]].map(([label, value]) => (
          <div key={label} className="card p-4"><p className="tnum text-xl font-extrabold">{value}</p><p className="text-xs font-medium text-[var(--dim)]">{label}</p></div>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        {table("Daily sales", ["Day", "Orders", "Revenue"], daily.map((d) => [d.day, d.orders, npr(d.revenue)]), "khajaos-daily-sales.csv")}
        {table("Product performance", ["Product", "Qty sold", "Revenue"], byProduct.map((p) => [p.name, p.qty, npr(p.revenue)]), "khajaos-products.csv")}
        {table("Category performance", ["Category", "Revenue"], byCategory.map((c) => [c.name, npr(c.revenue)]), "khajaos-categories.csv")}
        {table("Payment report", ["Method", "Payments", "Amount"], byPayment.map((p) => [p.name, p.count, npr(p.amount)]), "khajaos-payments.csv")}
        {table("Tax report", ["Component", "Amount"], [["VAT collected", npr(taxTotal)], ["Service charge", npr(serviceTotal)], ["Gross sales", npr(revenue)]], "khajaos-tax.csv")}
        {table("Branch comparison", ["Branch", "Orders", "Revenue"], byBranch.map((b) => [b.name, b.orders, npr(b.revenue)]), "khajaos-branches.csv")}
        {table("Staff performance", ["Staff", "Role", "Orders", "Revenue"], byStaff.map((s) => [s.name, s.role, s.orders, npr(s.revenue)]), "khajaos-staff.csv")}
        {table("Inventory report", ["Ingredient", "Stock", "Threshold", "Value"],
          ws.ingredients.map((i) => [i.name, `${i.stockQty} ${i.unit}`, `${i.threshold} ${i.unit}`, npr(Math.round(i.stockQty * i.costPaisa))]), "khajaos-inventory.csv")}
        {table("Purchase report", ["Date", "Ingredient", "Qty", "Cost"],
          ws.purchases.filter((p) => p.createdAt >= from).map((p) => [fmtDate(p.createdAt), ws.ingredients.find((i) => i.id === p.ingredientId)?.name ?? "Item", p.qty, npr(p.totalPaisa)]), "khajaos-purchases.csv")}
        {table("Order report", ["Order", "Date", "Type", "Status", "Total"],
          orders.slice(0, 200).map((o) => [`#${o.orderNo}`, fmtDate(o.createdAt), titleCase(o.type), titleCase(o.status), npr(o.total)]), "khajaos-orders.csv")}
      </div>
    </div>
  );
}

const PREF_KEY = "khaja-prefs";
interface Prefs { fullScreen: boolean; compact: boolean; sound: boolean; autoRefresh: boolean; language: string; autoPrintKot: boolean; copies: number; printer: string }
const loadPrefs = (): Prefs => {
  try { return { fullScreen: false, compact: false, sound: localStorage.getItem("khaja-sound") !== "off", autoRefresh: true, language: "English", autoPrintKot: false, copies: 1, printer: "", ...JSON.parse(localStorage.getItem(PREF_KEY) ?? "{}") }; }
  catch { return { fullScreen: false, compact: false, sound: true, autoRefresh: true, language: "English", autoPrintKot: false, copies: 1, printer: "" }; }
};
function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div><p className="text-sm font-bold">{label}</p><p className="text-xs text-[var(--dim)]">{hint}</p></div>
      <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${checked ? "bg-[var(--accent)]" : "bg-[var(--border)]"}`}>
        <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${checked ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </div>
  );
}
const fileToDataUrl = (file: File, maxMb: number) => new Promise<string>((resolve, reject) => {
  if (file.size > maxMb * 1024 * 1024) { reject(new Error(`File is larger than ${maxMb}MB.`)); return; }
  const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(new Error("Could not read file.")); r.readAsDataURL(file);
});
function playChime(kind: "order" | "waiter") {
  const custom = localStorage.getItem(kind === "order" ? "khaja-sound-order" : "khaja-sound-waiter");
  if (custom) { void new Audio(custom).play().catch(() => undefined); return; }
  try {
    const ctx = new AudioContext();
    (kind === "order" ? [880, 1174, 880] : [660, 880]).forEach((freq, i) => {
      const osc = ctx.createOscillator(); const gain = ctx.createGain();
      osc.type = "sine"; osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.12, ctx.currentTime + i * 0.22);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.22 + 0.2);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.22); osc.stop(ctx.currentTime + i * 0.22 + 0.22);
    });
  } catch { /* best effort */ }
}

export function Settings({ ws, mutate, notify, token, onLogout }: { ws: Workspace; mutate: Mutate; notify: (m: string) => void; token?: string; onLogout?: () => void }) {
  const [error, setError] = useState("");
  const run = useRun(mutate, notify, setError);
  const r = ws.restaurant;
  const [tab, setTab] = useState<"restaurant" | "subscription" | "preferences" | "security">("restaurant");
  const [form, setForm] = useState({
    name: r?.name ?? "", city: r?.city ?? "", phone: r?.phone ?? "", email: r?.email ?? "", pan: r?.pan ?? "",
    vatRate: String(r?.vatRate ?? 13), serviceRate: String(r?.serviceRate ?? 10), publicUrl: r?.publicUrl ?? "",
    logoUrl: r?.logoUrl ?? "", website: r?.website ?? "", address: r?.address ?? "",
    paymentQrUrl: r?.paymentQrUrl ?? "", paymentMode: r?.paymentMode ?? "static",
  });
  const [branchForm, setBranchForm] = useState<{ id: string; name: string; address: string; phone: string } | null>(null);
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const [chargeVat, setChargeVat] = useState((r?.vatRate ?? 13) > 0);
  const [chargeService, setChargeService] = useState((r?.serviceRate ?? 10) > 0);
  const [taxInclusive, setTaxInclusive] = useState(!!r?.taxInclusive);
  const [requireTablePin, setRequireTablePin] = useState(r?.requireTablePin !== 0);
  const [ownerName, setOwnerName] = useState(ws.user.name);
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const currentPlan = ws.plans.find((p) => p.id === r?.planId);
  const trialDaysLeft = r?.trialEndsAt ? Math.max(0, Math.ceil((r.trialEndsAt - Date.now()) / 86400000)) : 0;

  const savePrefs = (next: Prefs) => {
    setPrefs(next);
    localStorage.setItem(PREF_KEY, JSON.stringify(next));
    localStorage.setItem("khaja-sound", next.sound ? "on" : "off");
    document.documentElement.style.fontSize = next.compact ? "14px" : "";
    if (next.fullScreen && !document.fullscreenElement) void document.documentElement.requestFullscreen().catch(() => undefined);
    if (!next.fullScreen && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  };
  const saveProfile = (msg: string) => run("restaurant.update", {
    ...form,
    vatRate: chargeVat ? parseFloat(form.vatRate || "13") : 0,
    serviceRate: chargeService ? parseFloat(form.serviceRate || "10") : 0,
    taxInclusive: taxInclusive ? 1 : 0, requireTablePin: requireTablePin ? 1 : 0,
  }, msg);
  const uploadImage = async (file: File, field: "logoUrl" | "paymentQrUrl") => {
    try { const url = await fileToDataUrl(file, 2); setForm((f) => ({ ...f, [field]: url })); notify("Image ready — press Save to apply."); }
    catch (e) { setError(e instanceof Error ? e.message : "Upload failed."); }
  };
  const uploadSound = async (file: File, kind: "order" | "waiter") => {
    try {
      const url = await fileToDataUrl(file, 1);
      localStorage.setItem(kind === "order" ? "khaja-sound-order" : "khaja-sound-waiter", url);
      notify("Custom sound saved on this device.");
    } catch (e) { setError(e instanceof Error ? e.message : "Upload failed."); }
  };
  const testKot = () => {
    const w = window.open("", "_blank", "width=420,height=520");
    if (!w) return;
    w.document.write(`<!doctype html><html><head><title>Test KOT</title><style>body{font-family:ui-monospace,monospace;margin:16px}h1{text-align:center;font-size:18px}</style></head><body><h1>KOT / BOT — TEST</h1><p>${r?.name ?? "KhajaOS"} · ${new Date().toLocaleString()}</p><p><strong>1 × Test Item</strong> · Kitchen</p><p>Printer: ${prefs.printer || "default"} · Copies: ${prefs.copies}</p><script>window.onload=()=>window.print()<\/script></body></html>`);
    w.document.close();
  };

  const tabs = [
    { id: "restaurant" as const, label: "Restaurant" },
    { id: "subscription" as const, label: "Subscription" },
    { id: "preferences" as const, label: "Preferences" },
    { id: "security" as const, label: "Security" },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-extrabold">Settings</h2>
        <p className="mt-0.5 text-sm text-[var(--dim)]">Manage your restaurant and account settings.</p>
      </div>
      <ErrorBar error={error} />
      <div className="card flex flex-wrap gap-1 p-1.5">
        {tabs.map((t) => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)}
            className={`rounded-xl px-4 py-2 text-sm font-bold ${tab === t.id ? "bg-[var(--mint)] text-[var(--accent-dark)]" : "text-[var(--dim)] hover:bg-[var(--bg)]"}`}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === "restaurant" && (
        <>
          <section className="card p-5">
            <h3 className="font-extrabold">Restaurant Logo</h3>
            <div className="mt-4 flex items-center gap-4">
              <div className="relative">
                {form.logoUrl
                  ? <img src={form.logoUrl} alt="Restaurant logo" className="h-20 w-20 rounded-full object-cover" />
                  : <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[var(--accent)] text-3xl font-extrabold text-white">{(form.name || "R").slice(0, 1)}</div>}
                <label className="absolute -bottom-1 -right-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-[var(--accent-dark)] text-white" aria-label="Upload logo">
                  <Plus size={15} />
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label="Logo file" onChange={(e) => e.target.files?.[0] && void uploadImage(e.target.files[0], "logoUrl")} />
                </label>
              </div>
              <div>
                <p className="font-bold">Upload logo</p>
                <p className="text-sm text-[var(--dim)]">This logo appears on the customer menu page. PNG, JPG or WebP, max 2MB.</p>
              </div>
            </div>
          </section>

          <section className="card p-5">
            <h3 className="font-extrabold">Restaurant Details</h3>
            <p className="text-sm text-[var(--dim)]">Public menu code: <strong className="text-[var(--accent-dark)]">{r?.slug}</strong>{r?.isDemo ? " · Demo restaurant" : ""}</p>
            <div className="mt-4 space-y-3">
              <Field label="Restaurant Name"><input aria-label="Restaurant Name" className="inp" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
              <Field label="Restaurant Email"><input aria-label="Restaurant Email" className="inp" placeholder="restaurant@example.com" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
              <Field label="Restaurant Phone *"><input aria-label="Restaurant Phone" className="inp" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
              <Field label="Website"><input aria-label="Website" className="inp" placeholder="https://yourrestaurant.com" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} /></Field>
              <Field label="Restaurant Address"><textarea aria-label="Restaurant Address" className="inp" rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="City"><input aria-label="City" className="inp" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></Field>
                <Field label="PAN / VAT number"><input aria-label="PAN" className="inp" value={form.pan} onChange={(e) => setForm({ ...form, pan: e.target.value })} /></Field>
                <Field label="Public menu URL"><input aria-label="Public menu URL" className="inp" placeholder="https://khajaos.vercel.app" value={form.publicUrl} onChange={(e) => setForm({ ...form, publicUrl: e.target.value })} /></Field>
              </div>
            </div>
            <button type="button" className="btn btn-primary mt-4" onClick={() => void saveProfile("Restaurant details saved.")}>Save Details</button>
            <p className="mt-3 text-xs text-[var(--dim)]">VAT/PAN invoice fields are prepared for future IRD/CBMS integration. KhajaOS does not claim regulatory certification.</p>
          </section>

          <section className="card p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold">Payment Configuration</h3>
              <span className="chip bg-[var(--mint)] font-bold text-[var(--accent-dark)]">{form.paymentMode === "static" ? "STATIC QR" : "DYNAMIC QR"}</span>
            </div>
            <p className="mt-1 text-sm text-[var(--dim)]">Choose how customers pay their bill. You can switch modes anytime.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <button type="button" onClick={() => setForm({ ...form, paymentMode: "static" })}
                className={`rounded-2xl border-2 p-4 text-left ${form.paymentMode === "static" ? "border-[var(--accent)] bg-[var(--mint)]/40" : "border-[var(--border)]"}`}>
                <p className="font-extrabold">◎ Static QR</p>
                <p className="mt-1 text-sm text-[var(--dim)]">Upload a fixed merchant QR. Customers scan and pay; staff confirm manually.</p>
              </button>
              <button type="button" onClick={() => setForm({ ...form, paymentMode: "dynamic" })}
                className={`rounded-2xl border-2 p-4 text-left ${form.paymentMode === "dynamic" ? "border-[var(--accent)] bg-[var(--mint)]/40" : "border-[var(--border)]"}`}>
                <p className="font-extrabold">⚡ Dynamic QR API</p>
                <p className="mt-1 text-sm text-[var(--dim)]">Generate a QR with the exact bill amount and order reference via a payment provider. Needs merchant API credentials — until connected, bills use the static QR.</p>
              </button>
            </div>
            <p className="mt-4 text-sm text-[var(--dim)]">Upload your eSewa, Khalti, FonePay or bank merchant QR. It will be shown on every order's bill and in the guest QR Pay popup, with the order amount printed above it so the customer can scan and pay.</p>
            <div className="mt-3 flex flex-wrap items-start gap-4">
              <div className="flex h-36 w-36 items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border)] bg-[var(--bg)] p-2 text-center">
                {form.paymentQrUrl
                  ? <img src={form.paymentQrUrl} alt="Merchant payment QR" className="max-h-full max-w-full rounded-lg object-contain" />
                  : <span className="text-xs text-[var(--dim)]">No QR uploaded yet</span>}
              </div>
              <div className="space-y-2">
                <label className="btn btn-primary cursor-pointer">
                  Upload QR
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label="Payment QR file" onChange={(e) => e.target.files?.[0] && void uploadImage(e.target.files[0], "paymentQrUrl")} />
                </label>
                <p className="max-w-sm text-xs text-[var(--dim)]">Admin password required for any QR change in production. PNG, JPG, GIF or WebP. Max 2MB. Use a screenshot of your merchant QR.</p>
                {form.paymentQrUrl && <button type="button" className="btn btn-danger px-3 py-1.5 text-[13px]" onClick={() => setForm({ ...form, paymentQrUrl: "" })}>Remove QR</button>}
              </div>
            </div>
            <div className="mt-5 flex justify-end">
              <button type="button" className="btn btn-primary px-5 py-2.5" onClick={() => void saveProfile("Payment settings saved.")}>Save Payment Settings</button>
            </div>
          </section>

          <section className="card p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold">Branches</h3>
              <button type="button" className="btn btn-ghost" onClick={() => setBranchForm({ id: "", name: "", address: "", phone: "" })}><Plus size={15} /> Add branch</button>
            </div>
            <ul className="mt-3 divide-y divide-[var(--border)]">
              {ws.branches.map((b) => (
                <li key={b.id} className="flex items-center justify-between py-3 text-sm">
                  <span><strong>{b.name}</strong> <span className="text-[var(--dim)]">{b.address} {b.phone}</span></span>
                  <span className="flex gap-1">
                    <button type="button" aria-label={`Edit branch ${b.name}`} className="btn btn-ghost px-2.5" onClick={() => setBranchForm(b)}><Pencil size={15} /></button>
                    <button type="button" aria-label={`Delete branch ${b.name}`} className="btn btn-danger px-2.5" onClick={() => run("branch.delete", { id: b.id }, "Branch deleted.")}><Trash2 size={15} /></button>
                  </span>
                </li>
              ))}
            </ul>
            {currentPlan && <p className="text-sm text-[var(--dim)]">Your {currentPlan.name} plan includes up to {currentPlan.branchLimit} branch(es).</p>}
          </section>

          <section className="card p-5">
            <h3 className="font-extrabold">Customer feedback</h3>
            <ul className="mt-3 space-y-2.5 text-sm">
              {ws.feedback.slice(0, 10).map((f) => (
                <li key={f.id}><span className="font-bold text-[var(--warn)]">{"★".repeat(f.rating)}{"☆".repeat(5 - f.rating)}</span> <strong>{f.name}</strong> <span className="text-[var(--dim)]">{f.comment} · {fmtDate(f.createdAt)}</span></li>
              ))}
              {!ws.feedback.length && <li className="text-[var(--dim)]">Guest ratings from QR ordering will appear here.</li>}
            </ul>
          </section>
        </>
      )}

      {tab === "subscription" && (
        <>
          <section className="card p-5">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent)] text-2xl text-white">👑</div>
              <div>
                <p className="flex items-center gap-2 text-lg font-extrabold">
                  {r?.subscriptionStatus === "trial" ? "Free Trial" : currentPlan?.name ?? "No plan"}
                  <span className="chip bg-amber-50 font-bold text-amber-700">{titleCase(r?.subscriptionStatus ?? "trial")}</span>
                </p>
                <p className="text-sm text-[var(--dim)]">
                  {r?.subscriptionStatus === "trial"
                    ? `${currentPlan?.trialDays ?? 14}-day trial to explore core features`
                    : `${currentPlan?.name ?? ""} plan · ${currentPlan?.pricePaisa ? `${npr(currentPlan.pricePaisa)}/${currentPlan.period}` : "Custom pricing"}`}
                </p>
                {r?.trialEndsAt ? <p className="text-sm font-semibold text-amber-700">⏳ {trialDaysLeft} days remaining{r?.subscriptionStatus === "trial" ? " in trial" : ""} · until {fmtDate(r.trialEndsAt)}</p> : null}
              </div>
            </div>
          </section>
          <section className="card p-5">
            <h3 className="font-extrabold">Plan Features</h3>
            <ul className="mt-2 divide-y divide-[var(--border)]">
              {(currentPlan?.features ?? []).map((f) => (
                <li key={f} className="flex items-center gap-2.5 py-3 text-sm font-medium">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent)] text-[11px] font-bold text-white">✓</span> {f}
                </li>
              ))}
              <li className="flex items-center gap-2.5 py-3 text-sm font-medium"><span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent)] text-[11px] font-bold text-white">✓</span> Up to {ws.tables.length} Tables set up · {currentPlan?.branchLimit ?? 1} branch(es)</li>
              <li className="flex items-center gap-2.5 py-3 text-sm font-medium"><span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent)] text-[11px] font-bold text-white">✓</span> {ws.items.length} Dishes on menu</li>
            </ul>
          </section>
          <section className="card p-5" data-choose-plan>
            <h3 className="font-extrabold">Choose a Plan</h3>
            <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              {ws.plans.map((plan) => (
                <div key={plan.id} className={`rounded-2xl border p-4 ${plan.id === r?.planId ? "border-[var(--accent)]" : "border-[var(--border)]"}`}>
                  <p className="font-extrabold">{plan.name}</p>
                  <p className="tnum mt-1 text-xl font-extrabold">{plan.pricePaisa ? npr(plan.pricePaisa) : "Custom"}<span className="text-sm font-medium text-[var(--dim)]">{plan.pricePaisa ? `/${plan.period}` : ""}</span></p>
                  <ul className="mt-2 space-y-1 text-[13px] text-[var(--dim)]">{plan.features.map((f) => <li key={f}>✓ {f}</li>)}</ul>
                  <button type="button" disabled={plan.id === r?.planId} className={`btn mt-3 w-full ${plan.id === r?.planId ? "btn-ghost" : "btn-primary"}`}
                    onClick={() => run("subscription.choose", { planId: plan.id }, `${plan.name} selected. Payment is due via eSewa/Khalti/Fonepay once gateway billing is enabled — nothing was charged.`)}>
                    {plan.id === r?.planId ? "Current plan" : "Choose plan"}
                  </button>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-[var(--dim)]">eSewa, Khalti and Fonepay gateway billing architecture is prepared. Until merchant integration is live, plan changes never simulate a successful payment — the KhajaOS team records payments actually received.</p>
            <h4 className="mt-5 text-sm font-bold">Billing history</h4>
            <ul className="mt-2 space-y-1.5 text-sm">
              {ws.subscriptions.map((s) => (
                <li key={s.id} className="flex flex-wrap justify-between gap-2">
                  <span>{ws.plans.find((p) => p.id === s.planId)?.name ?? "Plan"} · {titleCase(s.status)}{s.method ? ` · ${s.method}` : ""}</span>
                  <span className="tnum font-semibold">{s.amountPaisa ? npr(s.amountPaisa) : "—"}</span>
                  <span className="text-[var(--dim)]">{fmtDate(s.startsAt)}{s.endsAt ? ` → ${fmtDate(s.endsAt)}` : ""}</span>
                </li>
              ))}
            </ul>
            <div className="mt-5 flex justify-end">
              <button type="button" className="btn btn-primary px-5 py-2.5" onClick={() => document.querySelector("[data-choose-plan]")?.scrollIntoView({ behavior: "smooth" })}>👑 Choose a Plan</button>
            </div>
          </section>
        </>
      )}

      {tab === "preferences" && (
        <>
          <section className="card p-5">
            <h3 className="font-extrabold">Display &amp; Behavior</h3>
            <p className="text-sm text-[var(--dim)]">Personalise how the dashboard looks and behaves. These preferences are saved on this device.</p>
            <div className="mt-2 divide-y divide-[var(--border)]">
              <Toggle label="Full Screen Mode" hint="Maximise the dashboard for a focused view." checked={prefs.fullScreen} onChange={(v) => savePrefs({ ...prefs, fullScreen: v })} />
              <Toggle label="Compact View" hint="Tighter spacing and smaller cards to fit more on screen." checked={prefs.compact} onChange={(v) => savePrefs({ ...prefs, compact: v })} />
              <Toggle label="Sound Notifications" hint="Play sounds for new orders and waiter calls." checked={prefs.sound} onChange={(v) => savePrefs({ ...prefs, sound: v })} />
              <Toggle label="Require table PIN for QR orders" hint="Guests enter the 4-digit PIN shown on their table card. The PIN rotates after every paid order, so a photographed QR cannot be reused." checked={requireTablePin} onChange={setRequireTablePin} />
              <Toggle label="Auto Refresh" hint="Refresh orders and tables automatically in the background. Applies after reload." checked={prefs.autoRefresh} onChange={(v) => savePrefs({ ...prefs, autoRefresh: v })} />
              <div className="flex items-center justify-between gap-4 py-3">
                <div><p className="text-sm font-bold">Language</p><p className="text-xs text-[var(--dim)]">Choose your dashboard language.</p></div>
                <select aria-label="Language" className="inp w-44" value={prefs.language} onChange={(e) => savePrefs({ ...prefs, language: e.target.value })}>
                  <option>English</option><option>नेपाली (Nepali)</option>
                </select>
              </div>
            </div>
            <button type="button" className="btn btn-primary mt-3" onClick={() => void saveProfile("Preferences saved.")}>Save Preferences</button>
          </section>

          <section className="card p-5">
            <h3 className="font-extrabold">Ticket Printing (KOT &amp; BOT)</h3>
            <div className="mt-2 divide-y divide-[var(--border)]">
              <Toggle label="Auto-print KOT & BOT on new order" hint="Prints the kitchen (KOT) and bar (BOT) tickets automatically when an order comes in on this device. A station with no items is skipped, so no blank paper." checked={prefs.autoPrintKot} onChange={(v) => savePrefs({ ...prefs, autoPrintKot: v })} />
              <div className="flex items-center justify-between gap-4 py-3">
                <div><p className="text-sm font-bold">Copies per ticket</p><p className="text-xs text-[var(--dim)]">Number of KOT/BOT copies to print for each new order.</p></div>
                <input aria-label="Copies per ticket" type="number" min="1" max="5" className="inp w-24" value={prefs.copies} onChange={(e) => savePrefs({ ...prefs, copies: Math.max(1, Math.min(5, parseInt(e.target.value || "1", 10))) })} />
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <div><p className="text-sm font-bold">Ticket printer (this device)</p><p className="text-xs text-[var(--dim)]">Name of the printer tickets go to. Use “Select printer” to choose it in the browser's print dialog. For no-popup auto-printing, also set it as this device's default printer.</p></div>
                <input aria-label="Ticket printer" className="inp w-48" placeholder="e.g. Kitchen 80mm" value={prefs.printer} onChange={(e) => savePrefs({ ...prefs, printer: e.target.value })} />
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-ghost" onClick={testKot}>Select printer</button>
              <button type="button" className="btn btn-ghost" onClick={testKot}>Print test KOT</button>
              <span className="text-xs text-[var(--dim)]">Opens the 80mm kitchen ticket and the print dialog.</span>
            </div>
          </section>

          <section className="card p-5">
            <h3 className="font-extrabold">Tax &amp; Service Charge</h3>
            <div className="mt-2 divide-y divide-[var(--border)]">
              <Toggle label="Charge VAT" hint="Add VAT to the bill when settling payment." checked={chargeVat} onChange={setChargeVat} />
              <div className="flex items-center justify-between gap-4 py-3">
                <div><p className="text-sm font-bold">VAT rate (%)</p><p className="text-xs text-[var(--dim)]">e.g. 13 for Nepal VAT.</p></div>
                <input aria-label="VAT rate" type="number" step="0.1" className="inp w-28" value={form.vatRate} onChange={(e) => setForm({ ...form, vatRate: e.target.value })} />
              </div>
              <Toggle label="Charge Service Charge" hint="Add a service charge to the bill when settling payment." checked={chargeService} onChange={setChargeService} />
              <div className="flex items-center justify-between gap-4 py-3">
                <div><p className="text-sm font-bold">Service charge rate (%)</p><p className="text-xs text-[var(--dim)]">e.g. 10.</p></div>
                <input aria-label="Service charge rate" type="number" step="0.1" className="inp w-28" value={form.serviceRate} onChange={(e) => setForm({ ...form, serviceRate: e.target.value })} />
              </div>
              <Toggle label="Prices include tax (inclusive)" hint="On: menu prices already include VAT/service (the bill shows the tax portion). Off: tax is added on top of the bill." checked={taxInclusive} onChange={setTaxInclusive} />
            </div>
            <button type="button" className="btn btn-primary mt-4" onClick={() => void saveProfile("Tax and service charge settings saved.")}>Save Tax Settings</button>
          </section>

          {(["order", "waiter"] as const).map((kind) => (
            <section key={kind} className="card p-5">
              <h3 className="font-extrabold">{kind === "order" ? "Notification Sound" : "Waiter Call Sound"}</h3>
              <p className="mt-1 text-sm text-[var(--dim)]">
                {kind === "order" ? "Plays when a new order or system notification arrives." : "Plays when a customer presses the waiter-call button at a table."} Defaults to the built-in sound; upload an .mp3/.wav to override.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button type="button" className="btn btn-ghost" onClick={() => playChime(kind)}>▶ Preview</button>
                <label className="btn btn-ghost cursor-pointer">
                  Upload custom
                  <input type="file" accept="audio/mpeg,audio/wav,audio/x-wav" className="hidden" aria-label={`Upload ${kind} sound`} onChange={(e) => e.target.files?.[0] && void uploadSound(e.target.files[0], kind)} />
                </label>
                <button type="button" className="btn btn-ghost" onClick={() => { localStorage.removeItem(kind === "order" ? "khaja-sound-order" : "khaja-sound-waiter"); notify("Built-in sound restored."); }}>Use default</button>
                <span className="text-xs text-[var(--dim)]">Using: {localStorage.getItem(kind === "order" ? "khaja-sound-order" : "khaja-sound-waiter") ? "custom" : "default"}</span>
              </div>
            </section>
          ))}
        </>
      )}

      {tab === "security" && (
        <>
          <section className="card p-5">
            <h3 className="font-extrabold">Account</h3>
            <div className="mt-4 space-y-3">
              <Field label="Owner Name *"><input aria-label="Owner Name" className="inp" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} /></Field>
              <Field label="Login Email"><input aria-label="Login Email" className="inp" value={ws.user.email} disabled /></Field>
              <p className="text-xs text-[var(--dim)]">Your login email can't be changed.</p>
            </div>
            <button type="button" className="btn btn-primary mt-4" onClick={async () => {
              try { await api.updateAccountName({ token, name: ownerName }); notify("Account name saved."); }
              catch (e) { setError(e instanceof Error ? e.message : "Could not save name."); }
            }}>Save Account</button>
          </section>

          <section className="card p-5">
            <h3 className="font-extrabold">Change Password</h3>
            <div className="mt-4 space-y-3">
              <Field label="Current Password"><input aria-label="Current Password" type="password" className="inp" placeholder="Enter current password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>
              <Field label="New Password"><input aria-label="New Password" type="password" className="inp" placeholder="Enter new password (min 8 characters)" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></Field>
              <Field label="Confirm New Password"><input aria-label="Confirm New Password" type="password" className="inp" placeholder="Confirm new password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></Field>
            </div>
            <button type="button" className="btn btn-primary mt-4" onClick={async () => {
              if (pw.next !== pw.confirm) { setError("New passwords do not match."); return; }
              try { await api.changePassword({ token, currentPassword: pw.current, newPassword: pw.next }); setPw({ current: "", next: "", confirm: "" }); notify("Password changed."); }
              catch (e) { setError(e instanceof Error ? e.message : "Could not change password."); }
            }}>Change Password</button>
          </section>

          <section className="card p-5">
            <h3 className="font-extrabold">Forgot Password</h3>
            <p className="mt-1 text-sm text-[var(--dim)]">If you've forgotten your current password, we'll send a password reset link to your registered email address. You can then set a new password from that link.</p>
            <div className="mt-4 flex justify-end">
              <button type="button" className="btn btn-primary px-5 py-2.5" onClick={() => notify("Email reset links are not enabled yet — use Change Password above, or contact KhajaOS support to reset your password.")}>Send Reset Link</button>
            </div>
          </section>

          <section className="card p-5">
            <h3 className="font-extrabold">Session</h3>
            <p className="mt-1 text-sm text-[var(--dim)]">Sign out of your dashboard on this device.</p>
            <button type="button" className="btn mt-4 px-5 py-2.5 font-bold text-white" style={{ background: "var(--danger)" }} onClick={() => onLogout?.()}>Logout</button>
          </section>
        </>
      )}

      {branchForm && (
        <Modal title={branchForm.id ? "Edit branch" : "Add branch"} onClose={() => setBranchForm(null)}>
          <div className="space-y-3">
            {(["name", "address", "phone"] as const).map((k) => (
              <Field key={k} label={titleCase(k)}><input aria-label={`Branch ${k}`} className="inp" value={branchForm[k]} onChange={(e) => setBranchForm({ ...branchForm, [k]: e.target.value })} /></Field>
            ))}
            <button type="button" className="btn btn-primary w-full" onClick={async () => { await run("branch.save", branchForm, "Branch saved."); setBranchForm(null); }}>Save branch</button>
          </div>
        </Modal>
      )}
    </div>
  );
}


interface AdminData {
  restaurants: { id: string; name: string; slug: string; city: string; status: string; planId: string; subscriptionStatus: string; isDemo: number; createdAt: number }[];
  plans: { id: string; name: string; pricePaisa: number; period: string; features: string[]; trialDays: number; branchLimit: number; sort: number }[];
  subscriptions: { id: string; restaurantId: string; planId: string; status: string; amountPaisa: number; method: string; startsAt: number; endsAt: number }[];
  support: { id: string; name: string; email: string; restaurant: string; message: string; status: string; createdAt: number }[];
  counts: { users: number; members: number; orders: number; branches: number };
  ordersByRestaurant: { id: string; orders: number }[];
}
export function Admin({ token, mutate, notify }: { token: string; mutate: Mutate; notify: (m: string) => void }) {
  const [error, setError] = useState("");
  const run = useRun(mutate, notify, setError);
  const admin = useQuery({ queryKey: ["admin", token], queryFn: async () => (await api.getAdmin({ token })) as AdminData });
  const [planForm, setPlanForm] = useState<{ id: string; name: string; priceNpr: string; trialDays: string; branchLimit: string; features: string; sort: string } | null>(null);
  const [record, setRecord] = useState<{ restaurantId: string; planId: string; amountNpr: string; method: string } | null>(null);
  const data = admin.data;
  if (admin.isPending) return <p className="p-6 text-[var(--dim)]">Loading platform data…</p>;
  if (admin.error || !data) return <Empty title="Platform admin unavailable" hint={admin.error instanceof Error ? admin.error.message : "Super admin access is required."} />;
  const activeSubs = data.restaurants.filter((r) => r.subscriptionStatus === "active");
  const mrr = activeSubs.reduce((t, r) => t + (data.plans.find((p) => p.id === r.planId)?.pricePaisa ?? 0), 0);
  const stats: [string, string][] = [
    ["Registered restaurants", String(data.restaurants.length)],
    ["Active subscriptions", String(activeSubs.length)],
    ["Trial accounts", String(data.restaurants.filter((r) => r.subscriptionStatus === "trial").length)],
    ["Total branches", String(data.counts.branches)],
    ["Monthly recurring revenue", npr(mrr)],
    ["Platform users", String(data.counts.users)],
    ["Staff members", String(data.counts.members)],
    ["Orders processed", String(data.counts.orders)],
  ];
  return (
    <div className="space-y-5">
      <ErrorBar error={error} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(([label, value]) => (
          <div key={label} className="card p-4"><p className="tnum text-xl font-extrabold">{value}</p><p className="text-xs font-medium text-[var(--dim)]">{label}</p></div>
        ))}
      </div>
      <section className="card overflow-hidden">
        <h3 className="px-5 pt-4 font-extrabold">Restaurants</h3>
        <div className="divide-y divide-[var(--border)]">
          {data.restaurants.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
              <div className="min-w-44 flex-1">
                <p className="font-bold">{r.name} {r.isDemo ? <span className="chip bg-[var(--mint)] text-[var(--accent-dark)]">Demo</span> : null}</p>
                <p className="text-xs text-[var(--dim)]">{r.slug} · {r.city} · joined {fmtDate(r.createdAt)} · {data.ordersByRestaurant.find((o) => o.id === r.id)?.orders ?? 0} orders</p>
              </div>
              <span>{data.plans.find((p) => p.id === r.planId)?.name ?? "No plan"}</span>
              <StatusChip status={r.subscriptionStatus} />
              <StatusChip status={r.status} />
              <button type="button" className="btn btn-mint px-3 py-1.5 text-[13px]" onClick={() => setRecord({ restaurantId: r.id, planId: r.planId, amountNpr: String((data.plans.find((p) => p.id === r.planId)?.pricePaisa ?? 0) / 100), method: "Bank transfer" })}>Record payment</button>
              <button type="button" className={`btn px-3 py-1.5 text-[13px] ${r.status === "suspended" ? "btn-primary" : "btn-danger"}`}
                onClick={() => run("admin.restaurantStatus", { id: r.id, status: r.status === "suspended" ? "active" : "suspended" }, r.status === "suspended" ? "Restaurant reactivated." : "Restaurant suspended.")}>
                {r.status === "suspended" ? "Reactivate" : "Suspend"}
              </button>
            </div>
          ))}
        </div>
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-extrabold">Subscription plans</h3>
            <button type="button" className="btn btn-ghost" onClick={() => setPlanForm({ id: "", name: "", priceNpr: "", trialDays: "14", branchLimit: "1", features: "", sort: String(data.plans.length) })}><Plus size={15} /> New plan</button>
          </div>
          <ul className="mt-3 space-y-2.5 text-sm">
            {data.plans.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2">
                <span><strong>{p.name}</strong> <span className="tnum text-[var(--dim)]">{p.pricePaisa ? `${npr(p.pricePaisa)}/${p.period}` : "Custom"} · {p.trialDays}d trial · {p.branchLimit} branches</span></span>
                <span className="flex gap-1">
                  <button type="button" aria-label={`Edit plan ${p.name}`} className="btn btn-ghost px-2.5" onClick={() => setPlanForm({ id: p.id, name: p.name, priceNpr: String(p.pricePaisa / 100), trialDays: String(p.trialDays), branchLimit: String(p.branchLimit), features: p.features.join("\n"), sort: String(p.sort) })}><Pencil size={15} /></button>
                  <button type="button" aria-label={`Delete plan ${p.name}`} className="btn btn-danger px-2.5" onClick={() => run("admin.planDelete", { id: p.id }, "Plan deleted.")}><Trash2 size={15} /></button>
                </span>
              </li>
            ))}
          </ul>
          <h4 className="mt-5 text-sm font-bold">Recent subscription payments</h4>
          <ul className="mt-2 space-y-1.5 text-sm">
            {data.subscriptions.slice(0, 8).map((s) => (
              <li key={s.id} className="flex flex-wrap justify-between gap-2">
                <span>{data.restaurants.find((r) => r.id === s.restaurantId)?.name ?? "Restaurant"} · {data.plans.find((p) => p.id === s.planId)?.name ?? "Plan"} · {titleCase(s.status)}{s.method ? ` · ${s.method}` : ""}</span>
                <span className="tnum font-semibold">{s.amountPaisa ? npr(s.amountPaisa) : "—"}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="card p-5">
          <h3 className="font-extrabold">Support & demo requests</h3>
          <ul className="mt-3 space-y-3 text-sm">
            {data.support.map((s) => (
              <li key={s.id} className="rounded-xl border border-[var(--border)] p-3">
                <p><strong>{s.name}</strong> <span className="text-[var(--dim)]">{s.email}{s.restaurant ? ` · ${s.restaurant}` : ""}</span></p>
                <p className="mt-1 text-[var(--dim)]">{s.message}</p>
                <div className="mt-2 flex items-center gap-2"><StatusChip status={s.status} /><span className="text-xs text-[var(--dim)]">{fmtDate(s.createdAt)}</span>
                  <button type="button" className="btn btn-mint ml-auto px-3 py-1 text-[13px]" onClick={() => run("admin.supportStatus", { id: s.id, status: s.status === "resolved" ? "open" : "resolved" }, "Request updated.")}>
                    {s.status === "resolved" ? "Reopen" : "Mark resolved"}
                  </button>
                </div>
              </li>
            ))}
            {!data.support.length && <li className="text-[var(--dim)]">Demo bookings and support requests from the landing page appear here.</li>}
          </ul>
        </section>
      </div>
      {planForm && (
        <Modal title={planForm.id ? "Edit plan" : "Create plan"} onClose={() => setPlanForm(null)}>
          <div className="space-y-3">
            <Field label="Plan name"><input aria-label="Plan name" className="inp" value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} /></Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Price NPR/mo"><input aria-label="Plan price" type="number" className="inp" value={planForm.priceNpr} onChange={(e) => setPlanForm({ ...planForm, priceNpr: e.target.value })} /></Field>
              <Field label="Trial days"><input aria-label="Trial days" type="number" className="inp" value={planForm.trialDays} onChange={(e) => setPlanForm({ ...planForm, trialDays: e.target.value })} /></Field>
              <Field label="Branch limit"><input aria-label="Branch limit" type="number" className="inp" value={planForm.branchLimit} onChange={(e) => setPlanForm({ ...planForm, branchLimit: e.target.value })} /></Field>
            </div>
            <Field label="Features (one per line)"><textarea aria-label="Plan features" className="inp" rows={5} value={planForm.features} onChange={(e) => setPlanForm({ ...planForm, features: e.target.value })} /></Field>
            <button type="button" className="btn btn-primary w-full" onClick={async () => {
              await run("admin.planSave", {
                id: planForm.id, name: planForm.name, pricePaisa: Math.round(parseFloat(planForm.priceNpr || "0") * 100),
                trialDays: parseInt(planForm.trialDays || "14", 10), branchLimit: parseInt(planForm.branchLimit || "1", 10),
                features: planForm.features.split("\n").map((f) => f.trim()).filter(Boolean), sort: parseInt(planForm.sort || "0", 10),
              }, "Plan saved.");
              setPlanForm(null);
            }}>Save plan</button>
          </div>
        </Modal>
      )}
      {record && (
        <Modal title="Record subscription payment" onClose={() => setRecord(null)}>
          <p className="text-sm text-[var(--dim)]">Only record money actually received (bank, wallet merchant account, cash). This activates the plan for 30 days.</p>
          <div className="mt-3 space-y-3">
            <Field label="Plan">
              <select aria-label="Subscription plan" className="inp" value={record.planId} onChange={(e) => setRecord({ ...record, planId: e.target.value })}>
                {data.plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
            <Field label="Amount received (NPR)"><input aria-label="Amount received" type="number" className="inp" value={record.amountNpr} onChange={(e) => setRecord({ ...record, amountNpr: e.target.value })} /></Field>
            <Field label="Method">
              <select aria-label="Payment method" className="inp" value={record.method} onChange={(e) => setRecord({ ...record, method: e.target.value })}>
                {["Bank transfer", "eSewa merchant", "Khalti merchant", "Fonepay", "Cash"].map((m) => <option key={m}>{m}</option>)}
              </select>
            </Field>
            <button type="button" className="btn btn-primary w-full" onClick={async () => {
              await run("admin.subscriptionRecord", { restaurantId: record.restaurantId, planId: record.planId, amountPaisa: Math.round(parseFloat(record.amountNpr || "0") * 100), method: record.method }, "Payment recorded and subscription activated.");
              setRecord(null);
            }}>Record & activate</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
