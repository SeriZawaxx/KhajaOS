import { useState, type ReactNode } from "react";
import { X } from "lucide-react";

export interface Plan { id: string; name: string; pricePaisa: number; period: string; features: string[]; trialDays: number; branchLimit: number; sort: number }
export interface Restaurant { id: string; name: string; slug: string; ownerId: string; city: string; phone: string; email: string; pan: string; vatRate: number; serviceRate: number; currency: string; status: string; planId: string; subscriptionStatus: string; trialEndsAt: number; isDemo: number; createdAt: number; publicUrl: string; logoUrl: string; website: string; address: string; paymentQrUrl: string; paymentMode: string; taxInclusive: number; orderingOpen: number; requireTablePin: number }
export interface Branch { id: string; restaurantId: string; name: string; address: string; phone: string }
export interface Member { id: string; restaurantId: string; branchId: string; userId: string; name: string; email: string; role: string; permissions: string[]; status: string; modules?: string[] }
export interface Category { id: string; restaurantId: string; name: string; nameNe: string; sort: number; active: number }
export interface Variant { name: string; pricePaisa: number }
export interface MenuItem { id: string; restaurantId: string; categoryId: string; name: string; nameNe: string; description: string; pricePaisa: number; imageUrl: string; station: string; variants: Variant[]; addons: Variant[]; available: number; soldOut: number; discountPct: number; sort: number }
export interface Area { id: string; restaurantId: string; branchId: string; name: string }
export interface TableRow { id: string; restaurantId: string; branchId: string; areaId: string; name: string; capacity: number; status: string; waiterId: string; code: string; receiveOrders: number }
export interface Order { id: string; restaurantId: string; branchId: string; tableId: string; orderNo: number; customerName: string; customerPhone: string; type: string; source: string; status: string; priority: number; waiterId: string; subtotal: number; discount: number; serviceCharge: number; tax: number; total: number; paidPaisa: number; note: string; cancelReason: string; createdAt: number; updatedAt: number }
export interface OrderItem { id: string; orderId: string; menuItemId: string; name: string; qty: number; unitPrice: number; variant: string; addons: Variant[]; note: string; status: string; station: string }
export interface Payment { id: string; restaurantId: string; orderId: string; method: string; amountPaisa: number; status: string; reference: string; receivedBy: string; createdAt: number }
export interface Ingredient { id: string; restaurantId: string; name: string; unit: string; stockQty: number; threshold: number; costPaisa: number; supplierId: string }
export interface Supplier { id: string; restaurantId: string; name: string; phone: string; email: string; address: string }
export interface Recipe { id: string; restaurantId: string; menuItemId: string; ingredientId: string; qty: number }
export interface Purchase { id: string; restaurantId: string; supplierId: string; ingredientId: string; qty: number; totalPaisa: number; note: string; createdAt: number }
export interface InvTxn { id: string; restaurantId: string; ingredientId: string; type: string; qty: number; note: string; createdAt: number }
export interface Attendance { id: string; restaurantId: string; memberId: string; checkIn: number; checkOut: number }
export interface Audit { id: string; restaurantId: string; actorName: string; action: string; detail: string; createdAt: number }
export interface Feedback { id: string; restaurantId: string; orderId: string; name: string; rating: number; comment: string; createdAt: number }
export interface Subscription { id: string; restaurantId: string; planId: string; status: string; amountPaisa: number; method: string; startsAt: number; endsAt: number }

export interface Workspace {
  user: { id: string; name: string; email: string; platformRole: string };
  restaurants: { id: string; name: string; slug: string; status: string; isDemo: number }[];
  plans: Plan[];
  restaurant: Restaurant | null;
  member?: Member;
  branches: Branch[]; categories: Category[]; items: MenuItem[]; areas: Area[]; tables: TableRow[];
  orders: Order[]; orderItems: OrderItem[]; payments: Payment[]; members: Member[];
  ingredients: Ingredient[]; suppliers: Supplier[]; recipes: Recipe[]; purchases: Purchase[];
  inventoryTxns: InvTxn[]; attendance: Attendance[]; auditLogs: Audit[]; feedback: Feedback[];
  subscriptions: Subscription[];
  expenses: { id: string; title: string; category: string; amountPaisa: number; method: string; note: string; spentAt: number; createdAt: number }[];
  khata: { id: string; kind: string; name: string; phone: string; amountPaisa: number; paidPaisa: number; dueAt: number; note: string; createdAt: number }[];
}

export type Mutate = (op: string, payload?: Record<string, unknown>) => Promise<{ ok: boolean; id?: string }>;

