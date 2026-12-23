-- Paste this whole file into Supabase > SQL Editor and press Run. Safe to run again.

create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text check (char_length(display_name) <= 40),
  has_paid boolean not null default false,       -- for the one-time fee later; users can't change it
  created_at timestamptz not null default now()
);
create table if not exists public.binders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  color text not null check (color ~ '^#[0-9a-f]{6}$'),
  page_cols smallint not null default 3 check (page_cols between 1 and 5),   -- pockets across one page
  page_rows smallint not null default 3 check (page_rows between 1 and 5),   -- pockets down one page
  share_id text unique check (share_id ~ '^[a-z0-9]{16}$'),   -- null = private
  share_values boolean not null default false,
  goal jsonb check (jsonb_typeof(goal) = 'object' and pg_column_size(goal) < 2000),   -- the set it's for, and how much of it. null = a custom binder
  created_at timestamptz not null default now()
);
create table if not exists public.cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  binder_id uuid not null references public.binders on delete cascade,
  card_id text not null check (char_length(card_id) <= 60),
  lang text not null check (lang in ('en','ja')),
  name text not null check (char_length(name) <= 120),
  number text not null check (char_length(number) <= 20),
  set_id text not null check (char_length(set_id) <= 40),
  set_name text not null check (char_length(set_name) <= 120),
  set_total int,
  image text check (image like 'https://assets.tcgdex.net/%' and char_length(image) <= 200),
  position int not null check (position between 0 and 100000),
  finish text check (char_length(finish) <= 60),
  grader text check (grader in ('PSA','BGS','CGC','SGC')),
  grade text check (char_length(grade) <= 10),
  cert text check (cert ~ '^[0-9]{1,14}$'),
  custom_usd numeric check (custom_usd >= 0 and custom_usd < 100000000),
  prices jsonb check (pg_column_size(prices) < 4000),
  missing boolean not null default false,       -- they still need this card: it only keeps the pocket free
  quantity smallint not null default 1 check (quantity between 1 and 999),   -- copies of it in the same pocket
  created_at timestamptz not null default now()
);
-- "create table if not exists" skips tables that are already there, so anything added later needs its own line.
alter table public.binders add column if not exists page_cols smallint not null default 3 check (page_cols between 1 and 5);
alter table public.binders add column if not exists page_rows smallint not null default 3 check (page_rows between 1 and 5);
alter table public.binders add column if not exists goal jsonb check (jsonb_typeof(goal) = 'object' and pg_column_size(goal) < 2000);
alter table public.cards add column if not exists missing boolean not null default false;
alter table public.cards add column if not exists quantity smallint not null default 1 check (quantity between 1 and 999);

create index if not exists cards_user on public.cards (user_id);
create index if not exists cards_binder on public.cards (binder_id);
create index if not exists binders_user on public.binders (user_id);

-- Row level security: each person can only reach their own rows.
alter table public.profiles enable row level security;
alter table public.binders enable row level security;
alter table public.cards enable row level security;

revoke all on public.profiles, public.binders, public.cards from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;
grant select, insert, update, delete on public.binders, public.cards to authenticated;

drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles for select to authenticated using (id = (select auth.uid()));
drop policy if exists "edit own profile" on public.profiles;
create policy "edit own profile" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
drop policy if exists "own binders" on public.binders;
create policy "own binders" on public.binders for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "own cards" on public.cards;
create policy "own cards" on public.cards for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
    and exists (select 1 from public.binders b where b.id = binder_id and b.user_id = (select auth.uid())));

-- Make a profile whenever someone signs up.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, nullif(left(trim(new.raw_user_meta_data ->> 'display_name'), 40), ''))
  on conflict (id) do nothing;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- The only way a stranger can see a binder: they need its 16-letter link code.
-- Cert numbers and account details are never included. Prices only if the owner allows it.
create or replace function public.get_shared_binder(p_share_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name', b.name, 'color', b.color, 'page_cols', b.page_cols, 'page_rows', b.page_rows, 'share_values', b.share_values, 'goal', b.goal,
    'owner', (select p.display_name from public.profiles p where p.id = b.user_id),
    'cards', coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'card_id', c.card_id, 'lang', c.lang, 'name', c.name, 'number', c.number,
        'set_id', c.set_id, 'set_name', c.set_name, 'set_total', c.set_total, 'image', c.image,
        'position', c.position, 'finish', c.finish, 'grader', c.grader, 'grade', c.grade, 'missing', c.missing, 'quantity', c.quantity)
        || case when b.share_values then jsonb_build_object('prices', c.prices, 'custom_usd', c.custom_usd) else '{}'::jsonb end
        order by c.position)
      from public.cards c where c.binder_id = b.id), '[]'::jsonb))
  from public.binders b where b.share_id = p_share_id
$$;
revoke execute on function public.get_shared_binder(text) from public;
grant execute on function public.get_shared_binder(text) to anon, authenticated;

create or replace function public.delete_my_account() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users where id = auth.uid()
$$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
