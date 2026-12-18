create table public.web_push_deliveries (
  delivery_key text primary key,
  state text not null check (state in ('pending', 'sent', 'expired')),
  lease_token uuid,
  lease_until timestamptz not null default now(),
  attempts integer not null default 0,
  expires_at timestamptz not null
);
create index web_push_deliveries_expiry on public.web_push_deliveries (expires_at);

create table public.web_push_disabled_devices (
  device_key text primary key,
  disabled_at timestamptz not null default now()
);

alter table public.web_push_deliveries enable row level security;
alter table public.web_push_disabled_devices enable row level security;
revoke all on public.web_push_deliveries, public.web_push_disabled_devices from public, anon, authenticated;

create function public.claim_web_push(p_key text, p_device text, p_expires timestamptz) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  claim uuid := pg_catalog.gen_random_uuid();
  acquired uuid;
begin
  if p_expires <= now() or exists (
    select 1 from public.web_push_disabled_devices where device_key = p_device
  ) then
    return null;
  end if;
  insert into public.web_push_deliveries (delivery_key, state, lease_token, lease_until, expires_at, attempts)
  values (p_key, 'pending', claim, now() + interval '2 minutes', p_expires, 1)
  on conflict (delivery_key) do update set
    lease_token = claim,
    lease_until = now() + interval '2 minutes',
    expires_at = p_expires,
    attempts = case when web_push_deliveries.expires_at <= now() then 1
                     else web_push_deliveries.attempts + 1 end
  where web_push_deliveries.state = 'pending'
    and web_push_deliveries.lease_until <= now()
    and (web_push_deliveries.attempts < 5 or web_push_deliveries.expires_at <= now())
  returning lease_token into acquired;
  return acquired;
end;
$$;

create function public.finish_web_push(p_key text, p_claim uuid, p_device text, p_outcome text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_outcome not in ('sent', 'expired', 'retry', 'disabled') then
    raise exception 'INVALID_OUTCOME';
  end if;
  update public.web_push_deliveries
  set state = case when p_outcome = 'retry' then 'pending'
                   when p_outcome = 'sent' then 'sent' else 'expired' end,
      lease_token = null,
      lease_until = now() + interval '5 minutes'
  where delivery_key = p_key and lease_token = p_claim and state = 'pending';

  if found and p_outcome = 'disabled' then
    insert into public.web_push_disabled_devices (device_key) values (p_device)
    on conflict do nothing;
  end if;
end;
$$;

create function public.clean_web_push_deliveries() returns void
language sql security definer set search_path = ''
as $$
  delete from public.web_push_deliveries where expires_at < now() - interval '30 days';
$$;

revoke all on function public.claim_web_push(text, text, timestamptz),
  public.finish_web_push(text, uuid, text, text), public.clean_web_push_deliveries()
  from public, anon, authenticated;
grant execute on function public.claim_web_push(text, text, timestamptz),
  public.finish_web_push(text, uuid, text, text), public.clean_web_push_deliveries()
  to service_role;
