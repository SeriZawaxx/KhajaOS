import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Bell, CheckCircle2, ChevronDown, ChevronUp, Minus, Plus, ShoppingCart, Star, Trash2 } from "lucide-react";
import { api } from "./api";

const FIELDS: any = new Proxy({}, { get: () => new Proxy({}, { get: () => ({}) }) });
import { Field, Modal, MomoIcon, StatusChip, npr, resolveTable, titleCase, type Category, type MenuItem } from "./ui";

interface CartLine { key: string; item: MenuItem; qty: number; variant: string; addons: string[]; note: string; unitPrice: number }
interface MenuData {
  restaurant: { id: string; name: string; slug: string; city: string; phone: string; serviceRate: number; vatRate: number; logoUrl?: string; paymentQrUrl?: string; orderingOpen?: number; requireTablePin?: number };
  categories: Category[]; items: MenuItem[];
  branches: { id: string; name: string }[]; tables: { id: string; name: string; branchId: string; status: string; receiveOrders: number }[];
}



export function Customer({ slug, tableId: scannedTableId = "", branchId: scannedBranchId = "", orderType = "", fromQr = false, onBack }: { slug: string; tableId?: string; branchId?: string; orderType?: string; fromQr?: boolean; onBack: () => void }) {
  const menu = useQuery({ queryKey: ["customer-menu", slug], queryFn: async () => (await api.customerMenu({ slug })) as MenuData });
  const [search, setSearch] = useState("");
  const [cat, setCat] = useState("all");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customizing, setCustomizing] = useState<MenuItem | null>(null);
  const [showCart, setShowCart] = useState(false);
  const [type, setType] = useState(orderType === "takeaway" ? "takeaway" : "dine_in");
  const [tableId, setTableId] = useState(scannedTableId);
  const [tableLocked, setTableLocked] = useState(!!scannedTableId);
  const [name, setName] = useState("");
  const [tablePin, setTablePin] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [placed, setPlaced] = useState<{ orderId: string; orderNo: number; total: number } | null>(null);
  const [history, setHistory] = useState<{ orderId: string; orderNo: number }[]>(() => {
    try { return JSON.parse(localStorage.getItem(`khaja-orders-${slug}`) ?? "[]") as { orderId: string; orderNo: number }[]; } catch { return []; }
  });
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [trackerOpen, setTrackerOpen] = useState(true);
  const [cartPulse, setCartPulse] = useState(0);
  const [addedToast, setAddedToast] = useState("");
  const cartBtnRef = useRef<HTMLButtonElement>(null);

  const track = useQuery({
    queryKey: ["track", placed?.orderId],
    queryFn: async () => api.trackOrder({ orderId: placed?.orderId ?? "" }),
    enabled: !!placed, refetchInterval: 5000,
  });

  useEffect(() => {
    const prevBg = document.body.style.background;
    const meta = document.querySelector('meta[name="theme-color"]');
    const prevTheme = meta?.getAttribute("content") ?? "";
    document.body.style.background = "#20B486";
    document.documentElement.style.background = "#20B486";
    meta?.setAttribute("content", "#20B486");
    return () => {
      document.body.style.background = prevBg;
      document.documentElement.style.background = "";
      if (meta && prevTheme) meta.setAttribute("content", prevTheme);
    };
  }, []);
  const data = menu.data;
  const visible = useMemo(() => (data?.items ?? []).filter((i) =>
    (cat === "all" || i.categoryId === cat) &&
    (`${i.name} ${i.nameNe} ${i.description}`.toLowerCase().includes(search.toLowerCase()))), [data, cat, search]);
  const subtotal = cart.reduce((t, l) => t + l.unitPrice * l.qty, 0);
  const service = type === "dine_in" && data ? Math.round(subtotal * data.restaurant.serviceRate / 100) : 0;
  const vat = data ? Math.round((subtotal + service) * data.restaurant.vatRate / 100) : 0;

  const scannedTable = data ? resolveTable(data.tables, scannedTableId) : undefined;
  const scannedBranch = data?.branches.find((b) => b.id === scannedBranchId);
  const branchTables = scannedBranch ? (data?.tables.filter((t) => t.branchId === scannedBranch.id) ?? []) : (data?.tables ?? []);
  useEffect(() => { if (scannedTable && tableId !== scannedTable.id) setTableId(scannedTable.id); }, [scannedTable, tableId]);
  useEffect(() => { if (data && !tableId && branchTables[0]) setTableId(branchTables[0].id); }, [data, tableId, branchTables]);

  const addLine = (line: CartLine) => {
    setCart((prev) => {
      const existing = prev.find((l) => l.key === line.key);
      if (existing) return prev.map((l) => (l.key === line.key ? { ...l, qty: l.qty + line.qty } : l));
      return [...prev, line];
    });
    setCustomizing(null);
    // Fly-to-cart: clone the food photo and arc it into the cart button.
    try {
      const cartEl = cartBtnRef.current;
      if (cartEl) {
        const target = cartEl.getBoundingClientRect();
        const fly = document.createElement("div");
        const size = 84;
        const startX = window.innerWidth / 2 - size / 2;
        const startY = window.innerHeight * 0.32;
        fly.style.cssText = `position:fixed;left:${startX}px;top:${startY}px;width:${size}px;height:${size}px;border-radius:20px;overflow:hidden;z-index:60;pointer-events:none;box-shadow:0 16px 40px rgba(0,0,0,.30);background:#E9F8F1;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:34px;color:#116149`;
        if (line.item.imageUrl) {
          const img = document.createElement("img");
          img.src = line.item.imageUrl;
          img.style.cssText = "width:100%;height:100%;object-fit:cover";
          fly.appendChild(img);
        } else {
          fly.textContent = line.item.name.slice(0, 1);
        }
        document.body.appendChild(fly);
        const dx = target.left + target.width / 2 - (startX + size / 2);
        const dy = target.top + target.height / 2 - (startY + size / 2);
        const anim = fly.animate([
          { transform: "translate(0,0) scale(1)", opacity: 1, borderRadius: "20px" },
          { transform: `translate(${dx * 0.55}px, ${dy * 0.35 - 90}px) scale(.62)`, opacity: 1, offset: 0.55 },
          { transform: `translate(${dx}px, ${dy}px) scale(.14)`, opacity: 0.55, borderRadius: "50%" },
        ], { duration: 720, easing: "cubic-bezier(.32,.72,0,1)" });
        anim.onfinish = () => { fly.remove(); setCartPulse((v) => v + 1); };
        window.setTimeout(() => fly.remove(), 900);
      } else {
        setCartPulse((v) => v + 1);
      }
    } catch { setCartPulse((v) => v + 1); }
    setAddedToast(`${line.item.name} added to cart!`);
    try { navigator.vibrate?.([35]); } catch { /* ignore */ }
    window.setTimeout(() => setAddedToast(""), 2200);
  };
  const orderingClosed = data?.restaurant.orderingOpen === 0;
  const orderingPaused = orderingClosed || (!!scannedTable && !scannedTable.receiveOrders);
  const placeOrder = async () => {
    setError("");
    if (orderingPaused) { setError(`Ordering is paused for Table ${scannedTable?.name} right now. Please ask a staff member for help.`); return; }
    if (!cart.length) { setError("Your cart is empty."); return; }
    if (type === "dine_in" && !tableId) { setError("Please choose your table."); return; }
    try {
      const res = await api.guestOrder({
        slug,
        payload: {
          type, tableId, tablePin, customerName: name, customerPhone: phone, branchId: scannedTable?.branchId ?? scannedBranch?.id ?? data?.branches[0]?.id ?? "",
          items: cart.map((l) => ({ menuItemId: l.item.id, qty: l.qty, variant: l.variant, addons: l.addons, note: l.note })),
        },
      }) as { orderId: string; orderNo: number; total: number };
      setPlaced(res);
      try { navigator.vibrate?.([90, 50, 140]); } catch { /* haptics unsupported (e.g. iOS Safari) */ }
      setCart([]); setShowCart(false);
      const next = [{ orderId: res.orderId, orderNo: res.orderNo }, ...history].slice(0, 10);
      setHistory(next);
      localStorage.setItem(`khaja-orders-${slug}`, JSON.stringify(next));
    } catch (e) {
      try { navigator.vibrate?.([220]); } catch { /* ignore */ }
      setError(e instanceof Error ? e.message : "Could not place the order.");
    }
  };

  if (menu.isPending) return <div className="p-10 text-center text-[var(--dim)]">Loading menu…</div>;
  if (menu.error || !data) return (
    <div className="mx-auto max-w-md p-6 pt-16 text-center">
      <p className="font-bold">This menu is not available</p>
      <p className="mt-1 text-sm text-[var(--dim)]">{menu.error instanceof Error ? menu.error.message : "Check the menu code and try again."}</p>
      {!fromQr && <button type="button" onClick={onBack} className="btn btn-primary mt-5">Back to KhajaOS</button>}
    </div>
  );

  const tracked = track.data as { order: { orderNo: number; status: string; total: number; paidPaisa: number }; items: { name: string; qty: number; status: string; variant: string }[] } | undefined;

  return (
    <div className="mx-auto min-h-screen max-w-2xl bg-[var(--bg)] pb-28">
      <header className="-mt-px rounded-b-[32px] bg-gradient-to-b from-[var(--accent)] to-[var(--accent-dark)] px-4 pb-10 pt-safe text-white shadow-lg">
        {!fromQr && <button type="button" onClick={onBack} className="mt-3 flex items-center gap-1 text-sm font-medium text-emerald-100"><ArrowLeft size={16} /> KhajaOS</button>}
        {addedToast && (
        <div role="status" className="toast-drop fixed left-1/2 top-4 z-50 -translate-x-1/2 rounded-full bg-[var(--accent-dark)] px-5 py-2.5 text-sm font-bold text-white shadow-xl">
          ✓ {addedToast}
        </div>
      )}
      {placed && tracked && (
          <section className="mt-3 rounded-3xl bg-white p-4 text-[var(--text)] shadow-xl" aria-label="Order tracking">
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-amber-800">● {tracked.order.status === "new" ? "Pending" : titleCase(tracked.order.status)}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-extrabold">Order <span className="text-[var(--accent)]">#ORD-{String(tracked.order.orderNo).padStart(3, "0")}</span></p>
                <p className="text-[11px] text-[var(--dim)]">just now{scannedTable ? ` · Table ${scannedTable.name}` : ""}</p>
              </div>
              <span className="tnum font-extrabold">{npr(tracked.order.total)}</span>
              <button type="button" aria-label={trackerOpen ? "Collapse tracker" : "Expand tracker"} className="rounded-full bg-[var(--mint)] p-1.5 text-[var(--accent-dark)]" onClick={() => setTrackerOpen((v) => !v)}>
                {trackerOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </button>
            </div>
            {trackerOpen && (
              <div className="mt-4 flex items-start">
                {[["new", "🧾", "Placed"], ["preparing", "🔥", "Preparing"], ["ready", "🍽️", "Ready"], ["served", "🍴", "Served"], ["completed", "✓", "Done"]].map(([step, icon, label], i, arr) => {
                  const order = ["new", "accepted", "preparing", "ready", "served", "completed"];
                  const stepIdx = order.indexOf(step ?? "");
                  const curIdx = order.indexOf(tracked.order.status);
                  const done = curIdx >= stepIdx;
                  const current = (step === "new" && curIdx <= 1) || step === tracked.order.status;
                  return (
                    <div key={step} className="relative flex flex-1 flex-col items-center">
                      {i < arr.length - 1 && <span className={`absolute left-1/2 top-[17px] h-0.5 w-full ${done && curIdx > stepIdx ? "bg-[var(--accent)]" : "bg-[var(--border)]"}`} />}
                      <span className={`relative z-10 flex h-9 w-9 items-center justify-center rounded-full text-sm ${done ? "bg-[var(--accent)] text-white" : "bg-[#EEF2F0] text-[var(--dim)]"} ${current ? "ring-4 ring-[var(--mint)]" : ""}`}>{icon}</span>
                      <span className={`mt-1.5 text-[9px] font-extrabold uppercase tracking-wide ${done ? "text-[var(--accent-dark)]" : "text-[var(--dim)]"}`}>{label}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
        <div className="mt-4 text-center">
          {scannedTable ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-4 py-1.5 text-sm font-bold">🍽 Table {scannedTable.name}</span>
          ) : scannedBranch ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-4 py-1.5 text-sm font-bold">{scannedBranch.name} branch</span>
          ) : orderType === "takeaway" ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-4 py-1.5 text-sm font-bold">Takeaway — pick up at the counter</span>
          ) : null}
          <div className="mt-2.5 flex items-center justify-center gap-2.5">
            {data.restaurant.logoUrl && <img src={data.restaurant.logoUrl} alt={`${data.restaurant.name} logo`} className="h-9 w-9 rounded-xl bg-white object-cover shadow" />}
            <h1 className="text-[22px] font-extrabold leading-tight">{data.restaurant.name}</h1>
          </div>
          <p className="mt-1 text-[13px] text-emerald-100/90">Fresh • Fast • Delicious{data.restaurant.city ? ` · ${data.restaurant.city}` : ""}</p>
        </div>
        {orderingPaused && (
          <p role="alert" className="mt-3 rounded-xl bg-amber-100 px-4 py-3 text-center text-sm font-bold text-amber-900">
            {orderingClosed ? "Online ordering is closed right now — you can browse the menu, and our staff will be happy to take your order." : "Ordering is paused for this table right now — please ask a staff member and they will take your order."}
          </p>
        )}
      </header>
      <div className="relative z-10 mx-auto -mt-6 max-w-md px-4">
        <MomoIcon className="absolute left-7 top-1/2 h-6 w-6 -translate-y-1/2 text-[var(--accent)]" />
        <input aria-label="Search menu" placeholder="Search menu items..." value={search} onChange={(e) => setSearch(e.target.value)}
          className="w-full rounded-full border-0 bg-white py-3.5 pl-12 pr-4 text-sm text-[var(--text)] shadow-lg outline-none ring-[var(--accent)] transition-shadow placeholder:text-[var(--dim)] focus:ring-4 focus:ring-emerald-300/50" />
      </div>

      {placed && tracked && (
        <section className="card mx-4 mt-4 border-[var(--accent)] p-5" aria-label="Order tracking">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-extrabold"><CheckCircle2 className="text-[var(--accent)]" /> Order #{tracked.order.orderNo}</h2>
            <StatusChip status={tracked.order.status} />
          </div>
          <ul className="mt-3 space-y-1 text-sm">
            {tracked.items.map((i, idx) => <li key={idx} className="flex justify-between"><span>{i.qty} × {i.name}{i.variant ? ` (${i.variant})` : ""}</span><span className="text-[var(--dim)]">{titleCase(i.status)}</span></li>)}
          </ul>
          <p className="tnum mt-3 text-sm font-bold">Total {npr(tracked.order.total)}{tracked.order.paidPaisa >= tracked.order.total ? " · Paid" : " · Pay at counter or to your waiter"}</p>
          {tracked.order.paidPaisa < tracked.order.total && data.restaurant.paymentQrUrl && (
            <div className="mt-3 rounded-2xl border border-[var(--border)] p-4 text-center">
              <p className="text-sm font-extrabold">SCAN TO PAY · {npr(tracked.order.total - tracked.order.paidPaisa)}</p>
              <img src={data.restaurant.paymentQrUrl} alt="Restaurant payment QR" className="mx-auto mt-2 h-44 w-44 rounded-xl object-contain" />
              <p className="mt-2 text-xs text-[var(--dim)]">Open your payment app (eSewa / Khalti / FonePay / banking) and scan this QR.</p>
            </div>
          )}
          {!feedbackSent ? (
            <div className="mt-4 border-t border-[var(--border)] pt-4">
              <p className="text-center text-sm font-semibold">How was your experience?</p>
              <div className="mt-2 flex justify-center gap-1">
                {[1, 2, 3, 4, 5].map((r) => (
                  <button key={r} type="button" aria-label={`${r} stars`} onClick={() => setRating(r)}>
                    <Star size={26} className={r <= rating ? "fill-[var(--warn)] text-[var(--warn)]" : "text-[var(--border)]"} />
                  </button>
                ))}
              </div>
              <textarea {...FIELDS.submitFeedback.comment} aria-label="Feedback comment" className="inp mt-2" rows={2} placeholder="Tell the restaurant…" value={comment} onChange={(e) => setComment(e.target.value)} />
              <button type="button" className="btn btn-mint mt-2" onClick={async () => {
                await api.submitFeedback({ restaurantId: data.restaurant.id, orderId: placed.orderId, name: name || "Guest", rating, comment });
                setFeedbackSent(true);
              }}>Send feedback</button>
            </div>
          ) : <p className="mt-3 text-sm font-medium text-[var(--accent-dark)]">Thanks for your feedback.</p>}
        </section>
      )}

      <div className="sticky top-0 z-20 flex gap-2 overflow-x-auto bg-[var(--bg)]/95 px-4 py-3 backdrop-blur sm:justify-center">
        <button type="button" onClick={() => setCat("all")} className={`chip shrink-0 px-4 py-2 ${cat === "all" ? "bg-[var(--accent)] text-white" : "bg-white text-[var(--dim)] border border-[var(--border)]"}`}>🥟 All Items</button>
        {data.categories.map((c) => (
          <button key={c.id} type="button" onClick={() => setCat(c.id)} className={`chip shrink-0 px-4 py-2 ${cat === c.id ? "bg-[var(--accent)] text-white" : "bg-white text-[var(--dim)] border border-[var(--border)]"}`}>{c.name}{c.nameNe ? ` · ${c.nameNe}` : ""}</button>
        ))}
      </div>

      <main className="space-y-6 px-4">
        {data.categories.filter((c) => cat === "all" || c.id === cat).map((c) => {
          const items = visible.filter((i) => i.categoryId === c.id);
          if (!items.length) return null;
          return (
            <section key={c.id}>
              <h2 className="mb-3 flex items-center gap-3 text-base font-extrabold uppercase tracking-wider">{c.name} {c.nameNe && <span className="text-sm font-medium normal-case tracking-normal text-[var(--dim)]">{c.nameNe}</span>}<span className="h-px flex-1 bg-[var(--border)]" /></h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {items.map((item) => {
                  const inCart = cart.filter((l) => l.item.id === item.id).reduce((sum, l) => sum + l.qty, 0);
                  return (
                  <article key={item.id} className="card overflow-hidden p-0">
                    {item.imageUrl
                      ? <img src={item.imageUrl} alt={item.name} className="h-28 w-full object-cover" loading="lazy" />
                      : <div className="flex h-28 w-full items-center justify-center bg-[var(--mint)] text-4xl font-extrabold text-[var(--accent-dark)]">{item.name.slice(0, 1)}</div>}
                    <div className="p-3">
                      <h3 className="text-sm font-bold leading-snug">{item.name}</h3>
                      {item.nameNe && <p className="text-[11px] text-[var(--dim)]">{item.nameNe}</p>}
                      <p className="mt-1 text-[11px] text-[var(--dim)]">⭐ {item.discountPct > 0 ? "Offer" : "Popular"}{item.description ? ` · ${item.description.slice(0, 28)}${item.description.length > 28 ? "…" : ""}` : ""}</p>
                      <div className="mt-2 flex items-center justify-between">
                        <span className="tnum text-sm font-extrabold">
                          {item.discountPct > 0 && <span className="mr-1 text-xs font-medium text-[var(--dim)] line-through">{npr(item.pricePaisa)}</span>}
                          Rs. <span className="text-[var(--accent)]">{Math.round(item.pricePaisa * (1 - item.discountPct / 100) / 100)}</span>
                        </span>
                        <button type="button" disabled={!!item.soldOut} aria-label={item.soldOut ? `${item.name} sold out` : `Add ${item.name}`}
                          onClick={() => setCustomizing(item)}
                          className="relative flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent)] text-white shadow-md transition hover:scale-105 active:scale-95 disabled:bg-[var(--border)] disabled:text-[var(--dim)] disabled:shadow-none">
                          {item.soldOut ? <span className="text-[9px] font-extrabold">OUT</span> : <Plus size={20} strokeWidth={3} />}
                          {inCart > 0 && <span key={inCart} className="badge-pop tnum absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-white bg-[var(--accent-dark)] px-0.5 text-[10px] font-extrabold text-white">{inCart}</span>}
                        </button>
                      </div>
                    </div>
                  </article>
                  );
                })}
              </div>
            </section>
          );
        })}
        {!visible.length && <p className="py-10 text-center text-[var(--dim)]">No dishes match your search.</p>}
        {history.length > 0 && !placed && (
          <section className="card p-4">
            <h2 className="text-center font-bold">Your recent orders here</h2>
            <div className="mt-2 flex flex-wrap gap-2">
              {history.map((h) => (
                <button key={h.orderId} type="button" className="btn btn-mint" onClick={() => setPlaced({ orderId: h.orderId, orderNo: h.orderNo, total: 0 })}>Track #{h.orderNo}</button>
              ))}
            </div>
          </section>
        )}
      </main>

      <div className="fixed inset-x-0 bottom-0 z-30 pb-safe">
        <div className="mx-auto flex max-w-2xl items-center justify-between rounded-t-[28px] bg-white px-6 py-3 shadow-[0_-8px_30px_rgba(0,0,0,0.10)]">
          <button type="button" aria-label="Call waiter" disabled={!scannedTable || orderingClosed}
            className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--accent)] text-white shadow-lg transition hover:scale-105 active:scale-95 disabled:opacity-40"
            onClick={async () => {
              if (!scannedTable) return;
              try { navigator.vibrate?.([60]); } catch { /* ignore */ }
              try { await api.waiterCall({ slug, tableId: scannedTable.id }); setError("Waiter called — someone will come to your table."); }
              catch { setError("Could not call a waiter. Please wave to staff."); }
            }}>
            <Bell size={24} />
          </button>
          <div className="text-center">
            {cart.length > 0
              ? <button type="button" onClick={() => setShowCart(true)} className="tnum text-sm font-extrabold text-[var(--accent-dark)]">{cart.reduce((t, l) => t + l.qty, 0)} items · {npr(subtotal)}<span className="block text-[11px] font-bold text-[var(--dim)]">Tap cart to order →</span></button>
              : <p className="text-[11px] font-bold text-[var(--dim)]">Powered by <strong className="text-[var(--text)]">KhajaOS</strong><span className="block">8848 Designs</span></p>}
          </div>
          <button ref={cartBtnRef} type="button" aria-label="View cart" onClick={() => cart.length && setShowCart(true)}
            key={cartPulse} className={`relative flex h-14 w-14 items-center justify-center rounded-full bg-[var(--accent-dark)] text-white shadow-lg transition hover:scale-105 active:scale-95 ${cartPulse ? "cart-pulse" : ""}`}>
            <ShoppingCart size={24} />
            {cart.length > 0 && <span key={`b${cartPulse}`} className="badge-pop tnum absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-white bg-[var(--danger)] px-1 text-xs font-extrabold text-white">{cart.reduce((t, l) => t + l.qty, 0)}</span>}
          </button>
        </div>
      </div>

      {customizing && <Customize item={customizing} onClose={() => setCustomizing(null)} onAdd={addLine} />}
      {showCart && (
        <Modal title="Your order" onClose={() => setShowCart(false)} wide>
          <div className="space-y-3">
            {cart.map((l) => (
              <div key={l.key} className="flex items-center gap-3 rounded-xl border border-[var(--border)] p-3">
                <div className="flex-1">
                  <p className="text-sm font-bold">{l.item.name}{l.variant ? ` · ${l.variant}` : ""}</p>
                  {l.addons.length > 0 && <p className="text-xs text-[var(--dim)]">+ {l.addons.join(", ")}</p>}
                  {l.note && <p className="text-xs text-[var(--dim)]">“{l.note}”</p>}
                  <p className="tnum text-sm font-semibold text-[var(--accent-dark)]">{npr(l.unitPrice * l.qty)}</p>
                </div>
                <div className="flex items-center gap-1">
                  <button type="button" aria-label="Decrease quantity" className="btn btn-ghost px-2" onClick={() => setCart(cart.map((x) => x.key === l.key ? { ...x, qty: Math.max(1, x.qty - 1) } : x))}><Minus size={15} /></button>
                  <span className="tnum w-6 text-center font-bold">{l.qty}</span>
                  <button type="button" aria-label="Increase quantity" className="btn btn-ghost px-2" onClick={() => setCart(cart.map((x) => x.key === l.key ? { ...x, qty: x.qty + 1 } : x))}><Plus size={15} /></button>
                  <button type="button" aria-label="Remove item" className="btn btn-danger px-2" onClick={() => setCart(cart.filter((x) => x.key !== l.key))}><Trash2 size={15} /></button>
                </div>
              </div>
            ))}
            <div className="grid grid-cols-3 gap-2">
              {[["dine_in", "Dine-in"], ["takeaway", "Takeaway"], ["delivery", "Delivery"]].map(([v, label]) => (
                <button key={v} type="button" onClick={() => setType(v ?? "dine_in")} className={`btn ${type === v ? "btn-primary" : "btn-ghost"}`}>{label}</button>
              ))}
            </div>
            {type === "dine_in" && (tableLocked && scannedTable ? (
              <div className="flex items-center justify-between rounded-xl bg-[var(--mint)] px-4 py-3">
                <span className="text-sm font-bold text-[var(--accent-dark)]">Ordering for Table {scannedTable.name} (scanned QR)</span>
                <button type="button" className="text-sm font-semibold text-[var(--accent-dark)] underline" onClick={() => setTableLocked(false)}>Change</button>
              </div>
            ) : (
              <Field label="Your table">
                <select aria-label="Your table" className="inp" value={tableId} onChange={(e) => setTableId(e.target.value)}>
                  {branchTables.map((t) => <option key={t.id} value={t.id}>Table {t.name}</option>)}
                </select>
              </Field>
            ))}
            {type === "dine_in" && data.restaurant.requireTablePin !== 0 && (
              <Field label="Table PIN (shown on your table)">
                <input aria-label="Table PIN" inputMode="numeric" maxLength={4} placeholder="4-digit PIN" className="inp text-center text-lg font-extrabold tracking-[0.4em]" value={tablePin} onChange={(e) => setTablePin(e.target.value.replace(/\D/g, ""))} />
              </Field>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Name (optional)"><input {...FIELDS.submitFeedback.name} aria-label="Your name" className="inp" value={name} onChange={(e) => setName(e.target.value)} /></Field>
              <Field label="Phone (optional)"><input aria-label="Your phone" className="inp" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
            </div>
            <dl className="space-y-1 rounded-xl bg-[var(--bg)] p-4 text-sm">
              <div className="flex justify-between"><dt>Subtotal</dt><dd className="tnum">{npr(subtotal)}</dd></div>
              {service > 0 && <div className="flex justify-between"><dt>Service charge ({data.restaurant.serviceRate}%)</dt><dd className="tnum">{npr(service)}</dd></div>}
              <div className="flex justify-between"><dt>VAT ({data.restaurant.vatRate}%)</dt><dd className="tnum">{npr(vat)}</dd></div>
              <div className="flex justify-between border-t border-[var(--border)] pt-2 text-base font-extrabold"><dt>Total</dt><dd className="tnum">{npr(subtotal + service + vat)}</dd></div>
            </dl>
            {error && <p role="alert" className="text-sm font-medium text-[var(--danger)]">{error}</p>}
            <button type="button" onClick={placeOrder} disabled={orderingPaused} className="btn btn-primary w-full py-3 text-base disabled:opacity-50">{orderingClosed ? "Online ordering closed" : orderingPaused ? "Ordering paused for this table" : "Confirm order"}</button>
            <p className="text-center text-xs text-[var(--dim)]">No registration needed. Pay at the counter, to your waiter, or by wallet QR after ordering.</p>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Customize({ item, onClose, onAdd }: { item: MenuItem; onClose: () => void; onAdd: (l: CartLine) => void }) {
  const [variant, setVariant] = useState(item.variants[0]?.name ?? "");
  const [addons, setAddons] = useState<string[]>([]);
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState("");
  const base = Math.round(item.pricePaisa * (1 - item.discountPct / 100));
  const unit = base + (item.variants.find((v) => v.name === variant)?.pricePaisa ?? 0)
    + item.addons.filter((a) => addons.includes(a.name)).reduce((t, a) => t + a.pricePaisa, 0);
  return (
    <Modal title={item.name} onClose={onClose}>
      <p className="text-sm text-[var(--dim)]">{item.description}</p>
      {item.variants.length > 0 && (
        <div className="mt-4">
          <p className="lbl">Size / variant</p>
          <div className="flex flex-wrap gap-2">
            {item.variants.map((v) => (
              <button key={v.name} type="button" onClick={() => setVariant(v.name)} className={`btn ${variant === v.name ? "btn-primary" : "btn-ghost"}`}>
                {v.name} {v.pricePaisa !== 0 && <span className="tnum">({v.pricePaisa > 0 ? "+" : "−"}{npr(Math.abs(v.pricePaisa))})</span>}
              </button>
            ))}
          </div>
        </div>
      )}
      {item.addons.length > 0 && (
        <div className="mt-4">
          <p className="lbl">Extras</p>
          <div className="space-y-2">
            {item.addons.map((a) => (
              <label key={a.name} className="flex items-center justify-between rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm">
                <span className="flex items-center gap-2">
                  <input type="checkbox" aria-label={a.name} checked={addons.includes(a.name)}
                    onChange={(e) => setAddons(e.target.checked ? [...addons, a.name] : addons.filter((x) => x !== a.name))} />
                  {a.name}
                </span>
                <span className="tnum font-semibold">+{npr(a.pricePaisa)}</span>
              </label>
            ))}
          </div>
        </div>
      )}
      <div className="mt-4"><Field label="Special instructions"><input aria-label="Special instructions" className="inp" placeholder="Less spicy, no onion…" value={note} onChange={(e) => setNote(e.target.value)} /></Field></div>
      <div className="mt-5 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Decrease quantity" className="btn btn-ghost px-2.5" onClick={() => setQty(Math.max(1, qty - 1))}><Minus size={16} /></button>
          <span className="tnum w-7 text-center text-lg font-extrabold">{qty}</span>
          <button type="button" aria-label="Increase quantity" className="btn btn-ghost px-2.5" onClick={() => setQty(qty + 1)}><Plus size={16} /></button>
        </div>
        <button type="button" className="btn btn-primary px-6" onClick={() => onAdd({
          key: `${item.id}|${variant}|${addons.sort().join(",")}|${note}`, item, qty, variant, addons, note, unitPrice: unit,
        })}>Add · {npr(unit * qty)}</button>
      </div>
    </Modal>
  );
}
