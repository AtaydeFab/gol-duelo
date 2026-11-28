-- Gol Duelo: esquema inicial.
-- Regla de oro: los clientes (anon / authenticated) solo LEEN sus propios datos.
-- Toda recompensa, compra o cambio de saldo pasa por el servidor de juego con la
-- service_role key, usando la función gd_apply (atómica e idempotente).


-- ---------------------------------------------------------------------------
-- Perfiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Jugador' check (char_length(display_name) between 1 and 16),
  country char(2) check (country ~ '^[A-Z]{2}$'),
  friend_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  trophies integer not null default 0 check (trophies >= 0),
  best_trophies integer not null default 0 check (best_trophies >= 0),
  coins integer not null default 0 check (coins >= 0),
  gems integer not null default 0 check (gems >= 0),
  wins integer not null default 0 check (wins >= 0),
  losses integer not null default 0 check (losses >= 0),
  draws integer not null default 0 check (draws >= 0),
  selected_character text not null default 'rayo',
  equipped jsonb not null default '{}'::jsonb,
  no_ads boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_trophies_idx on public.profiles (trophies desc);
create index profiles_country_trophies_idx on public.profiles (country, trophies desc);

-- Personajes desbloqueados, nivel y cartas acumuladas.
create table public.characters (
  user_id uuid not null references public.profiles (id) on delete cascade,
  character_id text not null,
  level integer not null default 1 check (level between 1 and 10),
  cards integer not null default 0 check (cards >= 0),
  primary key (user_id, character_id)
);

-- Cosméticos (trajes, balones, celebraciones, estelas). Solo visuales.
create table public.inventory (
  user_id uuid not null references public.profiles (id) on delete cascade,
  item_id text not null,
  source text not null default 'unknown',
  acquired_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

-- Cofres: 4 ranuras. locked → unlocking (con unlock_at) → se abren al vencer.
create table public.chests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null,
  slot smallint not null check (slot between 0 and 3),
  state text not null default 'locked' check (state in ('locked', 'unlocking')),
  unlock_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, slot)
);

-- Historial de trofeos por partido (también evita contar dos veces el mismo partido).
create table public.trophies (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  match_id text not null,
  delta integer not null,
  total integer not null check (total >= 0),
  result text not null check (result in ('win', 'loss', 'draw')),
  created_at timestamptz not null default now(),
  unique (user_id, match_id)
);

-- Pase de temporada.
create table public.season_pass (
  user_id uuid not null references public.profiles (id) on delete cascade,
  season_id text not null,
  xp integer not null default 0 check (xp >= 0),
  premium boolean not null default false,
  claimed_free integer[] not null default '{}',
  claimed_premium integer[] not null default '{}',
  primary key (user_id, season_id)
);

-- Misiones diarias y semanales. period_key = '2026-11-28' o '2026-W48'.
create table public.missions (
  user_id uuid not null references public.profiles (id) on delete cascade,
  mission_id text not null,
  period_key text not null,
  progress integer not null default 0 check (progress >= 0),
  claimed boolean not null default false,
  primary key (user_id, mission_id, period_key)
);

-- Amigos: una fila por solicitud. status pending → accepted.
create table public.friends (
  user_id uuid not null references public.profiles (id) on delete cascade,
  friend_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);

-- Compras de Google Play validadas por el servidor.
create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  product_id text not null,
  purchase_token text not null unique,
  order_id text,
  state text not null default 'granted' check (state in ('granted', 'refunded')),
  raw jsonb,
  created_at timestamptz not null default now()
);

-- Operaciones ya aplicadas (idempotencia: la misma operación nunca se aplica dos veces).
create table public.ledger (
  user_id uuid not null references public.profiles (id) on delete cascade,
  op_id text not null,
  kind text not null,
  delta jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, op_id)
);

