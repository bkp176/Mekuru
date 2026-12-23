-- Gets new prices every day. Run it after schema.sql, and after the function in supabase/functions/prices is there.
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
