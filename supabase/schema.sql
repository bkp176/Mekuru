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

-- Links to one page. A page the way it was when someone made a link to it. Whoever has the link can look at it and make their own
-- version of it. cards: the ID of the card in every pocket, or null if it's empty. Nothing that was said in the chat about it.
create table if not exists public.shared_pages (
  id text primary key check (id ~ '^[a-z0-9]{16}$'),          -- the code in the link
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  color text not null check (color ~ '^#[0-9a-f]{6}$'),
  page_cols smallint not null check (page_cols between 2 and 4),
  page_rows smallint not null check (page_rows between 2 and 4),
  cards jsonb not null check (case when cards::text ~ '^\[(null|"[A-Za-z0-9_.%!?-]{1,60}")(, (null|"[A-Za-z0-9_.%!?-]{1,60}"))*\]$'
    then jsonb_array_length(cards) = page_cols * page_rows and cards::text ~ '"' else false end),
  created_at timestamptz not null default now()
);
create index if not exists shared_pages_user on public.shared_pages (user_id);
alter table public.shared_pages enable row level security;
revoke all on public.shared_pages from anon, authenticated;
grant select, insert, delete on public.shared_pages to authenticated;          -- a link always shows the same page, so no update
drop policy if exists "own shared pages" on public.shared_pages;
create policy "own shared pages" on public.shared_pages for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- The only way a stranger can see one: they need the code in the link.
create or replace function public.get_shared_page(p_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', s.name, 'color', s.color, 'page_cols', s.page_cols, 'page_rows', s.page_rows, 'cards', s.cards, 'owner', p.display_name)
  from public.shared_pages s left join public.profiles p on p.id = s.user_id where s.id = p_id
$$;
revoke execute on function public.get_shared_page(text) from public;
grant execute on function public.get_shared_page(text) to anon, authenticated;

-- The AI binder builder. Nobody reaches these two tables directly. Only the server does, through the functions below.
-- What it knows about every English card. shows and colors are what's in the picture: an AI looks at each picture once
-- (supabase/functions/card-facts). The rest is from supabase/facts/cards.json.
create table if not exists public.card_facts (
  card_id text primary key check (char_length(card_id) <= 60),
  name text not null,
  key text not null,                                         -- the name in small letters, without accents
  set_id text not null,
  set_name text not null,
  rarity text not null default '',
  kind text not null default '',                             -- pokemon, trainer or energy
  types text[] not null default '{}',
  artist text not null default '',
  picture text,                                              -- the picture an AI may look at. null = none
  pictured boolean not null default false,                   -- the site has a picture of its own to show
  shows text check (char_length(shows) <= 400),              -- null = nobody looked yet
  colors text[] not null default '{}',                       -- the most common one first
  tries smallint not null default 0,                         -- how often an AI was asked about this picture. Twice at most
  batch text,                                                -- the job it's in now
  sent_at timestamptz,
  words tsvector generated always as (to_tsvector('english'::regconfig, coalesce(shows, ''))) stored
);
create index if not exists card_facts_words on public.card_facts using gin (words);
create index if not exists card_facts_batch on public.card_facts (batch) where batch is not null;
-- Every time the AI was asked, and what that cost, to keep to the limits. Never what somebody typed.
create table if not exists public.ai_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete set null,     -- null = the pictures, or an account that's gone
  kind text not null,                                        -- read and fill: a binder. hear and page: a message in a page chat. pictures
  usd numeric not null default 0,                            -- while it's running: the most it could cost
  ok boolean,                                                -- null = still running, or it never came back
  at timestamptz not null default now()
);
-- Someone without an account: their internet address, scrambled (see guest() in supabase/functions/_shared/picks.js). It's taken
-- out again within 3 days, by supabase/schedule.sql. '' = it was a guest, but not which one anymore.
alter table public.ai_runs add column if not exists guest text;
alter table public.ai_runs add column if not exists fresh boolean not null default false;      -- a guest's new page, not a change
alter table public.ai_runs drop constraint if exists ai_runs_kind_check;
alter table public.ai_runs add constraint ai_runs_kind_check check (kind in ('read', 'fill', 'hear', 'page', 'pictures'));
create index if not exists ai_runs_at on public.ai_runs (at);
create index if not exists ai_runs_user on public.ai_runs (user_id, at);
create index if not exists ai_runs_guest on public.ai_runs (guest, at) where guest is not null;
alter table public.card_facts enable row level security;
alter table public.ai_runs enable row level security;
revoke all on public.card_facts, public.ai_runs from anon, authenticated;

