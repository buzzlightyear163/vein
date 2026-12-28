-- VEIN's server. Everything private sits in schema "vein"; the page can only call the two public functions at the end.
create schema if not exists vein;
revoke all on schema vein from public, anon, authenticated;

create table vein.config (key text primary key, val text not null);
insert into vein.config values ('target_bits', '26'), ('cap', '0.05'), ('rpc', 'https://api.mainnet-beta.solana.com');
create table vein.rounds (blockhash text primary key, slot bigint not null, at timestamptz not null default now());
create index on vein.rounds (at desc);
create table vein.requests (id bigint primary key, at timestamptz not null default now());
create table vein.proofs (digest bytea primary key, at timestamptz not null default now());
create index on vein.proofs (at);
create table vein.miners (day date, address text, score bigint not null, proofs int not null, last timestamptz not null default now(), primary key (day, address));
create index on vein.miners (day, score desc);
create table vein.hits (who text, minute timestamptz, n int not null, primary key (who, minute));
alter table vein.config enable row level security;
alter table vein.rounds enable row level security;
alter table vein.requests enable row level security;
alter table vein.proofs enable row level security;
alter table vein.miners enable row level security;
alter table vein.hits enable row level security;

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Runs every 10 seconds: picks up Solana's answer to the last question, then asks again when the round is getting old.
create function vein.tick() returns void language plpgsql security definer set search_path = '' as $$
declare r record; j jsonb;
begin
  for r in select q.id, h.status_code, h.content from vein.requests q join net._http_response h on h.id = q.id loop
    if r.status_code = 200 then
      begin
        j := r.content::jsonb;
        if j #>> '{result,value,blockhash}' is not null then
          insert into vein.rounds (blockhash, slot) values (j #>> '{result,value,blockhash}', (j #>> '{result,context,slot}')::bigint) on conflict do nothing;
        end if;
      exception when others then null;
      end;
    end if;
    delete from vein.requests where id = r.id;
  end loop;
  delete from vein.requests where at < now() - interval '30 seconds';
  if not exists (select 1 from vein.rounds where at > now() - interval '20 seconds') then
    insert into vein.requests (id) select net.http_post(
      url := (select val from vein.config where key = 'rpc'),
      headers := '{"content-type":"application/json"}'::jsonb,
      body := '{"jsonrpc":"2.0","id":1,"method":"getLatestBlockhash","params":[{"commitment":"confirmed"}]}'::jsonb,
      timeout_milliseconds := 8000);
  end if;
  delete from vein.rounds where at < now() - interval '10 minutes';
  delete from vein.proofs where at < now() - interval '15 minutes';
  delete from vein.hits where minute < now() - interval '5 minutes';
end $$;

-- The current round, the target and a day's top 50 with each wallet's share of the fees.
create function public.vein_state(p_day date default null) returns jsonb language sql stable security definer set search_path = '' as $$
  with d as (select coalesce(p_day, (now() at time zone 'utc')::date) as day),
  top as (select m.address, m.score, m.proofs from vein.miners m, d where m.day = d.day order by m.score desc, m.last limit 50),
  t as (select sum(score)::numeric as total from top), c as (select val::numeric as cap from vein.config where key = 'cap')
  select jsonb_build_object(
    'day', (select day from d),
    'targetBits', (select val::int from vein.config where key = 'target_bits'),
    'round', (select jsonb_build_object('blockhash', blockhash, 'slot', slot) from vein.rounds where at > now() - interval '90 seconds' order by at desc limit 1),
    'cap', (select cap from c),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('address', address, 'score', score, 'proofs', proofs,
      'share', round(least((select cap from c), score / (select total from t)), 6)) order by score desc) from top), '[]'::jsonb));
$$;

-- Hashes a proof again and counts it once. Same bytes as the Blood kernel: "vein1:" blockhash ":" address ":" nonce (lo, hi little-endian).
create function public.vein_submit(p_address text, p_blockhash text, p_hi bigint, p_lo bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
declare n bytea := '\x0000000000000000'; d bytea; bits int := 0; b int; target int; pts bigint; hdr json; who text; used int;
  today date := (now() at time zone 'utc')::date;
begin
  if p_address is null or p_address !~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$' then return '{"ok":false,"reason":"bad address"}'; end if;
  if p_hi is null or p_lo is null or p_hi not between 0 and 4294967295 or p_lo not between 0 and 4294967295 then return '{"ok":false,"reason":"bad nonce"}'; end if;
  hdr := nullif(current_setting('request.headers', true), '')::json;
  who := md5(coalesce(hdr ->> 'cf-connecting-ip', split_part(hdr ->> 'x-forwarded-for', ',', 1), 'none'));
  insert into vein.hits values (who, date_trunc('minute', now()), 1)
    on conflict on constraint hits_pkey do update set n = vein.hits.n + 1 returning vein.hits.n into used;
  if used > 60 then return '{"ok":false,"reason":"too fast"}'; end if;
  if not exists (select 1 from vein.rounds r where r.blockhash = p_blockhash and r.at > now() - interval '2 minutes') then return '{"ok":false,"reason":"round over"}'; end if;
  for i in 0..3 loop
    n := set_byte(n, i, ((p_lo >> (8 * i)) & 255)::int);
    n := set_byte(n, 4 + i, ((p_hi >> (8 * i)) & 255)::int);
  end loop;
  d := sha256(convert_to('vein1:' || p_blockhash || ':' || p_address || ':', 'UTF8') || n);
  for i in 0..31 loop
    b := get_byte(d, i);
    if b = 0 then bits := bits + 8; continue; end if;
    while b < 128 loop bits := bits + 1; b := b * 2; end loop;
    exit;
  end loop;
  select val::int into target from vein.config where key = 'target_bits';
  if bits < target then return '{"ok":false,"reason":"too few bits"}'; end if;
  insert into vein.proofs (digest) values (d) on conflict do nothing;
  if not found then return '{"ok":false,"reason":"already counted"}'; end if;
  pts := (2 ^ least(bits - target, 20))::bigint;
  insert into vein.miners values (today, p_address, pts, 1)
    on conflict on constraint miners_pkey do update set score = vein.miners.score + excluded.score, proofs = vein.miners.proofs + 1, last = now();
  return jsonb_build_object('ok', true, 'stored', true, 'bits', bits, 'score', pts);
end $$;

revoke all on all functions in schema vein from public, anon, authenticated;
revoke all on function public.vein_state(date), public.vein_submit(text, text, bigint, bigint) from public;
grant execute on function public.vein_state(date), public.vein_submit(text, text, bigint, bigint) to anon, authenticated;

select cron.schedule('vein-tick', '10 seconds', 'select vein.tick()');
select cron.schedule('vein-cron-log', '17 * * * *', $$delete from cron.job_run_details where end_time < now() - interval '2 hours'$$);
