import { useState } from "react";
import {
  BarChart3, BellRing, CalendarCheck, ChefHat, ClipboardList, LayoutDashboard, MenuSquare,
  MonitorSmartphone, Package, QrCode, Receipt, ShieldCheck, Smartphone, Table2, Users, Wallet,
} from "lucide-react";
import { api } from "./api";

const FIELDS: any = new Proxy({}, { get: () => new Proxy({}, { get: () => ({}) }) });
import { Logo, npr, type Plan } from "./ui";

interface Props {
  plans: Plan[];
  demoRestaurants: { id: string; name: string; slug: string; city: string }[];
  demoStats: { revenueToday: number; ordersToday: number; activeOrders: number; occupiedTables: number; totalTables: number } | null;
  onStart: (planId: string) => void;
  onLogin: () => void;
  onCustomer: (slug: string) => void;
}

const FEATURES = [
  { icon: QrCode, title: "QR table ordering", text: "Guests scan, browse the digital menu and order from their phone. No app install, no waiting for a waiter." },
  { icon: MonitorSmartphone, title: "Touch POS & billing", text: "Fast billing in NPR with discounts, service charge, VAT, split and merged bills, and printable receipts." },
  { icon: ChefHat, title: "Kitchen display", text: "Orders land in the kitchen instantly with timers, stations, priorities and item-level status." },
  { icon: Table2, title: "Table floor plan", text: "See available, occupied and bill-pending tables at a glance. Transfer and merge orders in taps." },
  { icon: Package, title: "Inventory & recipes", text: "Selling a chicken burger deducts the bun, chicken and cheese automatically. Low-stock alerts included." },
  { icon: BarChart3, title: "Reports that matter", text: "Daily, monthly and annual sales, product and category performance, payment and tax reports, CSV export." },
  { icon: Users, title: "Staff & roles", text: "Owners, managers, cashiers, waiters, kitchen and inventory roles with custom permissions and attendance." },
  { icon: Wallet, title: "Nepal payments ready", text: "Record cash, card, eSewa, Khalti and Fonepay payments today; gateway integration architecture is prepared." },
  { icon: ShieldCheck, title: "Multi-tenant & secure", text: "Every restaurant's data is isolated server-side. Staff only ever see their own restaurant and role." },
];

const FAQS = [
  ["Do customers need to install an app to order?", "No. Guests scan the table QR code and the digital menu opens in their browser. They can order for dine-in, takeaway or delivery without registering."],
  ["Which payments can we accept?", "Cash, card and recorded wallet payments (eSewa, Khalti, Fonepay QR) work today — your cashier records the payment once received. Direct gateway integration is prepared in the architecture and will be enabled with merchant credentials; KhajaOS never fakes a payment confirmation."],
  ["Does KhajaOS handle VAT and PAN invoices?", "Invoices show your PAN, service charge and VAT breakdown in NPR. The architecture is prepared for IRD/CBMS integration, but KhajaOS does not claim regulatory certification until that integration and approval are complete."],
  ["Can I run multiple branches?", "Yes. Business and Enterprise plans support multiple branches with branch-wise menus, tables, staff, reports and comparisons from one owner account."],
  ["Is there a free trial?", "Every plan starts with a free trial (14 days on most plans). No card is required to begin."],
];

