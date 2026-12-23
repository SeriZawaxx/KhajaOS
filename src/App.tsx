import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3, Bell, BellOff, ChefHat, ClipboardList, LayoutDashboard, LogOut, MenuSquare, MonitorSmartphone,
  Package, QrCode, Settings, ShieldCheck, Table2, Users, Wallet, X,
} from "lucide-react";
import { api } from "./api";

const FIELDS: any = new Proxy({}, { get: () => new Proxy({}, { get: () => ({}) }) });
import { Landing } from "./Landing";
// Route-level code splitting: guests scanning a QR and landing visitors
// should not download the dashboard charts and every staff module.
const Customer = lazy(() => import("./Customer").then((m) => ({ default: m.Customer })));
const Dashboard = lazy(() => import("./Dashboard").then((m) => ({ default: m.Dashboard })));
const MenuManager = lazy(() => import("./MenuPos").then((m) => ({ default: m.MenuManager })));
const Pos = lazy(() => import("./MenuPos").then((m) => ({ default: m.Pos })));
const QrCodes = lazy(() => import("./MenuPos").then((m) => ({ default: m.QrCodes })));
const Kds = lazy(() => import("./Ops").then((m) => ({ default: m.Kds })));
const Orders = lazy(() => import("./Ops").then((m) => ({ default: m.Orders })));
const Tables = lazy(() => import("./Ops").then((m) => ({ default: m.Tables })));
const Admin = lazy(() => import("./Manage").then((m) => ({ default: m.Admin })));
const Inventory = lazy(() => import("./Manage").then((m) => ({ default: m.Inventory })));
const Reports = lazy(() => import("./Manage").then((m) => ({ default: m.Reports })));
const SettingsView = lazy(() => import("./Manage").then((m) => ({ default: m.Settings })));
const Staff = lazy(() => import("./Manage").then((m) => ({ default: m.Staff })));
const Finance = lazy(() => import("./Finance").then((m) => ({ default: m.Finance })));
const Notifications = lazy(() => import("./Finance").then((m) => ({ default: m.Notifications })));
import { Field, Logo, Modal, Notice, ROLE_LABELS, npr, orderTableLabel, titleCase, useNotice, type Order, type Plan, type Workspace } from "./ui";

interface Bootstrap {
  plans: Plan[];
  demoRestaurants: { id: string; name: string; slug: string; city: string }[];
  demoStats: { revenueToday: number; ordersToday: number; activeOrders: number; occupiedTables: number; totalTables: number } | null;
  demoAccounts: { label: string; email: string; password: string }[];
}

const NAV = [
  { view: "dashboard", label: "Dashboard", icon: LayoutDashboard, module: "dashboard" },
  { view: "pos", label: "POS & Billing", icon: MonitorSmartphone, module: "pos" },
  { view: "orders", label: "Orders", icon: ClipboardList, module: "orders" },
  { view: "kds", label: "Kitchen (KDS)", icon: ChefHat, module: "kds" },
  { view: "tables", label: "Tables", icon: Table2, module: "tables" },
  { view: "menu", label: "Menu", icon: MenuSquare, module: "menu" },
  { view: "qr", label: "QR Codes", icon: QrCode, module: "qr" },
  { view: "inventory", label: "Inventory", icon: Package, module: "inventory" },
  { view: "staff", label: "Staff", icon: Users, module: "staff" },
  { view: "reports", label: "Reports", icon: BarChart3, module: "reports" },
  { view: "finance", label: "Finance", icon: Wallet, module: "finance" },
  { view: "notifications", label: "Notifications", icon: Bell, module: "dashboard" },
  { view: "settings", label: "Settings", icon: Settings, module: "settings" },
  { view: "admin", label: "Super Admin", icon: ShieldCheck, module: "admin" },
];

