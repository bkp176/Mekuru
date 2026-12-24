-- Gets new prices every day, and has an AI look at new card pictures once. Run it after schema.sql, and after the functions
-- in supabase/functions are there.
-- Safe to run again. On another project, put in its own address and publishable key first: the same two as in config.js.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- Every 10 minutes: if any card is due, look up 250 of them. That's up to 36,000 cards a day.
select cron.schedule('mekuru-prices', '*/10 * * * *', $$
  select net.http_post(
    url := 'https://yshhqtoarqfgsmozdhyq.supabase.co/functions/v1/prices',
    headers := '{"Content-Type": "application/json", "apikey": "sb_publishable_BPAVVOuubyROZ2qKHhzYGw_HDFGmMyz"}'::jsonb,
    body := '{}'::jsonb, timeout_milliseconds := 120000)
  where exists (select 1 from public.cards c left join public.prices p on p.lang = c.lang and p.card_id = c.card_id where c.set_id <> 'manual' and (p.due_at is null or p.due_at <= now()))
$$);

-- Once a day: throw away daily prices older than 100 days, and the notes the database keeps about each of these jobs.
select cron.schedule('mekuru-old-prices', '17 3 * * *', 'delete from public.price_days where day < current_date - 100');
select cron.schedule('mekuru-old-notes', '27 3 * * *', $$ delete from cron.job_run_details where end_time < now() - interval '7 days' $$);

-- For "Create with AI". Every 10 minutes: the next step of looking at the pictures, for as long as there are some left.
select cron.schedule('mekuru-pictures', '5-59/10 * * * *', $$
  select net.http_post(
    url := 'https://yshhqtoarqfgsmozdhyq.supabase.co/functions/v1/card-facts',
    headers := '{"Content-Type": "application/json", "apikey": "sb_publishable_BPAVVOuubyROZ2qKHhzYGw_HDFGmMyz"}'::jsonb,
    body := '{}'::jsonb, timeout_milliseconds := 120000)
  where exists (select 1 from public.card_facts where batch is not null or shows is null and picture is not null and tries < 2)
$$);
-- Once a day: is there a new list of cards? This is also what starts it.
select cron.schedule('mekuru-new-pictures', '7 4 * * *', $$
  select net.http_post(
    url := 'https://yshhqtoarqfgsmozdhyq.supabase.co/functions/v1/card-facts',
    headers := '{"Content-Type": "application/json", "apikey": "sb_publishable_BPAVVOuubyROZ2qKHhzYGw_HDFGmMyz"}'::jsonb,
    body := '{}'::jsonb, timeout_milliseconds := 120000)
$$);
-- And once a day: throw away the notes about who used it when, after 100 days. The cost of the pictures stays, for its limit.
select cron.schedule('mekuru-old-ai', '37 3 * * *', $$ delete from public.ai_runs where at < now() - interval '100 days' and kind <> 'pictures' $$);
-- The same for guests, but sooner: once a day, everything that says which guest it was, if it's older than 2 days. Only that a
-- guest used it stays, for the limit of all guests together.
select cron.schedule('mekuru-old-guests', '47 3 * * *', $$ update public.ai_runs set guest = '' where guest <> '' and at < now() - interval '2 days' $$);