-- May this person ask the AI now? p_limits: { day: binders or messages a day, person: the same in a calendar month, if
-- there's a limit for that, calls: questions a day, month: dollars a month for everyone together }. Binders and messages
-- that failed only count as questions. Those two have their own limits. One at a time, so nobody slips past them.
create or replace function public.ai_start(p_user uuid, p_kind text, p_most numeric, p_limits jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare made int; ever int; asked int; spent numeric; run uuid; begins timestamptz := date_trunc('month', now());
  counted text := case p_kind when 'read' then 'fill' else p_kind end; same text[] := case when p_kind in ('read', 'fill') then '{read,fill}' else '{hear,page}' end;
begin
  perform pg_advisory_xact_lock(hashtext('ai_start'));
  select count(*) filter (where good and at > now() - interval '1 day'), count(*) filter (where good and at >= begins), count(*) filter (where at > now() - interval '1 day') into made, ever, asked
    from (select at, kind = counted and (ok or ok is null and at > now() - interval '5 minutes') as good from public.ai_runs
      where user_id = p_user and kind = any (same) and at > least(begins, now() - interval '1 day')) mine;
  select coalesce(sum(usd), 0) into spent from public.ai_runs where kind <> 'pictures' and at >= begins;
  if ever >= (p_limits ->> 'person')::int then return '{"no": "person"}'; end if;
  if made >= (p_limits ->> 'day')::int or asked >= (p_limits ->> 'calls')::int then return '{"no": "day"}'; end if;
  if spent + p_most > (p_limits ->> 'month')::numeric then return '{"no": "month"}'; end if;
  insert into public.ai_runs (user_id, kind, usd) values (p_user, p_kind, p_most) returning id into run;
  return jsonb_build_object('run', run, 'left', (p_limits ->> 'day')::int - made, 'later', (p_limits ->> 'person')::int - ever);
end $$;
-- The same for a guest in the page chat. p_fresh: is it for a new page, or to change one? p_limits: { pages, changes: how many
-- of each a day, calls: questions a day, today, guests: dollars a day and in a calendar month for all guests together, month:
-- dollars a month for everyone, like above }. A new page only counts once there is one, a change as soon as it's understood.
create or replace function public.ai_start_guest(p_guest text, p_kind text, p_fresh boolean, p_most numeric, p_limits jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare pages int; heard int; changed int; asked int; spent numeric; ours numeric; today numeric; run uuid; begins timestamptz := date_trunc('month', now());
begin
  if coalesce(p_guest, '') = '' or p_kind not in ('hear', 'page') then raise exception 'Not a guest in the page chat'; end if;
  perform pg_advisory_xact_lock(hashtext('ai_start'));
  select count(*) filter (where good and kind = 'page' and fresh), count(*) filter (where good and kind = 'hear' and not fresh), count(*) filter (where good and kind = 'page' and not fresh), count(*) into pages, heard, changed, asked
    from (select kind, fresh, ok or ok is null and at > now() - interval '5 minutes' as good from public.ai_runs where guest = p_guest and at > now() - interval '1 day') mine;
  select coalesce(sum(usd), 0), coalesce(sum(usd) filter (where guest is not null), 0) into spent, ours from public.ai_runs where kind <> 'pictures' and at >= begins;
  select coalesce(sum(usd), 0) into today from public.ai_runs where guest is not null and at > now() - interval '1 day';
  if spent + p_most > (p_limits ->> 'month')::numeric then return '{"no": "month"}'; end if;
  if p_fresh and pages >= (p_limits ->> 'pages')::int or not p_fresh and (case p_kind when 'hear' then heard else changed end) >= (p_limits ->> 'changes')::int
    or asked >= (p_limits ->> 'calls')::int then return '{"no": "day"}'; end if;
  if today + p_most > (p_limits ->> 'today')::numeric or ours + p_most > (p_limits ->> 'guests')::numeric then return '{"no": "guests"}'; end if;
  insert into public.ai_runs (guest, fresh, kind, usd) values (p_guest, p_fresh, p_kind, p_most) returning id into run;
  return jsonb_build_object('run', run, 'pages', (p_limits ->> 'pages')::int - pages, 'changes', (p_limits ->> 'changes')::int - greatest(heard, changed));
end $$;
create or replace function public.ai_done(p_run uuid, p_usd numeric, p_ok boolean) returns void
language sql volatile security definer set search_path = '' as $$
  update public.ai_runs set usd = p_usd, ok = p_ok where id = p_run
$$;
-- The cards that fit a theme best. p_ask: { looks, names, colors, types, artists, rarities, sets, only }, lists of words in
-- small letters. only: which of those a card can't do without. p_ids: cards that are wanted anyway, whatever the theme.
-- p_seen: cards they were shown before. Those come last.
create or replace function public.ai_find(p_user uuid, p_ask jsonb, p_own boolean, p_ids text[], p_seen text[], p_limit int) returns jsonb
language sql volatile security definer set search_path = '' as $$
  with ask as (
    select array(select jsonb_array_elements_text(p_ask -> 'names')) as names, array(select jsonb_array_elements_text(p_ask -> 'colors')) as colors,
      array(select jsonb_array_elements_text(p_ask -> 'types')) as types, array(select jsonb_array_elements_text(p_ask -> 'artists')) as artists,
      array(select jsonb_array_elements_text(p_ask -> 'rarities')) as rarities, array(select jsonb_array_elements_text(p_ask -> 'sets')) as sets,
      array(select jsonb_array_elements_text(p_ask -> 'only')) as only_these
  ), looks as (
    select distinct plainto_tsquery('english'::regconfig, w) as q from jsonb_array_elements_text(p_ask -> 'looks') w
  ), hits as (
    select f.card_id, l.q from looks l join public.card_facts f on f.words @@ l.q where numnode(l.q) > 0
  ), rare as (       -- a word that's in few pictures says more than one that's in many
    select q, ln(1 + (select count(*) from public.card_facts where shows is not null)::numeric / count(*)) as worth from hits group by q
  ), seen as (
    select h.card_id, sum(r.worth) as worth from hits h join rare r on r.q = h.q group by h.card_id
  ), mine as (
    select distinct c.card_id from public.cards c where c.user_id = p_user and c.lang = 'en' and not c.missing
  ), fits as (
    select f.*, m.card_id is not null as owned, coalesce(s.worth, 0) as looks,
      exists (select 1 from unnest(a.names) n where ' ' || f.key || ' ' like '% ' || n || ' %') as named,
      case when f.colors[1] = any (a.colors) then 2 when f.colors && a.colors then 1 else 0 end as colored,
      f.types && a.types as typed,
      exists (select 1 from unnest(a.artists) x where strpos(lower(f.artist), x) > 0) as drawn,
      lower(f.rarity) = any (a.rarities) as rarely,
      exists (select 1 from unnest(a.sets) x where strpos(lower(f.set_name), x) > 0) as in_set, a.only_these
    from public.card_facts f cross join ask a left join seen s on s.card_id = f.card_id left join mine m on m.card_id = f.card_id
  ), best as (
    select x.*, x.looks + x.named::int * 5 + x.colored * 1.5 + x.typed::int + x.drawn::int * 5 + x.rarely::int * 2 + x.in_set::int * 3 as score from fits x
    where x.pictured and (x.owned or not p_own)
      and (x.named or 'names' <> all (x.only_these)) and (x.colored = 2 or 'colors' <> all (x.only_these)) and (x.typed or 'types' <> all (x.only_these))
      and (x.drawn or 'artists' <> all (x.only_these)) and (x.rarely or 'rarities' <> all (x.only_these)) and (x.in_set or 'sets' <> all (x.only_these))
  ), top as (
    select b.*, row_number() over (order by b.card_id = any (p_seen), b.score desc, random()) as place from best b where b.score > 0
  )
  select jsonb_build_object(
    'found', coalesce((select jsonb_agg(jsonb_build_object('id', t.card_id, 'name', t.name, 'set', t.set_name, 'rarity', t.rarity, 'types', t.types, 'artist', t.artist, 'shows', t.shows, 'colors', t.colors, 'owned', t.owned) order by t.place)
      from top t where t.place <= least(p_limit, 400)), '[]'),
    'wanted', coalesce((select jsonb_agg(jsonb_build_object('id', x.card_id, 'name', x.name, 'set', x.set_name, 'rarity', x.rarity, 'types', x.types, 'artist', x.artist, 'shows', x.shows, 'colors', x.colors, 'owned', x.owned))
      from fits x where x.card_id = any (p_ids)), '[]'))
$$;

-- The job that looks at the pictures (supabase/functions/card-facts). First, the cards themselves. A card with another
-- picture than before is looked at again.
create or replace function public.facts_put(p_rows jsonb) returns void
language sql volatile security definer set search_path = '' as $$
  insert into public.card_facts as f (card_id, name, key, set_id, set_name, rarity, kind, types, artist, picture, pictured)
  select r.card_id, r.name, r.key, r.set_id, r.set_name, r.rarity, r.kind, array(select jsonb_array_elements_text(r.types)), r.artist, r.picture, r.pictured
  from jsonb_to_recordset(p_rows) as r(card_id text, name text, key text, set_id text, set_name text, rarity text, kind text, types jsonb, artist text, picture text, pictured boolean)
  on conflict (card_id) do update set name = excluded.name, key = excluded.key, set_id = excluded.set_id, set_name = excluded.set_name, rarity = excluded.rarity, kind = excluded.kind,
    types = excluded.types, artist = excluded.artist, pictured = excluded.pictured, picture = excluded.picture,
    shows = case when excluded.picture is distinct from f.picture then null else f.shows end, tries = case when excluded.picture is distinct from f.picture then 0 else f.tries end
  where (f.name, f.key, f.set_id, f.set_name, f.rarity, f.kind, f.types, f.artist, f.picture, f.pictured) is distinct from
    (excluded.name, excluded.key, excluded.set_id, excluded.set_name, excluded.rarity, excluded.kind, excluded.types, excluded.artist, excluded.picture, excluded.pictured)
$$;
-- How far that job is. What got lost on the way to the AI is free again after 20 minutes.
create or replace function public.facts_state() returns jsonb
language sql volatile security definer set search_path = '' as $$
  with lost as (update public.card_facts set batch = null where batch like 'sending %' and sent_at < now() - interval '20 minutes' returning card_id)
  select jsonb_build_object('cards', count(*), 'done', count(shows), 'open', count(batch), 'left', count(*) filter (where shows is null and picture is not null and tries < 2 and batch is null),
    'batches', coalesce(jsonb_agg(distinct batch) filter (where batch not like 'sending %'), '[]'), 'usd', (select coalesce(sum(usd), 0) from public.ai_runs where kind = 'pictures')) from public.card_facts
$$;
-- The next cards to look at. p_ids: only out of these.
drop function if exists public.facts_take(text, int);
create or replace function public.facts_take(p_job text, p_limit int, p_ids text[] default null) returns jsonb
language sql volatile security definer set search_path = '' as $$
  with next as (
    select card_id from public.card_facts where shows is null and picture is not null and tries < 2 and batch is null and (p_ids is null or card_id = any (p_ids)) order by tries, card_id limit least(p_limit, 2000) for update skip locked
  ), taken as (
    update public.card_facts f set batch = 'sending ' || p_job, sent_at = now(), tries = f.tries + 1 from next where next.card_id = f.card_id returning f.card_id, f.name, f.picture
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', card_id, 'name', name, 'picture', picture)), '[]') from taken
$$;
create or replace function public.facts_sent(p_job text, p_batch text) returns void
language sql volatile security definer set search_path = '' as $$
  update public.card_facts set batch = p_batch where batch = 'sending ' || p_job
$$;
-- What the AI saw: [{ id, shows, colors }]. Cards it said nothing about are free for one more try. p_usd null: it never got to
-- see them, because there was no money left, for example. Then it wasn't a try either.
create or replace function public.facts_save(p_batch text, p_rows jsonb, p_usd numeric) returns void
language sql volatile security definer set search_path = '' as $$
  with paid as (insert into public.ai_runs (kind, usd, ok) select 'pictures', p_usd, true where p_usd is not null and exists (select 1 from public.card_facts where batch = p_batch) returning id),
  rows as (select r.id, left(r.shows, 400) as shows, array(select jsonb_array_elements_text(r.colors)) as colors from jsonb_to_recordset(p_rows) as r(id text, shows text, colors jsonb))
  update public.card_facts f set batch = null, tries = f.tries - (p_usd is null)::int, shows = coalesce(r.shows, f.shows), colors = coalesce(r.colors, f.colors)
  from public.card_facts o left join rows r on r.id = o.card_id where o.batch = p_batch and f.card_id = o.card_id
$$;
revoke execute on function public.ai_start(uuid, text, numeric, jsonb), public.ai_start_guest(text, text, boolean, numeric, jsonb), public.ai_done(uuid, numeric, boolean), public.ai_find(uuid, jsonb, boolean, text[], text[], int),
  public.facts_put(jsonb), public.facts_state(), public.facts_take(text, int, text[]), public.facts_sent(text, text), public.facts_save(text, jsonb, numeric) from public, anon, authenticated;
grant execute on function public.ai_start(uuid, text, numeric, jsonb), public.ai_start_guest(text, text, boolean, numeric, jsonb), public.ai_done(uuid, numeric, boolean), public.ai_find(uuid, jsonb, boolean, text[], text[], int),
  public.facts_put(jsonb), public.facts_state(), public.facts_take(text, int, text[]), public.facts_sent(text, text), public.facts_save(text, jsonb, numeric) to service_role;
