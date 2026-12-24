-- FLY NIGHT SLEEP: SNAPSHOT of the live database objects (Supabase project wadinxqplrggagkvrdag), read 24 Dec 2026 00:12 ET.
-- This is NOT a migration (kept out of supabase/migrations on purpose): it records what runs, so the code is in git.
-- What it does: every 10 minutes (cron 324 fly-sleep-10m) fly_sleep_tick() starts the listed Fly machines on weekdays 03:50-21:15 ET
--   and stops them outside it (Alan, 30 Nov: 'minimal ... weekends'; about $113 -> $40 a month). A row in fly_sleep_awake_override
--   keeps them awake for one window (one-night wake). Each machine's Fly token is read from Vault by name (fly_sleep_machine.token_name);
--   no token is stored here. fly_sleep_log keeps 30 days of ticks. fly_sleep_cron_backup / fly_sleep_fn_backup hold the previous
--   cron command and function body for rollback (their CONTENTS are not copied here: the cron backup holds a key).
-- RLS is on for every table and there are no policies: only the service role and the SECURITY DEFINER function touch them.

create table if not exists public.fly_sleep_machine (
  machine_id text not null,
  app text not null,
  label text not null,
  token_name text not null,
  enabled boolean not null default true,
  note text,
  constraint fly_sleep_machine_pkey PRIMARY KEY (machine_id)
);
alter table public.fly_sleep_machine enable row level security;

create table if not exists public.fly_sleep_log (
  id bigint not null default nextval('fly_sleep_log_id_seq'::regclass),
  at timestamp with time zone not null default now(),
  awake boolean not null,
  calls integer not null,
  dry_run boolean not null default false,
  detail text,
  constraint fly_sleep_log_pkey PRIMARY KEY (id)
);
alter table public.fly_sleep_log enable row level security;

create table if not exists public.fly_sleep_awake_override (
  id bigint not null default nextval('fly_sleep_awake_override_id_seq'::regclass),
  set_at timestamp with time zone not null default now(),
  until timestamp with time zone not null,
  reason text not null,
  constraint fly_sleep_awake_override_pkey PRIMARY KEY (id)
);
alter table public.fly_sleep_awake_override enable row level security;

create table if not exists public.fly_sleep_cron_backup (
  jobid bigint not null,
  jobname text,
  command text not null,
  saved_at timestamp with time zone not null default now(),
  constraint fly_sleep_cron_backup_pkey PRIMARY KEY (jobid)
);
alter table public.fly_sleep_cron_backup enable row level security;

create table if not exists public.fly_sleep_fn_backup (
  saved_at timestamp with time zone not null default now(),
  fn text not null,
  def text not null
);
alter table public.fly_sleep_fn_backup enable row level security;

CREATE OR REPLACE FUNCTION public.fly_awake_now(p_at timestamp with time zone DEFAULT now(), p_settle interval DEFAULT '00:00:00'::interval)
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$
  select extract(isodow from (p_at at time zone 'America/New_York'))::int between 1 and 5
     and (p_at at time zone 'America/New_York')::time >= (time '03:50' + p_settle)
     and (p_at at time zone 'America/New_York')::time <  time '21:15'
$function$;

CREATE OR REPLACE FUNCTION public.fly_sleep_tick(p_at timestamp with time zone DEFAULT now(), p_dry boolean DEFAULT false)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'net', 'vault'
AS $function$
declare awake boolean := public.fly_awake_now(p_at) or exists (select 1 from public.fly_sleep_awake_override o where p_at >= o.set_at and p_at < o.until); m record; tok text; n int := 0; urls text := '';
begin
  for m in select * from public.fly_sleep_machine where enabled order by label loop
    tok := null;
    select decrypted_secret into tok from vault.decrypted_secrets where name = m.token_name;
    if tok is null then urls := urls || m.label || ':no-token '; continue; end if;
    urls := urls || m.label || ':' || case when awake then 'start' else 'stop' end || ' ';
    if not p_dry then
      perform net.http_post(
        url := 'https://api.machines.dev/v1/apps/' || m.app || '/machines/' || m.machine_id || case when awake then '/start' else '/stop' end,
        body := '{}'::jsonb,
        headers := jsonb_build_object('Authorization', tok, 'Content-Type', 'application/json'),
        timeout_milliseconds := 20000);
      n := n + 1;
    end if;
  end loop;
  insert into public.fly_sleep_log(at, awake, calls, dry_run, detail) values (p_at, awake, n, p_dry, trim(urls));
  delete from public.fly_sleep_log where at < p_at - interval '30 days';
  return case when awake then 'awake' else 'asleep' end || ' · ' || trim(urls);
end $function$;

-- cron (pg_cron job 324):
-- select cron.schedule('fly-sleep-10m', '*/10 * * * *', $$ select public.fly_sleep_tick() $$);
