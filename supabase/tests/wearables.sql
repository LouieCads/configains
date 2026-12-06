-- Run after all migrations in an isolated local Supabase/database. Rolls back fixtures.
begin;
insert into auth.users (id) values
  ('23000000-0000-0000-0000-000000000001'),
  ('23000000-0000-0000-0000-000000000002'),
  ('23000000-0000-0000-0000-000000000003');
insert into public.admin_profiles (id, display_name)
values ('23000000-0000-0000-0000-000000000001', 'Wearables admin');
insert into public.client_profiles (id, display_name) values
  ('23000000-0000-0000-0000-000000000002', 'Client A'),
  ('23000000-0000-0000-0000-000000000003', 'Client B');

-- Client B already has a device and a day of data, to check that Client A cannot touch them.
insert into public.wearable_connections (id, client_id, provider)
values ('23100000-0000-0000-0000-000000000003', '23000000-0000-0000-0000-000000000003', 'demo_watch');
insert into public.wearable_daily_metrics (client_id, source, recorded_on, steps, avg_heart_rate)
values ('23000000-0000-0000-0000-000000000003', 'demo_watch', current_date - 1, 7000, 66);

set local role authenticated;

do $$
begin
  perform set_config('request.jwt.claim.sub', '23000000-0000-0000-0000-000000000002', true);

  -- Client A connects a device with the default permissions.
  insert into public.wearable_connections (id, client_id, provider)
  values ('23100000-0000-0000-0000-000000000002', '23000000-0000-0000-0000-000000000002', 'demo_watch');
  if (select permissions from public.wearable_connections
      where id = '23100000-0000-0000-0000-000000000002') <> array['steps', 'sleep', 'heart_rate'] then
    raise exception 'The default permissions are not all three metrics';
  end if;

  -- A device can only be connected once, and not for someone else.
  begin
    insert into public.wearable_connections (client_id, provider)
    values ('23000000-0000-0000-0000-000000000002', 'demo_watch');
    raise exception 'The same device was connected twice';
  exception when unique_violation then null;
  end;
  begin
    insert into public.wearable_connections (client_id, provider)
    values ('23000000-0000-0000-0000-000000000003', 'demo_band');
    raise exception 'Client A connected a device for Client B';
  exception when insufficient_privilege then null;
  end;

  -- Unknown permissions and malformed provider ids are refused.
  begin
    insert into public.wearable_connections (client_id, provider, permissions)
    values ('23000000-0000-0000-0000-000000000002', 'demo_band', array['steps', 'location']);
    raise exception 'An unknown permission was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.wearable_connections (client_id, provider)
    values ('23000000-0000-0000-0000-000000000002', 'Bad Provider!');
    raise exception 'A malformed provider id was accepted';
  exception when check_violation then null;
  end;

  -- Client A changes what is shared, and only on their own connection.
  update public.wearable_connections set permissions = array['steps']
  where id = '23100000-0000-0000-0000-000000000002';
  if (select permissions from public.wearable_connections
      where id = '23100000-0000-0000-0000-000000000002') <> array['steps'] then
    raise exception 'Client A could not change their permissions';
  end if;
  update public.wearable_connections set permissions = array['steps']
  where id = '23100000-0000-0000-0000-000000000003';
  perform set_config('request.jwt.claim.sub', '23000000-0000-0000-0000-000000000003', true);
  if (select permissions from public.wearable_connections
      where id = '23100000-0000-0000-0000-000000000003') <> array['steps', 'sleep', 'heart_rate'] then
    raise exception 'Client A changed Client B''s permissions';
  end if;
  perform set_config('request.jwt.claim.sub', '23000000-0000-0000-0000-000000000002', true);

  -- Client A stores a day, and a later sync of the same day replaces it (an upsert, not a duplicate).
  insert into public.wearable_daily_metrics (client_id, source, recorded_on, steps, sleep_minutes, sleep_score)
  values ('23000000-0000-0000-0000-000000000002', 'demo_watch', current_date, 3000, 430, 81)
  on conflict (client_id, source, recorded_on) do update
    set steps = excluded.steps, sleep_minutes = excluded.sleep_minutes, sleep_score = excluded.sleep_score;
  insert into public.wearable_daily_metrics (client_id, source, recorded_on, steps, sleep_minutes, sleep_score)
  values ('23000000-0000-0000-0000-000000000002', 'demo_watch', current_date, 9500, 430, 81)
  on conflict (client_id, source, recorded_on) do update
    set steps = excluded.steps, sleep_minutes = excluded.sleep_minutes, sleep_score = excluded.sleep_score;
  if (select count(*) from public.wearable_daily_metrics) <> 1 then raise exception 'A re-sync made a duplicate row'; end if;
  if (select steps from public.wearable_daily_metrics) <> 9500 then raise exception 'A re-sync did not replace the step count'; end if;

  -- Another device on the same date is its own row.
  insert into public.wearable_daily_metrics (client_id, source, recorded_on, steps)
  values ('23000000-0000-0000-0000-000000000002', 'demo_band', current_date, 9000);
  if (select count(*) from public.wearable_daily_metrics) <> 2 then raise exception 'A second device did not get its own row'; end if;

  -- Client A cannot store data for Client B.
  begin
    insert into public.wearable_daily_metrics (client_id, source, recorded_on, steps)
    values ('23000000-0000-0000-0000-000000000003', 'demo_watch', current_date, 100);
    raise exception 'Client A stored data for Client B';
  exception when insufficient_privilege then null;
  end;

  -- Impossible figures, empty days and far-future dates are refused.
  begin
    insert into public.wearable_daily_metrics (client_id, source, recorded_on, steps)
    values ('23000000-0000-0000-0000-000000000002', 'garmin', current_date - 3, 999999);
    raise exception 'An impossible step count was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.wearable_daily_metrics (client_id, source, recorded_on, avg_heart_rate)
    values ('23000000-0000-0000-0000-000000000002', 'garmin', current_date - 3, 12);
    raise exception 'An impossible heart rate was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.wearable_daily_metrics (client_id, source, recorded_on)
    values ('23000000-0000-0000-0000-000000000002', 'garmin', current_date - 3);
    raise exception 'A day with no figures was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.wearable_daily_metrics (client_id, source, recorded_on, steps)
    values ('23000000-0000-0000-0000-000000000002', 'garmin', current_date + 30, 5000);
    raise exception 'A day far in the future was accepted';
  exception when check_violation then null;
  end;

  -- Client A sees only their own rows, never Client B's.
  if (select count(*) from public.wearable_connections) <> 1 then raise exception 'Client A can see other connections'; end if;
  if (select count(*) from public.wearable_daily_metrics where client_id <> auth.uid()) <> 0 then
    raise exception 'Client A can see other clients'' data';
  end if;

  -- Client A erases one device's data, and cannot erase Client B's.
  delete from public.wearable_daily_metrics where source = 'demo_band';
  if (select count(*) from public.wearable_daily_metrics) <> 1 then raise exception 'Client A could not delete their own data'; end if;
  delete from public.wearable_daily_metrics where client_id = '23000000-0000-0000-0000-000000000003';
  perform set_config('request.jwt.claim.sub', '23000000-0000-0000-0000-000000000003', true);
  if (select count(*) from public.wearable_daily_metrics) <> 1 then raise exception 'Client A deleted Client B''s data'; end if;
  perform set_config('request.jwt.claim.sub', '23000000-0000-0000-0000-000000000002', true);
