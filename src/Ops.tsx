import { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import { api } from "./api";
import { Armchair, ArrowRightLeft, Banknote, Bell, BellOff, CheckCircle2, ChefHat, Copy, CreditCard, Download, Eye, KeyRound, Merge, Pencil, Plus, Printer, QrCode, Receipt, RefreshCw, Search, Trash2, X } from "lucide-react";
import {
  Empty, Field, Modal, ORDER_STATUSES, StatusChip, fmtDateTime, npr, nprExact, orderTableLabel, sortByName, titleCase,
  type Mutate, type Order, type Workspace,
} from "./ui";

const PAYMENT_METHODS = ["Cash", "Card", "eSewa (recorded)", "Khalti (recorded)", "Fonepay QR (recorded)", "Bank transfer"];
type Run = (op: string, payload: Record<string, unknown>, msg: string) => Promise<void>;
function useRun(mutate: Mutate, notify: (m: string) => void, setError: (m: string) => void): Run {
  return async (op, payload, msg) => {
    try { await mutate(op, payload); notify(msg); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); }
  };
}

export const ordLabel = (orderNo: number) => `#ORD-${String(orderNo).padStart(3, "0")}`;
export const rs = (paisa: number) => `Rs${(Math.round(paisa) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function printDoc(title: string, bodyHtml: string) {
  const w = window.open("", "_blank", "width=420,height=640");
  if (!w) return;
  w.document.write(`<!doctype html><html><head><title>${title}</title><style>
    body{font-family:ui-monospace,Menlo,monospace;margin:16px;color:#111;font-size:13px}
    h1{font-size:18px;text-align:center;margin:0 0 4px}.c{text-align:center}.r{text-align:right}
    table{width:100%;border-collapse:collapse;margin:10px 0}td,th{padding:4px 2px;text-align:left}
    .tot{border-top:1px dashed #111;padding-top:8px;font-size:16px;font-weight:700;display:flex;justify-content:space-between}
    .muted{color:#555;font-size:11px}
  </style></head><body>${bodyHtml}<script>window.onload=()=>window.print()<\/script></body></html>`);
  w.document.close();
}

export const activeOrders = (ws: Workspace) => ws.orders.filter((o) => !["completed", "cancelled"].includes(o.status));

export function OrderDetail({ ws, order, run, onClose, unlockPassword = "", token, onUnlock }: { ws: Workspace; order: Order; run: Run; onClose: () => void; unlockPassword?: string; token?: string; onUnlock?: (password: string) => void }) {
  const items = ws.orderItems.filter((i) => i.orderId === order.id);
  const payments = ws.payments.filter((p) => p.orderId === order.id);
  const [payAmount, setPayAmount] = useState(String(Math.max(0, (order.total - order.paidPaisa) / 100)));
  const [method, setMethod] = useState("Cash");
  const [cancelReason, setCancelReason] = useState("");
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [unlockPw, setUnlockPw] = useState("");
  const [unlockError, setUnlockError] = useState("");
  const tableLabel = order.tableId ? orderTableLabel(ws.tables, order) : titleCase(order.type);
  const balance = Math.max(0, order.total - order.paidPaisa);
  const paid = balance === 0 && order.status !== "cancelled";
  const lastMethod = payments[payments.length - 1]?.method ?? "";
  const menuById = new Map(ws.items.map((i) => [i.id, i]));

  const printBill = () => {
    const rows = items.map((i) => `<tr><td>${i.name}${i.variant ? ` (${i.variant})` : ""}${i.addons.length ? `<br><span class="muted">+ ${i.addons.map((a) => a.name).join(", ")}</span>` : ""}</td><td>${i.qty}</td><td class="r">${(i.unitPrice / 100).toFixed(2)}</td><td class="r">${((i.unitPrice * i.qty) / 100).toFixed(2)}</td></tr>`).join("");
    printDoc(`Receipt ${ordLabel(order.orderNo)}`, `
      <h1>${ws.restaurant?.name ?? "KhajaOS"}</h1>
      <p class="c muted">Order ${ordLabel(order.orderNo)} · ${fmtDateTime(order.createdAt)}<br><strong>Table:</strong> ${tableLabel}</p>
      <table><tr><th>Item</th><th>Qty</th><th class="r">Price</th><th class="r">Amount</th></tr>${rows}</table>
      ${order.discount ? `<p>Discount <span style="float:right">−${rs(order.discount)}</span></p>` : ""}
      ${order.serviceCharge ? `<p>Service charge <span style="float:right">${rs(order.serviceCharge)}</span></p>` : ""}
      <p>VAT <span style="float:right">${rs(order.tax)}</span></p>
      <div class="tot"><span>TOTAL</span><span>${rs(order.total)}</span></div>
      <p class="c" style="margin-top:14px"><strong>${paid ? "PAID" : "SCAN TO PAY"}</strong><br>${rs(balance || order.total)}</p>
      <p class="c muted">Open your payment app (eSewa / Khalti / FonePay / banking) and scan the restaurant QR. Thank you for dining with us!</p>`);
  };
  const printKot = () => {
    const rows = items.map((i) => `<tr><td><strong>${i.qty} × ${i.name}</strong>${i.variant ? ` (${i.variant})` : ""}${i.addons.length ? `<br><span class="muted">+ ${i.addons.map((a) => a.name).join(", ")}</span>` : ""}${i.note ? `<br><span class="muted">“${i.note}”</span>` : ""}</td><td class="r">${i.station}</td></tr>`).join("");
    printDoc(`KOT ${ordLabel(order.orderNo)}`, `
      <h1>KOT / BOT</h1>
      <p class="c muted">Order ${ordLabel(order.orderNo)} · ${fmtDateTime(order.createdAt)}<br><strong>${tableLabel}</strong> · ${titleCase(order.type)}${order.customerName ? ` · ${order.customerName}` : ""}</p>
      <table>${rows}</table>`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" role="dialog" aria-label={`Order ${ordLabel(order.orderNo)}`}>
      <div className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-[var(--bg)] shadow-xl sm:max-w-3xl sm:rounded-3xl">
        <div className="flex items-center justify-between bg-[var(--accent-dark)] px-5 py-4 text-white">
          <h3 className="text-lg font-extrabold">Order {ordLabel(order.orderNo)}</h3>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-full p-1.5 hover:bg-white/15"><X size={20} /></button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          <section className="card grid grid-cols-2 gap-4 p-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Table</p>
              <p className="mt-1 font-extrabold">{tableLabel}</p>
              <p className="mt-3 text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Payment</p>
              {order.status === "cancelled"
                ? <p className="mt-1 font-bold text-[var(--danger)]">Cancelled</p>
                : paid
                  ? <><p className="mt-1 flex items-center gap-1.5 font-extrabold text-[var(--accent-dark)]"><CheckCircle2 size={17} /> Paid</p>
                    {lastMethod && <p className="mt-0.5 flex items-center gap-1 text-sm text-[var(--dim)]"><Banknote size={14} /> via {lastMethod.replace(" (recorded)", "")}</p>}</>
                  : <><p className="mt-1 flex items-center gap-1.5 font-extrabold text-amber-700"><CreditCard size={17} /> {order.paidPaisa > 0 ? "Partially paid" : "Unpaid"}</p>
                    <p className="mt-0.5 text-sm text-[var(--dim)]">{rs(balance)} due</p></>}
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Status</p>
              <p className="mt-1.5"><StatusChip status={order.status} /></p>
              <p className="mt-3 text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Placed</p>
              <p className="mt-1 text-sm font-semibold">{fmtDateTime(order.createdAt)} · {order.source === "qr" ? "QR order" : "POS order"}</p>
              {(order.customerName || order.note) && <p className="mt-1 text-sm text-[var(--dim)]">{order.customerName}{order.customerPhone ? ` · ${order.customerPhone}` : ""}{order.note ? ` · ${order.note}` : ""}</p>}
            </div>
          </section>
          {order.cancelReason && <p className="text-sm font-medium text-[var(--danger)]">Cancelled: {order.cancelReason}</p>}

          <div>
            <h4 className="mb-2 font-extrabold">Items ({items.length})</h4>
            <div className="space-y-2">
              {items.map((i) => {
                const menuItem = menuById.get(i.menuItemId);
                return (
                  <div key={i.id} className="card flex items-center gap-3 p-3.5">
                    {menuItem?.imageUrl
                      ? <img src={menuItem.imageUrl} alt={i.name} className="h-14 w-14 shrink-0 rounded-xl object-cover" />
                      : <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[var(--mint)] text-lg font-extrabold text-[var(--accent-dark)]">{i.name.slice(0, 1)}</div>}
                    <div className="min-w-0 flex-1">
                      <p className="font-bold">{i.name}{i.variant ? <span className="font-medium text-[var(--dim)]"> ({i.variant})</span> : null}</p>
                      {i.addons.length > 0 && <p className="text-sm text-[var(--dim)]">+ {i.addons.map((a) => a.name).join(", ")}</p>}
                      {i.note && <p className="text-sm text-[var(--dim)]">“{i.note}”</p>}
                      <p className="text-sm text-[var(--dim)]">{i.qty} × {rs(i.unitPrice)} · {i.station} · {order.status === "completed" || order.status === "served" ? "Done" : titleCase(i.status)}</p>
                    </div>
                    <span className="tnum font-extrabold text-[var(--accent-dark)]">{rs(i.unitPrice * i.qty)}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <section className="card space-y-1.5 p-5 text-sm">
            <div className="flex justify-between"><span className="text-[var(--dim)]">Subtotal</span><span className="tnum font-semibold">{rs(order.subtotal)}</span></div>
            {order.discount > 0 && <div className="flex justify-between"><span className="text-[var(--dim)]">Discount</span><span className="tnum font-semibold">−{rs(order.discount)}</span></div>}
            {order.serviceCharge > 0 && <div className="flex justify-between"><span className="text-[var(--dim)]">Service charge</span><span className="tnum font-semibold">{rs(order.serviceCharge)}</span></div>}
            <div className="flex justify-between"><span className="text-[var(--dim)]">VAT</span><span className="tnum font-semibold">{rs(order.tax)}</span></div>
            {payments.length > 0 && payments.map((p) => (
              <div key={p.id} className="flex justify-between"><span className="text-[var(--dim)]">{p.method} · {p.receivedBy}</span><span className="tnum font-semibold">{rs(p.amountPaisa)}</span></div>
            ))}
          </section>
          <div className="flex items-center justify-between rounded-2xl border-2 border-[var(--accent)] bg-white px-5 py-4">
            <span className="font-extrabold">Total Amount</span>
            <span className="tnum text-xl font-extrabold text-[var(--accent-dark)]">{rs(order.total)}</span>
          </div>

          {editing && paid && !unlockPassword && (
            <section className="card space-y-3 border-amber-200 bg-amber-50 p-5">
              <p className="text-sm font-bold text-amber-800">🔒 This order is paid and locked. Unlock it to make changes.</p>
              <Field label="Enter your password to unlock">
                <input aria-label="Unlock password to edit" type="password" className="inp" placeholder="Account password" value={unlockPw} onChange={(e) => setUnlockPw(e.target.value)} />
              </Field>
              {unlockError && <p role="alert" className="text-sm font-medium text-[var(--danger)]">{unlockError}</p>}
              <button type="button" className="btn btn-primary w-full py-3" onClick={async () => {
                try {
                  await api.verifyPassword({ token, password: unlockPw });
                  onUnlock?.(unlockPw);
                  setUnlockError("");
                } catch (e) { setUnlockError(e instanceof Error ? e.message : "Incorrect password."); }
              }}>🔒 Unlock to Edit</button>
            </section>
          )}
          {editing && order.status !== "cancelled" && !(paid && !unlockPassword) && (
            <section className="card space-y-4 p-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Order status">
                  <select aria-label="Order status" className="inp" value={order.status} onChange={(e) => run("order.status", { id: order.id, unlockPassword, status: e.target.value }, "Status updated.")}>
                    {ORDER_STATUSES.filter((st) => st !== "cancelled").map((st) => <option key={st} value={st}>{titleCase(st)}</option>)}
                  </select>
                </Field>
                <Field label="Assign waiter">
                  <select aria-label="Assign waiter" className="inp" value={order.waiterId} onChange={(e) => run("order.assign", { id: order.id, unlockPassword, waiterId: e.target.value, tableId: order.tableId }, "Waiter assigned.")}>
                    <option value="">Unassigned</option>
                    {ws.members.filter((m) => ["waiter", "manager", "owner"].includes(m.role)).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                </Field>
              </div>
              {balance > 0 && (
                <div>
                  <p className="text-sm font-bold">Record payment (split bills: record several payments)</p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    <Field label="Amount (NPR)"><input aria-label="Payment amount" type="number" min="0" className="inp" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} /></Field>
                    <Field label="Method">
                      <select aria-label="Payment method" className="inp" value={method} onChange={(e) => setMethod(e.target.value)}>
                        {PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}
                      </select>
                    </Field>
                    <div className="flex items-end"><button type="button" className="btn btn-primary w-full" onClick={() => run("order.pay", { id: order.id, method, amountPaisa: Math.round(parseFloat(payAmount || "0") * 100) }, "Payment recorded.")}>Record payment</button></div>
                  </div>
                </div>
              )}
              <div className="flex gap-2">
                <input aria-label="Cancellation reason" className="inp" placeholder="Cancellation / void reason (audit logged)" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
                <button type="button" className="btn btn-danger shrink-0" onClick={async () => { await run("order.cancel", { id: order.id, reason: cancelReason || "Cancelled by staff" }, "Order cancelled and stock restored."); onClose(); }}>Cancel order</button>
              </div>
            </section>
          )}
          {confirmDelete && (
            <section className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm">
              <p className="font-bold text-[var(--danger)]">Delete {ordLabel(order.orderNo)}?</p>
              <p className="mt-1 text-[var(--dim)]">This voids the order, restores recipe stock and is audit logged. It cannot be undone.</p>
              {paid && !unlockPassword && (
                <div className="mt-3 space-y-2">
                  <p className="font-bold text-amber-800">🔒 This order is paid. Enter your password to delete it.</p>
                  <input aria-label="Unlock password to delete" type="password" className="inp" placeholder="Account password" value={unlockPw} onChange={(e) => setUnlockPw(e.target.value)} />
                  {unlockError && <p role="alert" className="font-medium text-[var(--danger)]">{unlockError}</p>}
                </div>
              )}
              <div className="mt-3 flex gap-2">
                <button type="button" className="btn btn-danger" onClick={async () => {
                  let pw = unlockPassword;
                  if (paid && !pw) {
                    try { await api.verifyPassword({ token, password: unlockPw }); pw = unlockPw; onUnlock?.(unlockPw); setUnlockError(""); }
                    catch (e) { setUnlockError(e instanceof Error ? e.message : "Incorrect password."); return; }
                  }
                  await run("order.cancel", { id: order.id, unlockPassword: pw, reason: cancelReason || "Deleted by staff" }, "Order deleted and stock restored.");
                  onClose();
                }}>{paid && !unlockPassword ? "🔒 Unlock & Delete" : "Yes, delete"}</button>
                <button type="button" className="btn btn-ghost" onClick={() => setConfirmDelete(false)}>Keep order</button>
              </div>
            </section>
          )}
        </div>
        <div className="space-y-2 border-t border-[var(--border)] bg-white p-4">
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn btn-ghost py-3" onClick={printBill}><Printer size={16} /> Bill</button>
            <button type="button" className="btn btn-ghost py-3" onClick={printKot}><Receipt size={16} /> KOT / BOT</button>
            <button type="button" className="btn btn-ghost py-3" onClick={() => setEditing((v) => !v)}><Pencil size={16} /> {paid && !unlockPassword ? "Edit 🔒" : "Edit"}</button>
            <button type="button" className="btn py-3 font-bold text-white" style={{ background: "var(--danger)" }} disabled={order.status === "cancelled"} title={paid && !unlockPassword ? "Paid order — password required to delete" : "Delete order"} onClick={() => setConfirmDelete(true)}><Trash2 size={16} /> {paid && !unlockPassword ? "Delete 🔒" : "Delete"}</button>
          </div>
          <button type="button" className="btn btn-ghost w-full py-3" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

const STATUS_PILL: Record<string, string> = {
  available: "bg-[var(--mint)] text-[var(--accent-dark)]",
  occupied: "bg-red-50 text-[var(--danger)]",
  bill_pending: "bg-amber-50 text-amber-700",
  reserved: "bg-violet-50 text-violet-700",
};
export const tableDisplayName = (name: string) => {
  const m = /^T(\d+)$/i.exec(name.trim());
  return m ? `Table ${m[1]}` : name;
};

export function Tables({ ws, mutate, notify, branchId, onTakeOrder, onPreview }: {
  ws: Workspace; mutate: Mutate; notify: (m: string) => void; branchId: string;
  onTakeOrder: (tableId: string) => void;
  onPreview: (slug: string, opts?: { tableId?: string }) => void;
}) {
  const [error, setError] = useState("");
  const run = useRun(mutate, notify, setError);
  const [areaName, setAreaName] = useState("");
  const [editingArea, setEditingArea] = useState<{ id: string; name: string; branchId: string } | null>(null);
  const [newAreaInForm, setNewAreaInForm] = useState("");
  const [tableForm, setTableForm] = useState<Record<string, string> | null>(null);
  const [selected, setSelected] = useState<string>("");
  const [detailOrder, setDetailOrder] = useState<Order | null>(null);
  const [transferTo, setTransferTo] = useState("");
  const [mergeWith, setMergeWith] = useState("");
  const [qrTableId, setQrTableId] = useState("");
  const [qrImg, setQrImg] = useState("");
  const [warnTableId, setWarnTableId] = useState("");
  const tables = sortByName(ws.tables.filter((t) => !branchId || t.branchId === branchId || !t.branchId));
  const open = activeOrders(ws);
  const orderFor = (tableId: string) => open.find((o) => o.tableId === tableId);
  const selTable = ws.tables.find((t) => t.id === selected);
  const selOrder = selTable ? orderFor(selTable.id) : undefined;
  const qrTable = ws.tables.find((t) => t.id === qrTableId);
  const slug = ws.restaurant?.slug ?? "";
  const publicUrl = ws.restaurant?.publicUrl ?? "";
  const qrPayload = qrTable
    ? `${publicUrl || window.location.origin}/?menu=${encodeURIComponent(slug)}&table=${encodeURIComponent(qrTable.id)}`
    : "";
  useEffect(() => {
    if (!qrPayload) { setQrImg(""); return; }
    let live = true;
    void QRCode.toDataURL(qrPayload, { width: 420, margin: 1, color: { dark: "#116149" } })
      .then((img) => { if (live) setQrImg(img); });
    return () => { live = false; };
  }, [qrPayload]);
  const reserved = tables.filter((t) => t.status === "reserved");
  const visibleAreas = ws.areas.filter((a) => !branchId || !a.branchId || a.branchId === branchId);
  const unassignedTables = tables.filter((t) => !visibleAreas.some((a) => a.id === t.areaId));
  const areaSections = [
    ...visibleAreas.map((area) => ({ area, areaTables: tables.filter((t) => t.areaId === area.id) })),
    ...(unassignedTables.length || !visibleAreas.length
      ? [{ area: { id: "", name: visibleAreas.length ? "Unassigned" : "", restaurantId: "", branchId: "" }, areaTables: unassignedTables }]
      : []),
  ];
  const openTableForm = (areaId = "") => setTableForm({
    id: "", name: `T${ws.tables.length + 1}`, capacity: "4",
    areaId: areaId || visibleAreas[0]?.id || "", branchId: branchId || ws.branches[0]?.id || "",
    waiterId: "", status: "available",
  });
  const addArea = async () => {
    const name = areaName.trim();
    if (!name) return;
    await run("area.save", { name, branchId: branchId || ws.branches[0]?.id || "" }, `Dining area "${name}" added — add tables to it below.`);
    setAreaName("");
  };

  return (
    <div className="space-y-6">
      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-[var(--danger)]">{error}</p>}
      <div>
        <h2 className="text-2xl font-extrabold">Table &amp; Reservations</h2>
        <p className="mt-1 text-sm text-[var(--dim)]">Manage dining tables and upcoming reservations.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-primary" onClick={() => openTableForm()}><Plus size={16} /> Add table</button>
        <input aria-label="New dining area name" className="inp w-64" placeholder="Custom area — Rooftop, Garden, VIP Cabin…" value={areaName}
          onChange={(e) => setAreaName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void addArea(); }} />
        <button type="button" className="btn btn-ghost" disabled={!areaName.trim()} onClick={() => void addArea()}><Plus size={16} /> Add custom area</button>
      </div>
      {!tables.length && <Empty title="No tables yet" hint="Add dining areas and tables — each table gets its own QR code, table code and live status." />}
      {tables.length > 0 && areaSections.map(({ area, areaTables }) => {
        return (
          <section key={area.id || "unassigned"}>
            {area.name && (
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <h3 className="font-extrabold">{area.name}</h3>
                <span className="chip bg-[var(--mint)] px-2 py-0.5 text-xs font-bold text-[var(--accent-dark)]">{areaTables.length} table{areaTables.length === 1 ? "" : "s"}</span>
                {area.id && (
                  <>
                    <button type="button" className="btn btn-mint px-3 py-1.5 text-[13px]" onClick={() => openTableForm(area.id)}><Plus size={14} /> Add table here</button>
                    <button type="button" aria-label={`Rename area ${area.name}`} className="text-[var(--dim)] hover:text-[var(--accent-dark)]" onClick={() => setEditingArea({ id: area.id, name: area.name, branchId: area.branchId })}><Pencil size={15} /></button>
                    <button type="button" aria-label={`Delete area ${area.name}`} className="text-[var(--dim)] hover:text-[var(--danger)]" onClick={() => run("area.delete", { id: area.id }, `Area "${area.name}" deleted — its tables are now unassigned.`)}><Trash2 size={15} /></button>
                  </>
                )}
              </div>
            )}
            {!areaTables.length && (
              <div className="rounded-2xl border border-dashed border-[var(--border)] bg-white px-4 py-6 text-center text-sm text-[var(--dim)]">
                No tables in {area.name || "this area"} yet.
                {area.id && <button type="button" className="ml-2 font-bold text-[var(--accent-dark)]" onClick={() => openTableForm(area.id)}>Add the first table</button>}
              </div>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {areaTables.map((t) => {
                const order = orderFor(t.id);
                const waiter = ws.members.find((m) => m.id === t.waiterId);
                const receiving = !!t.receiveOrders;
                return (
                  <div key={t.id} className="card relative flex flex-col items-center p-6 text-center">
                    <button type="button" aria-label={`Delete ${tableDisplayName(t.name)}`} className="absolute right-4 top-4 text-[var(--danger)]" onClick={() => run("table.delete", { id: t.id }, "Table deleted.")}><Trash2 size={18} /></button>
                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--mint)] text-[var(--accent)]"><Armchair size={30} /></div>
                    <button type="button" className="mt-4 text-xl font-extrabold" onClick={() => setSelected(t.id)}>{tableDisplayName(t.name)}</button>
                    <p className="mt-1 text-sm text-[var(--dim)]">{t.capacity} Seats{waiter ? ` · ${waiter.name}` : ""}</p>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                      <span className={`chip px-3 py-1.5 text-[13px] font-bold ${STATUS_PILL[t.status] ?? "bg-[var(--bg)] text-[var(--dim)]"}`}>{titleCase(t.status)}</span>
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-[13px] font-extrabold tracking-[0.3em]">
                        <KeyRound size={14} className="text-[var(--dim)]" />{t.code || "----"}
                      </span>
                      <button type="button" aria-label={`Copy code for ${tableDisplayName(t.name)}`} className="text-[var(--dim)]" onClick={() => { void navigator.clipboard?.writeText(t.code).catch(() => undefined); notify(`Table PIN ${t.code} copied.`); }}><Copy size={15} /></button>
                      <button type="button" aria-label={`Regenerate code for ${tableDisplayName(t.name)}`} className="text-[var(--dim)]" onClick={() => run("table.regenerateCode", { id: t.id }, "New table PIN generated.")}><RefreshCw size={15} /></button>
                    </div>
                    {order && (
                      <button type="button" className="mt-3 text-sm" onClick={() => setSelected(t.id)}>
                        <strong>Order #{order.orderNo}</strong> · {titleCase(order.status)} · <span className="tnum font-bold text-[var(--accent-dark)]">{npr(order.total)}</span>
                      </button>
                    )}
                    <button type="button" className="btn btn-primary mt-5 w-full py-3 text-base" onClick={() => (receiving ? onTakeOrder(t.id) : setWarnTableId(t.id))}>
                      <Plus size={18} /> Take Order
                    </button>
                    <button type="button" className="btn btn-ghost mt-3 w-full py-3 text-base" onClick={() => setQrTableId(t.id)}>
                      <QrCode size={18} /> View QR Code
                    </button>
                    <div className="mt-4 flex w-full items-center justify-center gap-3 rounded-xl bg-[var(--bg)] px-4 py-2.5">
                      <span className="text-sm font-semibold text-[var(--dim)]">Receive Orders</span>
                      <button type="button" role="switch" aria-checked={receiving} aria-label={`Receive orders for ${tableDisplayName(t.name)}`}
                        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${receiving ? "bg-[var(--accent)]" : "bg-gray-300"}`}
                        onClick={() => run("table.setReceive", { id: t.id, receiveOrders: receiving ? 0 : 1 }, receiving ? `QR ordering paused for ${tableDisplayName(t.name)}.` : `${tableDisplayName(t.name)} is receiving QR orders again.`)}>
                        <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${receiving ? "left-[22px]" : "left-0.5"}`} />
                      </button>
                      <span className={`chip px-2 py-0.5 text-xs font-extrabold ${receiving ? "bg-[var(--mint)] text-[var(--accent-dark)]" : "bg-gray-100 text-[var(--dim)]"}`}>{receiving ? "ON" : "OFF"}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      <section className="card p-5">
        <h3 className="font-extrabold">Upcoming reservations</h3>
        {reserved.length ? (
          <ul className="mt-3 divide-y divide-[var(--border)]">
            {reserved.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                <strong>{tableDisplayName(t.name)}</strong>
                <span className="text-[var(--dim)]">{t.capacity} Seats · code {t.code}</span>
                <span className={`chip px-3 py-1 text-[13px] font-bold ${STATUS_PILL.reserved}`}>Reserved</span>
                <button type="button" className="btn btn-mint ml-auto px-3 py-1.5 text-[13px]" onClick={() => run("table.save", { id: t.id, name: t.name, capacity: t.capacity, areaId: t.areaId, branchId: t.branchId, waiterId: t.waiterId, status: "available" }, `${tableDisplayName(t.name)} marked available.`)}>Mark available</button>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm text-[var(--dim)]">No tables are reserved right now. Set a table's status to Reserved when editing it and it will appear here.</p>}
      </section>

      {editingArea && (
        <Modal title="Rename dining area" onClose={() => setEditingArea(null)}>
          <Field label="Area name">
            <input aria-label="Area name" className="inp" value={editingArea.name} onChange={(e) => setEditingArea({ ...editingArea, name: e.target.value })} />
          </Field>
          <button type="button" className="btn btn-primary mt-4 w-full" disabled={!editingArea.name.trim()} onClick={async () => {
            await run("area.save", { id: editingArea.id, name: editingArea.name.trim(), branchId: editingArea.branchId }, "Dining area renamed.");
            setEditingArea(null);
          }}>Save area</button>
        </Modal>
      )}
      {warnTableId && (
        <Modal title="Receive Orders is OFF" onClose={() => setWarnTableId("")}>
          <p className="text-sm text-[var(--dim)]">QR ordering is paused for {tableDisplayName(ws.tables.find((t) => t.id === warnTableId)?.name ?? "")} — guests scanning its code can't place orders. You can still take a staff order for this table.</p>
          <div className="mt-5 flex gap-2">
            <button type="button" className="btn btn-primary flex-1" onClick={() => { const id = warnTableId; setWarnTableId(""); onTakeOrder(id); }}>Take order anyway</button>
            <button type="button" className="btn btn-ghost flex-1" onClick={() => setWarnTableId("")}>Cancel</button>
          </div>
        </Modal>
      )}
      {qrTable && (
        <Modal title={`${tableDisplayName(qrTable.name)} QR code`} onClose={() => setQrTableId("")}>
          <div className="flex flex-col items-center text-center">
            {qrImg && <img src={qrImg} alt={`QR code for ${tableDisplayName(qrTable.name)}`} className="h-56 w-56" />}
            <p className="mt-2 text-sm text-[var(--dim)]">Guests scan this code and your menu opens set to {tableDisplayName(qrTable.name)} (PIN <strong>{qrTable.code}</strong> — guests enter it to order; it rotates after each paid order). Orders pop up for staff with a sound alert.</p>
            <p className="mt-1 break-all text-[11px] text-[var(--dim)]">{qrPayload}</p>
            <p className="mt-2 text-xs text-[var(--dim)]">Print this code for the table — a phone camera scan opens the menu set to this table, no login needed.</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button type="button" className="btn btn-primary" onClick={() => { setQrTableId(""); onPreview(slug, { tableId: qrTable.id }); }}>Open table menu</button>
              {qrImg && <a href={qrImg} download={`khajaos-qr-${qrTable.name.toLowerCase()}.png`} className="btn btn-mint"><Download size={15} /> Download</a>}
              <button type="button" className="btn btn-ghost" onClick={() => window.print()}><Printer size={15} /> Print</button>
            </div>
          </div>
        </Modal>
      )}
      {selTable && (
        <Modal title={tableDisplayName(selTable.name)} onClose={() => setSelected("")} wide>
          <div className="flex flex-wrap items-center gap-2"><StatusChip status={selTable.status} /><span className="text-sm text-[var(--dim)]">Seats {selTable.capacity} · code {selTable.code} · Receive Orders {selTable.receiveOrders ? "ON" : "OFF"}</span></div>
          {selOrder ? (
            <div className="mt-4 space-y-4">
              <div className="rounded-xl bg-[var(--bg)] p-4 text-sm">
                <p><strong>Order #{selOrder.orderNo}</strong> · {titleCase(selOrder.status)} · <span className="tnum font-bold">{npr(selOrder.total)}</span></p>
                <ul className="mt-2 space-y-1">
                  {ws.orderItems.filter((i) => i.orderId === selOrder.id).map((i) => <li key={i.id}>{i.qty} × {i.name} <span className="text-[var(--dim)]">({titleCase(i.status)})</span></li>)}
                </ul>
                <button type="button" className="btn btn-primary mt-3" onClick={() => setDetailOrder(selOrder)}>Open order &amp; bill</button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-[var(--border)] p-4">
                  <p className="flex items-center gap-2 text-sm font-bold"><ArrowRightLeft size={16} /> Transfer order</p>
                  <select aria-label="Transfer to table" className="inp mt-2" value={transferTo} onChange={(e) => setTransferTo(e.target.value)}>
                    <option value="">Choose table…</option>
                    {ws.tables.filter((t) => t.id !== selTable.id).map((t) => <option key={t.id} value={t.id}>{t.name} ({titleCase(t.status)})</option>)}
                  </select>
                  <button type="button" className="btn btn-mint mt-2 w-full" disabled={!transferTo} onClick={async () => { await run("order.transfer", { orderId: selOrder.id, toTableId: transferTo }, "Order transferred."); setSelected(""); }}>Transfer</button>
                </div>
                <div className="rounded-xl border border-[var(--border)] p-4">
                  <p className="flex items-center gap-2 text-sm font-bold"><Merge size={16} /> Merge bill into</p>
                  <select aria-label="Merge into order" className="inp mt-2" value={mergeWith} onChange={(e) => setMergeWith(e.target.value)}>
                    <option value="">Choose active order…</option>
                    {open.filter((o) => o.id !== selOrder.id).map((o) => <option key={o.id} value={o.id}>#{o.orderNo} — {ws.tables.find((t) => t.id === o.tableId)?.name ?? titleCase(o.type)} · {npr(o.total)}</option>)}
                  </select>
                  <button type="button" className="btn btn-mint mt-2 w-full" disabled={!mergeWith} onClick={async () => { await run("order.merge", { fromOrderId: selOrder.id, toOrderId: mergeWith }, "Bills merged."); setSelected(""); }}>Merge bills</button>
                </div>
              </div>
            </div>
          ) : <p className="mt-3 text-sm text-[var(--dim)]">No active order on this table. Use Take Order or let guests scan its QR code.</p>}
          <div className="mt-5 flex gap-2">
            <button type="button" className="btn btn-ghost" onClick={() => setTableForm({ id: selTable.id, name: selTable.name, capacity: String(selTable.capacity), areaId: selTable.areaId, branchId: selTable.branchId, waiterId: selTable.waiterId, status: selTable.status })}><Pencil size={15} /> Edit table</button>
            <button type="button" className="btn btn-danger" onClick={async () => { await run("table.delete", { id: selTable.id }, "Table deleted."); setSelected(""); }}><Trash2 size={15} /> Delete</button>
          </div>
        </Modal>
      )}
      {tableForm && (
        <Modal title={tableForm.id ? "Edit table" : "Add table"} onClose={() => setTableForm(null)}>
          <div className="space-y-3">
            <Field label="Table name"><input aria-label="Table name" className="inp" value={tableForm.name} onChange={(e) => setTableForm({ ...tableForm, name: e.target.value })} /></Field>
            <Field label="Capacity"><input aria-label="Capacity" type="number" min="1" className="inp" value={tableForm.capacity} onChange={(e) => setTableForm({ ...tableForm, capacity: e.target.value })} /></Field>
            <Field label="Dining area">
              <select aria-label="Dining area" className="inp" value={tableForm.areaId} onChange={(e) => setTableForm({ ...tableForm, areaId: e.target.value })}>
                <option value="">No area</option>
                {ws.areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                <option value="__new__">+ Create custom area…</option>
              </select>
            </Field>
            {tableForm.areaId === "__new__" && (
              <Field label="New custom area name">
                <input aria-label="New custom area name" className="inp" placeholder="Rooftop, Garden, VIP Cabin…" value={newAreaInForm} onChange={(e) => setNewAreaInForm(e.target.value)} />
              </Field>
            )}
            <Field label="Branch">
              <select aria-label="Branch" className="inp" value={tableForm.branchId} onChange={(e) => setTableForm({ ...tableForm, branchId: e.target.value })}>
                {ws.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </Field>
            <Field label="Assigned waiter">
              <select aria-label="Assigned waiter" className="inp" value={tableForm.waiterId} onChange={(e) => setTableForm({ ...tableForm, waiterId: e.target.value })}>
                <option value="">Unassigned</option>
                {ws.members.filter((m) => m.role === "waiter").map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </Field>
            <Field label="Status">
              <select aria-label="Table status" className="inp" value={tableForm.status} onChange={(e) => setTableForm({ ...tableForm, status: e.target.value })}>
                {["available", "occupied", "bill_pending", "reserved"].map((st) => <option key={st} value={st}>{titleCase(st)}</option>)}
              </select>
            </Field>
            <button type="button" className="btn btn-primary w-full" onClick={async () => {
              try {
                let areaId = tableForm.areaId;
                if (areaId === "__new__") {
                  if (!newAreaInForm.trim()) { setError("Enter a name for the new custom area."); return; }
                  const created = await mutate("area.save", { name: newAreaInForm.trim(), branchId: tableForm.branchId });
                  areaId = created.id ?? "";
                  setNewAreaInForm("");
                }
                await run("table.save", { ...tableForm, areaId, capacity: parseInt(tableForm.capacity || "4", 10) }, "Table saved.");
                setTableForm(null);
              } catch (e) { setError(e instanceof Error ? e.message : "Could not save the table."); }
            }}>Save table</button>
          </div>
        </Modal>
      )}
      {detailOrder && <OrderDetail ws={ws} order={ws.orders.find((o) => o.id === detailOrder.id) ?? detailOrder} run={run} onClose={() => setDetailOrder(null)} />}
    </div>
  );
}

const NEXT_STATUS: Record<string, string> = { new: "accepted", accepted: "preparing", preparing: "ready", ready: "served", served: "completed" };

export function Kds({ ws, mutate, notify }: { ws: Workspace; mutate: Mutate; notify: (m: string) => void }) {
  const [error, setError] = useState("");
  const run = useRun(mutate, notify, setError);
  const [station, setStation] = useState("all");
  const [sound, setSound] = useState(false);
  const [kot, setKot] = useState<Order | null>(null);
  const [now, setNow] = useState(Date.now());
  const stations = useMemo(() => [...new Set(ws.items.map((i) => i.station))], [ws.items]);
  const queue = activeOrders(ws).filter((o) => o.status !== "served").sort((a, b) => a.createdAt - b.createdAt);
  const newCount = queue.filter((o) => o.status === "new").length;
  const prevNew = useRef(newCount);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    if (sound && newCount > prevNew.current) {
      try {
        const ctx = new AudioContext();
        const osc = ctx.createOscillator(); const gain = ctx.createGain();
        osc.frequency.value = 880; gain.gain.value = 0.08;
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(); osc.stop(ctx.currentTime + 0.35);
      } catch { /* sound is best-effort */ }
    }
    prevNew.current = newCount;
  }, [newCount, sound]);
  const elapsed = (ms: number) => {
    const sec = Math.max(0, Math.floor((now - ms) / 1000));
    if (sec >= 86400) return `${Math.floor(sec / 86400)}d ${Math.floor((sec % 86400) / 3600)}h`;
    if (sec >= 3600) return `${Math.floor(sec / 3600)}h ${String(Math.floor((sec % 3600) / 60)).padStart(2, "0")}m`;
    return `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
  };
  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-[var(--danger)]">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-2 font-extrabold"><ChefHat className="text-[var(--accent)]" /> Kitchen queue · {queue.length}</span>
        <select aria-label="Kitchen station" className="inp ml-auto w-auto" value={station} onChange={(e) => setStation(e.target.value)}>
          <option value="all">All stations</option>
          {stations.map((st) => <option key={st}>{st}</option>)}
        </select>
        <button type="button" className={`btn ${sound ? "btn-primary" : "btn-ghost"}`} aria-pressed={sound} onClick={() => setSound(!sound)}>
          {sound ? <Bell size={16} /> : <BellOff size={16} />} Sound {sound ? "on" : "off"}
        </button>
      </div>
      {!queue.length && <Empty title="Kitchen is clear" hint="New QR and POS orders appear here in real time with preparation timers." />}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {queue.map((order) => {
          const items = ws.orderItems.filter((i) => i.orderId === order.id && (station === "all" || i.station === station));
          if (station !== "all" && !items.length) return null;
          const table = ws.tables.find((t) => t.id === order.tableId);
          const late = now - order.createdAt > 15 * 60000;
          return (
            <article key={order.id} className={`card p-4 ${order.priority ? "border-[var(--danger)]" : ""}`}>
              <div className="flex items-center justify-between">
                <p className="font-extrabold">#{order.orderNo} <span className="text-sm font-bold text-[var(--accent-dark)]">{orderTableLabel(ws.tables, order)}{table || order.tableId ? ` · ${titleCase(order.type)}` : ""}</span></p>
                <span className={`tnum chip ${late ? "bg-red-50 text-[var(--danger)]" : "bg-[var(--mint)] text-[var(--accent-dark)]"}`}>{elapsed(order.createdAt)}</span>
              </div>
              <div className="mt-2 flex items-center gap-2"><StatusChip status={order.status} />{order.priority ? <span className="chip bg-red-50 text-[var(--danger)]">Priority</span> : null}<span className="text-xs text-[var(--dim)]">{order.source === "qr" ? "QR" : "POS"}</span></div>
              <ul className="mt-3 space-y-2">
                {items.map((i) => (
                  <li key={i.id} className="flex items-start justify-between gap-2 text-sm">
                    <span className={i.status === "ready" ? "text-[var(--dim)] line-through" : ""}>
                      <strong>{i.qty} × {i.name}</strong>{i.variant ? ` (${i.variant})` : ""}
                      {i.addons.length > 0 && <span className="block text-xs text-[var(--dim)]">+ {i.addons.map((a) => a.name).join(", ")}</span>}
                      {i.note && <span className="block text-xs font-semibold text-[var(--danger)]">“{i.note}”</span>}
                      <span className="block text-xs text-[var(--dim)]">{i.station}</span>
                    </span>
                    <button type="button" disabled={order.status === "new"} title={order.status === "new" ? "Accept the order first" : undefined} className={`btn px-2.5 py-1 text-xs ${i.status === "ready" ? "btn-ghost" : "btn-mint"} ${order.status === "new" ? "opacity-40" : ""}`}
                      onClick={() => run("order.itemStatus", { id: i.id, status: i.status === "ready" ? "pending" : "ready" }, "Item status updated.")}>
                      {i.status === "ready" ? "Undo" : "Done"}
                    </button>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex gap-2">
                {NEXT_STATUS[order.status] && (
                  <button type="button" className="btn btn-primary flex-1" onClick={() => run("order.status", { id: order.id, status: NEXT_STATUS[order.status] }, `Order #${order.orderNo} → ${titleCase(NEXT_STATUS[order.status] ?? "")}`)}>
                    {order.status === "new" ? "Accept" : `Mark ${titleCase(NEXT_STATUS[order.status] ?? "")}`}
                  </button>
                )}
                <button type="button" aria-label="Toggle priority" className="btn btn-ghost px-3" onClick={() => run("order.status", { id: order.id, status: order.status, priority: order.priority ? 0 : 1 }, "Priority updated.")}>★</button>
                <button type="button" aria-label="Print KOT" className="btn btn-ghost px-3" onClick={() => setKot(order)}><Printer size={16} /></button>
              </div>
            </article>
          );
        })}
      </div>
      {kot && (
        <Modal title={`KOT · Order #${kot.orderNo}`} onClose={() => setKot(null)}>
          <div className="rounded-xl border border-dashed border-[var(--border)] p-4 text-sm">
            <p className="font-extrabold">KITCHEN ORDER TICKET</p>
            <p className="text-[var(--dim)]">{orderTableLabel(ws.tables, kot)} · {titleCase(kot.type)} · {fmtDateTime(kot.createdAt)}</p>
            <ul className="mt-3 space-y-1.5">
              {ws.orderItems.filter((i) => i.orderId === kot.id).map((i) => (
                <li key={i.id}><strong>{i.qty} × {i.name}</strong>{i.variant ? ` (${i.variant})` : ""}{i.note ? <span className="block text-xs font-semibold">“{i.note}”</span> : null}</li>
              ))}
            </ul>
          </div>
          <button type="button" className="btn btn-primary mt-4 w-full" onClick={() => window.print()}><Printer size={16} /> Print KOT</button>
        </Modal>
      )}
    </div>
  );
}

export function SettleBill({ ws, order, run, onClose }: { ws: Workspace; order: Order; run: Run; onClose: () => void }) {
  const balance = Math.max(0, order.total - order.paidPaisa);
  const [discountMode, setDiscountMode] = useState<"none" | "pct" | "rs">("none");
  const [discountValue, setDiscountValue] = useState("");
  const [method, setMethod] = useState<"Cash" | "Bank" | "Split">("Cash");
  const [cashReceived, setCashReceived] = useState("");
  const [splitCash, setSplitCash] = useState("");
  const [busy, setBusy] = useState(false);
  const r = ws.restaurant;
  const extraDiscount = discountMode === "pct"
    ? Math.round(order.subtotal * Math.min(100, Math.max(0, parseFloat(discountValue || "0"))) / 100)
    : discountMode === "rs" ? Math.round(Math.max(0, parseFloat(discountValue || "0")) * 100) : 0;
  const newDiscount = Math.min(order.subtotal, order.discount + extraDiscount);
  const netTotal = (() => {
    if (!extraDiscount) return order.total;
    if (r?.taxInclusive) return order.subtotal - newDiscount;
    const service = order.type === "dine_in" ? Math.round((order.subtotal - newDiscount) * (r?.serviceRate ?? 10) / 100) : 0;
    const tax = Math.round((order.subtotal - newDiscount + service) * (r?.vatRate ?? 13) / 100);
    return order.subtotal - newDiscount + service + tax;
  })();
  const netPayable = Math.max(0, netTotal - order.paidPaisa);
  const received = Math.round(parseFloat(cashReceived || "0") * 100);
  const change = Math.max(0, received - netPayable);
  const splitCashPaisa = Math.min(netPayable, Math.round(parseFloat(splitCash || "0") * 100));
  const splitBankPaisa = netPayable - splitCashPaisa;

  const confirm = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (extraDiscount > 0) await run("order.discount", { id: order.id, discountPaisa: newDiscount }, "Discount applied.");
      if (netPayable > 0) {
        if (method === "Split") {
          if (splitCashPaisa > 0) await run("order.pay", { id: order.id, method: "Cash", amountPaisa: splitCashPaisa }, "Cash part recorded.");
          if (splitBankPaisa > 0) await run("order.pay", { id: order.id, method: "Bank transfer", amountPaisa: splitBankPaisa }, "Bank part recorded.");
        } else {
          await run("order.pay", { id: order.id, method: method === "Bank" ? "Bank transfer" : "Cash", amountPaisa: netPayable }, `${ordLabel(order.orderNo)} marked paid.`);
        }
      } else {
        await run("order.status", { id: order.id, status: "completed" }, `${ordLabel(order.orderNo)} settled.`);
      }
      onClose();
    } finally { setBusy(false); }
  };

  const seg = (active: boolean) => `flex-1 rounded-xl border px-3 py-2.5 text-sm font-bold transition-colors ${active ? "border-[var(--accent)] bg-[var(--mint)] text-[var(--accent-dark)]" : "border-[var(--border)] bg-white text-[var(--dim)]"}`;
  return (
    <Modal title={`🧾 Settle bill · ${ordLabel(order.orderNo)}`} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-center justify-between text-sm">
          <span className="text-[var(--dim)]">Bill total{order.paidPaisa > 0 ? ` (already paid ${rs(order.paidPaisa)})` : ""}</span>
          <span className="tnum font-semibold">{rs(balance)}</span>
        </div>
        <div>
          <p className="mb-2 text-sm font-bold">Discount</p>
          <div className="flex gap-2">
            <button type="button" className={seg(discountMode === "none")} onClick={() => setDiscountMode("none")}>None</button>
            <button type="button" className={seg(discountMode === "pct")} onClick={() => setDiscountMode("pct")}>%</button>
            <button type="button" className={seg(discountMode === "rs")} onClick={() => setDiscountMode("rs")}>Rs</button>
          </div>
          {discountMode !== "none" && (
            <input aria-label="Discount value" type="number" min="0" autoFocus className="inp mt-2"
              placeholder={discountMode === "pct" ? "Discount percent, e.g. 10" : "Discount amount in Rs"}
              value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} />
          )}
        </div>
        <div className="flex items-center justify-between border-y border-[var(--border)] py-3">
          <span className="font-extrabold">Net payable</span>
          <span className="tnum text-lg font-extrabold">{rs(netPayable)}</span>
        </div>
        <div>
          <p className="mb-2 text-sm font-bold">Payment method</p>
          <div className="flex gap-2">
            <button type="button" className={seg(method === "Cash")} onClick={() => setMethod("Cash")}>💵 Cash</button>
            <button type="button" className={seg(method === "Bank")} onClick={() => setMethod("Bank")}>🏦 Bank</button>
            <button type="button" className={seg(method === "Split")} onClick={() => setMethod("Split")}>🔀 Split</button>
          </div>
        </div>
        {method === "Cash" && (
          <>
            <Field label="Cash received">
              <input aria-label="Cash received" type="number" min="0" className="inp" placeholder="0" value={cashReceived} onChange={(e) => setCashReceived(e.target.value)} />
            </Field>
            <div className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-[var(--mint)] px-4 py-3.5">
              <span className="font-bold text-[var(--accent-dark)]">Change to return</span>
              <span className="tnum text-xl font-extrabold text-[var(--accent-dark)]">{rs(change)}</span>
            </div>
          </>
        )}
        {method === "Split" && (
          <div className="space-y-2">
            <Field label="Cash part (Rs)">
              <input aria-label="Split cash amount" type="number" min="0" className="inp" placeholder="0" value={splitCash} onChange={(e) => setSplitCash(e.target.value)} />
            </Field>
            <div className="flex items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--bg)] px-4 py-3 text-sm">
              <span className="font-bold">Bank part</span>
              <span className="tnum font-extrabold">{rs(splitBankPaisa)}</span>
            </div>
          </div>
        )}
        {method === "Bank" && (
          <p className="rounded-2xl border border-[var(--border)] bg-[var(--bg)] px-4 py-3 text-sm text-[var(--dim)]">
            Recorded as bank transfer / QR payment received. {ws.restaurant?.paymentQrUrl ? "Your merchant QR is on the guest bill." : "Upload a merchant QR in Settings → Restaurant to show it on bills."}
          </p>
        )}
        <div className="flex gap-2 pt-1">
          <button type="button" className="btn btn-ghost flex-1 py-3" onClick={onClose}>Cancel</button>
          <button type="button" disabled={busy} className="btn flex-1 py-3 font-bold text-white" style={{ background: "var(--accent)" }} onClick={() => void confirm()}>
            ✓ {busy ? "Settling…" : "Confirm Paid"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function Orders({ ws, mutate, notify, branchId, go, token }: { ws: Workspace; mutate: Mutate; notify: (m: string) => void; branchId: string; go?: (view: string) => void; token?: string }) {
  const [limit, setLimit] = useState(100);
  const [error, setError] = useState("");
  const run = useRun(mutate, notify, setError);
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [detail, setDetail] = useState<Order | null>(null);
  const [settling, setSettling] = useState<Order | null>(null);
  const [unlocking, setUnlocking] = useState<Order | null>(null);
  const [unlockPw, setUnlockPw] = useState("");
  const [unlocked, setUnlocked] = useState<{ orderId: string; password: string } | null>(null);
  const orders = ws.orders.filter((o) => (!branchId || o.branchId === branchId)
    && (status === "all" || o.status === status)
    && (`${ordLabel(o.orderNo)} #${o.orderNo} ${o.customerName}`.toLowerCase().includes(search.toLowerCase())));
  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-[var(--danger)]">{error}</p>}
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1">
          <h2 className="text-2xl font-extrabold">Order Management</h2>
          <p className="mt-0.5 text-sm text-[var(--dim)]">View and manage all restaurant orders.</p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
          <input aria-label="Search orders" placeholder="Search orders..." className="inp pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <button type="button" className="btn btn-primary px-5 py-2.5" onClick={() => go?.("pos")}><Plus size={16} /> New Order</button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {["all", ...ORDER_STATUSES].map((st) => (
          <button key={st} type="button" onClick={() => setStatus(st)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ${status === st ? "bg-[var(--accent)] text-white" : "bg-white text-[var(--dim)] border border-[var(--border)]"}`}>
            {st === "all" ? "All" : titleCase(st)}
          </button>
        ))}
      </div>
      <div className="card overflow-x-auto p-2 sm:p-3">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="rounded-xl bg-[var(--bg)] text-left text-xs font-bold uppercase tracking-wide text-[var(--dim)]">
              <th className="rounded-l-xl px-4 py-3">Order ID</th>
              <th className="px-4 py-3">Table</th>
              <th className="px-4 py-3">Total</th>
              <th className="px-4 py-3">Actions</th>
              <th className="rounded-r-xl px-4 py-3">Payment</th>
            </tr>
          </thead>
          <tbody>
            {orders.slice(0, limit).map((o) => {
              const balance = Math.max(0, o.total - o.paidPaisa);
              const payments = ws.payments.filter((p) => p.orderId === o.id);
              const lastMethod = payments[payments.length - 1]?.method.replace(" (recorded)", "") ?? "";
              return (
                <tr key={o.id} className="border-b border-[var(--border)] last:border-0 hover:bg-[var(--bg)]">
                  <td className="px-4 py-3.5">
                    <span className="font-extrabold">{ordLabel(o.orderNo)}</span>
                    <span className="block text-xs text-[var(--dim)]">{fmtDateTime(o.createdAt)}{o.customerName ? ` · ${o.customerName}` : ""}</span>
                  </td>
                  <td className="px-4 py-3.5 font-medium">{o.tableId ? orderTableLabel(ws.tables, o) : titleCase(o.type)}</td>
                  <td className="tnum px-4 py-3.5 font-semibold">{rs(o.total)}</td>
                  <td className="px-4 py-3.5">
                    <button type="button" onClick={() => setDetail(o)} className="btn btn-ghost whitespace-nowrap px-3.5 py-1.5 text-[13px]"><Eye size={15} /> View Order</button>
                  </td>
                  <td className="px-4 py-3.5">
                    <span className="flex flex-wrap items-center gap-1.5">
                      {o.status === "cancelled"
                        ? <span className="chip bg-red-50 font-bold text-[var(--danger)]">Cancelled</span>
                        : balance === 0
                          ? <button type="button" title="Locked — password required to change" onClick={() => { setUnlocking(o); setUnlockPw(""); }} className="chip cursor-pointer bg-[var(--mint)] font-bold text-[var(--accent-dark)] hover:bg-emerald-100"><CheckCircle2 size={14} /> Paid 🔒</button>
                          : o.paidPaisa > 0
                            ? <button type="button" title="Settle bill" onClick={() => setSettling(o)} className="chip cursor-pointer bg-amber-50 font-bold text-amber-700 hover:bg-amber-100">Partial · Settle</button>
                            : <button type="button" title="Settle bill" onClick={() => setSettling(o)} className="chip cursor-pointer bg-amber-50 font-bold text-amber-700 hover:bg-amber-100">Unpaid · Settle</button>}
                      {balance > 0 && o.status !== "cancelled" && (
                        <button type="button" title="Settle bill" onClick={() => setSettling(o)} className="chip cursor-pointer bg-blue-50 font-bold text-blue-700 hover:bg-blue-100"><CreditCard size={14} /> Debt {rs(balance)}</button>
                      )}
                      {lastMethod && <span className="flex items-center gap-1 font-semibold text-[var(--dim)]"><Banknote size={15} /> {lastMethod}</span>}
                      {o.status !== "cancelled" && <StatusChip status={o.status} />}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!orders.length
          ? <p className="p-8 text-center text-sm text-[var(--dim)]">No orders match. QR and POS orders will appear here with full history.</p>
          : <div className="flex items-center justify-center gap-3 py-3"><p className="text-sm text-[var(--dim)]">Showing {Math.min(orders.length, limit)} of {orders.length} orders</p>{limit < orders.length && <button type="button" className="btn btn-ghost px-3 py-1.5 text-[13px]" onClick={() => setLimit((v) => v + 100)}>Load more</button>}</div>}
      </div>
      {detail && <OrderDetail ws={ws} order={ws.orders.find((o) => o.id === detail.id) ?? detail} run={run} unlockPassword={unlocked?.orderId === detail.id ? unlocked.password : ""} token={token} onUnlock={(password) => setUnlocked({ orderId: detail.id, password })} onClose={() => setDetail(null)} />}
      {unlocking && (
        <Modal title={`🔒 Unlock Order ${ordLabel(unlocking.orderNo)}`} onClose={() => setUnlocking(null)}>
          <div className="space-y-3">
            <p className="text-sm text-[var(--dim)]">This order is paid and locked. The transaction cannot be changed. Enter your account password to unlock it for editing.</p>
            <Field label="Password">
              <input aria-label="Unlock password" type="password" autoFocus className="inp" placeholder="Enter your password" value={unlockPw} onChange={(e) => setUnlockPw(e.target.value)} />
            </Field>
            <div className="flex gap-2">
              <button type="button" className="btn btn-ghost flex-1 py-3" onClick={() => setUnlocking(null)}>Cancel</button>
              <button type="button" className="btn btn-primary flex-1 py-3" onClick={async () => {
                try {
                  await api.verifyPassword({ token, password: unlockPw });
                  setUnlocked({ orderId: unlocking.id, password: unlockPw });
                  setDetail(unlocking);
                  setUnlocking(null);
                  notify(`${ordLabel(unlocking.orderNo)} unlocked for editing.`);
                } catch (e) { setError(e instanceof Error ? e.message : "Incorrect password."); }
              }}>Unlock Order</button>
            </div>
          </div>
        </Modal>
      )}
      {settling && <SettleBill ws={ws} order={ws.orders.find((o) => o.id === settling.id) ?? settling} run={run} onClose={() => setSettling(null)} />}
    </div>
  );
}
