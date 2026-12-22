-- KhajaOS — Supabase Postgres schema
-- Run this once in Supabase: Dashboard -> SQL Editor -> New query -> paste -> Run.
-- Money is integer paisa; timestamps are epoch milliseconds; ids are UUID text.
-- Safe to re-run: tables/indexes use IF NOT EXISTS.

create extension if not exists pgcrypto;

create table if not exists users (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  email text not null unique,
  password_hash text not null,
  salt text not null,
  platform_role text not null default '',
  created_at bigint not null default (extract(epoch from now())*1000)::bigint
);
create table if not exists sessions (
  id text primary key default gen_random_uuid()::text,
  user_id text not null references users(id) on delete cascade,
  created_at bigint not null default (extract(epoch from now())*1000)::bigint
);
create table if not exists organizations (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  owner_id text not null default '',
  created_at bigint not null default (extract(epoch from now())*1000)::bigint
);
create table if not exists subscription_plans (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  price_paisa integer not null default 0,
  period text not null default 'month',
  features text not null default '[]',
  trial_days integer not null default 14,
  branch_limit integer not null default 1,
  sort integer not null default 0
);
create table if not exists restaurants (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  slug text not null unique,
  owner_id text not null,
  organization_id text not null default '',
  city text not null default 'Kathmandu',
  phone text not null default '',
  email text not null default '',
  pan text not null default '',
  vat_rate double precision not null default 13,
  service_rate double precision not null default 10,
  currency text not null default 'NPR',
  status text not null default 'active',
  public_url text not null default '',
  logo_url text not null default '', website text not null default '', address text not null default '',
  payment_qr_url text not null default '', payment_mode text not null default 'static', tax_inclusive integer not null default 0, ordering_open integer not null default 1,
  plan_id text not null default '',
  subscription_status text not null default 'trial',
  trial_ends_at bigint not null default 0,
  is_demo integer not null default 0,
  created_at bigint not null default (extract(epoch from now())*1000)::bigint
);
create table if not exists branches (
  id text primary key default gen_random_uuid()::text,
  restaurant_id text not null references restaurants(id) on delete cascade,
  name text not null,
  address text not null default '',
  phone text not null default ''
);
create table if not exists roles (
  id text primary key default gen_random_uuid()::text,
  name text not null unique,
  description text not null default ''
);
create table if not exists permissions (
  id text primary key default gen_random_uuid()::text,
  role text not null,
  module text not null
);
create table if not exists restaurant_members (
  id text primary key default gen_random_uuid()::text,
  restaurant_id text not null references restaurants(id) on delete cascade,
  branch_id text not null default '',
  user_id text not null default '',
  name text not null,
  email text not null default '',
  role text not null default 'waiter',
  permissions text not null default '[]',
  status text not null default 'active',
  created_at bigint not null default (extract(epoch from now())*1000)::bigint
);
create table if not exists subscriptions (
  id text primary key default gen_random_uuid()::text,
  restaurant_id text not null references restaurants(id) on delete cascade,
  plan_id text not null,
  status text not null default 'trial',
  amount_paisa integer not null default 0,
  method text not null default '',
  starts_at bigint not null default (extract(epoch from now())*1000)::bigint,
  ends_at bigint not null default 0
);
create table if not exists menu_categories (
  id text primary key default gen_random_uuid()::text,
  restaurant_id text not null references restaurants(id) on delete cascade,
  name text not null,
  name_ne text not null default '',
  sort integer not null default 0,
  active integer not null default 1
);
create table if not exists menu_items (
  id text primary key default gen_random_uuid()::text,
  restaurant_id text not null references restaurants(id) on delete cascade,
  category_id text not null,
  name text not null,
  name_ne text not null default '',
  description text not null default '',
  price_paisa integer not null default 0,
  image_url text not null default '',
  station text not null default 'Kitchen',
  variants text not null default '[]',
  addons text not null default '[]',
  available integer not null default 1,
  sold_out integer not null default 0,
  discount_pct double precision not null default 0,
  sort integer not null default 0
);
create table if not exists menu_variants (
  id text primary key default gen_random_uuid()::text,
  restaurant_id text not null references restaurants(id) on delete cascade,
  menu_item_id text not null,
  name text not null,
  price_paisa integer not null default 0
);
create table if not exists menu_addons (
  id text primary key default gen_random_uuid()::text,
  restaurant_id text not null references restaurants(id) on delete cascade,
  menu_item_id text not null default '',
  name text not null,
  price_paisa integer not null default 0
);
create table if not exists dining_areas (
  id text primary key default gen_random_uuid()::text,
  restaurant_id text not null references restaurants(id) on delete cascade,
  branch_id text not null default '',
  name text not null
);
create table if not exists tables (
  id text primary key default gen_random_uuid()::text,
  restaurant_id text not null references restaurants(id) on delete cascade,
  branch_id text not null default '',
  area_id text not null default '',
  name text not null,
  capacity integer not null default 4,
  status text not null default 'available',
  waiter_id text not null default '',
  code text not null default '',
  receive_orders integer not null default 1
);
create table if not exists qr_codes (
  id text primary key default gen_random_uuid()::text,
  restaurant_id text not null references restaurants(id) on delete cascade,
  branch_id text not null default '',
  table_id text not null default '',
  kind text not null default 'table',
  payload text not null default '',
  created_at bigint not null default (extract(epoch from now())*1000)::bigint
);
create table if not exists customers (
  id text primary key default gen_random_uuid()::text,
  restaurant_id text not null references restaurants(id) on delete cascade,
  name text not null default '',
  phone text not null default '',
  email text not null default '',
  created_at bigint not null default (extract(epoch from now())*1000)::bigint
);
create table if not exists orders (
  id text primary key default gen_random_uuid()::text,
  restaurant_id text not null references restaurants(id) on delete cascade,
  branch_id text not null default '',
  table_id text not null default '',
  order_no integer not null default 0,
  customer_name text not null default '',
  customer_phone text not null default '',
  type text not null default 'dine_in',
  source text not null default 'pos',
  status text not null default 'new',
  priority integer not null default 0,
  waiter_id text not null default '',
  subtotal integer not null default 0,
  discount integer not null default 0,
  service_charge integer not null default 0,
  tax integer not null default 0,
  total integer not null default 0,
  paid_paisa integer not null default 0,
  note text not null default '',
  cancel_reason text not null default '',
  created_at bigint not null default (extract(epoch from now())*1000)::bigint,
  updated_at bigint not null default (extract(epoch from now())*1000)::bigint
);
create table if not exists order_items (
  id text primary key default gen_random_uuid()::text,
  order_id text not null references orders(id) on delete cascade,
  menu_item_id text not null default '',
  name text not null,
  qty integer not null default 1,
  unit_price integer not null default 0,
  variant text not null default '',
  addons text not null default '[]',
  note text not null default '',
  status text not null default 'pending',
  station text not null default 'Kitchen'
);
create table if not exists order_item_addons (
  id text primary key default gen_random_uuid()::text,
  order_item_id text not null references order_items(id) on delete cascade,
  name text not null,
  price_paisa integer not null default 0
);
create table if not exists payments (
  id text primary key default gen_random_uuid()::text,
  restaurant_id text not null references restaurants(id) on delete cascade,
  order_id text not null,
  method text not null default 'Cash',
  amount_paisa integer not null default 0,
  status text not null default 'recorded',
  reference text not null default '',
  received_by text not null default '',
  created_at bigint not null default (extract(epoch from now())*1000)::bigint
);
create table if not exists invoices (
  id text primary key default gen_random_uuid()::text,
  restaurant_id text not null references restaurants(id) on delete cascade,
  order_id text not null,
  invoice_no text not null default '',
  pan text not null default '',
  vat_paisa integer not null default 0,
  total_paisa integer not null default 0,
  created_at bigint not null default (extract(epoch from now())*1000)::bigint
);
create table if not exists kitchen_orders (
  id text primary key default gen_random_uuid()::text,
  restaurant_id text not null references restaurants(id) on delete cascade,
  order_id text not null,
  status text not null default 'new',
  station text not null default 'Kitchen',
  created_at bigint not null default (extract(epoch from now())*1000)::bigint
);
create table if not exists kitchen_order_items (
  id text primary key default gen_random_uuid()::text,
  kitchen_order_id text not null references kitchen_orders(id) on delete cascade,
  order_item_id text not null default '',
  status text not null default 'pending'
);
create table if not exists suppliers (
  id text primary key default gen_random_uuid()::text,
  restaurant_id text not null references restaurants(id) on delete cascade,
  name text not null,
  phone text not null default '',
  email text not null default '',
  address text not null default ''
);
create table if not exists ingredients (
  id text primary key default gen_random_uuid()::text,
  restaurant_id text not null references restaurants(id) on delete cascade,
  name text not null,
  unit text not null default 'kg',
  stock_qty double precision not null default 0,
  threshold double precision not null default 0,
  cost_paisa integer not null default 0,
  supplier_id text not null default ''
);
create table if not exists recipes (
  id text primary key default gen_random_uuid()::text,
  restaurant_id text not null references restaurants(id) on delete cascade,
  menu_item_id text not null,
  ingredient_id text not null,
  qty double precision not null default 0
);
create table if not exists recipe_items (
  id text primary key default gen_random_uuid()::text,
  recipe_id text not null references recipes(id) on delete cascade,
  ingredient_id text not null,
  qty double precision not null default 0
);
create table if not exists purchases (
  id text primary key default gen_random_uuid()::text,
  restaurant_id text not null references restaurants(id) on delete cascade,
  supplier_id text not null default '',
  ingredient_id text not null,
  qty double precision not null default 0,
  total_paisa integer not null default 0,
  note text not null default '',
  created_at bigint not null default (extract(epoch from now())*1000)::bigint
);
create table if not exists inventory_transactions (
  id text primary key default gen_random_uuid()::text,
  restaurant_id text not null references restaurants(id) on delete cascade,
  ingredient_id text not null,
  type text not null,
  qty double precision not null default 0,
  note text not null default '',
  created_at bigint not null default (extract(epoch from now())*1000)::bigint
);
create table if not exists staff_attendance (
  id text primary key default gen_random_uuid()::text,
  restaurant_id text not null references restaurants(id) on delete cascade,
  member_id text not null,
  check_in bigint not null default (extract(epoch from now())*1000)::bigint,
  check_out bigint not null default 0
);
create table if not exists notifications (
  id text primary key default gen_random_uuid()::text,
  restaurant_id text not null references restaurants(id) on delete cascade,
  kind text not null default 'order',
  title text not null default '',
  body text not null default '',
  is_read integer not null default 0,
  created_at bigint not null default (extract(epoch from now())*1000)::bigint
);
create table if not exists audit_logs (
  id text primary key default gen_random_uuid()::text,
  restaurant_id text not null default '',
  actor_name text not null default '',
  action text not null,
  detail text not null default '',
  created_at bigint not null default (extract(epoch from now())*1000)::bigint
);
create table if not exists support_requests (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  email text not null,
  restaurant text not null default '',
  message text not null default '',
  status text not null default 'open',
  created_at bigint not null default (extract(epoch from now())*1000)::bigint
);
create table if not exists feedback (
  id text primary key default gen_random_uuid()::text,
  restaurant_id text not null references restaurants(id) on delete cascade,
  order_id text not null default '',
  name text not null default 'Guest',
  rating integer not null default 5,
  comment text not null default '',
  created_at bigint not null default (extract(epoch from now())*1000)::bigint
);

