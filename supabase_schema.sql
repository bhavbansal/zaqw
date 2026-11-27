-- ============================================================================
-- Supabase Schema for Restaurant POS (Complete System)
-- ============================================================================
-- Copy and paste this entire code into your Supabase SQL Editor and click RUN.

-- OPTIONAL: To completely wipe old tables and start 100% fresh, uncomment the lines below:
-- drop table if exists kitchen_tickets cascade;
-- drop table if exists orders_history cascade;
-- drop table if exists active_tables cascade;
-- drop table if exists restaurant_combos cascade;
-- drop table if exists restaurant_menu cascade;
-- drop table if exists restaurant_sections cascade;
-- drop table if exists restaurant_settings cascade;

-- 1. Restaurant Settings & Profile Table
create table if not exists restaurant_settings (
  id integer primary key default 1,
  name text not null default 'Restaurant',
  phone text not null default '',
  address text not null default '',
  admin_password text not null default '1234',
  active_theme text not null default 'light-minimal',
  active_font text not null default 'dm-sans',
  receipt_footer text not null default 'Thank You, Visit Again!',
  kot_workflow text not null default 'auto',
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Insert default record if not exists
insert into restaurant_settings (id, name, phone, address, admin_password, active_theme, active_font, kot_workflow)
values (1, 'Bistro Gourmet', '+91 98765 43210', '12 Market Street, Central City', '1234', 'light-minimal', 'dm-sans', 'auto')
on conflict (id) do nothing;

-- 2. Restaurant Sections & Tables Table
create table if not exists restaurant_sections (
  id integer primary key default 1,
  sections_data jsonb not null default '[]'::jsonb,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);
insert into restaurant_sections (id, sections_data) values (1, '[]'::jsonb) on conflict (id) do nothing;

-- 3. Restaurant Menu Tree Table (Categories, Dishes, Variants, Addons)
create table if not exists restaurant_menu (
  id integer primary key default 1,
  menu_tree jsonb not null default '[]'::jsonb,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);
insert into restaurant_menu (id, menu_tree) values (1, '[]'::jsonb) on conflict (id) do nothing;

-- 4. Restaurant Combos Table
create table if not exists restaurant_combos (
  id integer primary key default 1,
  combos_data jsonb not null default '[]'::jsonb,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);
insert into restaurant_combos (id, combos_data) values (1, '[]'::jsonb) on conflict (id) do nothing;

-- 5. Active Tables Table (Live state of running tables)
create table if not exists active_tables (
  table_id text primary key,
  section_id text not null default '',
  table_name text not null default '',
  capacity integer default 4,
  status text not null default 'vacant', -- 'vacant', 'occupied', 'bill_printed'
  order_type text not null default 'dine-in', -- 'dine-in', 'takeaway', 'delivery'
  cart_items jsonb not null default '[]'::jsonb,
  subtotal numeric not null default 0,
  discount_type text default 'none', -- 'flat', 'percent', 'none'
  discount_value numeric default 0,
  tax_rate numeric default 5,
  grand_total numeric not null default 0,
  chef_notes text default '',
  started_at timestamp with time zone,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Ensure chef_notes column exists if table was created previously
alter table active_tables add column if not exists chef_notes text default '';

-- 6. Orders History Table (Archived completed orders & soft-deleted audit trail)
create table if not exists orders_history (
  id text primary key,
  order_number text not null,
  table_id text,
  table_name text,
  order_type text not null,
  customer_phone text,
  items jsonb not null default '[]'::jsonb,
  subtotal numeric not null default 0,
  discount numeric not null default 0,
  tax numeric not null default 0,
  grand_total numeric not null default 0,
  payment_mode text not null, -- 'cash', 'upi', 'card', 'split'
  payment_split jsonb,
  notes text,
  status text not null default 'settled', -- 'settled', 'voided'
  is_voided boolean not null default false,
  void_reason text,
  void_notes text,
  voided_at timestamp with time zone,
  voided_by text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Ensure soft-delete audit columns exist if table was created previously
alter table orders_history add column if not exists status text not null default 'settled';
alter table orders_history add column if not exists is_voided boolean not null default false;
alter table orders_history add column if not exists void_reason text;
alter table orders_history add column if not exists void_notes text;
alter table orders_history add column if not exists voided_at timestamp with time zone;
alter table orders_history add column if not exists voided_by text;

-- 7. Kitchen Tickets Table (Live KDS Orders & Granular Line-Item Lifecycle)
create table if not exists kitchen_tickets (
  id text primary key,
  ticket_number text not null,
  order_id text,
  table_id text,
  table_name text not null,
  order_type text not null default 'dine-in',
  customer_phone text,
  items jsonb not null default '[]'::jsonb,
  chef_notes text default '',
  status text not null default 'active', -- 'active', 'all_ready', 'served'
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Enable Row Level Security (RLS) on all tables
alter table restaurant_settings enable row level security;
alter table restaurant_sections enable row level security;
alter table restaurant_menu enable row level security;
alter table restaurant_combos enable row level security;
alter table active_tables enable row level security;
alter table orders_history enable row level security;
alter table kitchen_tickets enable row level security;

-- Policies: Allow public read and write (for POS local network / public client use)
drop policy if exists "Allow public all on restaurant_settings" on restaurant_settings;
create policy "Allow public all on restaurant_settings" on restaurant_settings for all using (true) with check (true);

drop policy if exists "Allow public all on restaurant_sections" on restaurant_sections;
create policy "Allow public all on restaurant_sections" on restaurant_sections for all using (true) with check (true);

drop policy if exists "Allow public all on restaurant_menu" on restaurant_menu;
create policy "Allow public all on restaurant_menu" on restaurant_menu for all using (true) with check (true);

drop policy if exists "Allow public all on restaurant_combos" on restaurant_combos;
create policy "Allow public all on restaurant_combos" on restaurant_combos for all using (true) with check (true);

drop policy if exists "Allow public all on active_tables" on active_tables;
create policy "Allow public all on active_tables" on active_tables for all using (true) with check (true);

drop policy if exists "Allow public all on orders_history" on orders_history;
create policy "Allow public all on orders_history" on orders_history for all using (true) with check (true);

drop policy if exists "Allow public all on kitchen_tickets" on kitchen_tickets;
create policy "Allow public all on kitchen_tickets" on kitchen_tickets for all using (true) with check (true);

-- ============================================================================
-- 8. ZERO-RELOAD REALTIME PUBLICATION CONFIGURATION
-- ============================================================================
-- Set REPLICA IDENTITY to FULL so all UPDATE and DELETE events carry full payload records
alter table restaurant_settings replica identity full;
alter table restaurant_sections replica identity full;
alter table restaurant_menu replica identity full;
alter table restaurant_combos replica identity full;
alter table active_tables replica identity full;
alter table orders_history replica identity full;
alter table kitchen_tickets replica identity full;

-- Add all tables to supabase_realtime publication safely (idempotent)
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'restaurant_settings') then
    alter publication supabase_realtime add table restaurant_settings;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'restaurant_sections') then
    alter publication supabase_realtime add table restaurant_sections;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'restaurant_menu') then
    alter publication supabase_realtime add table restaurant_menu;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'restaurant_combos') then
    alter publication supabase_realtime add table restaurant_combos;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'active_tables') then
    alter publication supabase_realtime add table active_tables;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'orders_history') then
    alter publication supabase_realtime add table orders_history;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'kitchen_tickets') then
    alter publication supabase_realtime add table kitchen_tickets;
  end if;
end $$;

-- ============================================================================
-- MAINTENANCE UTILITY (Optional)
-- Run this in your Supabase SQL Editor to wipe legacy served/cancelled tickets:
-- delete from kitchen_tickets where status in ('served', 'cancelled');
-- ============================================================================
