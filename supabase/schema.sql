-- Paste this whole file into Supabase > SQL Editor and press Run. Safe to run again.

create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text check (char_length(display_name) <= 40),
  has_paid boolean not null default false,       -- for the one-time fee later; users can't change it
  background jsonb,                              -- the site's background they picked. null = the default. What's allowed is below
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
  prices jsonb check (pg_column_size(prices) < 4000),        -- from before the table below. Only used for a card that isn't in there yet
  missing boolean not null default false,       -- they still need this card: it only keeps the pocket free
  quantity smallint not null default 1 check (quantity between 1 and 999),   -- copies of it in the same pocket
  created_at timestamptz not null default now()
);
-- Market prices: one row for each card, whoever has it. supabase/functions/prices puts them in.
create table if not exists public.prices (
  lang text not null check (lang in ('en','ja')),
  card_id text not null check (char_length(card_id) <= 60),
  source text check (char_length(source) <= 40),             -- where they're from (js/price-source.js)
  prices jsonb check (pg_column_size(prices) < 8000),
  checked_at timestamptz,                                    -- when the source last answered. null = not yet
  due_at timestamptz not null default now(),                 -- when to look again
  primary key (lang, card_id)
);
-- What cards went for, day by day, to see how much that changed. Only cards in someone's binder.
create table if not exists public.price_days (
  lang text not null,
  card_id text not null,
  day date not null,
  prices jsonb not null check (pg_column_size(prices) < 8000),
  primary key (lang, card_id, day)
);
-- "create table if not exists" skips tables that are already there, so anything added later needs its own line.
alter table public.binders add column if not exists page_cols smallint not null default 3 check (page_cols between 1 and 5);
alter table public.binders add column if not exists page_rows smallint not null default 3 check (page_rows between 1 and 5);
alter table public.binders add column if not exists goal jsonb check (jsonb_typeof(goal) = 'object' and pg_column_size(goal) < 2000);
alter table public.cards add column if not exists missing boolean not null default false;
alter table public.cards add column if not exists quantity smallint not null default 1 check (quantity between 1 and 999);
alter table public.profiles add column if not exists background jsonb;
-- A background is a color, one of the patterns in js/look.js, and how strong that is (1 to 10), and nothing else.
alter table public.profiles drop constraint if exists profiles_background_check;
alter table public.profiles add constraint profiles_background_check check (background is null or (
  jsonb_typeof(background) = 'object' and background ?& array['color', 'pattern', 'strength'] and background - array['color', 'pattern', 'strength'] = '{}'
  and jsonb_typeof(background -> 'color') = 'string' and background ->> 'color' ~ '^#[0-9a-f]{6}$'
  and jsonb_typeof(background -> 'pattern') = 'string' and background ->> 'pattern' in ('none', 'grass', 'vines', 'flames', 'ripples', 'bolts', 'stars', 'crystals', 'foil')
  and jsonb_typeof(background -> 'strength') = 'number' and background ->> 'strength' ~ '^([1-9]|10)$'));

create index if not exists cards_user on public.cards (user_id);
create index if not exists cards_binder on public.cards (binder_id);
create index if not exists binders_user on public.binders (user_id);

-- Row level security: each person can only reach their own rows.
alter table public.profiles enable row level security;
alter table public.binders enable row level security;
alter table public.cards enable row level security;
alter table public.prices enable row level security;         -- nobody reaches these two directly, only through the functions below
alter table public.price_days enable row level security;

revoke all on public.profiles, public.binders, public.cards, public.prices, public.price_days from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, background) on public.profiles to authenticated;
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

-- Market prices. The day they're from is null if there's no price in them.
create or replace function public.price_day(p jsonb) returns date
language sql stable set search_path = '' as $$
  select (greatest((p ->> 'usd_at')::timestamptz, (p ->> 'eur_at')::timestamptz) at time zone 'utc')::date