-- Eventos básicos de analítica (los inserta el servidor).
create table public.events (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles (id) on delete set null,
  name text not null,
  props jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Ranking (solo columnas públicas)
-- ---------------------------------------------------------------------------
create view public.leaderboard
with (security_invoker = false) as
select
  p.id as user_id,
  p.display_name,
  p.country,
  p.trophies,
  p.selected_character,
  rank() over (order by p.trophies desc, p.created_at asc) as global_rank,
  rank() over (partition by p.country order by p.trophies desc, p.created_at asc) as country_rank
from public.profiles p;

-- ---------------------------------------------------------------------------
-- Alta automática del perfil al crear el usuario (anónimo o Google)
-- ---------------------------------------------------------------------------
create function public.gd_handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, 'Jugador' || lpad((floor(random() * 10000))::int::text, 4, '0'));
  insert into public.characters (user_id, character_id, level, cards) values (new.id, 'rayo', 1, 0);
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.gd_handle_new_user();

create function public.gd_touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_touch before update on public.profiles
for each row execute function public.gd_touch_updated_at();

-- ---------------------------------------------------------------------------
-- gd_apply: aplica un cambio atómico e idempotente calculado por el servidor.
--
-- p_delta admite (todo opcional):
--   coins, gems, trophies (enteros, pueden ser negativos; los CHECK impiden saldos < 0)
--   expect_trophies          → falla si los trofeos actuales no coinciden
--   match: {match_id, result} → registra la fila en trophies
--   stats: {wins, losses, draws}
--   characters: [{id, cards, level_from, level_to}]   (level_from obligatorio si cambia el nivel)
--   items: ["item_id", ...]  (cosméticos nuevos; falla si ya lo tiene)
--   chest_add: {type, slot}
--   chest_unlock: {id, unlock_at}
--   chest_remove: {id, require_ready}   (require_ready: unlock_at <= now())
--   pass: {season_id, xp, premium, claim_free, claim_premium}
--   missions: [{id, period, progress, claim}]
--   profile: {no_ads, selected_character, equipped}
--   purchase: {product_id, token, order_id, raw}
-- ---------------------------------------------------------------------------
create function public.gd_apply(p_user uuid, p_op_id text, p_kind text, p_delta jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_profile public.profiles;
  v_item text;
  v_ch jsonb;
  v_ms jsonb;
  v_rows integer;
  v_pass jsonb;
  v_total integer;
begin
  -- Idempotencia: si la operación ya existe, no se repite.
  begin
    insert into public.ledger (user_id, op_id, kind, delta) values (p_user, p_op_id, p_kind, p_delta);
  exception when unique_violation then
    return jsonb_build_object('applied', false, 'reason', 'duplicate');
  end;

  select * into v_profile from public.profiles where id = p_user for update;
  if not found then
    raise exception 'perfil inexistente' using errcode = 'P0002';
  end if;

  if p_delta ? 'expect_trophies' and v_profile.trophies <> (p_delta ->> 'expect_trophies')::int then
    raise exception 'conflicto de trofeos' using errcode = '40001';
  end if;

  v_total := greatest(0, v_profile.trophies + coalesce((p_delta ->> 'trophies')::int, 0));

  update public.profiles set
    coins = coins + coalesce((p_delta ->> 'coins')::int, 0),
    gems = gems + coalesce((p_delta ->> 'gems')::int, 0),
    trophies = v_total,
    best_trophies = greatest(best_trophies, v_total),
    wins = wins + coalesce((p_delta #>> '{stats,wins}')::int, 0),
    losses = losses + coalesce((p_delta #>> '{stats,losses}')::int, 0),
    draws = draws + coalesce((p_delta #>> '{stats,draws}')::int, 0),
    no_ads = coalesce((p_delta #>> '{profile,no_ads}')::boolean, no_ads),
    selected_character = coalesce(p_delta #>> '{profile,selected_character}', selected_character),
    equipped = case when p_delta #> '{profile,equipped}' is not null then equipped || (p_delta #> '{profile,equipped}') else equipped end
  where id = p_user;

  if p_delta ? 'match' then
    insert into public.trophies (user_id, match_id, delta, total, result)
    values (p_user, p_delta #>> '{match,match_id}', coalesce((p_delta ->> 'trophies')::int, 0), v_total, p_delta #>> '{match,result}');
  end if;

  for v_ch in select * from jsonb_array_elements(coalesce(p_delta -> 'characters', '[]'::jsonb)) loop
    insert into public.characters (user_id, character_id, level, cards)
    values (p_user, v_ch ->> 'id', 1, 0)
    on conflict (user_id, character_id) do nothing;
    update public.characters set
      cards = cards + coalesce((v_ch ->> 'cards')::int, 0),
      level = coalesce((v_ch ->> 'level_to')::int, level)
    where user_id = p_user and character_id = v_ch ->> 'id'
      and (v_ch ->> 'level_from' is null or level = (v_ch ->> 'level_from')::int);
    get diagnostics v_rows = row_count;
    if v_rows = 0 then
      raise exception 'conflicto de nivel de personaje' using errcode = '40001';
    end if;
  end loop;

  for v_item in select * from jsonb_array_elements_text(coalesce(p_delta -> 'items', '[]'::jsonb)) loop
    insert into public.inventory (user_id, item_id, source) values (p_user, v_item, p_kind);
  end loop;

  if p_delta ? 'chest_add' then
    insert into public.chests (user_id, type, slot)
    values (p_user, p_delta #>> '{chest_add,type}', (p_delta #>> '{chest_add,slot}')::smallint);
  end if;

  if p_delta ? 'chest_unlock' then
    update public.chests set state = 'unlocking', unlock_at = (p_delta #>> '{chest_unlock,unlock_at}')::timestamptz
    where id = (p_delta #>> '{chest_unlock,id}')::uuid and user_id = p_user and state = 'locked';
    get diagnostics v_rows = row_count;
    if v_rows = 0 then
      raise exception 'cofre no disponible' using errcode = '40001';
    end if;
  end if;

  if p_delta ? 'chest_remove' then
    delete from public.chests
    where id = (p_delta #>> '{chest_remove,id}')::uuid and user_id = p_user
      and (coalesce((p_delta #>> '{chest_remove,require_ready}')::boolean, false) = false
           or (state = 'unlocking' and unlock_at <= now()));
    get diagnostics v_rows = row_count;
    if v_rows = 0 then
      raise exception 'cofre no disponible' using errcode = '40001';
    end if;
  end if;

  if p_delta ? 'pass' then
    v_pass := p_delta -> 'pass';
    insert into public.season_pass (user_id, season_id) values (p_user, v_pass ->> 'season_id')
    on conflict (user_id, season_id) do nothing;
    update public.season_pass set
      xp = xp + coalesce((v_pass ->> 'xp')::int, 0),
      premium = premium or coalesce((v_pass ->> 'premium')::boolean, false),
      claimed_free = case when v_pass ? 'claim_free' then claimed_free || (v_pass ->> 'claim_free')::int else claimed_free end,
      claimed_premium = case when v_pass ? 'claim_premium' then claimed_premium || (v_pass ->> 'claim_premium')::int else claimed_premium end
    where user_id = p_user and season_id = v_pass ->> 'season_id'
      and not (v_pass ? 'claim_free' and (v_pass ->> 'claim_free')::int = any (claimed_free))
      and not (v_pass ? 'claim_premium' and (v_pass ->> 'claim_premium')::int = any (claimed_premium))
      and not (v_pass ? 'claim_premium' and not premium);
    get diagnostics v_rows = row_count;
    if v_rows = 0 then
      raise exception 'recompensa del pase no disponible' using errcode = '40001';
    end if;
  end if;

  for v_ms in select * from jsonb_array_elements(coalesce(p_delta -> 'missions', '[]'::jsonb)) loop
    insert into public.missions (user_id, mission_id, period_key) values (p_user, v_ms ->> 'id', v_ms ->> 'period')
    on conflict do nothing;
    update public.missions set
      progress = progress + coalesce((v_ms ->> 'progress')::int, 0),
      claimed = claimed or coalesce((v_ms ->> 'claim')::boolean, false)
    where user_id = p_user and mission_id = v_ms ->> 'id' and period_key = v_ms ->> 'period'
      and not (coalesce((v_ms ->> 'claim')::boolean, false) and claimed);
    get diagnostics v_rows = row_count;
    if v_rows = 0 then
      raise exception 'misión ya reclamada' using errcode = '40001';
    end if;
  end loop;

  if p_delta ? 'purchase' then
    insert into public.purchases (user_id, product_id, purchase_token, order_id, raw)
    values (p_user, p_delta #>> '{purchase,product_id}', p_delta #>> '{purchase,token}', p_delta #>> '{purchase,order_id}', p_delta #> '{purchase,raw}');
  end if;

  return jsonb_build_object('applied', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Seguridad: RLS y permisos
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.characters enable row level security;
alter table public.inventory enable row level security;
alter table public.chests enable row level security;
alter table public.trophies enable row level security;
alter table public.season_pass enable row level security;
alter table public.missions enable row level security;
alter table public.friends enable row level security;
alter table public.purchases enable row level security;
alter table public.ledger enable row level security;
alter table public.events enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke all on function public.gd_apply(uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.gd_handle_new_user() from public, anon, authenticated;
grant execute on function public.gd_apply(uuid, text, text, jsonb) to service_role;
grant all on all tables in schema public to service_role;

-- Lectura de los datos propios.
grant select on public.profiles, public.characters, public.inventory, public.chests, public.trophies,
  public.season_pass, public.missions, public.purchases to authenticated;

create policy "perfil propio" on public.profiles for select to authenticated using (id = auth.uid());
create policy "personajes propios" on public.characters for select to authenticated using (user_id = auth.uid());
create policy "inventario propio" on public.inventory for select to authenticated using (user_id = auth.uid());
create policy "cofres propios" on public.chests for select to authenticated using (user_id = auth.uid());
create policy "trofeos propios" on public.trophies for select to authenticated using (user_id = auth.uid());
create policy "pase propio" on public.season_pass for select to authenticated using (user_id = auth.uid());
create policy "misiones propias" on public.missions for select to authenticated using (user_id = auth.uid());
create policy "compras propias" on public.purchases for select to authenticated using (user_id = auth.uid());

-- Solo nombre y país son editables por el propio jugador.
grant update (display_name, country) on public.profiles to authenticated;
create policy "editar perfil propio" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Amigos: ver las filas propias, enviar solicitudes propias, aceptar las recibidas, borrar las propias.
grant select, insert, delete on public.friends to authenticated;
grant update (status) on public.friends to authenticated;
create policy "ver amistades" on public.friends for select to authenticated
  using (user_id = auth.uid() or friend_id = auth.uid());
create policy "pedir amistad" on public.friends for insert to authenticated
  with check (user_id = auth.uid() and status = 'pending');
create policy "aceptar amistad" on public.friends for update to authenticated
  using (friend_id = auth.uid()) with check (friend_id = auth.uid() and status = 'accepted');
create policy "borrar amistad" on public.friends for delete to authenticated
  using (user_id = auth.uid() or friend_id = auth.uid());

-- Ranking público (solo columnas públicas).
grant select on public.leaderboard to anon, authenticated;

-- Buscar a un jugador por su código de amigo sin exponer el resto del perfil.
create function public.gd_find_by_friend_code(p_code text)
returns table (user_id uuid, display_name text, country char(2), trophies integer)
language sql security definer set search_path = public stable as $$
  select id, display_name, country, trophies from public.profiles where friend_code = upper(p_code) limit 1;
$$;
revoke all on function public.gd_find_by_friend_code(text) from public, anon;
grant execute on function public.gd_find_by_friend_code(text) to authenticated, service_role;

-- Lista de amigos con datos públicos.
create function public.gd_my_friends()
returns table (friend_id uuid, display_name text, country char(2), trophies integer, status text, incoming boolean)
language sql security definer set search_path = public stable as $$
  select case when f.user_id = auth.uid() then f.friend_id else f.user_id end,
         p.display_name, p.country, p.trophies, f.status, f.friend_id = auth.uid()
  from public.friends f
  join public.profiles p on p.id = case when f.user_id = auth.uid() then f.friend_id else f.user_id end
  where f.user_id = auth.uid() or f.friend_id = auth.uid();
$$;
revoke all on function public.gd_my_friends() from public, anon;
grant execute on function public.gd_my_friends() to authenticated;
