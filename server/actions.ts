// KhajaOS server actions. Tenant isolation is enforced here on every call:
// a session token resolves to a user, the user must hold a membership in the
// restaurant being touched, and the membership role (or its custom
// permission list) must allow the module the operation belongs to. Platform
// operations require a super/support admin role. Customer ordering is the
// only guest surface and can only create/track its own order.
import { z } from "zod";
import { defineAction, type ActionsModule, type Ctx } from "./runtime.js";
import { and, asc, desc, eq, gte, inArray, sql } from "drizzle-orm";
import * as schema from "./schema.js";

type Db = ReturnType<Ctx["db"]>;
type Row = Record<string, unknown>;

const s = (p: Row, k: string, d = "") => (typeof p[k] === "string" ? (p[k] as string) : d);
const n = (p: Row, k: string, d = 0) => (typeof p[k] === "number" && Number.isFinite(p[k]) ? (p[k] as number) : d);
const arr = (p: Row, k: string): Row[] => (Array.isArray(p[k]) ? (p[k] as Row[]) : []);
const parseJson = (v: string): unknown => { try { return JSON.parse(v); } catch { return []; } };

async function hashPw(password: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function makeUser(db: Db, name: string, email: string, password: string, platformRole = "") {
  const salt = crypto.randomUUID();
  const [u] = await db.insert(schema.users).values({
    name, email: email.toLowerCase(), salt, passwordHash: await hashPw(password, salt), platformRole,
  }).returning();
  if (!u) throw new Error("Could not create user");
  return u;
}
async function authUser(ctx: Ctx, token: string) {
  if (!token) return null;
  const db = ctx.db<typeof schema>();
  const [row] = await db.select({ user: schema.users }).from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(eq(schema.sessions.id, token));
  return row?.user ?? null;
}
const ROLE_MODULES: Record<string, string[]> = {
  owner: ["dashboard", "menu", "pos", "tables", "kds", "orders", "inventory", "staff", "reports", "finance", "settings", "qr"],
  manager: ["dashboard", "menu", "pos", "tables", "kds", "orders", "inventory", "staff", "reports", "finance", "qr"],
  cashier: ["dashboard", "pos", "tables", "orders"],
  waiter: ["tables", "orders", "pos"],
  kitchen: ["kds"],
  inventory: ["inventory", "menu", "reports"],
};
function modulesFor(member: typeof schema.members.$inferSelect): string[] {
  if (member.role === "owner") return ROLE_MODULES.owner ?? [];
  const custom = parseJson(member.permissions);
  if (Array.isArray(custom) && custom.length) return custom.filter((x): x is string => typeof x === "string");
  return ROLE_MODULES[member.role] ?? [];
}
async function audit(db: Db, restaurantId: string, actor: string, action: string, detail = "") {
  await db.insert(schema.auditLogs).values({ restaurantId, actorName: actor, action, detail });
}
const slugify = (v: string) => v.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "restaurant";

interface CartLine { menuItemId: string; qty: number; variant: string; addons: string[]; note: string }
function readCart(p: Row): CartLine[] {
  return arr(p, "items").map((i) => ({
    menuItemId: s(i, "menuItemId"), qty: Math.max(1, Math.min(99, Math.round(n(i, "qty", 1)))),
    variant: s(i, "variant"), addons: Array.isArray(i.addons) ? (i.addons as unknown[]).filter((a): a is string => typeof a === "string") : [],
    note: s(i, "note"),
  })).filter((i) => i.menuItemId);
}

async function deductRecipes(db: Db, restaurantId: string, lines: { menuItemId: string; qty: number }[], sign: 1 | -1, note: string) {
  const allRecipes = await db.select().from(schema.recipes).where(eq(schema.recipes.restaurantId, restaurantId));
  for (const line of lines) {
    for (const r of allRecipes.filter((x) => x.menuItemId === line.menuItemId)) {
      const [ing] = await db.select().from(schema.ingredients).where(eq(schema.ingredients.id, r.ingredientId));
      if (!ing) continue;
      const delta = -sign * r.qty * line.qty;
      await db.update(schema.ingredients).set({ stockQty: Math.round((ing.stockQty + delta) * 1000) / 1000 }).where(eq(schema.ingredients.id, ing.id));
      await db.insert(schema.inventoryTxns).values({ restaurantId, ingredientId: ing.id, type: sign === 1 ? "consumption" : "restock", qty: delta, note });
    }
  }
}

async function uniqueTableCode(db: Db, restaurantId: string): Promise<string> {
  const rows = await db.select({ code: schema.tables.code }).from(schema.tables).where(eq(schema.tables.restaurantId, restaurantId));
  const used = new Set(rows.map((r) => r.code));
  for (let i = 0; i < 200; i++) {
    const code = String(1000 + Math.floor(Math.random() * 9000));
    if (!used.has(code)) return code;
  }
  return String(1000 + Math.floor(Math.random() * 9000));
}

async function createOrder(ctx: Ctx, restaurant: typeof schema.restaurants.$inferSelect, p: Row, source: string, actor: string) {
  const db = ctx.db<typeof schema>();
  const cart = readCart(p);
  if (!cart.length) throw new Error("Add at least one item to the order.");
  const menu = await db.select().from(schema.menuItems).where(eq(schema.menuItems.restaurantId, restaurant.id));
  const lines = cart.map((c) => {
    const item = menu.find((m) => m.id === c.menuItemId);
    if (!item) throw new Error("A menu item in this order no longer exists.");
    if (!item.available || item.soldOut) throw new Error(`${item.name} is currently unavailable.`);
    const variants = parseJson(item.variants) as { name: string; pricePaisa: number }[];
    const addons = parseJson(item.addons) as { name: string; pricePaisa: number }[];
    const v = variants.find((x) => x.name === c.variant);
    const chosenAddons = addons.filter((a) => c.addons.includes(a.name));
    const base = Math.round(item.pricePaisa * (1 - item.discountPct / 100));
    const unitPrice = base + (v?.pricePaisa ?? 0) + chosenAddons.reduce((t, a) => t + a.pricePaisa, 0);
    return { item, qty: c.qty, variant: c.variant, addons: chosenAddons, note: c.note, unitPrice };
  });
  const subtotal = lines.reduce((t, l) => t + l.unitPrice * l.qty, 0);
  const discount = Math.max(0, Math.min(subtotal, Math.round(n(p, "discountPaisa"))));
  const type = ["dine_in", "takeaway", "delivery"].includes(s(p, "type")) ? s(p, "type") : "dine_in";
  // QR links may carry a friendly table ref (tbl-1 / T1) instead of the row id; resolve it.
  let resolvedTableId = type === "dine_in" ? s(p, "tableId") : "";
  let resolvedBranchId = s(p, "branchId");
  if (resolvedTableId) {
    const rows = await db.select().from(schema.tables).where(eq(schema.tables.restaurantId, restaurant.id));
    const norm = (v: string) => v.toLowerCase().replace(/[\s_-]/g, "");
    const num = resolvedTableId.match(/(\d+)\s*$/)?.[1];
    const wanted = new Set([norm(resolvedTableId), ...(num ? [num, `t${num}`, `table${num}`, `tbl${num}`] : [])]);
    const tbl = rows.find((t) => t.id === resolvedTableId) ?? rows.find((t) => wanted.has(norm(t.name)));
    if (tbl) {
      if (source === "qr" && !tbl.receiveOrders) {
        throw new Error(`Ordering is paused for Table ${tbl.name} right now. Please ask a staff member for help.`);
      }
      if (source === "qr" && restaurant.requireTablePin && tbl.code && s(p, "tablePin").trim() !== tbl.code) {
        throw new Error("Enter the 4-digit table PIN shown on your table to place the order.");
      }
      resolvedTableId = tbl.id;
      if (!resolvedBranchId) resolvedBranchId = tbl.branchId;
    }
  }
  let serviceCharge = type === "dine_in" ? Math.round((subtotal - discount) * restaurant.serviceRate / 100) : 0;
  let tax = Math.round((subtotal - discount + serviceCharge) * restaurant.vatRate / 100);
  let total = subtotal - discount + serviceCharge + tax;
  if (restaurant.taxInclusive) {
    // Menu prices already include VAT/service: total stays, portions are shown on the bill.
    total = subtotal - discount;
    tax = Math.round(total * restaurant.vatRate / (100 + restaurant.vatRate));
    serviceCharge = type === "dine_in" ? Math.round((total - tax) * restaurant.serviceRate / (100 + restaurant.serviceRate)) : 0;
  }
  const existing = await db.select({ orderNo: schema.orders.orderNo }).from(schema.orders).where(eq(schema.orders.restaurantId, restaurant.id));
  const orderNo = existing.reduce((m, o) => Math.max(m, o.orderNo), 1000) + 1;
  const [order] = await db.insert(schema.orders).values({
    restaurantId: restaurant.id, branchId: resolvedBranchId, tableId: resolvedTableId,
    orderNo, customerName: s(p, "customerName"), customerPhone: s(p, "customerPhone"), type, source,
    status: "new", priority: n(p, "priority") ? 1 : 0, waiterId: s(p, "waiterId"),
    subtotal, discount, serviceCharge, tax, total, note: s(p, "note"),
  }).returning();
  if (!order) throw new Error("Could not create order");
  for (const l of lines) {
    await db.insert(schema.orderItems).values({
      orderId: order.id, menuItemId: l.item.id, name: l.item.name, qty: l.qty, unitPrice: l.unitPrice,
      variant: l.variant, addons: JSON.stringify(l.addons), note: l.note, station: l.item.station,
    });
  }
  await deductRecipes(db, restaurant.id, lines.map((l) => ({ menuItemId: l.item.id, qty: l.qty })), 1, `Order #${orderNo}`);
  if (order.tableId) await db.update(schema.tables).set({ status: "occupied" }).where(eq(schema.tables.id, order.tableId));
  await audit(db, restaurant.id, actor, "order.created", `#${orderNo} · ${type} · NPR ${(total / 100).toFixed(0)}`);
  ctx.invalidateQueries();
  return order;
}

async function releaseTableIfFree(db: Db, tableId: string) {
  if (!tableId) return;
  const active = await db.select().from(schema.orders).where(and(eq(schema.orders.tableId, tableId)));
  // A table is free once every order on it is cancelled or fully paid,
  // even if a paid order's kitchen status has not reached "completed".
  const open = active.filter((o) => o.status !== "cancelled" && o.paidPaisa < o.total);
  if (!open.length) {
    // Rotate the table PIN so a photographed QR/PIN cannot be reused.
    const code = String(Math.floor(1000 + Math.random() * 9000));
    await db.update(schema.tables).set({ status: "available", code }).where(eq(schema.tables.id, tableId));
  }
}

export const Actions = {
  bootstrap: defineAction({
    description: "Public landing data: subscription plans and demo restaurants for the customer-menu demo.",
    request: z.object({}),
    response: z.any(),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const [planRows, rests] = await Promise.all([
        db.select().from(schema.plans).orderBy(asc(schema.plans.sort)),
        db.select().from(schema.restaurants).where(eq(schema.restaurants.isDemo, 1)).orderBy(asc(schema.restaurants.createdAt)),
      ]);
      let demoStats = null;
      const demo = rests[0];
      if (demo) {
        const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
        const [todays, demoTables] = await Promise.all([
          db.select().from(schema.orders)
            .where(and(eq(schema.orders.restaurantId, demo.id), gte(schema.orders.createdAt, dayStart.getTime()))),
          db.select().from(schema.tables).where(eq(schema.tables.restaurantId, demo.id)),
        ]);
        demoStats = {
          revenueToday: todays.filter((o) => o.status === "completed").reduce((t, o) => t + o.total, 0),
          ordersToday: todays.length,
          activeOrders: todays.filter((o) => !["completed", "cancelled"].includes(o.status)).length,
          occupiedTables: demoTables.filter((t) => t.status !== "available").length,
          totalTables: demoTables.length,
        };
      }
      // Demo account credentials are generated at seed time and only ever
      // revealed to the workspace owner; shared viewers never receive them.
      const demoAccounts = ctx.viewer?.isOwner
        ? await db.select().from(schema.demoCredentials)
        : [];
      return {
        plans: planRows.map((p) => ({ ...p, features: parseJson(p.features) })),
        demoRestaurants: rests.map((r) => ({ id: r.id, name: r.name, slug: r.slug, city: r.city })),
        demoStats,
        demoAccounts,
      };
    },
  }),

  register: defineAction({
    description: "Creates an owner account, their restaurant, first branch and a trial subscription.",
    request: z.object({
      name: z.string().trim().min(1).max(80), email: z.string().trim().email().max(120),
      password: z.string().min(6).max(72), restaurantName: z.string().trim().min(1).max(100),
      city: z.string().trim().max(60).default("Kathmandu"), planId: z.string().default(""),
    }),
    response: z.any(),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [exists] = await db.select().from(schema.users).where(eq(schema.users.email, args.email.toLowerCase()));
      if (exists) throw new Error("An account with this email already exists. Try logging in.");
      const user = await makeUser(db, args.name, args.email, args.password);
      const planRows = await db.select().from(schema.plans).orderBy(asc(schema.plans.sort));
      const plan = planRows.find((p) => p.id === args.planId) ?? planRows[0];
      let slug = slugify(args.restaurantName);
      const taken = await db.select().from(schema.restaurants);
      if (taken.some((r) => r.slug === slug)) slug = `${slug}-${Math.floor(Math.random() * 900 + 100)}`;
      const trialEnds = Date.now() + (plan?.trialDays ?? 14) * 86400000;
      const [rest] = await db.insert(schema.restaurants).values({
        name: args.restaurantName, slug, ownerId: user.id, city: args.city, email: args.email.toLowerCase(),
        planId: plan?.id ?? "", subscriptionStatus: "trial", trialEndsAt: trialEnds,
      }).returning();
      if (!rest) throw new Error("Could not create restaurant");
      const [branch] = await db.insert(schema.branches).values({ restaurantId: rest.id, name: "Main Branch", address: args.city }).returning();
      await db.insert(schema.members).values({ restaurantId: rest.id, branchId: branch?.id ?? "", userId: user.id, name: args.name, email: args.email.toLowerCase(), role: "owner" });
      if (plan) await db.insert(schema.subscriptions).values({ restaurantId: rest.id, planId: plan.id, status: "trial", endsAt: trialEnds });
      for (const [i, cat] of ["Mains", "Snacks", "Drinks"].entries()) {
        await db.insert(schema.categories).values({ restaurantId: rest.id, name: cat, sort: i });
      }
      await audit(db, rest.id, args.name, "restaurant.created", rest.name);
      const [sess] = await db.insert(schema.sessions).values({ userId: user.id }).returning();
      ctx.invalidateQueries();
      return { token: sess?.id ?? "", restaurantId: rest.id };
    },
  }),

  login: defineAction({
    description: "Logs in with email and password and returns a session token.",
    request: z.object({ email: z.string().trim().email().max(120), password: z.string().min(1).max(72) }),
    response: z.any(),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      if (args.email.toLowerCase().endsWith("@khajaos.demo") && !ctx.viewer?.isOwner) {
        throw new Error("Demo accounts are only available to the workspace owner. Please register your restaurant instead.");
      }
      const [user] = await db.select().from(schema.users).where(eq(schema.users.email, args.email.toLowerCase()));
      if (!user || (await hashPw(args.password, user.salt)) !== user.passwordHash) {
        throw new Error("Email or password is incorrect.");
      }
      const [sess] = await db.insert(schema.sessions).values({ userId: user.id }).returning();
      return { token: sess?.id ?? "", platformRole: user.platformRole };
    },
  }),

  changePassword: defineAction({
    description: "Changes the signed-in user's password after verifying the current one.",
    request: z.object({ token: z.string(), currentPassword: z.string().min(1).max(72), newPassword: z.string().min(8).max(72) }),
    response: z.any(),
    async handler(ctx, args) {
      const user = await authUser(ctx, args.token);
      if (!user) throw new Error("Please log in again.");
      const db = ctx.db<typeof schema>();
      const [row] = await db.select().from(schema.users).where(eq(schema.users.id, user.id));
      if (!row || (await hashPw(args.currentPassword, row.salt)) !== row.passwordHash) throw new Error("Current password is incorrect.");
      const salt = crypto.randomUUID();
      await db.update(schema.users).set({ salt, passwordHash: await hashPw(args.newPassword, salt) }).where(eq(schema.users.id, user.id));
      return { ok: true };
    },
  }),
  updateAccountName: defineAction({
    description: "Updates the signed-in user's display name.",
    request: z.object({ token: z.string(), name: z.string().trim().min(1).max(80) }),
    response: z.any(),
    async handler(ctx, args) {
      const user = await authUser(ctx, args.token);
      if (!user) throw new Error("Please log in again.");
      const db = ctx.db<typeof schema>();
      await db.update(schema.users).set({ name: args.name }).where(eq(schema.users.id, user.id));
      await db.update(schema.members).set({ name: args.name }).where(eq(schema.members.userId, user.id));
      return { ok: true };
    },
  }),
  verifyPassword: defineAction({
    description: "Verifies the signed-in user's password (unlock gate for paid orders).",
    request: z.object({ token: z.string(), password: z.string().min(1).max(72) }),
    response: z.any(),
    async handler(ctx, args) {
      const user = await authUser(ctx, args.token);
      if (!user) throw new Error("Please log in again.");
      const db = ctx.db<typeof schema>();
      const [row] = await db.select().from(schema.users).where(eq(schema.users.id, user.id));
      if (!row || (await hashPw(args.password, row.salt)) !== row.passwordHash) throw new Error("Incorrect password.");
      return { ok: true };
    },
  }),
  waiterCall: defineAction({
    description: "Guest at a table calls a waiter; staff see it in the audit/alert feed.",
    request: z.object({ slug: z.string().trim().min(1).max(80), tableId: z.string().max(80).default("") }),
    response: z.any(),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [restaurant] = await db.select().from(schema.restaurants).where(eq(schema.restaurants.slug, args.slug.toLowerCase()));
      if (!restaurant) throw new Error("Restaurant not found.");
      if (!restaurant.orderingOpen) throw new Error("Waiter calls are closed right now.");
      const [calledTable] = args.tableId
        ? await db.select().from(schema.tables).where(eq(schema.tables.id, args.tableId))
        : [undefined];
      await audit(db, restaurant.id, "Guest (QR)", "waiter.call", calledTable ? `Table ${calledTable.name.replace(/^T(?=\d)/i, "")}` : args.tableId || "table");
      return { ok: true };
    },
  }),
  logout: defineAction({
    description: "Ends the current session.",
    request: z.object({ token: z.string() }),
    response: z.any(),
    async handler(ctx, args) {
      await ctx.db<typeof schema>().delete(schema.sessions).where(eq(schema.sessions.id, args.token));
      return { ok: true };
    },
  }),

  getWorkspace: defineAction({
    description: "Everything the signed-in user's restaurant workspace needs, scoped by membership and role.",
    request: z.object({ token: z.string(), restaurantId: z.string().default("") }),
    response: z.any(),
    async handler(ctx, args) {
      const user = await authUser(ctx, args.token);
      if (!user) throw new Error("Please log in again.");
      const db = ctx.db<typeof schema>();
      const [myMembers, allRests, planRows] = await Promise.all([
        db.select().from(schema.members).where(eq(schema.members.userId, user.id)),
        db.select().from(schema.restaurants),
        db.select().from(schema.plans).orderBy(asc(schema.plans.sort)),
      ]);
      const myRests = (user.platformRole
        ? allRests
        : allRests.filter((r) => myMembers.some((m) => m.restaurantId === r.id))
      ).sort((a, b) => a.createdAt - b.createdAt);
      const restaurant = myRests.find((r) => r.id === args.restaurantId) ?? myRests[0] ?? null;
      const base = {
        user: { id: user.id, name: user.name, email: user.email, platformRole: user.platformRole },
        restaurants: myRests.map((r) => ({ id: r.id, name: r.name, slug: r.slug, status: r.status, isDemo: r.isDemo })),
        plans: planRows.map((p) => ({ ...p, features: parseJson(p.features) })),
      };
      if (!restaurant) return { ...base, restaurant: null };
      const member = myMembers.find((m) => m.restaurantId === restaurant.id)
        ?? { id: "", restaurantId: restaurant.id, branchId: "", userId: user.id, name: user.name, email: user.email, role: "owner", permissions: "[]", status: "active", createdAt: 0 };
      const rid = restaurant.id;
      const since = Date.now() - 400 * 86400000;
      const [branchRows, catRows, itemRows, areaRows, tableRows, orderRows, memberRows, ingRows, supRows, recipeRows, purchaseRows, txnRows, attRows, auditRows, fbRows, subRows, expenseRows, khataRows] = await Promise.all([
        db.select().from(schema.branches).where(eq(schema.branches.restaurantId, rid)),
        db.select().from(schema.categories).where(eq(schema.categories.restaurantId, rid)).orderBy(asc(schema.categories.sort)),
        db.select().from(schema.menuItems).where(eq(schema.menuItems.restaurantId, rid)).orderBy(asc(schema.menuItems.sort)),
        db.select().from(schema.diningAreas).where(eq(schema.diningAreas.restaurantId, rid)),
        db.select().from(schema.tables).where(eq(schema.tables.restaurantId, rid)),
        db.select().from(schema.orders).where(and(eq(schema.orders.restaurantId, rid), gte(schema.orders.createdAt, since))).orderBy(desc(schema.orders.createdAt)).limit(1500),
        db.select().from(schema.members).where(eq(schema.members.restaurantId, rid)),
        db.select().from(schema.ingredients).where(eq(schema.ingredients.restaurantId, rid)),
        db.select().from(schema.suppliers).where(eq(schema.suppliers.restaurantId, rid)),
        db.select().from(schema.recipes).where(eq(schema.recipes.restaurantId, rid)),
        db.select().from(schema.purchases).where(eq(schema.purchases.restaurantId, rid)).orderBy(desc(schema.purchases.createdAt)).limit(200),
        db.select().from(schema.inventoryTxns).where(eq(schema.inventoryTxns.restaurantId, rid)).orderBy(desc(schema.inventoryTxns.createdAt)).limit(300),
        db.select().from(schema.attendance).where(eq(schema.attendance.restaurantId, rid)).orderBy(desc(schema.attendance.checkIn)).limit(300),
        db.select().from(schema.auditLogs).where(eq(schema.auditLogs.restaurantId, rid)).orderBy(desc(schema.auditLogs.createdAt)).limit(150),
        db.select().from(schema.feedback).where(eq(schema.feedback.restaurantId, rid)).orderBy(desc(schema.feedback.createdAt)).limit(100),
        db.select().from(schema.subscriptions).where(eq(schema.subscriptions.restaurantId, rid)).orderBy(desc(schema.subscriptions.startsAt)),
        db.select().from(schema.expenses).where(eq(schema.expenses.restaurantId, rid)).orderBy(desc(schema.expenses.spentAt)).limit(500),
        db.select().from(schema.khataEntries).where(eq(schema.khataEntries.restaurantId, rid)).orderBy(desc(schema.khataEntries.createdAt)).limit(500),
      ]);
      const orderIds = orderRows.map((o) => o.id);
      const [allOrderItems, payRows] = await Promise.all([
        orderIds.length
          ? db.select().from(schema.orderItems).where(inArray(schema.orderItems.orderId, orderIds))
          : Promise.resolve([] as (typeof schema.orderItems.$inferSelect)[]),
        member.role === "kitchen"
          ? Promise.resolve([] as (typeof schema.payments.$inferSelect)[])
          : db.select().from(schema.payments).where(eq(schema.payments.restaurantId, rid)).orderBy(desc(schema.payments.createdAt)).limit(1500),
      ]);
      return {
        ...base,
        restaurant, member: { ...member, modules: modulesFor(member as typeof schema.members.$inferSelect) },
        branches: branchRows, categories: catRows,
        items: itemRows.map((i) => ({ ...i, variants: parseJson(i.variants), addons: parseJson(i.addons) })),
        areas: areaRows, tables: tableRows, orders: orderRows,
        orderItems: allOrderItems.map((i) => ({ ...i, addons: parseJson(i.addons) })),
        payments: payRows,
        members: memberRows.map((m) => ({ ...m, permissions: parseJson(m.permissions) })),
        ingredients: ingRows, suppliers: supRows, recipes: recipeRows, purchases: purchaseRows,
        inventoryTxns: txnRows, attendance: attRows, auditLogs: auditRows, feedback: fbRows, subscriptions: subRows, expenses: expenseRows, khata: khataRows,
      };
    },
  }),

  getLive: defineAction({
    description: "Lightweight live slice for staff polling: recent/active orders, their items/payments, tables, recent audit.",
    request: z.object({ token: z.string(), restaurantId: z.string().default("") }),
    response: z.any(),
    async handler(ctx, args) {
      const user = await authUser(ctx, args.token);
      if (!user) throw new Error("Please log in again.");
      const db = ctx.db<typeof schema>();
      const [myMembers, allRests] = await Promise.all([
        db.select().from(schema.members).where(eq(schema.members.userId, user.id)),
        db.select().from(schema.restaurants),
      ]);
      const myRests = (user.platformRole ? allRests : allRests.filter((r) => myMembers.some((m) => m.restaurantId === r.id)))
        .sort((a, b) => a.createdAt - b.createdAt);
      const restaurant = myRests.find((r) => r.id === args.restaurantId) ?? myRests[0] ?? null;
      if (!restaurant) return { orders: [], orderItems: [], payments: [], tables: [], auditLogs: [] };
      const rid = restaurant.id;
      const member = myMembers.find((m) => m.restaurantId === rid);
      const isKitchen = member?.role === "kitchen";
      const since = Date.now() - 2 * 86400000;
      const [orderRows, tableRows, auditRows] = await Promise.all([
        db.select().from(schema.orders).where(and(eq(schema.orders.restaurantId, rid), gte(schema.orders.createdAt, since))).orderBy(desc(schema.orders.createdAt)).limit(300),
        db.select().from(schema.tables).where(eq(schema.tables.restaurantId, rid)),
        db.select().from(schema.auditLogs).where(eq(schema.auditLogs.restaurantId, rid)).orderBy(desc(schema.auditLogs.createdAt)).limit(30),
      ]);
      const ids = orderRows.map((o) => o.id);
      const [itemRows, payRows] = ids.length ? await Promise.all([
        db.select().from(schema.orderItems).where(inArray(schema.orderItems.orderId, ids)),
        isKitchen ? Promise.resolve([]) : db.select().from(schema.payments).where(inArray(schema.payments.orderId, ids)),
      ]) : [[], []];
      return {
        orders: orderRows.map((o) => ({ ...o })),
        orderItems: itemRows.map((i) => ({ ...i, addons: parseJson(i.addons) })),
        payments: payRows,
        tables: tableRows,
        auditLogs: auditRows,
      };
    },
  }),
  mutate: defineAction({
    description: "Runs one workspace operation (menu, POS, tables, kitchen, orders, inventory, staff, settings, admin) with server-side role checks.",
    request: z.object({
      token: z.string(), restaurantId: z.string().default(""), op: z.string().min(1).max(60),
      payload: z.record(z.string(), z.unknown()).default({}),
    }),
    response: z.any(),
    async handler(ctx, args) {
      const user = await authUser(ctx, args.token);
      if (!user) throw new Error("Please log in again.");
      const db = ctx.db<typeof schema>();
      const p = args.payload as Row;
      const op = args.op;

      // Platform-admin operations
      if (op.startsWith("admin.")) {
        if (!user.platformRole) throw new Error("Platform admin access required.");
        if (user.email.endsWith("@khajaos.demo")) throw new Error("Demo admin is read-only. Log in with a real platform account to make changes.");
        if (op === "admin.planSave") {
          const values = {
            name: s(p, "name"), pricePaisa: Math.round(n(p, "pricePaisa")), period: s(p, "period", "month"),
            features: JSON.stringify(Array.isArray(p.features) ? p.features : []),
            trialDays: Math.round(n(p, "trialDays", 14)), branchLimit: Math.round(n(p, "branchLimit", 1)),
            sort: Math.round(n(p, "sort")),
          };
          if (!values.name) throw new Error("Plan name is required.");
          if (s(p, "id")) await db.update(schema.plans).set(values).where(eq(schema.plans.id, s(p, "id")));
          else await db.insert(schema.plans).values(values);
        } else if (op === "admin.planDelete") {
          await db.delete(schema.plans).where(eq(schema.plans.id, s(p, "id")));
        } else if (op === "admin.restaurantStatus") {
          await db.update(schema.restaurants).set({ status: s(p, "status", "active") }).where(eq(schema.restaurants.id, s(p, "id")));
          await audit(db, s(p, "id"), user.name, "restaurant.status", s(p, "status"));
        } else if (op === "admin.supportStatus") {
          await db.update(schema.supportRequests).set({ status: s(p, "status", "open") }).where(eq(schema.supportRequests.id, s(p, "id")));
        } else if (op === "admin.subscriptionRecord") {
          // Records a payment the platform actually received offline/via a
          // verified channel; never fabricates a gateway confirmation.
          const [rest] = await db.select().from(schema.restaurants).where(eq(schema.restaurants.id, s(p, "restaurantId")));
          const [plan] = await db.select().from(schema.plans).where(eq(schema.plans.id, s(p, "planId")));
          if (!rest || !plan) throw new Error("Restaurant or plan not found.");
          const ends = Date.now() + 30 * 86400000;
          await db.insert(schema.subscriptions).values({
            restaurantId: rest.id, planId: plan.id, status: "active",
            amountPaisa: Math.round(n(p, "amountPaisa", plan.pricePaisa)), method: s(p, "method", "Manual"), endsAt: ends,
          });
          await db.update(schema.restaurants).set({ planId: plan.id, subscriptionStatus: "active", trialEndsAt: ends }).where(eq(schema.restaurants.id, rest.id));
          await audit(db, rest.id, user.name, "subscription.recorded", `${plan.name} via ${s(p, "method", "Manual")}`);
        } else throw new Error(`Unknown operation ${op}`);
        ctx.invalidateQueries();
        return { ok: true };
      }

      const [restaurant] = await db.select().from(schema.restaurants).where(eq(schema.restaurants.id, args.restaurantId));
      if (!restaurant) throw new Error("Restaurant not found.");
      const [member] = await db.select().from(schema.members)
        .where(and(eq(schema.members.restaurantId, restaurant.id), eq(schema.members.userId, user.id)));
      if (!member && !user.platformRole) throw new Error("You do not have access to this restaurant.");
      const role = member?.role ?? "owner";
      const modules = member ? modulesFor(member) : (ROLE_MODULES.owner ?? []);
      const need = (mod: string) => {
        if (restaurant.status === "suspended" && role !== "owner") throw new Error("This restaurant account is suspended. Contact KhajaOS support.");
        if (!modules.includes(mod)) throw new Error(`Your role (${role}) cannot use the ${mod} module.`);
      };
      const rid = restaurant.id;
      const checkUnlock = async () => {
        const pw = s(p, "unlockPassword");
        if (!pw) return false;
        const [row] = await db.select().from(schema.users).where(eq(schema.users.id, user.id));
        return !!row && (await hashPw(pw, row.salt)) === row.passwordHash;
      };
      let resultId = "";

      switch (op) {
        case "restaurant.update": {
          need("settings");
          await db.update(schema.restaurants).set({
            name: s(p, "name", restaurant.name), city: s(p, "city"), phone: s(p, "phone"), email: s(p, "email"),
            pan: s(p, "pan"), vatRate: n(p, "vatRate", restaurant.vatRate), serviceRate: n(p, "serviceRate", restaurant.serviceRate),
            publicUrl: s(p, "publicUrl").replace(/\/$/, ""),
            logoUrl: s(p, "logoUrl", restaurant.logoUrl), website: s(p, "website", restaurant.website),
            address: s(p, "address", restaurant.address), paymentQrUrl: s(p, "paymentQrUrl", restaurant.paymentQrUrl),
            paymentMode: s(p, "paymentMode", restaurant.paymentMode) === "dynamic" ? "dynamic" : "static",
            taxInclusive: p.taxInclusive === undefined ? restaurant.taxInclusive : (n(p, "taxInclusive") ? 1 : 0),
            orderingOpen: p.orderingOpen === undefined ? restaurant.orderingOpen : (n(p, "orderingOpen") ? 1 : 0),
            requireTablePin: p.requireTablePin === undefined ? restaurant.requireTablePin : (n(p, "requireTablePin") ? 1 : 0),
          }).where(eq(schema.restaurants.id, rid));
          await audit(db, rid, user.name, "restaurant.updated", "");
          break;
        }
        case "subscription.choose": {
          need("settings");
          const [plan] = await db.select().from(schema.plans).where(eq(schema.plans.id, s(p, "planId")));
          if (!plan) throw new Error("Plan not found.");
          // Choosing a plan starts/continues a trial or marks payment due;
          // it never marks money as received.
          const status = restaurant.subscriptionStatus === "active" ? "payment_due" : "trial";
          await db.update(schema.restaurants).set({ planId: plan.id, subscriptionStatus: status }).where(eq(schema.restaurants.id, rid));
          await db.insert(schema.subscriptions).values({ restaurantId: rid, planId: plan.id, status, amountPaisa: plan.pricePaisa });
          await audit(db, rid, user.name, "subscription.chosen", plan.name);
          break;
        }
        case "branch.save": {
          need("settings");
          const [plan] = await db.select().from(schema.plans).where(eq(schema.plans.id, restaurant.planId));
          const existing = await db.select().from(schema.branches).where(eq(schema.branches.restaurantId, rid));
          if (!s(p, "id") && plan && existing.length >= plan.branchLimit) {
            throw new Error(`Your ${plan.name} plan allows ${plan.branchLimit} branch(es). Upgrade to add more.`);
          }
          const values = { restaurantId: rid, name: s(p, "name"), address: s(p, "address"), phone: s(p, "phone") };
          if (!values.name) throw new Error("Branch name is required.");
          if (s(p, "id")) await db.update(schema.branches).set(values).where(and(eq(schema.branches.id, s(p, "id")), eq(schema.branches.restaurantId, rid)));
          else { const [b] = await db.insert(schema.branches).values(values).returning(); resultId = b?.id ?? ""; }
          break;
        }
        case "branch.delete": need("settings"); await db.delete(schema.branches).where(and(eq(schema.branches.id, s(p, "id")), eq(schema.branches.restaurantId, rid))); break;
        case "category.save": {
          need("menu");
          const values = { restaurantId: rid, name: s(p, "name"), nameNe: s(p, "nameNe"), sort: Math.round(n(p, "sort")), active: n(p, "active", 1) ? 1 : 0 };
          if (!values.name) throw new Error("Category name is required.");
          if (s(p, "id")) await db.update(schema.categories).set(values).where(and(eq(schema.categories.id, s(p, "id")), eq(schema.categories.restaurantId, rid)));
          else { const [c] = await db.insert(schema.categories).values(values).returning(); resultId = c?.id ?? ""; }
          break;
        }
        case "category.delete": need("menu"); await db.delete(schema.categories).where(and(eq(schema.categories.id, s(p, "id")), eq(schema.categories.restaurantId, rid))); break;
        case "item.save": {
          need("menu");
          const values = {
            restaurantId: rid, categoryId: s(p, "categoryId"), name: s(p, "name"), nameNe: s(p, "nameNe"),
            description: s(p, "description"), pricePaisa: Math.round(n(p, "pricePaisa")), imageUrl: s(p, "imageUrl"),
            station: s(p, "station", "Kitchen"), variants: JSON.stringify(arr(p, "variants")), addons: JSON.stringify(arr(p, "addons")),
            available: n(p, "available", 1) ? 1 : 0, soldOut: n(p, "soldOut") ? 1 : 0,
            discountPct: n(p, "discountPct"), sort: Math.round(n(p, "sort")),
          };
          if (!values.name || !values.categoryId) throw new Error("Item name and category are required.");
          if (s(p, "id")) await db.update(schema.menuItems).set(values).where(and(eq(schema.menuItems.id, s(p, "id")), eq(schema.menuItems.restaurantId, rid)));
          else { const [i] = await db.insert(schema.menuItems).values(values).returning(); resultId = i?.id ?? ""; }
          await audit(db, rid, user.name, "menu.item_saved", values.name);
          break;
        }
        case "item.delete": need("menu"); await db.delete(schema.menuItems).where(and(eq(schema.menuItems.id, s(p, "id")), eq(schema.menuItems.restaurantId, rid))); break;
        case "area.save": {
          need("tables");
          const areaName = s(p, "name").trim();
          if (!areaName) throw new Error("Area name is required.");
          const existingAreas = await db.select().from(schema.diningAreas).where(eq(schema.diningAreas.restaurantId, rid));
          const duplicate = existingAreas.find((a) => a.id !== s(p, "id") && a.name.trim().toLowerCase() === areaName.toLowerCase()
            && (!s(p, "branchId") || !a.branchId || a.branchId === s(p, "branchId")));
          if (duplicate) throw new Error(`A dining area named "${duplicate.name}" already exists.`);
          if (s(p, "id")) {
            await db.update(schema.diningAreas).set({ name: areaName, branchId: s(p, "branchId") }).where(and(eq(schema.diningAreas.id, s(p, "id")), eq(schema.diningAreas.restaurantId, rid)));
            resultId = s(p, "id");
          } else {
            const [created] = await db.insert(schema.diningAreas).values({ restaurantId: rid, branchId: s(p, "branchId"), name: areaName }).returning();
            resultId = created?.id ?? "";
          }
          await audit(db, rid, user.name, "area.saved", areaName);
          break;
        }
        case "area.delete": {
          need("tables");
          // Tables in a deleted area become unassigned instead of disappearing.
          await db.update(schema.tables).set({ areaId: "" }).where(and(eq(schema.tables.areaId, s(p, "id")), eq(schema.tables.restaurantId, rid)));
          await db.delete(schema.diningAreas).where(and(eq(schema.diningAreas.id, s(p, "id")), eq(schema.diningAreas.restaurantId, rid)));
          break;
        }
        case "table.save": {
          need("tables");
          const values = {
            restaurantId: rid, branchId: s(p, "branchId"), areaId: s(p, "areaId"), name: s(p, "name"),
            capacity: Math.max(1, Math.round(n(p, "capacity", 4))), waiterId: s(p, "waiterId"),
            ...(s(p, "status") ? { status: s(p, "status") } : {}),
          };
          if (!values.name) throw new Error("Table name is required.");
          if (s(p, "id")) { await db.update(schema.tables).set(values).where(and(eq(schema.tables.id, s(p, "id")), eq(schema.tables.restaurantId, rid))); resultId = s(p, "id"); }
          else { const [tbl] = await db.insert(schema.tables).values({ ...values, code: await uniqueTableCode(db, rid), receiveOrders: 1 }).returning(); resultId = tbl?.id ?? ""; }
          break;
        }
        case "table.regenerateCode": {
          need("tables");
          await db.update(schema.tables).set({ code: await uniqueTableCode(db, rid) })
            .where(and(eq(schema.tables.id, s(p, "id")), eq(schema.tables.restaurantId, rid)));
          break;
        }
        case "table.setReceive": {
          need("tables");
          await db.update(schema.tables).set({ receiveOrders: n(p, "receiveOrders") ? 1 : 0 })
            .where(and(eq(schema.tables.id, s(p, "id")), eq(schema.tables.restaurantId, rid)));
          break;
        }
        case "table.delete": need("tables"); await db.delete(schema.tables).where(and(eq(schema.tables.id, s(p, "id")), eq(schema.tables.restaurantId, rid))); break;
        case "order.create": {
          need("pos");
          const order = await createOrder(ctx, restaurant, p, "pos", user.name);
          resultId = order.id;
          break;
        }
        case "order.status": {
          need(modules.includes("kds") && role === "kitchen" ? "kds" : "orders");
          const status = s(p, "status");
          if (!["new", "accepted", "preparing", "ready", "served", "completed", "cancelled"].includes(status)) throw new Error("Invalid status.");
          const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, s(p, "id")));
          if (!order || order.restaurantId !== rid) throw new Error("Order not found.");
          if (order.paidPaisa >= order.total && order.total > 0 && !(await checkUnlock())) throw new Error("Paid order is locked — enter your password to edit it.");
          await db.update(schema.orders).set({ status, updatedAt: Date.now(), priority: p.priority === undefined ? order.priority : (n(p, "priority") ? 1 : 0) }).where(eq(schema.orders.id, order.id));
          if (status === "served" && order.tableId) {
            if (order.paidPaisa >= order.total) await releaseTableIfFree(db, order.tableId);
            else await db.update(schema.tables).set({ status: "bill_pending" }).where(eq(schema.tables.id, order.tableId));
          }
          if (status === "completed") await releaseTableIfFree(db, order.tableId);
          await audit(db, rid, user.name, "order.status", `#${order.orderNo} -> ${status}`);
          break;
        }
        case "order.itemStatus": {
          need("kds");
          await db.update(schema.orderItems).set({ status: s(p, "status", "pending") }).where(eq(schema.orderItems.id, s(p, "id")));
          break;
        }
        case "order.cancel": {
          need("orders");
          if (role === "waiter" || role === "kitchen") throw new Error("Your role cannot cancel orders.");
          const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, s(p, "id")));
          if (!order || order.restaurantId !== rid) throw new Error("Order not found.");
          if (order.status === "cancelled") break;
          if (order.paidPaisa >= order.total && order.total > 0 && !(await checkUnlock())) throw new Error("Paid order is locked — enter your password to unlock it for deletion.");
          const items = await db.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, order.id));
          await deductRecipes(db, rid, items.map((i) => ({ menuItemId: i.menuItemId, qty: i.qty })), -1, `Cancelled #${order.orderNo}`);
          await db.update(schema.orders).set({ status: "cancelled", cancelReason: s(p, "reason", "Cancelled by staff"), updatedAt: Date.now() }).where(eq(schema.orders.id, order.id));
          await releaseTableIfFree(db, order.tableId);
          await audit(db, rid, user.name, "order.cancelled", `#${order.orderNo}: ${s(p, "reason")}`);
          break;
        }
        case "order.assign": {
          need("orders");
          const [ord] = await db.select().from(schema.orders).where(eq(schema.orders.id, s(p, "id")));
          if (ord && ord.paidPaisa >= ord.total && ord.total > 0 && !(await checkUnlock())) throw new Error("Paid order is locked — enter your password to edit it.");
          await db.update(schema.orders).set({
            waiterId: s(p, "waiterId"), tableId: s(p, "tableId"), updatedAt: Date.now(),
          }).where(eq(schema.orders.id, s(p, "id")));
          if (s(p, "tableId")) await db.update(schema.tables).set({ status: "occupied" }).where(eq(schema.tables.id, s(p, "tableId")));
          break;
        }
        case "expense.save": {
          need("finance");
          const values = {
            restaurantId: rid, title: s(p, "title").trim(), category: s(p, "category", "Misc"),
            amountPaisa: Math.max(0, Math.round(n(p, "amountPaisa"))), method: s(p, "method", "Cash"),
            note: s(p, "note"), spentAt: n(p, "spentAt") || Date.now(),
          };
          if (!values.title || values.amountPaisa <= 0) throw new Error("Expense title and amount are required.");
          if (s(p, "id")) await db.update(schema.expenses).set(values).where(and(eq(schema.expenses.id, s(p, "id")), eq(schema.expenses.restaurantId, rid)));
          else { const [e] = await db.insert(schema.expenses).values(values).returning(); resultId = e?.id ?? ""; }
          await audit(db, rid, user.name, "expense.recorded", `${values.title} NPR ${(values.amountPaisa / 100).toFixed(0)}`);
          break;
        }
        case "expense.delete": {
          need("finance");
          await db.delete(schema.expenses).where(and(eq(schema.expenses.id, s(p, "id")), eq(schema.expenses.restaurantId, rid)));
          break;
        }
        case "khata.save": {
          need("finance");
          const values = {
            restaurantId: rid, kind: s(p, "kind") === "creditor" ? "creditor" : "debtor",
            name: s(p, "name").trim(), phone: s(p, "phone"),
            amountPaisa: Math.max(0, Math.round(n(p, "amountPaisa"))),
            dueAt: n(p, "dueAt"), note: s(p, "note"),
          };
          if (!values.name || values.amountPaisa <= 0) throw new Error("Name and amount are required.");
          if (s(p, "id")) await db.update(schema.khataEntries).set(values).where(and(eq(schema.khataEntries.id, s(p, "id")), eq(schema.khataEntries.restaurantId, rid)));
          else { const [k] = await db.insert(schema.khataEntries).values(values).returning(); resultId = k?.id ?? ""; }
          await audit(db, rid, user.name, "khata.recorded", `${values.kind} ${values.name} NPR ${(values.amountPaisa / 100).toFixed(0)}`);
          break;
        }
        case "khata.pay": {
          need("finance");
          const [entry] = await db.select().from(schema.khataEntries).where(and(eq(schema.khataEntries.id, s(p, "id")), eq(schema.khataEntries.restaurantId, rid)));
          if (!entry) throw new Error("Khata entry not found.");
          const amount = Math.round(n(p, "amountPaisa"));
          if (amount <= 0) throw new Error("Payment amount must be positive.");
          await db.update(schema.khataEntries).set({ paidPaisa: Math.min(entry.amountPaisa, entry.paidPaisa + amount) }).where(eq(schema.khataEntries.id, entry.id));
          await audit(db, rid, user.name, "khata.payment", `${entry.kind} ${entry.name} NPR ${(amount / 100).toFixed(0)}`);
          break;
        }
        case "khata.delete": {
          need("finance");
          await db.delete(schema.khataEntries).where(and(eq(schema.khataEntries.id, s(p, "id")), eq(schema.khataEntries.restaurantId, rid)));
          break;
        }
        case "order.discount": {
          need("pos");
          const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, s(p, "id")));
          if (!order || order.restaurantId !== rid) throw new Error("Order not found.");
          if (order.status === "cancelled") throw new Error("Order is cancelled.");
          if (order.paidPaisa > 0 && !(await checkUnlock())) throw new Error("Payment already recorded — unlock with your password to change the discount.");
          const discount = Math.max(0, Math.min(order.subtotal, Math.round(n(p, "discountPaisa"))));
          let serviceCharge = order.type === "dine_in" ? Math.round((order.subtotal - discount) * restaurant.serviceRate / 100) : 0;
          let tax = Math.round((order.subtotal - discount + serviceCharge) * restaurant.vatRate / 100);
          let total = order.subtotal - discount + serviceCharge + tax;
          if (restaurant.taxInclusive) {
            total = order.subtotal - discount;
            tax = Math.round(total * restaurant.vatRate / (100 + restaurant.vatRate));
            serviceCharge = order.type === "dine_in" ? Math.round((total - tax) * restaurant.serviceRate / (100 + restaurant.serviceRate)) : 0;
          }
          await db.update(schema.orders).set({ discount, serviceCharge, tax, total, updatedAt: Date.now() }).where(eq(schema.orders.id, order.id));
          await audit(db, rid, user.name, "order.discount", `#${order.orderNo} discount NPR ${(discount / 100).toFixed(0)}`);
          break;
        }
        case "order.transfer": {
          need("tables");
          const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, s(p, "orderId")));
          if (!order || order.restaurantId !== rid) throw new Error("Order not found.");
          if (order.paidPaisa >= order.total && order.total > 0 && !(await checkUnlock())) throw new Error("Paid order is locked — enter your password to edit it.");
          const from = order.tableId;
          await db.update(schema.orders).set({ tableId: s(p, "toTableId"), updatedAt: Date.now() }).where(eq(schema.orders.id, order.id));
          await db.update(schema.tables).set({ status: "occupied" }).where(eq(schema.tables.id, s(p, "toTableId")));
          await releaseTableIfFree(db, from);
          await audit(db, rid, user.name, "order.transferred", `#${order.orderNo}`);
          break;
        }
        case "order.merge": {
          need("tables");
          const [src] = await db.select().from(schema.orders).where(eq(schema.orders.id, s(p, "fromOrderId")));
          const [dst] = await db.select().from(schema.orders).where(eq(schema.orders.id, s(p, "toOrderId")));
          if (!src || !dst || src.restaurantId !== rid || dst.restaurantId !== rid) throw new Error("Orders not found.");
          const srcItems = await db.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, src.id));
          for (const i of srcItems) await db.update(schema.orderItems).set({ orderId: dst.id }).where(eq(schema.orderItems.id, i.id));
          const all = await db.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, dst.id));
          const subtotal = all.reduce((t, i) => t + i.unitPrice * i.qty, 0);
          const serviceCharge = dst.type === "dine_in" ? Math.round(subtotal * restaurant.serviceRate / 100) : 0;
          const tax = Math.round((subtotal + serviceCharge) * restaurant.vatRate / 100);
          await db.update(schema.orders).set({ subtotal, discount: 0, serviceCharge, tax, total: subtotal + serviceCharge + tax, updatedAt: Date.now() }).where(eq(schema.orders.id, dst.id));
          await db.update(schema.orders).set({ status: "cancelled", cancelReason: `Merged into #${dst.orderNo}`, total: 0, subtotal: 0, tax: 0, serviceCharge: 0, updatedAt: Date.now() }).where(eq(schema.orders.id, src.id));
          await releaseTableIfFree(db, src.tableId);
          await audit(db, rid, user.name, "order.merged", `#${src.orderNo} into #${dst.orderNo}`);
          break;
        }
        case "order.pay": {
          need("pos");
          const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, s(p, "id")));
          if (!order || order.restaurantId !== rid) throw new Error("Order not found.");
          const amount = Math.round(n(p, "amountPaisa"));
          if (amount <= 0) throw new Error("Payment amount must be positive.");
          if (order.paidPaisa >= order.total && !(await checkUnlock())) throw new Error("This order is paid and locked — enter your password to unlock it.");
          await db.insert(schema.payments).values({
            restaurantId: rid, orderId: order.id, method: s(p, "method", "Cash"), amountPaisa: amount,
            reference: s(p, "reference"), receivedBy: user.name,
          });
          const paid = order.paidPaisa + amount;
          const done = paid >= order.total;
          await db.update(schema.orders).set({
            paidPaisa: paid, updatedAt: Date.now(),
            status: done ? "completed" : order.status,
          }).where(eq(schema.orders.id, order.id));
          if (done) await releaseTableIfFree(db, order.tableId);
          await audit(db, rid, user.name, "payment.recorded", `#${order.orderNo} ${s(p, "method", "Cash")} NPR ${(amount / 100).toFixed(0)}`);
          break;
        }
        case "ingredient.save": {
          need("inventory");
          const values = {
            restaurantId: rid, name: s(p, "name"), unit: s(p, "unit", "kg"), stockQty: n(p, "stockQty"),
            threshold: n(p, "threshold"), costPaisa: Math.round(n(p, "costPaisa")), supplierId: s(p, "supplierId"),
          };
          if (!values.name) throw new Error("Ingredient name is required.");
          if (s(p, "id")) await db.update(schema.ingredients).set(values).where(and(eq(schema.ingredients.id, s(p, "id")), eq(schema.ingredients.restaurantId, rid)));
          else { const [i] = await db.insert(schema.ingredients).values(values).returning(); resultId = i?.id ?? ""; }
          break;
        }
        case "ingredient.delete": need("inventory"); await db.delete(schema.ingredients).where(and(eq(schema.ingredients.id, s(p, "id")), eq(schema.ingredients.restaurantId, rid))); break;
        case "ingredient.adjust": {
          need("inventory");
          const [ing] = await db.select().from(schema.ingredients).where(and(eq(schema.ingredients.id, s(p, "id")), eq(schema.ingredients.restaurantId, rid)));
          if (!ing || ing.restaurantId !== rid) throw new Error("Ingredient not found.");
          const delta = n(p, "delta");
          await db.update(schema.ingredients).set({ stockQty: Math.round((ing.stockQty + delta) * 1000) / 1000 }).where(eq(schema.ingredients.id, ing.id));
          await db.insert(schema.inventoryTxns).values({
            restaurantId: rid, ingredientId: ing.id, type: s(p, "type", "adjustment"), qty: delta, note: s(p, "note"),
          });
          await audit(db, rid, user.name, `inventory.${s(p, "type", "adjustment")}`, `${ing.name} ${delta > 0 ? "+" : ""}${delta} ${ing.unit}`);
          break;
        }
        case "supplier.save": {
          need("inventory");
          const values = { restaurantId: rid, name: s(p, "name"), phone: s(p, "phone"), email: s(p, "email"), address: s(p, "address") };
          if (!values.name) throw new Error("Supplier name is required.");
          if (s(p, "id")) { await db.update(schema.suppliers).set(values).where(and(eq(schema.suppliers.id, s(p, "id")), eq(schema.suppliers.restaurantId, rid))); resultId = s(p, "id"); }
          else { const [sup] = await db.insert(schema.suppliers).values(values).returning(); resultId = sup?.id ?? ""; }
          break;
        }
        case "supplier.delete": need("inventory"); await db.delete(schema.suppliers).where(and(eq(schema.suppliers.id, s(p, "id")), eq(schema.suppliers.restaurantId, rid))); break;
        case "purchase.create": {
          need("inventory");
          const [ing] = await db.select().from(schema.ingredients).where(eq(schema.ingredients.id, s(p, "ingredientId")));
          if (!ing || ing.restaurantId !== rid) throw new Error("Ingredient not found.");
          const qty = n(p, "qty");
          if (qty <= 0) throw new Error("Purchase quantity must be positive.");
          await db.insert(schema.purchases).values({
            restaurantId: rid, supplierId: s(p, "supplierId"), ingredientId: ing.id, qty,
            totalPaisa: Math.round(n(p, "totalPaisa")), note: s(p, "note"),
          });
          await db.update(schema.ingredients).set({
            stockQty: Math.round((ing.stockQty + qty) * 1000) / 1000,
            costPaisa: n(p, "totalPaisa") > 0 ? Math.round(n(p, "totalPaisa") / qty) : ing.costPaisa,
          }).where(eq(schema.ingredients.id, ing.id));
          await db.insert(schema.inventoryTxns).values({ restaurantId: rid, ingredientId: ing.id, type: "purchase", qty, note: s(p, "note") });
          break;
        }
        case "recipe.set": {
          need("inventory");
          await db.delete(schema.recipes).where(eq(schema.recipes.menuItemId, s(p, "menuItemId")));
          for (const line of arr(p, "lines")) {
            if (s(line, "ingredientId") && n(line, "qty") > 0) {
              await db.insert(schema.recipes).values({ restaurantId: rid, menuItemId: s(p, "menuItemId"), ingredientId: s(line, "ingredientId"), qty: n(line, "qty") });
            }
          }
          break;
        }
        case "member.save": {
          need("staff");
          const values = {
            restaurantId: rid, branchId: s(p, "branchId"), name: s(p, "name"), email: s(p, "email").toLowerCase(),
            role: s(p, "role", "waiter"), permissions: JSON.stringify(Array.isArray(p.permissions) ? p.permissions : []),
            status: s(p, "status", "active"),
          };
          if (!values.name) throw new Error("Employee name is required.");
          if (s(p, "id")) {
            await db.update(schema.members).set(values).where(and(eq(schema.members.id, s(p, "id")), eq(schema.members.restaurantId, rid)));
          } else {
            let userId = "";
            if (values.email) {
              const [existingUser] = await db.select().from(schema.users).where(eq(schema.users.email, values.email));
              if (existingUser) userId = existingUser.id;
              else if (s(p, "password").length >= 6) userId = (await makeUser(db, values.name, values.email, s(p, "password"))).id;
              else throw new Error("Set a temporary password (6+ characters) so this employee can log in, or leave email blank for a roster-only record.");
            }
            const [m] = await db.insert(schema.members).values({ ...values, userId }).returning();
            resultId = m?.id ?? "";
          }
          await audit(db, rid, user.name, "staff.saved", `${values.name} (${values.role})`);
          break;
        }
        case "member.delete": {
          need("staff");
          if (role !== "owner" && role !== "manager") throw new Error("Only owner/manager can remove staff.");
          await db.delete(schema.members).where(and(eq(schema.members.id, s(p, "id")), eq(schema.members.restaurantId, rid)));
          break;
        }
        case "attendance.toggle": {
          need("staff");
          const memberId = s(p, "memberId");
          const rows = await db.select().from(schema.attendance)
            .where(and(eq(schema.attendance.restaurantId, rid), eq(schema.attendance.memberId, memberId)))
            .orderBy(desc(schema.attendance.checkIn));
          const open = rows.find((r) => !r.checkOut);
          if (open) await db.update(schema.attendance).set({ checkOut: Date.now() }).where(eq(schema.attendance.id, open.id));
          else await db.insert(schema.attendance).values({ restaurantId: rid, memberId });
          break;
        }
        default: throw new Error(`Unknown operation ${op}`);
      }
      ctx.invalidateQueries();
      return { ok: true, id: resultId };
    },
  }),


  scanMenu: defineAction({
    description: "AI vision menu scan: reads a menu photo with Gemini and returns structured items. Requires GEMINI_API_KEY env.",
    request: z.object({ token: z.string(), dataBase64: z.string().max(6_000_000), mimeType: z.string().max(60) }),
    response: z.any(),
    async handler(ctx, args) {
      const user = await authUser(ctx, args.token);
      if (!user) throw new Error("Please log in again.");
      const key = process.env.GEMINI_API_KEY;
      if (!key) throw new Error("AI vision not configured yet (GEMINI_API_KEY missing).");
      const prompt = "Read this restaurant menu photo. Return ONLY a JSON array, no markdown, of objects {\"category\":string,\"name\":string,\"price\":number}. Price is the numeric price in NPR (no currency symbol). Use the printed category headings; if none, use \"Menu\". Include every item with a visible price. Do not invent items or prices.";
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${key}`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: args.mimeType, data: args.dataBase64 } }] }], generationConfig: { temperature: 0 } }),
      });
      if (!res.ok) throw new Error(`AI vision failed (${res.status}). Try again or use OCR scan.`);
      const data = await res.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      const text = data.candidates?.[0]?.content?.parts?.map((x) => x.text ?? "").join("") ?? "";
      const match = text.match(/\[[\s\S]*\]/);
      if (!match) throw new Error("AI could not read items from this photo.");
      const parsed = JSON.parse(match[0]) as { category?: string; name?: string; price?: number }[];
      return { items: parsed.filter((i) => i.name && Number(i.price) > 0).map((i) => ({ category: String(i.category || "Menu"), name: String(i.name), price: String(Math.round(Number(i.price))) })) };
    },
  }),

  uploadImage: defineAction({
    description: "Uploads a menu item photo to owned blob storage and returns its URL.",
    request: z.object({ token: z.string(), dataBase64: z.string().max(4_000_000), mimeType: z.string().max(60) }),
    response: z.any(),
    async handler(ctx, args) {
      const user = await authUser(ctx, args.token);
      if (!user) throw new Error("Please log in again.");
      if (!args.mimeType.startsWith("image/")) throw new Error("Please choose an image file.");
      const bytes = Uint8Array.from(atob(args.dataBase64), (c) => c.charCodeAt(0));
      const key = `menu/${user.id}/${crypto.randomUUID()}`;
      await ctx.blobs.put(key, bytes, { contentType: args.mimeType });
      return { url: await ctx.blobs.getUrl(key) };
    },
  }),

  customerMenu: defineAction({
    description: "Public digital menu for a restaurant slug, used by QR ordering without an account.",
    request: z.object({ slug: z.string().trim().min(1).max(80) }),
    response: z.any(),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [restaurant] = await db.select().from(schema.restaurants).where(eq(schema.restaurants.slug, args.slug.toLowerCase()));
      if (!restaurant || restaurant.status === "suspended") throw new Error("This menu is not available right now.");
      const [cats, items, branchRows, tableRows] = await Promise.all([
        db.select().from(schema.categories).where(eq(schema.categories.restaurantId, restaurant.id)).orderBy(asc(schema.categories.sort)),
        db.select().from(schema.menuItems).where(eq(schema.menuItems.restaurantId, restaurant.id)).orderBy(asc(schema.menuItems.sort)),
        db.select().from(schema.branches).where(eq(schema.branches.restaurantId, restaurant.id)),
        db.select().from(schema.tables).where(eq(schema.tables.restaurantId, restaurant.id)),
      ]);
      return {
        restaurant: { id: restaurant.id, name: restaurant.name, slug: restaurant.slug, city: restaurant.city, phone: restaurant.phone, serviceRate: restaurant.serviceRate, vatRate: restaurant.vatRate, logoUrl: restaurant.logoUrl, orderingOpen: restaurant.orderingOpen, requireTablePin: restaurant.requireTablePin, paymentQrUrl: restaurant.paymentMode === "static" ? restaurant.paymentQrUrl : "" },
        categories: cats.filter((c) => c.active),
        items: items.filter((i) => i.available).map((i) => ({ ...i, variants: parseJson(i.variants), addons: parseJson(i.addons) })),
        branches: branchRows, tables: tableRows.map((t) => ({ id: t.id, name: t.name, branchId: t.branchId, status: t.status, receiveOrders: t.receiveOrders })),
      };
    },
  }),

  guestOrder: defineAction({
    description: "Places a guest QR order (dine-in, takeaway or delivery) without registration.",
    request: z.object({
      slug: z.string().trim().min(1).max(80),
      payload: z.record(z.string(), z.unknown()).default({}),
    }),
    response: z.any(),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [restaurant] = await db.select().from(schema.restaurants).where(eq(schema.restaurants.slug, args.slug.toLowerCase()));
      if (!restaurant || restaurant.status === "suspended") throw new Error("This restaurant is not accepting orders right now.");
      if (!restaurant.orderingOpen) throw new Error("Online ordering is closed right now — please ask a staff member.");
      const order = await createOrder(ctx, restaurant, args.payload as Row, "qr", "Guest (QR)");
      return { orderId: order.id, orderNo: order.orderNo, total: order.total, status: order.status };
    },
  }),

  trackOrder: defineAction({
    description: "Returns live status and items for one guest order.",
    request: z.object({ orderId: z.string().min(1).max(80) }),
    response: z.any(),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, args.orderId));
      if (!order) throw new Error("Order not found.");
      const items = await db.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, order.id));
      const [restaurant] = await db.select().from(schema.restaurants).where(eq(schema.restaurants.id, order.restaurantId));
      return {
        order: { id: order.id, orderNo: order.orderNo, status: order.status, type: order.type, total: order.total, paidPaisa: order.paidPaisa, createdAt: order.createdAt, restaurantName: restaurant?.name ?? "" },
        items: items.map((i) => ({ name: i.name, qty: i.qty, status: i.status, variant: i.variant })),
      };
    },
  }),

  submitFeedback: defineAction({
    description: "Records a customer rating and comment for a restaurant/order.",
    request: z.object({
      restaurantId: z.string().min(1), orderId: z.string().default(""), name: z.string().max(80).default("Guest"),
      rating: z.number().int().min(1).max(5), comment: z.string().max(500).default(""),
    }),
    response: z.any(),
    async handler(ctx, args) {
      await ctx.db<typeof schema>().insert(schema.feedback).values(args);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  bookDemo: defineAction({
    description: "Records a demo/contact request from the landing page for the platform team.",
    request: z.object({
      name: z.string().trim().min(1).max(80), email: z.string().trim().email().max(120),
      restaurant: z.string().max(100).default(""), message: z.string().max(1000).default(""),
    }),
    response: z.any(),
    async handler(ctx, args) {
      await ctx.db<typeof schema>().insert(schema.supportRequests).values(args);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  getAdmin: defineAction({
    description: "Super-admin platform overview: restaurants, subscriptions, plans, support requests and usage.",
    request: z.object({ token: z.string() }),
    response: z.any(),
    async handler(ctx, args) {
      const user = await authUser(ctx, args.token);
      if (!user?.platformRole) throw new Error("Platform admin access required.");
      const db = ctx.db<typeof schema>();
      const [rests, planRows, subs, support, allUsers, allMembers, allOrders, allBranches] = await Promise.all([
        db.select().from(schema.restaurants).orderBy(desc(schema.restaurants.createdAt)),
        db.select().from(schema.plans).orderBy(asc(schema.plans.sort)),
        db.select().from(schema.subscriptions).orderBy(desc(schema.subscriptions.startsAt)),
        db.select().from(schema.supportRequests).orderBy(desc(schema.supportRequests.createdAt)),
        db.select().from(schema.users), db.select().from(schema.members),
        db.select().from(schema.orders), db.select().from(schema.branches),
      ]);
      const visibleRests = user.email.endsWith("@khajaos.demo") ? rests.filter((r) => r.isDemo) : rests;
      return {
        restaurants: visibleRests, plans: planRows.map((p) => ({ ...p, features: parseJson(p.features) })),
        subscriptions: subs, support,
        counts: { users: allUsers.length, members: allMembers.length, orders: allOrders.length, branches: allBranches.length },
        ordersByRestaurant: visibleRests.map((r) => ({ id: r.id, orders: allOrders.filter((o) => o.restaurantId === r.id).length })),
      };
    },
  }),

  seedDemo: defineAction({
    description: "Seeds the explicitly requested demo data once: plans, demo accounts, two demo restaurants with menu, tables, inventory, staff and order history.",
    request: z.object({}),
    response: z.any(),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      // Idempotent column migrations for databases created before these fields.
      await db.execute(sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS logo_url text NOT NULL DEFAULT ''`);
      await db.execute(sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS website text NOT NULL DEFAULT ''`);
      await db.execute(sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS address text NOT NULL DEFAULT ''`);
      await db.execute(sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS payment_qr_url text NOT NULL DEFAULT ''`);
      await db.execute(sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS payment_mode text NOT NULL DEFAULT 'static'`);
      await db.execute(sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS tax_inclusive integer NOT NULL DEFAULT 0`);
      await db.execute(sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS ordering_open integer NOT NULL DEFAULT 1`);
      await db.execute(sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS require_table_pin integer NOT NULL DEFAULT 1`);
      await db.execute(sql`CREATE TABLE IF NOT EXISTS expenses (id text PRIMARY KEY, restaurant_id text NOT NULL, title text NOT NULL, category text NOT NULL DEFAULT 'Misc', amount_paisa integer NOT NULL DEFAULT 0, method text NOT NULL DEFAULT 'Cash', note text NOT NULL DEFAULT '', spent_at bigint NOT NULL DEFAULT 0, created_at bigint NOT NULL DEFAULT 0)`);
      await db.execute(sql`CREATE TABLE IF NOT EXISTS khata_entries (id text PRIMARY KEY, restaurant_id text NOT NULL, kind text NOT NULL DEFAULT 'debtor', name text NOT NULL, phone text NOT NULL DEFAULT '', amount_paisa integer NOT NULL DEFAULT 0, paid_paisa integer NOT NULL DEFAULT 0, due_at bigint NOT NULL DEFAULT 0, note text NOT NULL DEFAULT '', created_at bigint NOT NULL DEFAULT 0)`);
      const existing = await db.select().from(schema.plans);
      if (existing.length) {
        // Rotate any previously-seeded demo passwords to generated ones and
        // store them owner-only (never shipped in client or server source).
        const creds = await db.select().from(schema.demoCredentials);
        if (!creds.length) {
          const labels: Record<string, string> = {
            "admin@khajaos.demo": "Super Admin", "support@khajaos.demo": "Support Admin",
            "owner@khajaos.demo": "Owner", "manager@khajaos.demo": "Manager",
            "cashier@khajaos.demo": "Cashier", "waiter@khajaos.demo": "Waiter",
            "kitchen@khajaos.demo": "Kitchen", "inventory@khajaos.demo": "Inventory",
          };
          const demoUsers = await db.select().from(schema.users);
          for (const u of demoUsers.filter((x) => x.email.endsWith("@khajaos.demo"))) {
            const password = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
            const salt = crypto.randomUUID();
            await db.update(schema.users).set({ salt, passwordHash: await hashPw(password, salt) }).where(eq(schema.users.id, u.id));
            await db.insert(schema.demoCredentials).values({ email: u.email, label: labels[u.email] ?? u.name, password });
          }
          ctx.invalidateQueries();
          return { seeded: false, rotatedDemoPasswords: true };
        }
        // Backfill 4-digit codes for tables seeded before codes existed.
        const codeless = (await db.select().from(schema.tables)).filter((x) => !x.code);
        for (const tbl of codeless) {
          await db.update(schema.tables).set({ code: await uniqueTableCode(db, tbl.restaurantId) }).where(eq(schema.tables.id, tbl.id));
        }
        return { seeded: false, backfilledTableCodes: codeless.length };
      }
      const planDefs = [
        { name: "Starter", pricePaisa: 149900, trialDays: 14, branchLimit: 1, sort: 0, features: ["1 branch", "Digital menu", "QR ordering", "Basic order management"] },
        { name: "Professional", pricePaisa: 349900, trialDays: 14, branchLimit: 2, sort: 1, features: ["Everything in Starter", "POS and billing", "Kitchen display (KDS)", "Table management", "Staff management", "Sales reports"] },
        { name: "Business", pricePaisa: 649900, trialDays: 14, branchLimit: 5, sort: 2, features: ["Everything in Professional", "Multiple branches", "Inventory and recipes", "Advanced analytics", "Custom permissions", "Advanced reports"] },
        { name: "Enterprise", pricePaisa: 0, trialDays: 30, branchLimit: 99, sort: 3, features: ["Custom branch limits", "Advanced integrations", "Priority support", "Custom onboarding"] },
      ];
      const planRows: (typeof schema.plans.$inferSelect)[] = [];
      for (const p of planDefs) {
        const [row] = await db.insert(schema.plans).values({ ...p, features: JSON.stringify(p.features) }).returning();
        if (row) planRows.push(row);
      }
      const demoPw = async (label: string, email: string) => {
        const password = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
        await db.insert(schema.demoCredentials).values({ email, label, password });
        return password;
      };
      await makeUser(db, "KhajaOS Admin", "admin@khajaos.demo", await demoPw("Super Admin", "admin@khajaos.demo"), "super_admin");
      await makeUser(db, "Support Team", "support@khajaos.demo", await demoPw("Support Admin", "support@khajaos.demo"), "support_admin");
      const owner = await makeUser(db, "Anisha Sharma", "owner@khajaos.demo", await demoPw("Owner", "owner@khajaos.demo"));
      const staffDefs: [string, string, string][] = [
        ["Bikash Thapa", "manager@khajaos.demo", "manager"], ["Sarita KC", "cashier@khajaos.demo", "cashier"],
        ["Ramesh Gurung", "waiter@khajaos.demo", "waiter"], ["Deepak Rai", "kitchen@khajaos.demo", "kitchen"],
        ["Prerana Shrestha", "inventory@khajaos.demo", "inventory"],
      ];
      const staffUsers: (typeof schema.users.$inferSelect)[] = [];
      for (const [name, email, role] of staffDefs) {
        staffUsers.push(await makeUser(db, name, email, await demoPw(role[0]?.toUpperCase() + role.slice(1), email)));
      }

      const pro = planRows[1] ?? planRows[0];
      const [rest] = await db.insert(schema.restaurants).values({
        name: "Himalayan Thakali Kitchen", slug: "himalayan-thakali", ownerId: owner.id, city: "Thamel, Kathmandu",
        phone: "+977-1-4700000", email: "hello@himalayanthakali.demo", pan: "601234567",
        planId: pro?.id ?? "", subscriptionStatus: "active", trialEndsAt: Date.now() + 21 * 86400000, isDemo: 1,
      }).returning();
      const [cafe] = await db.insert(schema.restaurants).values({
        name: "Brew & Bean Cafe", slug: "brew-and-bean", ownerId: owner.id, city: "Pokhara",
        phone: "+977-61-460000", planId: planRows[0]?.id ?? "", subscriptionStatus: "trial",
        trialEndsAt: Date.now() + 9 * 86400000, isDemo: 1,
      }).returning();
      if (!rest || !cafe || !pro) throw new Error("Seed failed");
      await db.insert(schema.subscriptions).values({ restaurantId: rest.id, planId: pro.id, status: "active", amountPaisa: pro.pricePaisa, method: "Bank transfer (recorded)", endsAt: Date.now() + 21 * 86400000 });
      await db.insert(schema.subscriptions).values({ restaurantId: cafe.id, planId: planRows[0]?.id ?? "", status: "trial", endsAt: Date.now() + 9 * 86400000 });
      const [branch] = await db.insert(schema.branches).values({ restaurantId: rest.id, name: "Thamel Branch", address: "Thamel, Kathmandu", phone: "+977-1-4700000" }).returning();
      const [branch2] = await db.insert(schema.branches).values({ restaurantId: rest.id, name: "Lazimpat Branch", address: "Lazimpat, Kathmandu" }).returning();
      await db.insert(schema.branches).values({ restaurantId: cafe.id, name: "Lakeside Branch", address: "Lakeside, Pokhara" });
      await db.insert(schema.members).values({ restaurantId: rest.id, branchId: branch?.id ?? "", userId: owner.id, name: owner.name, email: owner.email, role: "owner" });
      await db.insert(schema.members).values({ restaurantId: cafe.id, userId: owner.id, name: owner.name, email: owner.email, role: "owner" });
      const memberRows: (typeof schema.members.$inferSelect)[] = [];
      for (let i = 0; i < staffDefs.length; i++) {
        const def = staffDefs[i]; const u = staffUsers[i];
        if (!def || !u) continue;
        const [m] = await db.insert(schema.members).values({
          restaurantId: rest.id, branchId: branch?.id ?? "", userId: u.id, name: def[0], email: def[1], role: def[2],
        }).returning();
        if (m) memberRows.push(m);
      }
      const waiter = memberRows.find((m) => m.role === "waiter");

      const catDefs: [string, string][] = [["Thakali Sets", "थकाली सेट"], ["Momo & Snacks", "मम र खाजा"], ["Grill & Sekuwa", "सेकुवा"], ["Drinks", "पेय पदार्थ"], ["Desserts", "मिठाई"]];
      const catRows: (typeof schema.categories.$inferSelect)[] = [];
      for (let i = 0; i < catDefs.length; i++) {
        const c = catDefs[i]; if (!c) continue;
        const [row] = await db.insert(schema.categories).values({ restaurantId: rest.id, name: c[0], nameNe: c[1], sort: i }).returning();
        if (row) catRows.push(row);
      }
      const itemDefs: [number, string, string, number, string, string][] = [
        [0, "Chicken Thakali Set", "कुखुरा थकाली सेट", 650, "Kitchen", "Rice, chicken curry, dal, gundruk, saag, achar, papad and curd."],
        [0, "Mutton Thakali Set", "खसी थकाली सेट", 850, "Kitchen", "Slow-cooked mutton with the full Thakali accompaniments."],
        [0, "Veg Thakali Set", "शाकाहारी थकाली सेट", 450, "Kitchen", "Seasonal vegetables, dal, gundruk and homemade achar."],
        [1, "Chicken Jhol Momo", "कुखुरा झोल मम", 280, "Momo Station", "Steamed momos in sesame-tomato jhol."],
        [1, "Buff Steam Momo", "बफ स्टिम मम", 220, "Momo Station", "Ten pieces with spicy achar."],
        [1, "Veg Fried Momo", "तरकारी फ्राइड मम", 200, "Momo Station", "Crisp-fried vegetable momos."],
        [1, "Aloo Sadeko", "आलु साँधेको", 180, "Kitchen", "Spiced potato salad with mustard oil."],
        [2, "Chicken Sekuwa", "कुखुरा सेकुवा", 420, "Grill", "Charcoal-grilled marinated chicken."],
        [2, "Pork Sekuwa", "बङ्गुर सेकुवा", 480, "Grill", "Smoky pork sekuwa with beaten rice."],
        [2, "Chicken Burger", "चिकेन बर्गर", 350, "Grill", "Grilled chicken, house sauce, fries."],
        [3, "Masala Chiya", "मसला चिया", 80, "Bar", "Spiced milk tea."],
        [3, "Sweet Lassi", "गुलियो लस्सी", 150, "Bar", "Thick curd lassi."],
        [3, "Fresh Lemon Soda", "कागती सोडा", 120, "Bar", "Sweet or salted."],
        [4, "Sikarni", "सिकार्नी", 180, "Kitchen", "Whipped curd with nuts and cardamom."],
        [4, "Juju Dhau", "जुजु धौ", 160, "Kitchen", "Bhaktapur king curd."],
      ];
      const itemRows: (typeof schema.menuItems.$inferSelect)[] = [];
      for (let i = 0; i < itemDefs.length; i++) {
        const d = itemDefs[i]; const cat = catRows[d?.[0] ?? 0];
        if (!d || !cat) continue;
        const [row] = await db.insert(schema.menuItems).values({
          restaurantId: rest.id, categoryId: cat.id, name: d[1], nameNe: d[2], pricePaisa: d[3] * 100,
          station: d[4], description: d[5], sort: i, discountPct: d[1].includes("Jhol") ? 10 : 0,
          variants: JSON.stringify(d[1].includes("Momo") ? [{ name: "Half (5 pc)", pricePaisa: -8000 }, { name: "Full (10 pc)", pricePaisa: 0 }] : []),
          addons: JSON.stringify(d[1].includes("Thakali") ? [{ name: "Extra rice", pricePaisa: 8000 }, { name: "Extra curry", pricePaisa: 15000 }, { name: "Ghee", pricePaisa: 5000 }] : d[1].includes("Burger") ? [{ name: "Cheese", pricePaisa: 6000 }, { name: "Extra sauce", pricePaisa: 3000 }] : []),
        }).returning();
        if (row) itemRows.push(row);
      }
      // Cafe menu (small)
      const [cafeCat] = await db.insert(schema.categories).values({ restaurantId: cafe.id, name: "Coffee & Bakery", nameNe: "कफी", sort: 0 }).returning();
      if (cafeCat) {
        for (const [name, price] of [["Cappuccino", 220], ["Cafe Latte", 240], ["Croissant", 180], ["Blueberry Muffin", 160]] as [string, number][]) {
          await db.insert(schema.menuItems).values({ restaurantId: cafe.id, categoryId: cafeCat.id, name, pricePaisa: price * 100, station: "Bar" });
        }
      }

      const [area] = await db.insert(schema.diningAreas).values({ restaurantId: rest.id, branchId: branch?.id ?? "", name: "Main Hall" }).returning();
      const [terrace] = await db.insert(schema.diningAreas).values({ restaurantId: rest.id, branchId: branch?.id ?? "", name: "Terrace" }).returning();
      const tableRows: (typeof schema.tables.$inferSelect)[] = [];
      for (let i = 1; i <= 10; i++) {
        const [t] = await db.insert(schema.tables).values({
          restaurantId: rest.id, branchId: branch?.id ?? "", areaId: i <= 6 ? (area?.id ?? "") : (terrace?.id ?? ""),
          name: `T${i}`, capacity: i % 3 === 0 ? 6 : 4, waiterId: waiter?.id ?? "",
        }).returning();
        if (t) tableRows.push(t);
      }

      const [supplier] = await db.insert(schema.suppliers).values({ restaurantId: rest.id, name: "Kathmandu Fresh Suppliers", phone: "+977-9851000000", address: "Kalimati" }).returning();
      await db.insert(schema.suppliers).values({ restaurantId: rest.id, name: "Himal Dairy Co.", phone: "+977-9841000000", address: "Balaju" });
      const ingDefs: [string, string, number, number, number][] = [
        ["Chicken", "kg", 42, 10, 42000], ["Mutton", "kg", 18, 6, 110000], ["Rice", "kg", 120, 30, 11000],
        ["Momo flour", "kg", 35, 10, 7000], ["Burger bun", "pcs", 8, 20, 4500], ["Cheese slice", "pcs", 60, 15, 3500],
        ["Cooking oil", "L", 28, 8, 24000], ["Curd", "L", 15, 5, 16000], ["Milk", "L", 22, 6, 9000], ["Tea leaves", "kg", 4, 1.5, 65000],
      ];
      const ingRows: (typeof schema.ingredients.$inferSelect)[] = [];
      for (const [name, unit, stock, threshold, cost] of ingDefs) {
        const [row] = await db.insert(schema.ingredients).values({
          restaurantId: rest.id, name, unit, stockQty: stock, threshold, costPaisa: cost, supplierId: supplier?.id ?? "",
        }).returning();
        if (row) ingRows.push(row);
      }
      const ing = (name: string) => ingRows.find((i) => i.name === name);
      const recipeDefs: [string, string, number][] = [
        ["Chicken Burger", "Burger bun", 1], ["Chicken Burger", "Chicken", 0.15], ["Chicken Burger", "Cheese slice", 1],
        ["Chicken Thakali Set", "Chicken", 0.25], ["Chicken Thakali Set", "Rice", 0.3], ["Chicken Thakali Set", "Curd", 0.1],
        ["Mutton Thakali Set", "Mutton", 0.25], ["Mutton Thakali Set", "Rice", 0.3],
        ["Chicken Jhol Momo", "Momo flour", 0.12], ["Chicken Jhol Momo", "Chicken", 0.1],
        ["Masala Chiya", "Milk", 0.15], ["Masala Chiya", "Tea leaves", 0.01],
      ];
      for (const [itemName, ingName, qty] of recipeDefs) {
        const item = itemRows.find((i) => i.name === itemName); const ingredient = ing(ingName);
        if (item && ingredient) await db.insert(schema.recipes).values({ restaurantId: rest.id, menuItemId: item.id, ingredientId: ingredient.id, qty });
      }
      if (supplier && ing("Chicken")) {
        await db.insert(schema.purchases).values({ restaurantId: rest.id, supplierId: supplier.id, ingredientId: ing("Chicken")?.id ?? "", qty: 25, totalPaisa: 25 * 42000, note: "Weekly purchase (demo)" });
      }

      // Deterministic demo order history (explicitly requested demo data).
      let seed = 42;
      const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
      const methods = ["Cash", "Cash", "eSewa (recorded)", "Khalti (recorded)", "Card", "Fonepay QR (recorded)"];
      let orderNo = 1000;
      const dayMs = 86400000;
      const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
      for (let day = 13; day >= 0; day--) {
        const count = day === 0 ? 9 : 10 + Math.floor(rnd() * 10);
        for (let k = 0; k < count; k++) {
          orderNo++;
          let created = todayStart.getTime() - day * dayMs + (10 + Math.floor(rnd() * 11)) * 3600000 + Math.floor(rnd() * 3600000);
          if (day === 0) created = Math.min(created, Date.now() - Math.floor(rnd() * 5 * 3600000));
          const lineCount = 1 + Math.floor(rnd() * 3);
          const lines = [];
          for (let j = 0; j < lineCount; j++) {
            const item = itemRows[Math.floor(rnd() * itemRows.length)];
            if (item) lines.push({ item, qty: 1 + Math.floor(rnd() * 3) });
          }
          const subtotal = lines.reduce((t, l) => t + Math.round(l.item.pricePaisa * (1 - l.item.discountPct / 100)) * l.qty, 0);
          const type = rnd() < 0.7 ? "dine_in" : rnd() < 0.5 ? "takeaway" : "delivery";
          const serviceCharge = type === "dine_in" ? Math.round(subtotal * 0.1) : 0;
          const tax = Math.round((subtotal + serviceCharge) * 0.13);
          const total = subtotal + serviceCharge + tax;
          const isToday = day === 0;
          const activeStatuses = ["new", "accepted", "preparing", "ready", "served"];
          const status = isToday && k >= count - 5 ? (activeStatuses[k - (count - 5)] ?? "new") : "completed";
          if (isToday && status !== "completed") created = Date.now() - (count - k) * 6 * 60000;
          const table = type === "dine_in" ? tableRows[Math.floor(rnd() * tableRows.length)] : undefined;
          const [order] = await db.insert(schema.orders).values({
            restaurantId: rest.id, branchId: rnd() < 0.8 ? (branch?.id ?? "") : (branch2?.id ?? ""),
            tableId: status === "completed" ? "" : (table?.id ?? ""), orderNo, type,
            source: rnd() < 0.35 ? "qr" : "pos", status, waiterId: waiter?.id ?? "",
            customerName: type === "delivery" ? "Demo Customer" : "", subtotal, serviceCharge, tax, total,
            paidPaisa: status === "completed" ? total : 0, createdAt: created, updatedAt: created,
            priority: status === "preparing" && rnd() < 0.4 ? 1 : 0,
          }).returning();
          if (!order) continue;
          for (const l of lines) {
            await db.insert(schema.orderItems).values({
              orderId: order.id, menuItemId: l.item.id, name: l.item.name, qty: l.qty,
              unitPrice: Math.round(l.item.pricePaisa * (1 - l.item.discountPct / 100)),
              station: l.item.station, status: status === "completed" || status === "served" || status === "ready" ? "ready" : "pending",
              note: rnd() < 0.15 ? "Less spicy" : "",
            });
          }
          if (status === "completed") {
            await db.insert(schema.payments).values({
              restaurantId: rest.id, orderId: order.id, method: methods[Math.floor(rnd() * methods.length)] ?? "Cash",
              amountPaisa: total, receivedBy: "Sarita KC", createdAt: created + 1800000,
            });
          } else if (table) {
            await db.update(schema.tables).set({ status: status === "served" ? "bill_pending" : "occupied" }).where(eq(schema.tables.id, table.id));
          }
        }
      }
      for (const m of memberRows.slice(0, 3)) {
        await db.insert(schema.attendance).values({ restaurantId: rest.id, memberId: m.id, checkIn: todayStart.getTime() + 9 * 3600000 });
      }
      await db.insert(schema.feedback).values({ restaurantId: rest.id, name: "Demo Guest", rating: 5, comment: "Thakali set was excellent, QR ordering was quick. (demo)" });
      await db.insert(schema.feedback).values({ restaurantId: rest.id, name: "Demo Guest", rating: 4, comment: "Great sekuwa, terrace was busy. (demo)" });
      await db.insert(schema.supportRequests).values({ name: "Demo Lead", email: "lead@example.com", restaurant: "Demo Cafe, Lalitpur", message: "Interested in a Professional plan demo. (demo)" });
      await audit(db, rest.id, "KhajaOS", "demo.seeded", "Demo data created for development and testing");
      ctx.invalidateQueries();
      return { seeded: true };
    },
  }),
} satisfies ActionsModule;