export function Landing({ plans, demoRestaurants, demoStats, onStart, onLogin, onCustomer }: Props) {
  const [openFaq, setOpenFaq] = useState(0);
  const [demoForm, setDemoForm] = useState({ name: "", email: "", restaurant: "", message: "" });
  const [demoSent, setDemoSent] = useState("");
  const [demoError, setDemoError] = useState("");
  const submitDemo = async () => {
    if (!demoForm.name.trim()) { setDemoError("Please add your name."); return; }
    if (!demoForm.email.includes("@")) { setDemoError("Please add a valid email."); return; }
    setDemoError("");
    try {
      await api.bookDemo(demoForm);
      setDemoSent("Thanks — your demo request is recorded. Our team will reach out shortly.");
      setDemoForm({ name: "", email: "", restaurant: "", message: "" });
    } catch (e) { setDemoSent(e instanceof Error ? e.message : "Could not send. Please retry."); }
  };
  const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-white/90 backdrop-blur pt-safe">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Logo size={38} />
          <nav className="hidden items-center gap-6 text-sm font-medium text-[var(--dim)] md:flex">
            <button type="button" onClick={() => scrollTo("features")} className="hover:text-[var(--accent-dark)]">Features</button>
            <button type="button" onClick={() => scrollTo("how")} className="hover:text-[var(--accent-dark)]">How it works</button>
            <button type="button" onClick={() => scrollTo("pricing")} className="hover:text-[var(--accent-dark)]">Pricing</button>
            <button type="button" onClick={() => scrollTo("faq")} className="hover:text-[var(--accent-dark)]">FAQ</button>
          </nav>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onLogin} className="btn btn-ghost">Log in</button>
            <button type="button" onClick={() => onStart(plans[1]?.id ?? "")} className="btn btn-primary">Start Free Trial</button>
          </div>
        </div>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-14 pt-10 lg:grid-cols-2 lg:pt-16">
        <div>
          <span className="chip bg-[var(--mint)] text-[var(--accent-dark)]">Built in Nepal, for Nepal 🇳🇵</span>
          <h1 className="text-reveal mt-4 text-4xl font-extrabold leading-tight tracking-tight lg:text-5xl">Run Your Restaurant <span className="text-[var(--accent)]">Smarter.</span></h1>
          <p className="mt-4 max-w-lg text-lg text-[var(--dim)]">Manage orders, tables, menus, billing, kitchen operations and inventory — all from one powerful platform.</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <button type="button" onClick={() => onStart(plans[1]?.id ?? "")} className="btn btn-primary px-6 py-3 text-base">Start Free Trial</button>
            <button type="button" onClick={() => scrollTo("features")} className="btn btn-ghost px-6 py-3 text-base">Explore Features</button>
          </div>
          <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-[var(--dim)]">
            <span className="flex items-center gap-1.5"><Smartphone size={16} className="text-[var(--accent)]" /> No customer app needed</span>
            <span className="flex items-center gap-1.5"><Receipt size={16} className="text-[var(--accent)]" /> NPR billing with VAT</span>
            <span className="flex items-center gap-1.5"><BellRing size={16} className="text-[var(--accent)]" /> Live kitchen updates</span>
          </div>
          {demoRestaurants[0] && (
            <button type="button" onClick={() => onCustomer(demoRestaurants[0]?.slug ?? "")} className="mt-6 flex items-center gap-2 text-sm font-semibold text-[var(--accent-dark)] underline-offset-4 hover:underline">
              <QrCode size={16} /> Try the live demo menu — {demoRestaurants[0].name}
            </button>
          )}
        </div>
        <div className="card overflow-hidden" aria-label="KhajaOS dashboard preview">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3">
            <span className="flex items-center gap-2 text-sm font-bold"><LayoutDashboard size={16} className="text-[var(--accent)]" /> Owner dashboard</span>
            <span className="chip bg-[var(--mint)] text-[var(--accent-dark)]">Live demo data</span>
          </div>
          <div className="grid grid-cols-2 gap-3 p-5">
            <div className="rounded-2xl bg-[var(--mint)] p-4">
              <p className="text-xs font-semibold text-[var(--dim)]">Today's revenue</p>
              <p className="tnum mt-1 text-2xl font-extrabold text-[var(--accent-dark)]">{demoStats ? npr(demoStats.revenueToday) : "—"}</p>
            </div>
            <div className="rounded-2xl bg-[var(--bg)] p-4">
              <p className="text-xs font-semibold text-[var(--dim)]">Orders today</p>
              <p className="tnum mt-1 text-2xl font-extrabold">{demoStats?.ordersToday ?? "—"}</p>
            </div>
            <div className="rounded-2xl bg-[var(--bg)] p-4">
              <p className="text-xs font-semibold text-[var(--dim)]">In the kitchen now</p>
              <p className="tnum mt-1 text-2xl font-extrabold">{demoStats?.activeOrders ?? "—"}</p>
            </div>
            <div className="rounded-2xl bg-[var(--bg)] p-4">
              <p className="text-xs font-semibold text-[var(--dim)]">Tables occupied</p>
              <p className="tnum mt-1 text-2xl font-extrabold">{demoStats ? `${demoStats.occupiedTables}/${demoStats.totalTables}` : "—"}</p>
            </div>
          </div>
          <div className="space-y-2 px-5 pb-5 text-sm">
            {[
              [QrCode, "Guest scans table QR and orders Chicken Jhol Momo"],
              [ChefHat, "Kitchen accepts — timer starts on the KDS"],
              [Receipt, "Cashier bills in NPR with service charge + VAT"],
              [Package, "Inventory deducts momo flour and chicken automatically"],
            ].map(([Icon, text]) => {
              const I = Icon as typeof QrCode;
              return (
                <div key={text as string} className="flex items-center gap-3 rounded-xl border border-[var(--border)] px-3 py-2.5">
                  <I size={17} className="shrink-0 text-[var(--accent)]" /><span>{text as string}</span>
                </div>
              );
            })}
          </div>
        </div>
      </section>


      <section className="mx-auto max-w-6xl px-4 pb-14">
        <div className="card p-6 sm:p-8">
          <h2 className="text-center text-3xl font-extrabold tracking-tight">Running a restaurant shouldn't be this hard</h2>
          <p className="mx-auto mt-2 max-w-2xl text-center text-[var(--dim)]">Every day, owners lose time and money to the same old problems. KhajaOS fixes every one.</p>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {["Handwritten KOTs get lost","Billing errors, cash mismatch","Sales written in a copy book","Stock finishes mid-rush"].map((x) => (
              <div key={x} className="rounded-2xl bg-red-50 p-4 text-sm font-semibold text-red-900">❌ {x}</div>
            ))}
            {["QR order → kitchen instantly","Auto bill with VAT + service","Live revenue dashboard","Low-stock alerts before rush"].map((x) => (
              <div key={x} className="rounded-2xl bg-[var(--mint)] p-4 text-sm font-semibold text-[var(--accent-dark)]">✅ {x}</div>
            ))}
          </div>
          <div className="mt-8 rounded-3xl bg-gradient-to-br from-[var(--accent)] to-[var(--accent-dark)] p-6 text-center text-white sm:p-8">
            <p className="text-xs font-extrabold uppercase tracking-widest opacity-85">Try it free</p>
            <h3 className="mt-1 text-2xl font-extrabold">Explore the live demo yourself — in seconds</h3>
            <p className="mx-auto mt-2 max-w-xl text-sm opacity-90">No sales calls. No credit card. Full dashboard with sample menu, tables and orders, ready right now.</p>
            <button type="button" onClick={onLogin} className="btn mt-5 bg-white px-6 py-3 text-base font-extrabold text-[var(--accent-dark)]">Open Demo Dashboard</button>
            <p className="mt-3 text-xs opacity-80">Takes under a minute · Explore freely</p>
          </div>
        </div>
      </section>

      <section id="features" className="border-y border-[var(--border)] bg-white">
        <div className="mx-auto max-w-6xl px-4 py-14">
          <h2 className="text-3xl font-extrabold tracking-tight">One platform for the whole restaurant</h2>
          <p className="mt-2 max-w-2xl text-[var(--dim)]">From the guest's first scan to the owner's monthly report, every module shares the same live data.</p>
          <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="rounded-2xl border border-[var(--border)] p-5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--mint)] text-[var(--accent-dark)]"><f.icon size={20} /></span>
                <h3 className="mt-3 font-bold">{f.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">{f.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="how" className="mx-auto max-w-6xl px-4 py-14">
        <h2 className="text-3xl font-extrabold tracking-tight">How it works</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-4">
          {[
            [MenuSquare, "1. Build your menu", "Categories, Nepali + English names, variants, add-ons, offers and sold-out flags."],
            [QrCode, "2. Print table QR codes", "A unique code for every table, branch and takeaway counter."],
            [ClipboardList, "3. Orders flow live", "QR and POS orders appear on the dashboard and kitchen display instantly."],
            [BarChart3, "4. Bill, deduct, report", "Payments recorded in NPR, stock deducted by recipe, reports updated in real time."],
          ].map(([Icon, title, text]) => {
            const I = Icon as typeof QrCode;
            return (
              <div key={title as string} className="card p-5">
                <I size={22} className="text-[var(--accent)]" />
                <h3 className="mt-3 font-bold">{title as string}</h3>
                <p className="mt-1 text-sm text-[var(--dim)]">{text as string}</p>
              </div>
            );
          })}
        </div>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {[
            ["Thakali restaurants", "Set menus with add-ons, terrace tables, and recipe deduction for rice, chicken and curd."],
            ["Cafes & bakeries", "QR ordering for busy mornings, bar station on the KDS, lassi and chiya tracked to the litre."],
            ["Cloud kitchens & food courts", "Takeaway and delivery orders, multiple branches, and consolidated owner reporting."],
          ].map(([title, text]) => (
            <div key={title} className="rounded-2xl bg-[var(--mint)] p-5">
              <p className="text-xs font-bold uppercase tracking-wide text-[var(--accent-dark)]">Made for</p>
              <h3 className="mt-1 font-bold">{title}</h3>
              <p className="mt-1 text-sm text-[var(--dim)]">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="pricing" className="border-y border-[var(--border)] bg-white">
        <div className="mx-auto max-w-6xl px-4 py-14">
          <h2 className="text-3xl font-extrabold tracking-tight">Pricing in NPR, no surprises</h2>
          <p className="mt-2 text-[var(--dim)]">Start with a free trial. Upgrade, downgrade or cancel as your restaurant grows.</p>
          <div className="mt-9 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {plans.map((plan, i) => (
              <div key={plan.id} className={`flex flex-col rounded-3xl border p-6 ${i === 1 ? "border-[var(--accent)] shadow-lg shadow-emerald-100" : "border-[var(--border)]"}`}>
                <span className={`chip mb-3 self-start ${i === 1 ? "bg-[var(--accent)] text-white" : "invisible"}`}>Most popular</span>
                <h3 className="text-lg font-extrabold">{plan.name}</h3>
                <p className="tnum mt-2 text-3xl font-extrabold">{plan.pricePaisa ? npr(plan.pricePaisa) : "Custom"}</p>
                <p className="text-sm text-[var(--dim)]">{plan.pricePaisa ? `per ${plan.period} · ${plan.trialDays}-day free trial` : "Talk to us for a tailored plan"}</p>
                <ul className="mt-4 flex-1 space-y-2 text-sm">
                  {plan.features.map((f) => <li key={f} className="flex gap-2"><CalendarCheck size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" />{f}</li>)}
                </ul>
                <button type="button" onClick={() => onStart(plan.id)} className={`btn mt-6 w-full ${i === 1 ? "btn-primary" : "btn-ghost"}`}>Start Free Trial</button>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="faq" className="mx-auto grid max-w-6xl gap-10 px-4 py-14 lg:grid-cols-2">
        <div>
          <h2 className="text-3xl font-extrabold tracking-tight">Frequently asked questions</h2>
          <div className="mt-6 space-y-3">
            {FAQS.map(([q, a], i) => (
              <div key={q} className="card overflow-hidden">
                <button type="button" aria-expanded={openFaq === i} onClick={() => setOpenFaq(openFaq === i ? -1 : i)} className="flex w-full items-center justify-between px-5 py-4 text-left font-semibold">
                  {q}<span className="text-[var(--accent)]">{openFaq === i ? "−" : "+"}</span>
                </button>
                {openFaq === i && <p className="px-5 pb-4 text-sm leading-relaxed text-[var(--dim)]">{a}</p>}
              </div>
            ))}
          </div>
        </div>
        <div className="card h-fit p-6">
          <h2 className="text-2xl font-extrabold">Book a demo</h2>
          <p className="mt-1 text-sm text-[var(--dim)]">Tell us about your restaurant and we will walk you through KhajaOS with your own menu.</p>
          <div className="mt-5 space-y-3">
            <label className="block"><span className="lbl">Your name</span><input {...FIELDS.bookDemo.name} aria-label="Your name" className="inp" value={demoForm.name} onChange={(e) => setDemoForm({ ...demoForm, name: e.target.value })} /></label>
            <label className="block"><span className="lbl">Email</span><input {...FIELDS.bookDemo.email} aria-label="Email" type="email" className="inp" value={demoForm.email} onChange={(e) => setDemoForm({ ...demoForm, email: e.target.value })} /></label>
            <label className="block"><span className="lbl">Restaurant name</span><input {...FIELDS.bookDemo.restaurant} aria-label="Restaurant name" className="inp" value={demoForm.restaurant} onChange={(e) => setDemoForm({ ...demoForm, restaurant: e.target.value })} /></label>
            <label className="block"><span className="lbl">What would you like to see?</span><textarea {...FIELDS.bookDemo.message} aria-label="Demo message" className="inp" rows={3} value={demoForm.message} onChange={(e) => setDemoForm({ ...demoForm, message: e.target.value })} /></label>
            <button type="button" onClick={submitDemo} className="btn btn-primary w-full">Request demo</button>
            {demoError && <p role="alert" className="text-sm font-medium text-[var(--danger)]">{demoError}</p>}
            {demoSent && <p role="status" className="text-sm font-medium text-[var(--accent-dark)]">{demoSent}</p>}
          </div>
        </div>
      </section>

      <footer className="border-t border-[var(--border)] bg-white">
        <div className="mx-auto max-w-6xl px-4 py-8 text-sm text-[var(--dim)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Logo size={34} textClass="text-base" />
            <span>Restaurant operating system for Nepal — menus, QR ordering, POS, kitchen, inventory and reports.</span>
            <button type="button" onClick={onLogin} className="font-semibold text-[var(--accent-dark)]">Owner login</button>
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-4 text-xs">
            <span>KhajaOS is a product of <strong className="text-[var(--text)]">8848 Designs</strong></span>
            <span>© {new Date().getFullYear()} 8848 Designs. All rights reserved.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
