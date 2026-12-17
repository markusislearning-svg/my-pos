-- My POS database schema (run in a NEW Supabase project)
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  role text not null default 'cashier' check (role in ('admin','cashier')),
  created_at timestamptz not null default now()
);
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sku text unique,
  price numeric(12,2) not null check (price >= 0),
  stock_qty integer not null default 0 check (stock_qty >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  receipt_no text not null unique,
  cashier_id uuid not null references auth.users(id),
  payment_method text not null check (payment_method in ('cash','gcash','maya','card','other')),
  total numeric(12,2) not null check (total >= 0),
  amount_received numeric(12,2) not null default 0,
  change_amount numeric(12,2) not null default 0,
  status text not null default 'completed' check (status in ('completed')),
  created_at timestamptz not null default now()
);
create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  product_id uuid references public.products(id),
  product_name text not null,
  sku text,
  unit_price numeric(12,2) not null,
  quantity integer not null check (quantity > 0),
  line_total numeric(12,2) not null
);
create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id),
  sale_id uuid references public.sales(id),
  quantity_change integer not null,
  reason text not null,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create or replace function public.current_user_role()
returns text language sql stable security definer set search_path=public
as $$ select role from public.profiles where id=auth.uid() $$;

create or replace function public.pos_checkout(
  p_receipt_no text, p_payment_method text, p_total numeric,
  p_amount_received numeric, p_change_amount numeric, p_items jsonb
) returns uuid language plpgsql security definer set search_path=public
as $$
declare
  v_sale_id uuid;
  v_item jsonb;
  v_product public.products%rowtype;
  v_qty integer;
  v_sum numeric := 0;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items)=0 then raise exception 'Sale has no items'; end if;
  if p_payment_method not in ('cash','gcash','maya','card','other') then raise exception 'Invalid payment method'; end if;

  -- Lock each product row while checking and deducting stock.
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::integer;
    if v_qty <= 0 then raise exception 'Invalid quantity'; end if;
    select * into v_product from public.products where id=(v_item->>'product_id')::uuid and is_active=true for update;
    if not found then raise exception 'Product no longer available'; end if;
    if v_product.stock_qty < v_qty then raise exception 'Insufficient stock for %',v_product.name; end if;
    v_sum := v_sum + (v_product.price * v_qty);
  end loop;
  if round(v_sum,2) <> round(p_total,2) then raise exception 'Sale total does not match current product prices'; end if;
  if p_payment_method='cash' and p_amount_received < p_total then raise exception 'Cash received is less than total'; end if;

  insert into public.sales(receipt_no,cashier_id,payment_method,total,amount_received,change_amount)
  values(p_receipt_no,auth.uid(),p_payment_method,p_total,p_amount_received,p_change_amount)
  returning id into v_sale_id;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::integer;
    select * into v_product from public.products where id=(v_item->>'product_id')::uuid for update;
    update public.products set stock_qty=stock_qty-v_qty,updated_at=now() where id=v_product.id;
    insert into public.sale_items(sale_id,product_id,product_name,sku,unit_price,quantity,line_total)
    values(v_sale_id,v_product.id,v_product.name,v_product.sku,v_product.price,v_qty,v_product.price*v_qty);
    insert into public.inventory_movements(product_id,sale_id,quantity_change,reason,created_by)
    values(v_product.id,v_sale_id,-v_qty,'sale',auth.uid());
  end loop;
  return v_sale_id;
end $$;

alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.inventory_movements enable row level security;

create policy "Users can read own profile" on public.profiles for select to authenticated using (id=auth.uid() or public.current_user_role()='admin');
create policy "Admins manage profiles" on public.profiles for all to authenticated using (public.current_user_role()='admin') with check (public.current_user_role()='admin');
create policy "Authenticated read products" on public.products for select to authenticated using (true);
create policy "Admins manage products" on public.products for all to authenticated using (public.current_user_role()='admin') with check (public.current_user_role()='admin');
create policy "Users read sales" on public.sales for select to authenticated using (cashier_id=auth.uid() or public.current_user_role()='admin');
create policy "Users read sale items" on public.sale_items for select to authenticated using (exists(select 1 from public.sales s where s.id=sale_id and (s.cashier_id=auth.uid() or public.current_user_role()='admin')));
create policy "Admins read inventory movements" on public.inventory_movements for select to authenticated using (public.current_user_role()='admin');

revoke all on function public.pos_checkout(text,text,numeric,numeric,numeric,jsonb) from public;
grant execute on function public.pos_checkout(text,text,numeric,numeric,numeric,jsonb) to authenticated;
grant select on public.profiles,public.products,public.sales,public.sale_items,public.inventory_movements to authenticated;
grant insert,update,delete on public.products to authenticated;
grant usage,select on all sequences in schema public to authenticated;

-- Create a profile automatically whenever a user signs up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=public
as $$
begin
  insert into public.profiles(id,full_name,role)
  values(new.id,coalesce(new.raw_user_meta_data->>'full_name',''),'cashier')
  on conflict(id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

-- After creating your first Auth user, promote that account to admin:
-- update public.profiles set role='admin' where id='YOUR-AUTH-USER-UUID';