export function App() {
  const queryClient = useQueryClient();
  const [token, setToken] = useState(() => localStorage.getItem("khaja-token") ?? "");
  const [restaurantId, setRestaurantId] = useState(() => localStorage.getItem("khaja-restaurant") ?? "");
  const [view, setView] = useState("dashboard");
  const [branchId, setBranchId] = useState("");
  const [posTableId, setPosTableId] = useState("");
  const [fromQr] = useState(() => { try { const p = new URLSearchParams(window.location.search); return !!(p.get("menu") ?? p.get("khaja_menu")); } catch { return false; } });
  const [customer, setCustomer] = useState<{ slug: string; tableId: string; branchId: string; orderType: string }>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const menu = params.get("menu") ?? params.get("khaja_menu") ?? "";
      return {
        slug: menu,
        tableId: params.get("table") ?? params.get("khaja_table") ?? "",
        branchId: params.get("branch") ?? "",
        orderType: params.get("type") ?? "",
      };
    } catch { return { slug: "", tableId: "", branchId: "", orderType: "" }; }
  });
  const [auth, setAuth] = useState<{ mode: "login" | "register"; planId: string } | null>(null);
  const [notice, notify] = useNotice();
  const [alerts, setAlerts] = useState<Order[]>([]);
  const [soundOn, setSoundOn] = useState(() => localStorage.getItem("khaja-sound") !== "off");
  const [soundReady, setSoundReady] = useState(() => sessionStorage.getItem("khaja-sound-ready") === "1");
  const seenOrders = useRef<Set<string> | null>(null);
  const audioCtx = useRef<AudioContext | null>(null);
  const playAlertSound = (kind: "order" | "waiter" = "order") => {
    const custom = localStorage.getItem(kind === "order" ? "khaja-sound-order" : "khaja-sound-waiter");
    if (custom) { void new Audio(custom).play().catch(() => undefined); return; }
    try {
      audioCtx.current ??= new AudioContext();
      const ctx = audioCtx.current;
      void ctx.resume();
      (kind === "order" ? [880, 1174, 880] : [660, 880]).forEach((freq, i) => {
        const osc = ctx.createOscillator(); const gain = ctx.createGain();
        osc.type = "sine"; osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.12, ctx.currentTime + i * 0.22);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.22 + 0.2);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.22); osc.stop(ctx.currentTime + i * 0.22 + 0.22);
      });
    } catch { /* sound is best-effort; the pop-up still shows */ }
  };

  const bootstrap = useQuery({
    queryKey: ["bootstrap"],
    queryFn: async () => {
      const data = (await api.bootstrap({})) as Bootstrap;
      try { localStorage.setItem("khaja-bootstrap", JSON.stringify(data)); } catch { /* cache is best-effort */ }
      return data;
    },
    initialData: () => {
      try { const cached = localStorage.getItem("khaja-bootstrap"); return cached ? (JSON.parse(cached) as Bootstrap) : undefined; }
      catch { return undefined; }
    },
    staleTime: 60000,
  });
  const workspace = useQuery({
    queryKey: ["workspace", token, restaurantId],
    queryFn: async () => (await api.getWorkspace({ token, restaurantId })) as Workspace,
    enabled: !!token,
    refetchInterval: 60000,
    retry: false,
  });
  const autoRefresh = (() => { try { return JSON.parse(localStorage.getItem("khaja-prefs") ?? "{}").autoRefresh !== false; } catch { return true; } })();
  const live = useQuery({
    queryKey: ["live", token, restaurantId],
    queryFn: async () => (await api.getLive({ token, restaurantId })) as Pick<Workspace, "orders" | "orderItems" | "payments" | "tables" | "auditLogs">,
    enabled: !!token && !!workspace.data,
    refetchInterval: autoRefresh ? 5000 : false,
    retry: false,
  });
  const ws = useMemo(() => {
    const base = workspace.data;
    if (!base || !live.data) return base;
    const liveOrderIds = new Set(live.data.orders.map((o) => o.id));
    const liveItemOrderIds = new Set(live.data.orderItems.map((i) => i.orderId));
    const livePayOrderIds = new Set(live.data.payments.map((p) => p.orderId));
    const auditIds = new Set(live.data.auditLogs.map((a) => a.id));
    return {
      ...base,
      orders: [...live.data.orders, ...base.orders.filter((o) => !liveOrderIds.has(o.id))],
      orderItems: [...live.data.orderItems, ...base.orderItems.filter((i) => !liveItemOrderIds.has(i.orderId) && !liveOrderIds.has(i.orderId))],
      payments: [...live.data.payments, ...base.payments.filter((p) => !livePayOrderIds.has(p.orderId) && !liveOrderIds.has(p.orderId))],
      tables: live.data.tables.length ? live.data.tables : base.tables,
      auditLogs: [...live.data.auditLogs, ...base.auditLogs.filter((a) => !auditIds.has(a.id))].slice(0, 150),
    };
  }, [workspace.data, live.data]);
  const modules = useMemo(() => {
    const base = ws?.member?.modules ?? [];
    return ws?.user.platformRole ? [...base, "admin"] : base;
  }, [ws]);
  useEffect(() => {
    if (!ws) return;
    if (seenOrders.current === null) {
      seenOrders.current = new Set(ws.orders.map((o) => o.id));
      return;
    }
    const fresh = ws.orders.filter((o) => !seenOrders.current?.has(o.id) && o.status === "new");
    ws.orders.forEach((o) => seenOrders.current?.add(o.id));
    if (fresh.length) {
      setAlerts((prev) => [...fresh, ...prev].slice(0, 5));
      if (soundOn) playAlertSound();
      try {
        const prefs = JSON.parse(localStorage.getItem("khaja-prefs") ?? "{}");
        if (prefs.autoPrintKot) {
          fresh.forEach((o) => {
            const lines = ws.orderItems.filter((i) => i.orderId === o.id);
            for (let copy = 0; copy < Math.max(1, Math.min(5, prefs.copies ?? 1)); copy++) {
              const w = window.open("", "_blank", "width=420,height=560");
              if (!w) break;
              w.document.write(`<!doctype html><html><head><title>KOT #${o.orderNo}</title><style>body{font-family:ui-monospace,monospace;margin:16px}h1{text-align:center;font-size:18px}</style></head><body><h1>KOT / BOT</h1><p>Order #${o.orderNo} · ${orderTableLabel(ws.tables, o)}</p>${lines.map((i) => `<p><strong>${i.qty} × ${i.name}</strong>${i.variant ? ` (${i.variant})` : ""} · ${i.station}</p>`).join("")}<script>window.onload=()=>window.print()<\/script></body></html>`);
              w.document.close();
            }
          });
        }
      } catch { /* printing is best-effort */ }
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        fresh.forEach((o) => { try { new Notification(`New order #${o.orderNo}`, { body: `${titleCase(o.type)} · ${npr(o.total)}` }); } catch { /* ignore */ } });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws?.orders]);
  useEffect(() => {
    if (!alerts.length) return;
    const t = window.setTimeout(() => setAlerts((prev) => prev.slice(0, -1)), 15000);
    return () => window.clearTimeout(t);
  }, [alerts]);
  const seenWaiterCalls = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!ws) return;
    const calls = ws.auditLogs.filter((a) => a.action === "waiter.call");
    if (seenWaiterCalls.current === null) { seenWaiterCalls.current = new Set(calls.map((c) => c.id)); return; }
    const fresh = calls.filter((c) => !seenWaiterCalls.current?.has(c.id));
    calls.forEach((c) => seenWaiterCalls.current?.add(c.id));
    if (fresh.length) {
      const table = ws.tables.find((x) => x.id === fresh[0]?.detail);
      notify(`🔔 Waiter called${table ? ` at Table ${table.name.replace(/^T(?=\d)/i, "")}` : ""}`);
      if (soundOn) playAlertSound("waiter");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws?.auditLogs]);
  useEffect(() => {
    const unlock = () => {
      try {
        audioCtx.current ??= new AudioContext();
        void audioCtx.current.resume();
      } catch { /* ignore */ }
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);
  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    localStorage.setItem("khaja-sound", next ? "on" : "off");
    if (next) {
      playAlertSound();
      if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission();
    }
  };
  const nav = NAV.filter((item) => modules.includes(item.module));
  const effectiveView = nav.some((n) => n.view === view) ? view : (nav[0]?.view ?? "dashboard");

  const mutate = async (op: string, payload: Record<string, unknown> = {}) => {
    // Optimistic patches so toggles respond instantly instead of waiting for
    // the full workspace refetch (which made switches look broken).
    queryClient.setQueriesData<Workspace>({ queryKey: ["workspace"] }, (old) => {
      if (!old) return old;
      if (op === "item.save" && payload.id) return { ...old, items: old.items.map((i) => i.id === payload.id ? { ...i, soldOut: Number(payload.soldOut ?? i.soldOut), available: Number(payload.available ?? i.available) } : i) };
      if (op === "restaurant.update" && payload.orderingOpen !== undefined && old.restaurant) return { ...old, restaurant: { ...old.restaurant, orderingOpen: Number(payload.orderingOpen) } };
    if (op === "table.setReceive" && payload.id) return { ...old, tables: old.tables.map((t) => t.id === payload.id ? { ...t, receiveOrders: Number(payload.receiveOrders ?? t.receiveOrders) } : t) };
      if (op === "order.status" && payload.id) return { ...old, orders: old.orders.map((o) => o.id === payload.id ? { ...o, status: String(payload.status ?? o.status) } : o) };
      if (op === "area.delete" && payload.id) return { ...old, areas: old.areas.filter((a) => a.id !== payload.id), tables: old.tables.map((t) => t.areaId === payload.id ? { ...t, areaId: "" } : t) };
      if (op === "table.delete" && payload.id) return { ...old, tables: old.tables.filter((t) => t.id !== payload.id) };
      return old;
    });
    try {
      const res = await api.mutate({ token, restaurantId: ws?.restaurant?.id ?? restaurantId, op, payload }) as { ok: boolean; id?: string };
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
      void queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
      return res;
    } catch (e) {
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
      throw e;
    }
  };
  const saveSession = (newToken: string, newRestaurantId = "") => {
    localStorage.setItem("khaja-token", newToken);
    if (newRestaurantId) localStorage.setItem("khaja-restaurant", newRestaurantId);
    setToken(newToken);
    if (newRestaurantId) setRestaurantId(newRestaurantId);
    setAuth(null);
    setView("dashboard");
  };
  const logout = useMutation({
    mutationFn: async () => api.logout({ token }),
    onSettled: () => {
      localStorage.removeItem("khaja-token");
      localStorage.removeItem("khaja-restaurant");
      setToken(""); setRestaurantId(""); setView("dashboard");
      queryClient.clear();
    },
  });

  if (customer.slug) return <><Suspense fallback={<div className="flex min-h-screen items-center justify-center text-[var(--dim)]">Loading menu…</div>}><Customer slug={customer.slug} tableId={customer.tableId} branchId={customer.branchId} orderType={customer.orderType} fromQr={fromQr} onBack={() => setCustomer({ slug: "", tableId: "", branchId: "", orderType: "" })} /></Suspense><Notice text={notice} /></>;

  if (!token) {
    return (
      <>
        {<Landing
              plans={bootstrap.data?.plans ?? []}
              demoRestaurants={bootstrap.data?.demoRestaurants ?? []}
              demoStats={bootstrap.data?.demoStats ?? null}
              onStart={(planId) => setAuth({ mode: "register", planId })}
              onLogin={() => setAuth({ mode: "login", planId: "" })}
              onCustomer={(slug) => setCustomer({ slug, tableId: "", branchId: "", orderType: "" })}
            />}
        {auth && <AuthModal mode={auth.mode} planId={auth.planId} plans={bootstrap.data?.plans ?? []} demoAccounts={bootstrap.data?.demoAccounts ?? []}
          onClose={() => setAuth(null)} onDone={saveSession} switchMode={(mode) => setAuth({ ...auth, mode })} />}
        <Notice text={notice} />
      </>
    );
  }

  if (workspace.isPending) return <div className="flex min-h-screen items-center justify-center text-[var(--dim)]">Loading your restaurant…</div>;
  if (!ws) {
    return (
      <div className="mx-auto max-w-md p-6 pt-20 text-center">
        <p className="font-bold">Your session has expired</p>
        <p className="mt-1 text-sm text-[var(--dim)]">{workspace.error instanceof Error ? workspace.error.message : "Please log in again."}</p>
        <button type="button" className="btn btn-primary mt-5" onClick={() => logout.mutate()}>Log in again</button>
      </div>
    );
  }

  const title = NAV.find((n) => n.view === effectiveView)?.label ?? "KhajaOS";
  return (
    <div className="min-h-screen lg:flex">
      <aside className="no-print sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-[var(--border)] bg-white px-3 py-4 lg:flex">
        <div className="px-2"><Logo size={38} /></div>
        <nav className="mt-6 flex-1 space-y-1 overflow-y-auto" aria-label="Main">
          {nav.map((item) => (
            <button key={item.view} type="button" onClick={() => setView(item.view)} className={`navbtn ${effectiveView === item.view ? "active" : ""}`}>
              <item.icon size={18} /> {item.label}
              {item.view === "kds" && ws.orders.some((o) => o.status === "new") && (
                <span className="ml-auto rounded-full bg-[var(--danger)] px-2 py-0.5 text-[11px] font-bold text-white">
                  {ws.orders.filter((o) => o.status === "new").length}
                </span>
              )}
              {item.view === "notifications" && ws.auditLogs.filter((x) => x.createdAt > Number(localStorage.getItem("khaja-notif-read") ?? 0)).length > 0 && (
                <span className="ml-auto rounded-full bg-[var(--accent)] px-2 py-0.5 text-[11px] font-bold text-white">
                  {ws.auditLogs.filter((x) => x.createdAt > Number(localStorage.getItem("khaja-notif-read") ?? 0)).length}
                </span>
              )}
            </button>
          ))}
        </nav>
        <div className="border-t border-[var(--border)] px-2 pt-3 text-sm">
          <p className="font-bold">{ws.user.name}</p>
          <p className="text-xs text-[var(--dim)]">{ROLE_LABELS[ws.user.platformRole] ?? ROLE_LABELS[ws.member?.role ?? ""] ?? ws.member?.role}</p>
          <button type="button" onClick={() => logout.mutate()} className="mt-2 flex items-center gap-1.5 font-semibold text-[var(--accent-dark)]"><LogOut size={15} /> Log out</button>
          <p className="mt-3 text-[11px] text-[var(--dim)]">KhajaOS by <strong>8848 Designs</strong> · v1.2.0</p>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="no-print sticky top-0 z-30 border-b border-[var(--border)] bg-white/95 backdrop-blur pt-safe">
          <div className="flex flex-wrap items-center gap-2 px-4 py-3">
            <span className="lg:hidden"><Logo size={32} textClass="text-base" /></span>
            <h1 className="hidden text-lg font-extrabold lg:block">{title}</h1>
            <div className="ml-auto flex items-center gap-2">
              <button type="button" aria-label={soundOn ? "Mute new-order sound alert" : "Unmute new-order sound alert"} aria-pressed={soundOn}
                onClick={toggleSound} className="relative flex items-center rounded-[10px] border border-[var(--border)] bg-white px-2.5 py-2">
                {soundOn ? <Bell size={16} className="text-[var(--accent-dark)]" /> : <BellOff size={16} className="text-[var(--dim)]" />}
                {ws.orders.some((o) => o.status === "new") && (
                  <span className="absolute -right-1.5 -top-1.5 rounded-full bg-[var(--danger)] px-1.5 py-px text-[10px] font-bold text-white">
                    {ws.orders.filter((o) => o.status === "new").length}
                  </span>
                )}
              </button>
              {ws.restaurants.length > 0 && (
                <select aria-label="Restaurant" className="inp w-44 max-w-72 py-2 text-sm font-semibold sm:w-60" title={ws.restaurant?.name ?? ""} value={ws.restaurant?.id ?? ""}
                  onChange={(e) => { setRestaurantId(e.target.value); localStorage.setItem("khaja-restaurant", e.target.value); setBranchId(""); }}>
                  {ws.restaurants.map((r) => <option key={r.id} value={r.id}>{r.name}{r.isDemo ? " (demo)" : ""}</option>)}
                </select>
              )}
              <button type="button" aria-label="Log out" onClick={() => logout.mutate()} className="flex items-center rounded-[10px] border border-[var(--border)] bg-white px-2.5 py-2 lg:hidden"><LogOut size={16} /></button>
            </div>
          </div>
          {soundOn && !soundReady && (
            <button type="button" className="w-full bg-amber-100 px-4 py-2 text-sm font-bold text-amber-900 hover:bg-amber-200"
              onClick={() => { playAlertSound(); sessionStorage.setItem("khaja-sound-ready", "1"); setSoundReady(true); }}>
              🔔 Tap here to enable new-order sound alerts for this shift
            </button>
          )}
          {ws.restaurant?.status === "suspended" && (
            <p className="bg-red-50 px-4 py-2 text-sm font-medium text-[var(--danger)]">This restaurant account is suspended by the platform. Contact KhajaOS support.</p>
          )}
          {ws.restaurant?.subscriptionStatus === "trial" && ws.restaurant.trialEndsAt > 0 && (
            <p className="bg-[var(--mint)] px-4 py-2 text-sm font-medium text-[var(--accent-dark)]">
              Free trial until {new Date(ws.restaurant.trialEndsAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} — choose a plan in Settings anytime.
            </p>
          )}
        </header>

        <main key={effectiveView} className="view-enter mx-auto max-w-7xl px-4 pb-28 pt-5 lg:pb-10">
          {!ws.restaurant && effectiveView !== "admin" ? (
            <div className="card p-8 text-center">
              <p className="font-bold">No restaurant yet</p>
              <p className="mt-1 text-sm text-[var(--dim)]">Your account is not linked to a restaurant. Ask your owner to add you as staff, or register a new restaurant.</p>
            </div>
          ) : (
            <Suspense fallback={<div className="space-y-3 py-6" aria-label="Loading"><div className="skeleton h-10 w-56" /><div className="skeleton h-36 w-full" /><div className="skeleton h-36 w-full" /></div>}>
              {effectiveView === "dashboard" && <Dashboard ws={ws} branchId={branchId} setBranchId={setBranchId} go={setView} mutate={mutate} notify={notify} />}
              {effectiveView === "pos" && <Pos ws={ws} mutate={mutate} notify={notify} branchId={branchId} initialTableId={posTableId} />}
              {effectiveView === "orders" && <Orders ws={ws} mutate={mutate} notify={notify} branchId={branchId} go={setView} token={token} />}
              {effectiveView === "kds" && <Kds ws={ws} mutate={mutate} notify={notify} />}
              {effectiveView === "tables" && <Tables ws={ws} mutate={mutate} notify={notify} branchId={branchId}
                onTakeOrder={(tableId) => { setPosTableId(tableId); setView("pos"); }}
                onPreview={(slug, opts) => setCustomer({ slug, tableId: opts?.tableId ?? "", branchId: "", orderType: "" })} />}
              {effectiveView === "menu" && <MenuManager ws={ws} mutate={mutate} notify={notify} token={token} />}
              {effectiveView === "qr" && <QrCodes ws={ws} mutate={mutate} notify={notify} onPreview={(slug, opts) => setCustomer({ slug, tableId: opts?.tableId ?? "", branchId: opts?.branchId ?? "", orderType: opts?.orderType ?? "" })} />}
              {effectiveView === "inventory" && <Inventory ws={ws} mutate={mutate} notify={notify} />}
              {effectiveView === "staff" && <Staff ws={ws} mutate={mutate} notify={notify} />}
              {effectiveView === "reports" && <Reports ws={ws} branchId={branchId} />}
              {effectiveView === "finance" && <Finance ws={ws} mutate={mutate} notify={notify} />}
              {effectiveView === "notifications" && <Notifications ws={ws} />}
              {effectiveView === "settings" && <SettingsView key={ws.restaurant?.id} ws={ws} mutate={mutate} notify={notify} token={token} onLogout={() => logout.mutate()} />}
              {effectiveView === "admin" && <Admin token={token} mutate={mutate} notify={notify} />}
            </Suspense>
          )}
        </main>
      </div>

      <nav className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-white pb-safe lg:hidden" aria-label="Main">
        <div className="flex overflow-x-auto px-1">
          {nav.map((item) => (
            <button key={item.view} type="button" onClick={() => setView(item.view)}
              className={`flex min-w-16 flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[11px] font-semibold ${effectiveView === item.view ? "text-[var(--accent-dark)]" : "text-[var(--dim)]"}`}>
              <item.icon size={20} />
              {item.label.replace(" & Billing", "").replace(" (KDS)", "")}
            </button>
          ))}
        </div>
      </nav>
      {alerts.length > 0 && (
        <div className="no-print fixed right-3 top-16 z-[70] flex w-[calc(100%-1.5rem)] max-w-sm flex-col gap-2" aria-live="assertive">
          {alerts.map((o) => {
            const tableLabel = orderTableLabel(ws.tables, o);
            const itemCount = ws.orderItems.filter((i) => i.orderId === o.id).reduce((t, i) => t + i.qty, 0);
            return (
              <div key={o.id} role="alert" className="toast-in rounded-2xl border-2 border-[var(--accent)] bg-white p-4 shadow-2xl">
                <div className="flex items-start justify-between gap-2">
                  <p className="flex items-center gap-2 font-extrabold text-[var(--accent-dark)]">
                    <Bell size={18} className="animate-bounce" /> New order #{o.orderNo}
                  </p>
                  <button type="button" aria-label="Dismiss order alert" onClick={() => setAlerts(alerts.filter((a) => a.id !== o.id))} className="rounded-full p-1 hover:bg-[var(--mint)]"><X size={16} /></button>
                </div>
                <p className="mt-1 text-sm text-[var(--dim)]">
                  {tableLabel} · {o.source === "qr" ? "QR order" : "POS order"} · {itemCount} item{itemCount === 1 ? "" : "s"} · <span className="tnum font-bold text-[var(--text)]">{npr(o.total)}</span>
                  {o.customerName ? ` · ${o.customerName}` : ""}
                </p>
                <div className="mt-3 flex gap-2">
                  <button type="button" className="btn btn-primary flex-1 py-2 text-sm" onClick={() => { setView("kds"); setAlerts(alerts.filter((a) => a.id !== o.id)); }}>Open kitchen</button>
                  <button type="button" className="btn btn-ghost flex-1 py-2 text-sm" onClick={() => { setView("orders"); setAlerts(alerts.filter((a) => a.id !== o.id)); }}>View order</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <Notice text={notice} />
    </div>
  );
}

function AuthModal({ mode, planId, plans, demoAccounts, onClose, onDone, switchMode }: {
  mode: "login" | "register"; planId: string; plans: Plan[];
  demoAccounts: { label: string; email: string; password: string }[];
  onClose: () => void; onDone: (token: string, restaurantId?: string) => void; switchMode: (m: "login" | "register") => void;
}) {
  const [form, setForm] = useState({ name: "", email: "", password: "", restaurantName: "", city: "Kathmandu", planId });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (email = form.email, password = form.password) => {
    setError(""); setBusy(true);
    try {
      if (mode === "login") {
        const res = await api.login({ email, password }) as { token: string };
        onDone(res.token);
      } else {
        if (!form.name.trim() || !form.restaurantName.trim()) { setError("Add your name and restaurant name."); return; }
        const res = await api.register({ ...form, email, password }) as { token: string; restaurantId: string };
        onDone(res.token, res.restaurantId);
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); }
    finally { setBusy(false); }
  };
  return (
    <Modal title={mode === "login" ? "Welcome back" : "Start your free trial"} onClose={onClose}>
      <div className="space-y-3">
        {mode === "register" && (
          <>
            <Field label="Your name"><input {...FIELDS.register.name} aria-label="Your name" className="inp" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Restaurant name"><input {...FIELDS.register.restaurantName} aria-label="Restaurant name" className="inp" value={form.restaurantName} onChange={(e) => setForm({ ...form, restaurantName: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="City"><input {...FIELDS.register.city} aria-label="City" className="inp" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></Field>
              <Field label="Plan">
                <select aria-label="Plan" className="inp" value={form.planId} onChange={(e) => setForm({ ...form, planId: e.target.value })}>
                  {plans.map((p) => <option key={p.id} value={p.id}>{p.name} — {p.trialDays} day trial</option>)}
                </select>
              </Field>
            </div>
          </>
        )}
        <Field label="Email"><input aria-label="Email" type="email" className="inp" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="Password"><input aria-label="Password" type="password" className="inp" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
        {error && <p role="alert" className="text-sm font-medium text-[var(--danger)]">{error}</p>}
        <button type="button" disabled={busy} className="btn btn-primary w-full py-3" onClick={() => submit()}>
          {busy ? "Please wait…" : mode === "login" ? "Log in" : "Create restaurant & start trial"}
        </button>
        <p className="text-center text-sm text-[var(--dim)]">
          {mode === "login" ? "New to KhajaOS? " : "Already have an account? "}
          <button type="button" className="font-bold text-[var(--accent-dark)]" onClick={() => switchMode(mode === "login" ? "register" : "login")}>
            {mode === "login" ? "Start free trial" : "Log in"}
          </button>
        </p>
        {mode === "login" && demoAccounts.length > 0 && (
          <div className="rounded-2xl bg-[var(--mint)] p-3">
            <p className="text-sm font-bold text-[var(--accent-dark)]">Explore the demo restaurant</p>
            <p className="mt-0.5 text-xs text-[var(--dim)]">One tap per role. Demo accounts are visible only to you, the workspace owner.</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {demoAccounts.map((account) => (
                <button key={account.email} type="button" disabled={busy} className="btn btn-ghost px-3 py-1.5 text-[13px]" onClick={() => submit(account.email, account.password)}>{account.label}</button>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