end;
$$;

-- The coach reads every client's connections and data, and changes none of it.
do $$
begin
  perform set_config('request.jwt.claim.sub', '23000000-0000-0000-0000-000000000001', true);
  if (select count(*) from public.wearable_connections) <> 2 then raise exception 'Coach cannot read connections'; end if;
  if (select count(*) from public.wearable_daily_metrics) <> 2 then raise exception 'Coach cannot read wearable data'; end if;

  begin
    insert into public.wearable_daily_metrics (client_id, source, recorded_on, steps)
    values ('23000000-0000-0000-0000-000000000002', 'demo_watch', current_date - 5, 1);
    raise exception 'The coach wrote wearable data';
  exception when insufficient_privilege then null;
  end;
  update public.wearable_daily_metrics set steps = 1;
  delete from public.wearable_daily_metrics;
  delete from public.wearable_connections;
  if (select count(*) from public.wearable_daily_metrics where steps = 1) <> 0 then raise exception 'The coach changed wearable data'; end if;
  if (select count(*) from public.wearable_daily_metrics) <> 2 then raise exception 'The coach deleted wearable data'; end if;
  if (select count(*) from public.wearable_connections) <> 2 then raise exception 'The coach deleted connections'; end if;
end;
$$;

-- Signed-out visitors get nothing.
reset role;
set local role anon;
do $$
begin
  begin
    perform count(*) from public.wearable_daily_metrics;
    raise exception 'Anonymous visitors could read wearable data';
  exception when insufficient_privilege then null;
  end;
  begin
    perform count(*) from public.wearable_connections;
    raise exception 'Anonymous visitors could read connections';
  exception when insufficient_privilege then null;
  end;
end;
$$;
rollback;
select 'Wearable data is client-scoped, upserted per device and day, validated, and read-only for the coach' as result;