$$;
-- One card's prices the way the site reads them (js/prices.js), with what it went for 7 and 30 days before.
-- If there's nothing from exactly that day, the last one before it counts, up to 3 and 10 days older.
create or replace function public.price_json(p public.prices) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(p.prices, '{"of": {}}') || jsonb_build_object('source', p.source, 'at', p.checked_at, 'due', p.due_at, 'was', coalesce((
    select jsonb_object_agg(w.days, d.prices) from (values (7, 3), (30, 10)) as w(days, slack) cross join lateral (
      select d.prices from public.price_days d where d.lang = p.lang and d.card_id = p.card_id
        and d.day between public.price_day(p.prices) - w.days - w.slack and public.price_day(p.prices) - w.days
      order by d.day desc limit 1) d), '{}'))
$$;
-- The prices of every card in your own binders: "en:base1-4" -> prices
create or replace function public.my_prices() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(p.lang || ':' || p.card_id, public.price_json(p)), '{}') from public.prices p
  where p.checked_at is not null and (p.lang, p.card_id) in (select c.lang, c.card_id from public.cards c where c.user_id = (select auth.uid()))
$$;
-- The next three are only for the server (supabase/functions/prices). First, what's saved for these cards.
create or replace function public.read_prices(p_lang text, p_ids text[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(p.card_id, public.price_json(p)), '{}') from public.prices p
  where p.lang = p_lang and p.card_id = any (p_ids) and p.checked_at is not null
$$;
-- Cards in people's binders that are due for a look, the ones that waited longest first. They aren't due again for half
-- an hour. So two runs at once don't do the same cards, and a source that's down isn't asked again right away.
create or replace function public.due_prices(p_limit int) returns table (lang text, card_id text)
language sql volatile security definer set search_path = '' as $$
  insert into public.prices as p (lang, card_id, due_at)
  select c.lang, c.card_id, now() + interval '30 minutes'
  from public.cards c left join public.prices o on o.lang = c.lang and o.card_id = c.card_id
  where c.set_id <> 'manual' and (o.due_at is null or o.due_at <= now())
  group by c.lang, c.card_id order by min(o.due_at) nulls first limit least(p_limit, 1000)
  on conflict (lang, card_id) do update set due_at = excluded.due_at where p.due_at <= now()
  returning p.lang, p.card_id
$$;
-- Saves what the source said: [{ lang, card_id, prices, due_at }], with null for prices if it doesn't know the card.
-- A card that had a price until lately keeps it for a month when the source suddenly has none. The site shows how old it is.
create or replace function public.save_prices(p_source text, p_rows jsonb) returns void
language sql volatile security definer set search_path = '' as $$
  with rows as (
    select r.*, exists (select 1 from public.cards c where c.lang = r.lang and c.card_id = r.card_id) as kept
    from jsonb_to_recordset(p_rows) as r(lang text, card_id text, prices jsonb, due_at timestamptz)
  ), saved as (
    insert into public.prices as p (lang, card_id, source, prices, checked_at, due_at)
    select lang, card_id, p_source, prices, now(), due_at from rows where kept or prices is not null
    on conflict (lang, card_id) do update set checked_at = excluded.checked_at, due_at = excluded.due_at,
      source = case when public.price_day(excluded.prices) is null and public.price_day(p.prices) > current_date - 30 then p.source else excluded.source end,
      prices = case when public.price_day(excluded.prices) is null and public.price_day(p.prices) > current_date - 30 then p.prices else excluded.prices end
  )
  insert into public.price_days (lang, card_id, day, prices)
  select lang, card_id, public.price_day(prices), (select jsonb_object_agg(v.key, v.value - 'tp' - 'cm') from jsonb_each(prices -> 'of') v where v.value ?| array['usd', 'eur'])
  from rows where kept and public.price_day(prices) is not null
  on conflict (lang, card_id, day) do update set prices = excluded.prices
$$;
revoke execute on function public.price_day(jsonb), public.price_json(public.prices), public.my_prices(), public.read_prices(text, text[]), public.due_prices(int), public.save_prices(text, jsonb) from public, anon, authenticated;
grant execute on function public.my_prices() to authenticated;
grant execute on function public.read_prices(text, text[]), public.due_prices(int), public.save_prices(text, jsonb) to service_role;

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
        || case when b.share_values then jsonb_build_object('custom_usd', c.custom_usd, 'prices', coalesce(
          (select public.price_json(p) from public.prices p where p.lang = c.lang and p.card_id = c.card_id and p.checked_at is not null), c.prices)) else '{}'::jsonb end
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