-- Demo one-tap login credentials (only exposed when ALLOW_DEMO_LOGINS=true)
create table if not exists demo_credentials (
  email text primary key, label text not null, password text not null
);

-- Profiles view over users (original spec table name)
create or replace view profiles as
  select id, name, email, platform_role, created_at from users;

-- Indexes
create index if not exists idx_members_restaurant on restaurant_members(restaurant_id);
create index if not exists idx_members_user on restaurant_members(user_id);
create index if not exists idx_branches_restaurant on branches(restaurant_id);
create index if not exists idx_tables_restaurant on tables(restaurant_id);
create index if not exists idx_items_restaurant on menu_items(restaurant_id);
create index if not exists idx_categories_restaurant on menu_categories(restaurant_id);
create index if not exists idx_orders_restaurant_created on orders(restaurant_id, created_at desc);
create index if not exists idx_orders_table on orders(table_id);
create index if not exists idx_order_items_order on order_items(order_id);
create index if not exists idx_payments_restaurant on payments(restaurant_id, created_at desc);
create index if not exists idx_ingredients_restaurant on ingredients(restaurant_id);
create index if not exists idx_recipes_item on recipes(menu_item_id);
create index if not exists idx_audit_restaurant on audit_logs(restaurant_id, created_at desc);
create index if not exists idx_sessions_user on sessions(user_id);

