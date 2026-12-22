// KhajaOS schema. Mirrors the requested Postgres table list (profiles ->
// users, organizations/restaurants, branches, restaurant_members, plans,
// subscriptions, menu_*, tables, dining_areas, orders, payments, invoices
// via payments+order totals, ingredients, recipes, inventory transactions,
// suppliers, purchases, staff_attendance, audit_logs) on Supabase Postgres (see supabase/schema.sql).
// Money is integer paisa; timestamps are epoch ms; ids are UUID text.
import { bigint, doublePrecision, integer, pgTable, text } from "drizzle-orm/pg-core";

const id = () => text("id").primaryKey().$defaultFn(() => crypto.randomUUID());
const ts = (name: string) => bigint(name, { mode: "number" }).notNull().$defaultFn(() => Date.now());

export const users = pgTable("users", {
  id: id(), name: text("name").notNull(), email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(), salt: text("salt").notNull(),
  platformRole: text("platform_role").notNull().default(""), // '' | super_admin | support_admin
  createdAt: ts("created_at"),
});
export const sessions = pgTable("sessions", {
  id: id(), userId: text("user_id").notNull(), createdAt: ts("created_at"),
});
export const plans = pgTable("subscription_plans", {
  id: id(), name: text("name").notNull(), pricePaisa: integer("price_paisa").notNull().default(0),
  period: text("period").notNull().default("month"), features: text("features").notNull().default("[]"),
  trialDays: integer("trial_days").notNull().default(14), branchLimit: integer("branch_limit").notNull().default(1),
  sort: integer("sort").notNull().default(0),
});
export const restaurants = pgTable("restaurants", {
  id: id(), name: text("name").notNull(), slug: text("slug").notNull().unique(),
  ownerId: text("owner_id").notNull(), city: text("city").notNull().default("Kathmandu"),
  phone: text("phone").notNull().default(""), email: text("email").notNull().default(""),
  pan: text("pan").notNull().default(""), vatRate: doublePrecision("vat_rate").notNull().default(13),
  serviceRate: doublePrecision("service_rate").notNull().default(10), currency: text("currency").notNull().default("NPR"),
  status: text("status").notNull().default("active"), // active | suspended
  publicUrl: text("public_url").notNull().default(""),
  logoUrl: text("logo_url").notNull().default(""), website: text("website").notNull().default(""),
  address: text("address").notNull().default(""), paymentQrUrl: text("payment_qr_url").notNull().default(""),
  paymentMode: text("payment_mode").notNull().default("static"), // static | dynamic
  taxInclusive: integer("tax_inclusive").notNull().default(0), orderingOpen: integer("ordering_open").notNull().default(1), requireTablePin: integer("require_table_pin").notNull().default(1),
  planId: text("plan_id").notNull().default(""), subscriptionStatus: text("subscription_status").notNull().default("trial"),
  trialEndsAt: bigint("trial_ends_at", { mode: "number" }).notNull().default(0), isDemo: integer("is_demo").notNull().default(0),
  createdAt: ts("created_at"),
});
export const branches = pgTable("branches", {
  id: id(), restaurantId: text("restaurant_id").notNull(), name: text("name").notNull(),
  address: text("address").notNull().default(""), phone: text("phone").notNull().default(""),
});
export const members = pgTable("restaurant_members", {
  id: id(), restaurantId: text("restaurant_id").notNull(), branchId: text("branch_id").notNull().default(""),
  userId: text("user_id").notNull().default(""), name: text("name").notNull(), email: text("email").notNull().default(""),
  role: text("role").notNull().default("waiter"), // owner|manager|cashier|waiter|kitchen|inventory
  permissions: text("permissions").notNull().default("[]"), status: text("status").notNull().default("active"),
  createdAt: ts("created_at"),
});
export const subscriptions = pgTable("subscriptions", {
  id: id(), restaurantId: text("restaurant_id").notNull(), planId: text("plan_id").notNull(),
  status: text("status").notNull().default("trial"), amountPaisa: integer("amount_paisa").notNull().default(0),
  method: text("method").notNull().default(""), startsAt: ts("starts_at"), endsAt: bigint("ends_at", { mode: "number" }).notNull().default(0),
});
export const categories = pgTable("menu_categories", {
  id: id(), restaurantId: text("restaurant_id").notNull(), name: text("name").notNull(),
  nameNe: text("name_ne").notNull().default(""), sort: integer("sort").notNull().default(0),
  active: integer("active").notNull().default(1),
});
export const menuItems = pgTable("menu_items", {
  id: id(), restaurantId: text("restaurant_id").notNull(), categoryId: text("category_id").notNull(),
  name: text("name").notNull(), nameNe: text("name_ne").notNull().default(""),
  description: text("description").notNull().default(""), pricePaisa: integer("price_paisa").notNull().default(0),
  imageUrl: text("image_url").notNull().default(""), station: text("station").notNull().default("Kitchen"),
  variants: text("variants").notNull().default("[]"), addons: text("addons").notNull().default("[]"),
  available: integer("available").notNull().default(1), soldOut: integer("sold_out").notNull().default(0),
  discountPct: doublePrecision("discount_pct").notNull().default(0), sort: integer("sort").notNull().default(0),
});
export const diningAreas = pgTable("dining_areas", {
  id: id(), restaurantId: text("restaurant_id").notNull(), branchId: text("branch_id").notNull().default(""),
  name: text("name").notNull(),
});
export const tables = pgTable("tables", {
  id: id(), restaurantId: text("restaurant_id").notNull(), branchId: text("branch_id").notNull().default(""),
  areaId: text("area_id").notNull().default(""), name: text("name").notNull(),
  capacity: integer("capacity").notNull().default(4),
  status: text("status").notNull().default("available"), // available|occupied|bill_pending|reserved
  waiterId: text("waiter_id").notNull().default(""),
  code: text("code").notNull().default(""), receiveOrders: integer("receive_orders").notNull().default(1),
});
export const orders = pgTable("orders", {
  id: id(), restaurantId: text("restaurant_id").notNull(), branchId: text("branch_id").notNull().default(""),
  tableId: text("table_id").notNull().default(""), orderNo: integer("order_no").notNull().default(0),
  customerName: text("customer_name").notNull().default(""), customerPhone: text("customer_phone").notNull().default(""),
  type: text("type").notNull().default("dine_in"), source: text("source").notNull().default("pos"),
  status: text("status").notNull().default("new"), // new|accepted|preparing|ready|served|completed|cancelled
  priority: integer("priority").notNull().default(0), waiterId: text("waiter_id").notNull().default(""),
  subtotal: integer("subtotal").notNull().default(0), discount: integer("discount").notNull().default(0),
  serviceCharge: integer("service_charge").notNull().default(0), tax: integer("tax").notNull().default(0),
  total: integer("total").notNull().default(0), paidPaisa: integer("paid_paisa").notNull().default(0),
  note: text("note").notNull().default(""), cancelReason: text("cancel_reason").notNull().default(""),
  createdAt: ts("created_at"), updatedAt: ts("updated_at"),
});
export const orderItems = pgTable("order_items", {
  id: id(), orderId: text("order_id").notNull(), menuItemId: text("menu_item_id").notNull().default(""),
  name: text("name").notNull(), qty: integer("qty").notNull().default(1),
  unitPrice: integer("unit_price").notNull().default(0), variant: text("variant").notNull().default(""),
  addons: text("addons").notNull().default("[]"), note: text("note").notNull().default(""),
  status: text("status").notNull().default("pending"), station: text("station").notNull().default("Kitchen"),
});
export const payments = pgTable("payments", {
  id: id(), restaurantId: text("restaurant_id").notNull(), orderId: text("order_id").notNull(),
  method: text("method").notNull().default("Cash"), amountPaisa: integer("amount_paisa").notNull().default(0),
  status: text("status").notNull().default("recorded"), reference: text("reference").notNull().default(""),
  receivedBy: text("received_by").notNull().default(""), createdAt: ts("created_at"),
});
export const suppliers = pgTable("suppliers", {
  id: id(), restaurantId: text("restaurant_id").notNull(), name: text("name").notNull(),
  phone: text("phone").notNull().default(""), email: text("email").notNull().default(""),
  address: text("address").notNull().default(""),
});
export const ingredients = pgTable("ingredients", {
  id: id(), restaurantId: text("restaurant_id").notNull(), name: text("name").notNull(),
  unit: text("unit").notNull().default("kg"), stockQty: doublePrecision("stock_qty").notNull().default(0),
  threshold: doublePrecision("threshold").notNull().default(0), costPaisa: integer("cost_paisa").notNull().default(0),
  supplierId: text("supplier_id").notNull().default(""),
});
export const recipes = pgTable("recipes", {
  id: id(), restaurantId: text("restaurant_id").notNull(), menuItemId: text("menu_item_id").notNull(),
  ingredientId: text("ingredient_id").notNull(), qty: doublePrecision("qty").notNull().default(0),
});
export const purchases = pgTable("purchases", {
  id: id(), restaurantId: text("restaurant_id").notNull(), supplierId: text("supplier_id").notNull().default(""),
  ingredientId: text("ingredient_id").notNull(), qty: doublePrecision("qty").notNull().default(0),
  totalPaisa: integer("total_paisa").notNull().default(0), note: text("note").notNull().default(""),
  createdAt: ts("created_at"),
});
export const inventoryTxns = pgTable("inventory_transactions", {
  id: id(), restaurantId: text("restaurant_id").notNull(), ingredientId: text("ingredient_id").notNull(),
  type: text("type").notNull(), qty: doublePrecision("qty").notNull().default(0),
  note: text("note").notNull().default(""), createdAt: ts("created_at"),
});
export const attendance = pgTable("staff_attendance", {
  id: id(), restaurantId: text("restaurant_id").notNull(), memberId: text("member_id").notNull(),
  checkIn: ts("check_in"), checkOut: bigint("check_out", { mode: "number" }).notNull().default(0),
});
export const auditLogs = pgTable("audit_logs", {
  id: id(), restaurantId: text("restaurant_id").notNull().default(""), actorName: text("actor_name").notNull().default(""),
  action: text("action").notNull(), detail: text("detail").notNull().default(""), createdAt: ts("created_at"),
});
export const expenses = pgTable("expenses", {
  id: id(), restaurantId: text("restaurant_id").notNull(), title: text("title").notNull(),
  category: text("category").notNull().default("Misc"), amountPaisa: integer("amount_paisa").notNull().default(0),
  method: text("method").notNull().default("Cash"), note: text("note").notNull().default(""),
  spentAt: bigint("spent_at", { mode: "number" }).notNull().default(0), createdAt: ts("created_at"),
});
export const khataEntries = pgTable("khata_entries", {
  id: id(), restaurantId: text("restaurant_id").notNull(), kind: text("kind").notNull().default("debtor"), // debtor | creditor
  name: text("name").notNull(), phone: text("phone").notNull().default(""),
  amountPaisa: integer("amount_paisa").notNull().default(0), paidPaisa: integer("paid_paisa").notNull().default(0),
  dueAt: bigint("due_at", { mode: "number" }).notNull().default(0), note: text("note").notNull().default(""),
  createdAt: ts("created_at"),
});
export const supportRequests = pgTable("support_requests", {
  id: id(), name: text("name").notNull(), email: text("email").notNull(),
  restaurant: text("restaurant").notNull().default(""), message: text("message").notNull().default(""),
  status: text("status").notNull().default("open"), createdAt: ts("created_at"),
});
export const feedback = pgTable("feedback", {
  id: id(), restaurantId: text("restaurant_id").notNull(), orderId: text("order_id").notNull().default(""),
  name: text("name").notNull().default("Guest"), rating: integer("rating").notNull().default(5),
  comment: text("comment").notNull().default(""), createdAt: ts("created_at"),
});

export const demoCredentials = pgTable("demo_credentials", {
  email: text("email").primaryKey(), label: text("label").notNull(), password: text("password").notNull(),
});