export const npr = (paisa: number) => `NPR ${Math.round(paisa / 100).toLocaleString("en-IN")}`;
export const nprExact = (paisa: number) => `NPR ${(Math.round(paisa) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const fmtDate = (ms: number) => (ms && Number.isFinite(ms) ? new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—");
export const fmtTime = (ms: number) => (ms && Number.isFinite(ms) ? new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "—");
export const fmtDateTime = (ms: number) => `${fmtDate(ms)}, ${fmtTime(ms)}`;
export const titleCase = (v: string) => v.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
// Table QR links may carry the real table id or a friendly ref like "tbl-1" / "T1".
export function resolveTable<T extends { id: string; name: string }>(tables: T[], ref: string): T | undefined {
  if (!ref) return undefined;
  const direct = tables.find((t) => t.id === ref);
  if (direct) return direct;
  const norm = (v: string) => v.toLowerCase().replace(/[\s_-]/g, "");
  const num = ref.match(/(\d+)\s*$/)?.[1];
  const wanted = new Set([norm(ref), ...(num ? [num, `t${num}`, `table${num}`, `tbl${num}`] : [])]);
  return tables.find((t) => wanted.has(norm(t.name)));
}
export function orderTableLabel(tables: { id: string; name: string }[], order: { tableId: string; type: string }): string {
  const table = resolveTable(tables, order.tableId);
  if (table) return `Table ${table.name.replace(/^T(?=\d)/i, "")}`;
  const num = order.tableId.match(/(\d+)\s*$/)?.[1];
  if (order.tableId && num) return `Table ${num}`;
  return titleCase(order.type);
}
export const ROLE_LABELS: Record<string, string> = {
  owner: "Restaurant Owner", manager: "Branch Manager", cashier: "Cashier", waiter: "Waiter",
  kitchen: "Kitchen Staff", inventory: "Inventory Manager", super_admin: "Super Admin", support_admin: "Support Admin",
};
export const ORDER_STATUSES = ["new", "accepted", "preparing", "ready", "served", "completed", "cancelled"];
export const STATUS_COLORS: Record<string, string> = {
  new: "#E45B64", accepted: "#F5A623", preparing: "#F5A623", ready: "#20B486", served: "#116149",
  completed: "#75847D", cancelled: "#B9C4BE", available: "#20B486", occupied: "#E45B64",
  bill_pending: "#F5A623", reserved: "#7C6BD9", active: "#20B486", suspended: "#E45B64",
  trial: "#F5A623", payment_due: "#E45B64", open: "#F5A623", resolved: "#20B486",
};
export function StatusChip({ status }: { status: string }) {
  const color = STATUS_COLORS[status] ?? "#75847D";
  return <span className="chip" style={{ background: `${color}1f`, color }}>{titleCase(status)}</span>;
}
export function Empty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-2 px-6 py-10 text-center">
      <p className="font-semibold">{title}</p>
      {hint && <p className="max-w-sm text-sm text-[var(--dim)]">{hint}</p>}
      {action}
    </div>
  );
}
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" role="dialog" aria-label={title}>
      <div className={`max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl ${wide ? "sm:max-w-2xl" : "sm:max-w-md"}`}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold">{title}</h3>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-full p-1.5 hover:bg-[var(--mint)]"><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block"><span className="lbl">{label}</span>{children}</label>;
}
export function useNotice(): [string, (msg: string) => void] {
  const [notice, setNotice] = useState("");
  const show = (msg: string) => { setNotice(msg); window.setTimeout(() => setNotice(""), 4500); };
  return [notice, show];
}
export function Notice({ text }: { text: string }) {
  if (!text) return null;
  return <div role="status" className="toast-center fixed bottom-20 left-1/2 z-[60] w-[calc(100%-2rem)] max-w-md rounded-xl bg-[var(--accent-dark)] px-4 py-3 text-center text-sm font-medium text-white shadow-lg lg:bottom-6">{text}</div>;
}
export function downloadCsv(filename: string, rows: (string | number)[][]) {
  const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}
export const startOfDay = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };
export const dayKey = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export function MomoIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M12 4.2c.7 1.2 1.9 1.7 3.2 1.8 2.9.2 5.3 2.6 5.3 5.7 0 3.9-3.8 6.1-8.5 6.1s-8.5-2.2-8.5-6.1c0-3.1 2.4-5.5 5.3-5.7C10.1 5.9 11.3 5.4 12 4.2Z" fill="currentColor" fillOpacity=".14" />
      <path d="M8.6 6.1c.8 1 2 1.6 3.4 1.6s2.6-.6 3.4-1.6" />
      <path d="M12 4.2v3.5M9.2 5.2l1.5 2.2M14.8 5.2l-1.5 2.2" />
      <path d="M5.2 14.6c2 .9 4.3 1.3 6.8 1.3s4.8-.4 6.8-1.3" />
    </svg>
  );
}

export const sortByName = <T extends { name: string }>(rows: T[]): T[] => [...rows].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
export const APP_VERSION = "v1.6.0";
export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="KhajaOS logo" className="shrink-0">
      <defs>
        <linearGradient id={`khaja-g-${size}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2BD39B" />
          <stop offset="1" stopColor="#116149" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#khaja-g-${size})`} />
      <path d="M24 15c-1.8 2.2-1.8 4.3 0 6.5M32 13c-1.8 2.2-1.8 4.3 0 6.5M40 15c-1.8 2.2-1.8 4.3 0 6.5" fill="none" stroke="#BFF3DF" strokeWidth="3" strokeLinecap="round" />
      <circle cx="32" cy="26" r="2.6" fill="#FFFFFF" />
      <path d="M14 42a18 13 0 0 1 36 0Z" fill="#FFFFFF" />
      <rect x="11" y="45" width="42" height="4.5" rx="2.25" fill="#FFFFFF" />
    </svg>
  );
}

export function Logo({ size = 36, textClass = "text-lg" }: { size?: number; textClass?: string }) {
  return (
    <span className="flex items-center gap-2">
      <LogoMark size={size} />
      <span className={`${textClass} font-extrabold tracking-tight`}>Khaja<span className="text-[var(--accent)]">OS</span></span>
    </span>
  );
}
