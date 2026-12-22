import { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import { Armchair, ArrowRightLeft, Bell, BellOff, ChefHat, Copy, Download, KeyRound, Merge, Pencil, Plus, Printer, QrCode, RefreshCw, Search, Trash2 } from "lucide-react";
import {
  Empty, Field, Modal, ORDER_STATUSES, StatusChip, fmtDateTime, npr, nprExact, orderTableLabel, titleCase,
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
export const activeOrders = (ws: Workspace) => ws.orders.filter((o) => !["completed", "cancelled"].includes(o.status));

export function OrderDetail({ ws, order, run, onClose }: { ws: Workspace; order: Order; run: Run; onClose: () => void }) {
  const items = ws.orderItems.filter((i) => i.orderId === order.id);
  const payments = ws.payments.filter((p) => p.orderId === order.id);
  const [payAmount, setPayAmount] = useState(String(Math.max(0, (order.total - order.paidPaisa) / 100)));
  const [method, setMethod] = useState("Cash");
  const [cancelReason, setCancelReason] = useState("");
  const table = ws.tables.find((t) => t.id === order.tableId);
  return (
    <Modal title={`Order #${order.orderNo}`} onClose={onClose} wide>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <StatusChip status={order.status} />
        <span className="chip bg-[var(--mint)] text-[var(--accent-dark)]">{titleCase(order.type)}</span>
        <span className="chip bg-[var(--bg)] text-[var(--dim)]">{order.source === "qr" ? "QR order" : "POS order"}</span>
        {(table || order.tableId) && <span className="chip bg-[var(--bg)] text-[var(--dim)]">{orderTableLabel(ws.tables, order)}</span>}
        <span className="text-[var(--dim)]">{fmtDateTime(order.createdAt)}</span>
      </div>
      {(order.customerName || order.note) && <p className="mt-2 text-sm text-[var(--dim)]">{order.customerName}{order.customerPhone ? ` · ${order.customerPhone}` : ""}{order.note ? ` · ${order.note}` : ""}</p>}
      {order.cancelReason && <p className="mt-2 text-sm font-medium text-[var(--danger)]">Cancelled: {order.cancelReason}</p>}
      <div className="mt-4 divide-y divide-[var(--border)]">
        {items.map((i) => (
          <div key={i.id} className="flex items-center justify-between py-2.5 text-sm">
            <span><strong>{i.qty} × {i.name}</strong>{i.variant ? ` (${i.variant})` : ""}
              {i.addons.length > 0 && <span className="block text-xs text-[var(--dim)]">+ {i.addons.map((a) => a.name).join(", ")}</span>}
              {i.note && <span className="block text-xs text-[var(--dim)]">“{i.note}”</span>}
            </span>
            <span className="flex items-center gap-2"><span className="text-xs text-[var(--dim)]">{i.station} · {titleCase(i.status)}</span><span className="tnum font-semibold">{npr(i.unitPrice * i.qty)}</span></span>
          </div>
        ))}
      </div>
      <dl className="mt-3 space-y-1 rounded-xl bg-[var(--bg)] p-4 text-sm">
        <div className="flex justify-between"><dt>Subtotal</dt><dd className="tnum">{nprExact(order.subtotal)}</dd></div>
        {order.discount > 0 && <div className="flex justify-between"><dt>Discount</dt><dd className="tnum">−{nprExact(order.discount)}</dd></div>}
        {order.serviceCharge > 0 && <div className="flex justify-between"><dt>Service charge</dt><dd className="tnum">{nprExact(order.serviceCharge)}</dd></div>}
        <div className="flex justify-between"><dt>VAT</dt><dd className="tnum">{nprExact(order.tax)}</dd></div>
        <div className="flex justify-between font-extrabold"><dt>Total</dt><dd className="tnum">{nprExact(order.total)}</dd></div>
        <div className="flex justify-between"><dt>Paid</dt><dd className="tnum">{nprExact(order.paidPaisa)}</dd></div>
        <div className="flex justify-between font-bold text-[var(--accent-dark)]"><dt>Balance due</dt><dd className="tnum">{nprExact(Math.max(0, order.total - order.paidPaisa))}</dd></div>
      </dl>
      {payments.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm">
          {payments.map((p) => <li key={p.id} className="flex justify-between"><span>{p.method} · {p.receivedBy}</span><span className="tnum font-semibold">{npr(p.amountPaisa)}</span></li>)}
        </ul>
      )}
      {order.status !== "cancelled" && order.status !== "completed" && (
        <>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <Field label="Order status">
              <select aria-label="Order status" className="inp" value={order.status} onChange={(e) => run("order.status", { id: order.id, status: e.target.value }, "Status updated.")}>
                {ORDER_STATUSES.filter((st) => st !== "cancelled").map((st) => <option key={st} value={st}>{titleCase(st)}</option>)}
              </select>
            </Field>
            <Field label="Assign waiter">
              <select aria-label="Assign waiter" className="inp" value={order.waiterId} onChange={(e) => run("order.assign", { id: order.id, waiterId: e.target.value, tableId: order.tableId }, "Waiter assigned.")}>
                <option value="">Unassigned</option>
                {ws.members.filter((m) => ["waiter", "manager", "owner"].includes(m.role)).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </Field>
          </div>
          <div className="mt-4 rounded-xl border border-[var(--border)] p-4">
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
          <div className="mt-4 flex gap-2">
            <input aria-label="Cancellation reason" className="inp" placeholder="Cancellation / void reason (audit logged)" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
            <button type="button" className="btn btn-danger shrink-0" onClick={async () => { await run("order.cancel", { id: order.id, reason: cancelReason || "Cancelled by staff" }, "Order cancelled and stock restored."); onClose(); }}>Cancel order</button>
          </div>
        </>
      )}
    </Modal>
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
  const tables = ws.tables.filter((t) => !branchId || t.branchId === branchId || !t.branchId);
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
      {areaSections.map(({ area, areaTables }) => {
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
                      <button type="button" aria-label={`Copy code for ${tableDisplayName(t.name)}`} className="text-[var(--dim)]" onClick={() => { void navigator.clipboard?.writeText(t.code).catch(() => undefined); notify(`Table code ${t.code} copied.`); }}><Copy size={15} /></button>
                      <button type="button" aria-label={`Regenerate code for ${tableDisplayName(t.name)}`} className="text-[var(--dim)]" onClick={() => run("table.regenerateCode", { id: t.id }, "New table code generated.")}><RefreshCw size={15} /></button>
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
            <p className="mt-2 text-sm text-[var(--dim)]">Guests scan this code and your menu opens set to {tableDisplayName(qrTable.name)} (code <strong>{qrTable.code}</strong>). Orders pop up for staff with a sound alert.</p>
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
                    <button type="button" className={`btn px-2.5 py-1 text-xs ${i.status === "ready" ? "btn-ghost" : "btn-mint"}`}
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

export function Orders({ ws, mutate, notify, branchId }: { ws: Workspace; mutate: Mutate; notify: (m: string) => void; branchId: string }) {
  const [error, setError] = useState("");
  const run = useRun(mutate, notify, setError);
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [detail, setDetail] = useState<Order | null>(null);
  const orders = ws.orders.filter((o) => (!branchId || o.branchId === branchId)
    && (status === "all" || o.status === status)
    && (`#${o.orderNo} ${o.customerName}`.toLowerCase().includes(search.toLowerCase())));
  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-[var(--danger)]">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-52 flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
          <input aria-label="Search orders" placeholder="Search order number or customer…" className="inp pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select aria-label="Filter by status" className="inp w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">All statuses</option>
          {ORDER_STATUSES.map((st) => <option key={st} value={st}>{titleCase(st)}</option>)}
        </select>
      </div>
      <div className="card overflow-hidden">
        <div className="divide-y divide-[var(--border)]">
          {orders.slice(0, 100).map((o) => {
            const table = ws.tables.find((t) => t.id === o.tableId);
            const waiter = ws.members.find((m) => m.id === o.waiterId);
            return (
              <button key={o.id} type="button" onClick={() => setDetail(o)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left text-sm hover:bg-[var(--bg)]">
                <span className="font-extrabold">#{o.orderNo}</span>
                <span className="text-[var(--dim)]">{fmtDateTime(o.createdAt)}</span>
                <span>{titleCase(o.type)}{table ? ` · ${table.name}` : ""} · {o.source === "qr" ? "QR" : "POS"}</span>
                {waiter && <span className="text-[var(--dim)]">{waiter.name}</span>}
                <span className="ml-auto flex items-center gap-3">
                  <span className="tnum font-bold">{npr(o.total)}</span>
                  {o.paidPaisa < o.total && o.status !== "cancelled" && <span className="tnum text-xs font-semibold text-[var(--danger)]">{npr(o.total - o.paidPaisa)} due</span>}
                  <StatusChip status={o.status} />
                </span>
              </button>
            );
          })}
          {!orders.length && <p className="p-8 text-center text-sm text-[var(--dim)]">No orders match. QR and POS orders will appear here with full history.</p>}
        </div>
      </div>
      {detail && <OrderDetail ws={ws} order={ws.orders.find((o) => o.id === detail.id) ?? detail} run={run} onClose={() => setDetail(null)} />}
    </div>
  );
}
