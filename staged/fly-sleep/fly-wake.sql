-- WAKE ON REFRESH: the two database functions behind the Hub's night wake (snapshot, not a migration).
-- Exported 24 Dec 2026 ~00:35 EST from scintilla-live (wadinxqplrggagkvrdag) with pg_get_functiondef.
-- Applied there as migrations fly_wake_on_refresh_20261224, _v2_, _v3_ (24 Dec 00:11-00:21 EST).
-- The Hub (scintilla-hub hub/release-20260923, merge b5c2fee) POSTs rpc/fly_wake_request in the bedtime.
-- Grants: fly_wake_apply = owner (postgres) only; fly_wake_request = anon, authenticated (+ owner).
-- Undo: AlanOS workspaces/scintilla/staging/hub-wake-on-refresh-20261224/ROLLBACK.txt
-- 24 Dec 2026 07:56 EST: short wakes (Alan, relayed by the market session): 10 minutes past the last ask (was 45), renewed when 5 or
--   fewer are left (was 20), 180 wake minutes a night (was 300). Applied from that folder's fly_wake_apply.short-wakes.sql.

-- fly_wake_apply  acl: postgres=X/postgres
CREATE OR REPLACE FUNCTION public.fly_wake_apply(p_at timestamp with time zone DEFAULT now(), p_dry boolean DEFAULT false, p_source text DEFAULT 'hub'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  -- 24 Dec 2026: short wakes. Alan: "I don't need it awake for hours. Like when I check in, I check a couple of things, blah, big bang boom, and I'm done."
  c_wake_min    constant int := 10;    -- a wake keeps the four computers up this long past the last ask (was 45)
  c_cap_min     constant int := 180;   -- at most this many wake minutes per night (the cost ceiling; was 300)
  c_refresh_min constant int := 5;     -- an open wake with more than this left is left alone (was 20; the Hub asks at most every 5 minutes)
  v_open timestamptz; v_id bigint; v_old timestamptz; v_night date; v_used int; v_left int; v_until timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext('fly_wake_apply'));
  if public.fly_awake_now(p_at) then
    return jsonb_build_object('state', 'awake', 'reason', 'schedule');
  end if;
  select max(o.until) into v_open from public.fly_sleep_awake_override o where p_at >= o.set_at and p_at < o.until;
  if v_open is not null and v_open > p_at + make_interval(mins => c_refresh_min) then
    return jsonb_build_object('state', 'awake', 'reason', 'override', 'until', v_open);
  end if;
  -- one allowance per night: the ET date of (time - 3 h 50 min), so an evening and the early morning after it share one
  v_night := ((p_at at time zone 'America/New_York') - interval '3 hours 50 minutes')::date;
  select coalesce(sum(ceil(extract(epoch from (o.until - o.set_at)) / 60)), 0)::int into v_used
    from public.fly_sleep_awake_override o
   where o.reason like 'wake:%'
     and ((o.set_at at time zone 'America/New_York') - interval '3 hours 50 minutes')::date = v_night;
  v_left := c_cap_min - v_used;
  select o.id, o.until into v_id, v_old from public.fly_sleep_awake_override o
   where o.reason like 'wake:%' and p_at >= o.set_at and p_at < o.until order by o.until desc limit 1;
  if v_id is not null then
    v_until := least(p_at + make_interval(mins => c_wake_min), v_old + make_interval(mins => greatest(v_left, 0)));
    if v_until <= v_old + interval '1 minute' then
      return jsonb_build_object('state', 'capped', 'until', v_old, 'used_min', v_used, 'cap_min', c_cap_min);
    end if;
    if p_dry then
      return jsonb_build_object('state', 'would_extend', 'until', v_until, 'used_min', v_used, 'cap_min', c_cap_min);
    end if;
    update public.fly_sleep_awake_override set until = v_until where id = v_id;
  else
    if v_left < 5 then
      return jsonb_build_object('state', 'capped', 'until', v_open, 'used_min', v_used, 'cap_min', c_cap_min);
    end if;
    v_until := p_at + make_interval(mins => least(c_wake_min, v_left));
    if p_dry then
      return jsonb_build_object('state', case when v_open is null then 'would_wake' else 'would_extend' end, 'until', v_until, 'used_min', v_used, 'cap_min', c_cap_min);
    end if;
    insert into public.fly_sleep_awake_override (set_at, until, reason)
    values (p_at, v_until, 'wake: ' || left(coalesce(nullif(p_source, ''), 'hub'), 40));
  end if;
  perform public.fly_sleep_tick(p_at, false);
  return jsonb_build_object('state', case when v_id is null and v_open is null then 'waking' else 'extended' end,
    'until', v_until, 'cap_min', c_cap_min,
    'used_min', (select coalesce(sum(ceil(extract(epoch from (o.until - o.set_at)) / 60)), 0)::int
                   from public.fly_sleep_awake_override o where o.reason like 'wake:%'
                    and ((o.set_at at time zone 'America/New_York') - interval '3 hours 50 minutes')::date = v_night));
end $function$;

-- fly_wake_request  acl: postgres=X/postgres anon=X/postgres authenticated=X/postgres
CREATE OR REPLACE FUNCTION public.fly_wake_request()
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$ select public.fly_wake_apply(now(), false, 'hub') $function$;

revoke all on function public.fly_wake_apply(timestamptz, boolean, text) from public, anon, authenticated, service_role;
revoke all on function public.fly_wake_request() from public;
grant execute on function public.fly_wake_request() to anon, authenticated;
