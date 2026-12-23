import { useMemo, useState } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, ChefHat, ClipboardList, Receipt, Store, Table2, TrendingUp, Wallet } from "lucide-react";
import { Empty, StatusChip, dayKey, fmtTime, npr, startOfDay, type Mutate, type Workspace } from "./ui";

const PIE_COLORS = ["#20B486", "#116149", "#F5A623", "#7C6BD9", "#E45B64", "#75847D"];

export function Dashboard({ ws, branchId, setBranchId, go, mutate, notify }: {
  ws: Workspace; branchId: string; setBranchId: (v: string) => void; go: (view: string) => void;
  mutate?: Mutate; notify?: (m: string) => void;
}) {
  const orderingOpen = ws.restaurant?.orderingOpen !== 0;
  const [toggling, setToggling] = useState(false);
  const toggleOrdering = async () => {
    if (!mutate || toggling) return;
    setToggling(true);
    try {
      const r = ws.restaurant;
      await mutate("restaurant.update", {
        name: r?.name ?? "", city: r?.city ?? "", phone: r?.phone ?? "", email: r?.email ?? "", pan: r?.pan ?? "",
        vatRate: r?.vatRate ?? 13, serviceRate: r?.serviceRate ?? 10, publicUrl: r?.publicUrl ?? "",
        logoUrl: r?.logoUrl ?? "", website: r?.website ?? "", address: r?.address ?? "",
        paymentQrUrl: r?.paymentQrUrl ?? "", paymentMode: r?.paymentMode ?? "static",
        taxInclusive: r?.taxInclusive ?? 0, orderingOpen: orderingOpen ? 0 : 1,
      });
      notify?.(orderingOpen ? "Online ordering closed. Guests can still view the menu." : "Online ordering is open.");
    } catch { notify?.("Could not change ordering status."); }
    finally { setToggling(false); }
  };
  const [range, setRange] = useState(1);
  const orders = useMemo(() => ws.orders.filter((o) => !branchId || o.branchId === branchId), [ws.orders, branchId]);
  const from = startOfDay() - (range - 1) * 86400000;
  const inRange = orders.filter((o) => o.createdAt >= from && o.status !== "cancelled");
  const completed = inRange.filter((o) => o.status === "completed" || o.status === "served" || o.paidPaisa >= o.total);
  const revenue = completed.reduce((t, o) => t + o.total, 0);
  const pending = orders.filter((o) => ["new", "accepted", "preparing", "ready"].includes(o.status));
  const lowStock = ws.ingredients.filter((i) => i.stockQty <= i.threshold);
  const activeTables = ws.tables.filter((t) => t.status !== "available").length;

  const days = useMemo(() => {
    const count = Math.max(range, 14);
    return Array.from({ length: count }, (_, i) => {
      const dayStart = startOfDay() - (count - 1 - i) * 86400000;
      const key = dayKey(dayStart);
      const dayOrders = orders.filter((o) => dayKey(o.createdAt) === key && o.status !== "cancelled");
      return {
        label: new Date(dayStart).toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
        revenue: Math.round(dayOrders.filter((o) => o.status === "completed" || o.status === "served" || o.paidPaisa >= o.total).reduce((t, o) => t + o.total, 0) / 100),
        orders: dayOrders.length,
      };
    });
  }, [orders, range]);

  const popular = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; revenue: number }>();
    const ids = new Set(inRange.map((o) => o.id));
    for (const i of ws.orderItems.filter((x) => ids.has(x.orderId))) {
      const cur = map.get(i.name) ?? { name: i.name, qty: 0, revenue: 0 };
      cur.qty += i.qty; cur.revenue += i.qty * i.unitPrice;
      map.set(i.name, cur);
    }
    return [...map.values()].sort((a, b) => b.qty - a.qty).slice(0, 6);
  }, [ws.orderItems, inRange]);

  const payBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    const branchOrderIds = branchId ? new Set(orders.map((o) => o.id)) : null;
    for (const p of ws.payments.filter((x) => x.createdAt >= from && (!branchOrderIds || branchOrderIds.has(x.orderId)))) {
      map.set(p.method, (map.get(p.method) ?? 0) + p.amountPaisa);
    }
    return [...map.entries()].map(([name, value]) => ({ name, value: Math.round(value / 100) })).sort((a, b) => b.value - a.value);
  }, [ws.payments, from, branchId, orders]);

  const stats = [
    { icon: Wallet, label: range === 1 ? "Today's revenue" : `Revenue (${range} days)`, value: npr(revenue) },
    { icon: ClipboardList, label: "Total orders", value: String(inRange.length) },
    { icon: Receipt, label: "Average order value", value: completed.length ? npr(Math.round(revenue / completed.length)) : "—" },
    { icon: Table2, label: "Active tables", value: `${activeTables}/${ws.tables.length}` },
    { icon: ChefHat, label: "Pending orders", value: String(pending.length) },
    { icon: AlertTriangle, label: "Low-stock items", value: String(lowStock.length) },
  ];

  if (!ws.orders.length && !ws.items.length) {
    return (
      <Empty title="Welcome to KhajaOS" hint="Add your menu, set up tables and print QR codes — orders, billing and reports will appear here from real records."
        action={<div className="flex gap-2"><button type="button" className="btn btn-primary" onClick={() => go("menu")}>Build your menu</button><button type="button" className="btn btn-ghost" onClick={() => go("tables")}>Set up tables</button></div>} />
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-extrabold">Dashboard Summary</h2>
        <p className="mt-0.5 text-sm text-[var(--dim)]">Here is what is happening at {ws.restaurant?.name ?? "your restaurant"} today.</p>
      </div>
      <section className="card p-5" aria-label="Restaurant ordering status">
        <div className="flex items-center gap-4">
          <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${orderingOpen ? "bg-[var(--mint)] text-[var(--accent-dark)]" : "bg-red-50 text-[var(--danger)]"}`}>
            <Store size={24} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-extrabold">Guest Ordering</p>
            <p className={`text-sm font-semibold ${orderingOpen ? "text-[var(--accent-dark)]" : "text-[var(--danger)]"}`}>
              {orderingOpen ? "Open — table QR ordering and waiter calls are live." : "Closed — guests can browse the menu only."}
            </p>
          </div>
          <button type="button" role="switch" aria-checked={orderingOpen} aria-label="Guest ordering open" disabled={toggling} onClick={() => void toggleOrdering()}
            className={`relative h-9 w-16 shrink-0 rounded-full transition-colors ${orderingOpen ? "bg-[var(--accent)]" : "bg-[var(--border)]"} ${toggling ? "opacity-60" : ""}`}>
            <span className={`absolute top-1 h-7 w-7 rounded-full bg-white shadow transition-all ${orderingOpen ? "left-8" : "left-1"}`} />
          </button>
        </div>
        <p className="mt-3 text-sm text-[var(--dim)]">
          Switch to <strong className="text-[var(--text)]">Closed</strong> during breaks or after hours: scanned table QRs still show the menu, but <strong className="text-[var(--text)]">QR orders and waiter calls pause</strong>. Staff POS keeps working as usual.
        </p>
      </section>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Branch" className="inp w-auto" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
          <option value="">All branches</option>
          {ws.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        {[["Today", 1], ["7 days", 7], ["30 days", 30]].map(([label, v]) => (
          <button key={label} type="button" onClick={() => setRange(v as number)} className={`btn ${range === v ? "btn-primary" : "btn-ghost"}`}>{label}</button>
        ))}
        <span className="ml-auto hidden items-center gap-1 text-sm text-[var(--dim)] sm:flex"><TrendingUp size={16} className="text-[var(--accent)]" /> Live from your records</span>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        {stats.map((st) => (
          <div key={st.label} className="card p-4">
            <st.icon size={19} className="text-[var(--accent)]" />
            <p className="tnum mt-2 text-xl font-extrabold">{st.value}</p>
            <p className="text-xs font-medium text-[var(--dim)]">{st.label}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="card p-5 xl:col-span-2">
          <h3 className="font-bold">Revenue trend</h3>
          <div className="mt-3 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={days}>
                <CartesianGrid stroke="#E5EDE8" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} />
                <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : `${Math.round(v)}`)} />
                <Tooltip formatter={(v) => [`NPR ${Number(v).toLocaleString()}`, "Revenue"]} />
                <Area type="monotone" dataKey="revenue" stroke="#20B486" fill="#E9F8F1" strokeWidth={2.5} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <h3 className="mt-4 font-bold">Order volume</h3>
          <div className="mt-2 h-32">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={days}>
                <CartesianGrid stroke="#E5EDE8" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} />
                <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip formatter={(v) => [v, "Orders"]} />
                <Bar dataKey="orders" fill="#116149" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="space-y-4">
          <div className="card p-5">
            <h3 className="font-bold">Payment methods</h3>
            {payBreakdown.length ? (
              <>
                <div className="h-40">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={payBreakdown} dataKey="value" nameKey="name" innerRadius={42} outerRadius={68} paddingAngle={2}>
                        {payBreakdown.map((entry, i) => <Cell key={entry.name} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                      </Pie>
                      <Tooltip formatter={(v) => [`NPR ${Number(v).toLocaleString()}`, ""]} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <ul className="space-y-1 text-sm">
                  {payBreakdown.map((p, i) => (
                    <li key={p.name} className="flex justify-between"><span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />{p.name}</span><span className="tnum font-semibold">{npr(p.value * 100)}</span></li>
                  ))}
                </ul>
              </>
            ) : <p className="mt-2 text-sm text-[var(--dim)]">No payments recorded in this period yet.</p>}
          </div>
          <div className="card p-5">
            <h3 className="font-bold">Popular menu items</h3>
            <ul className="mt-3 space-y-2.5 text-sm">
              {popular.map((p) => (
                <li key={p.name}>
                  <div className="flex justify-between"><span className="font-medium">{p.name}</span><span className="tnum text-[var(--dim)]">{p.qty} sold · {npr(p.revenue)}</span></div>
                  <div className="mt-1 h-1.5 rounded-full bg-[var(--mint)]"><div className="h-1.5 rounded-full bg-[var(--accent)]" style={{ width: `${Math.round(p.qty / (popular[0]?.qty ?? 1) * 100)}%` }} /></div>
                </li>
              ))}
              {!popular.length && <li className="text-[var(--dim)]">No sales in this period yet.</li>}
            </ul>
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card p-5">
          <div className="flex items-center justify-between"><h3 className="font-bold">Recent orders</h3><button type="button" className="text-sm font-semibold text-[var(--accent-dark)]" onClick={() => go("orders")}>View all</button></div>
          <ul className="mt-3 space-y-2.5 text-sm">
            {orders.slice(0, 7).map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-2">
                <span><span className="font-semibold">#{o.orderNo}</span> <span className="text-[var(--dim)]">{fmtTime(o.createdAt)} · {o.source === "qr" ? "QR" : "POS"}</span></span>
                <span className="flex items-center gap-2"><span className="tnum font-semibold">{npr(o.total)}</span><StatusChip status={o.status} /></span>
              </li>
            ))}
          </ul>
        </div>
        <div className="card p-5">
          <div className="flex items-center justify-between"><h3 className="font-bold">Kitchen queue</h3><button type="button" className="text-sm font-semibold text-[var(--accent-dark)]" onClick={() => go("kds")}>Open KDS</button></div>
          <ul className="mt-3 space-y-2.5 text-sm">
            {pending.slice(0, 7).map((o) => (
              <li key={o.id} className="flex items-center justify-between">
                <span className="font-semibold">#{o.orderNo} {o.priority ? <span className="chip bg-red-50 text-[var(--danger)]">Priority</span> : null}</span>
                <StatusChip status={o.status} />
              </li>
            ))}
            {!pending.length && <li className="text-[var(--dim)]">Kitchen is clear. New orders will appear here.</li>}
          </ul>
        </div>
        <div className="card p-5">
          <div className="flex items-center justify-between"><h3 className="font-bold">Low-stock alerts</h3><button type="button" className="text-sm font-semibold text-[var(--accent-dark)]" onClick={() => go("inventory")}>Inventory</button></div>
          <ul className="mt-3 space-y-2.5 text-sm">
            {lowStock.slice(0, 7).map((i) => (
              <li key={i.id} className="flex justify-between"><span className="font-medium">{i.name}</span><span className="tnum font-semibold text-[var(--danger)]">{i.stockQty} {i.unit} left</span></li>
            ))}
            {!lowStock.length && <li className="text-[var(--dim)]">Stock levels look healthy.</li>}
          </ul>
          <h3 className="mt-5 border-t border-[var(--border)] pt-4 font-bold">Recent transactions</h3>
          <ul className="mt-2 space-y-2 text-sm">
            {ws.payments.slice(0, 4).map((p) => (
              <li key={p.id} className="flex justify-between"><span>{p.method}</span><span className="tnum font-semibold">{npr(p.amountPaisa)}</span></li>
            ))}
            {!ws.payments.length && <li className="text-[var(--dim)]">No transactions yet.</li>}
          </ul>
        </div>
      </div>
    </div>
  );
}