-- Row Level Security -------------------------------------------------------
-- The Netlify Function connects with the pooler (postgres role) and enforces
-- tenant isolation in server code on every action (session -> user ->
-- restaurant membership -> role/module). RLS below additionally locks down
-- direct PostgREST/anon access: no anon policies are created, and
-- authenticated access is limited to restaurants the user is a member of.

alter table users enable row level security;
alter table sessions enable row level security;
alter table organizations enable row level security;
alter table subscription_plans enable row level security;
alter table restaurants enable row level security;
alter table branches enable row level security;
alter table roles enable row level security;
alter table permissions enable row level security;
alter table restaurant_members enable row level security;
alter table subscriptions enable row level security;
alter table menu_categories enable row level security;
alter table menu_items enable row level security;
alter table menu_variants enable row level security;
alter table menu_addons enable row level security;
alter table dining_areas enable row level security;
alter table tables enable row level security;
alter table qr_codes enable row level security;
alter table customers enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;
alter table order_item_addons enable row level security;
alter table payments enable row level security;
alter table invoices enable row level security;
alter table kitchen_orders enable row level security;
alter table kitchen_order_items enable row level security;
alter table suppliers enable row level security;
alter table ingredients enable row level security;
alter table recipes enable row level security;
alter table recipe_items enable row level security;
alter table purchases enable row level security;
alter table inventory_transactions enable row level security;
alter table staff_attendance enable row level security;
alter table notifications enable row level security;
alter table audit_logs enable row level security;
alter table support_requests enable row level security;
alter table feedback enable row level security;
alter table demo_credentials enable row level security;
drop policy if exists tenant_isolation on restaurants;
create policy tenant_isolation on restaurants for all to authenticated
  using (id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
drop policy if exists tenant_isolation on branches;
create policy tenant_isolation on branches for all to authenticated
  using (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
drop policy if exists tenant_isolation on restaurant_members;
create policy tenant_isolation on restaurant_members for all to authenticated
  using (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
drop policy if exists tenant_isolation on subscriptions;
create policy tenant_isolation on subscriptions for all to authenticated
  using (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
drop policy if exists tenant_isolation on menu_categories;
create policy tenant_isolation on menu_categories for all to authenticated
  using (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
drop policy if exists tenant_isolation on menu_items;
create policy tenant_isolation on menu_items for all to authenticated
  using (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
drop policy if exists tenant_isolation on menu_variants;
create policy tenant_isolation on menu_variants for all to authenticated
  using (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
drop policy if exists tenant_isolation on menu_addons;
create policy tenant_isolation on menu_addons for all to authenticated
  using (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
drop policy if exists tenant_isolation on dining_areas;
create policy tenant_isolation on dining_areas for all to authenticated
  using (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
drop policy if exists tenant_isolation on tables;
create policy tenant_isolation on tables for all to authenticated
  using (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
drop policy if exists tenant_isolation on qr_codes;
create policy tenant_isolation on qr_codes for all to authenticated
  using (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
drop policy if exists tenant_isolation on customers;
create policy tenant_isolation on customers for all to authenticated
  using (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
drop policy if exists tenant_isolation on orders;
create policy tenant_isolation on orders for all to authenticated
  using (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
drop policy if exists tenant_isolation on payments;
create policy tenant_isolation on payments for all to authenticated
  using (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
drop policy if exists tenant_isolation on invoices;
create policy tenant_isolation on invoices for all to authenticated
  using (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
drop policy if exists tenant_isolation on kitchen_orders;
create policy tenant_isolation on kitchen_orders for all to authenticated
  using (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
drop policy if exists tenant_isolation on suppliers;
create policy tenant_isolation on suppliers for all to authenticated
  using (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
drop policy if exists tenant_isolation on ingredients;
create policy tenant_isolation on ingredients for all to authenticated
  using (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
drop policy if exists tenant_isolation on recipes;
create policy tenant_isolation on recipes for all to authenticated
  using (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
drop policy if exists tenant_isolation on purchases;
create policy tenant_isolation on purchases for all to authenticated
  using (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
drop policy if exists tenant_isolation on inventory_transactions;
create policy tenant_isolation on inventory_transactions for all to authenticated
  using (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
drop policy if exists tenant_isolation on staff_attendance;
create policy tenant_isolation on staff_attendance for all to authenticated
  using (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
drop policy if exists tenant_isolation on notifications;
create policy tenant_isolation on notifications for all to authenticated
  using (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
drop policy if exists tenant_isolation on audit_logs;
create policy tenant_isolation on audit_logs for all to authenticated
  using (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
drop policy if exists tenant_isolation on feedback;
create policy tenant_isolation on feedback for all to authenticated
  using (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text))
  with check (restaurant_id in (select restaurant_id from restaurant_members where user_id = auth.uid()::text));
