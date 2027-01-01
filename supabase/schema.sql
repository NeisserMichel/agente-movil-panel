-- ============================================================================
-- AGENTE MÓVIL PERÚ E.I.R.L. — PANEL WEB INTERNO B2B (MESA DE OPERACIONES)
-- Esquema completo para Supabase (PostgreSQL + RLS + RPC + Storage + Realtime)
-- Seguro de re-ejecutar sin borrar datos existentes.
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. PERFILES DE USUARIO (admin = Neisser, operator = Keyla, agent = Bodega/Farmacia)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  full_name text not null default '',
  role text not null default 'agent' check (role in ('admin', 'operator', 'agent')),
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Trigger automático al registrarse un usuario en Supabase Auth
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    lower(new.email),
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    'agent'
  )
  on conflict (id) do nothing;

  -- Si ya existe un agente pre-creado con este correo, vincularlo automáticamente
  update public.agents
  set profile_id = new.id, updated_at = now()
  where lower(owner_email) = lower(new.email) and profile_id is null;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. AGENTES AFILIADOS (Bodegas / Farmacias Multired BN)
create table if not exists public.agents (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles(id) on delete set null,
  code text unique not null,
  business_name text not null,
  owner_name text not null,
  owner_dni text not null check (char_length(owner_dni) = 8),
  owner_email text unique not null,
  district text not null,
  commission_rate numeric(6,4) not null default 0.0030 check (commission_rate between 0.0010 and 0.0200),
  daily_limit numeric(12,2) not null default 2000.00 check (daily_limit > 0),
  credit_tier int not null default 1 check (credit_tier in (1, 2, 3)),
  previous_day_due numeric(12,2) not null default 0.00,
  today_used numeric(12,2) not null default 0.00,
  is_blocked boolean not null default false,
  block_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. OPERACIONES (Depósitos, Retiros, Pagos de servicios)
create table if not exists public.operations (
  id bigserial primary key,
  agent_id uuid not null references public.agents(id) on delete restrict,
  op_type text not null check (op_type in ('deposito', 'retiro', 'pago_servicio')),
  dest_bank text not null check (length(trim(dest_bank)) > 0),
  account_number text not null,
  recipient_name text not null,
  amount numeric(12,2) not null check (amount > 0 and amount <= 10000),
  commission_rate numeric(6,4) not null,
  commission_amount numeric(12,2) not null,
  total_to_settle numeric(12,2) not null,
  status text not null default 'pendiente' check (status in ('pendiente', 'en_proceso', 'completado', 'rechazado')),
  voucher_path text,
  notes text,
  processed_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

-- 4. LIQUIDACIONES / ABONOS BN Y PENALIDADES
create table if not exists public.settlements (
  id bigserial primary key,
  agent_id uuid not null references public.agents(id) on delete restrict,
  kind text not null check (kind in ('abono_bn', 'penalidad_retraso', 'ajuste_admin')),
  amount numeric(12,2) not null check (amount > 0),
  bn_operation_code text,
  voucher_path text,
  status text not null default 'pendiente' check (status in ('pendiente', 'aprobado', 'rechazado')),
  notes text,
  reviewed_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

-- 5. CONFIGURACIÓN GLOBAL
create table if not exists public.settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

insert into public.settings (key, value) values
  ('working_capital', '50000.00'),
  ('bank_daily_limit_bcp', '30000.00'),
  ('bank_daily_limit_bbva', '30000.00'),
  ('bank_daily_limit_interbank', '30000.00'),
  ('bank_daily_limit_scotiabank', '30000.00')
on conflict (key) do nothing;

-- ============================================================================
-- PERMISOS BASE Y RLS (Seguridad por fila)
-- ============================================================================
grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.agents, public.operations, public.settlements, public.settings to authenticated;

alter table public.profiles enable row level security;
alter table public.agents enable row level security;
alter table public.operations enable row level security;
alter table public.settlements enable row level security;
alter table public.settings enable row level security;

create or replace function public.current_role()
returns text language sql stable security definer as $$
  select role from public.profiles where id = auth.uid();
$$;

drop policy if exists "profiles_read" on public.profiles;
create policy "profiles_read" on public.profiles for select
  using (id = auth.uid() or public.current_role() in ('admin', 'operator'));

drop policy if exists "agents_read" on public.agents;
create policy "agents_read" on public.agents for select
  using (profile_id = auth.uid() or public.current_role() in ('admin', 'operator'));

drop policy if exists "operations_read" on public.operations;
create policy "operations_read" on public.operations for select
  using (
    public.current_role() in ('admin', 'operator')
    or agent_id in (select id from public.agents where profile_id = auth.uid())
  );

drop policy if exists "settlements_read" on public.settlements;
create policy "settlements_read" on public.settlements for select
  using (
    public.current_role() in ('admin', 'operator')
    or agent_id in (select id from public.agents where profile_id = auth.uid())
  );

drop policy if exists "settings_read" on public.settings;
create policy "settings_read" on public.settings for select
  using (public.current_role() in ('admin', 'operator'));

-- ============================================================================
-- STORAGE PRIVADO PARA VOUCHERS
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('vouchers', 'vouchers', false)
on conflict (id) do nothing;

drop policy if exists "vouchers_upload" on storage.objects;
create policy "vouchers_upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'vouchers');

drop policy if exists "vouchers_read" on storage.objects;
create policy "vouchers_read" on storage.objects for select to authenticated
  using (bucket_id = 'vouchers');

-- ============================================================================
-- REALTIME (Actualización en vivo para Keyla y Agentes)
-- ============================================================================
do $$
begin
  alter publication supabase_realtime add table public.operations;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.agents;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.settlements;
exception when duplicate_object then null;
end $$;

-- ============================================================================
-- FUNCIONES RPC ATÓMICAS
-- ============================================================================

-- 1. Crear pedido (Agente BN)
create or replace function public.create_operation(
  p_op_type text,
  p_dest_bank text,
  p_account_number text,
  p_recipient_name text,
  p_amount numeric,
  p_notes text default null
) returns public.operations
language plpgsql security definer as $$
declare
  v_agent public.agents;
  v_comm numeric(12,2);
  v_settle numeric(12,2);
  v_op public.operations;
begin
  select * into v_agent from public.agents where profile_id = auth.uid() for update;
  if not found then raise exception 'AGENTE_NO_VINCULADO'; end if;
  if v_agent.is_blocked then
    raise exception 'AGENTE_BLOQUEADO: %', coalesce(v_agent.block_reason, 'Liquida tu saldo vencido.');
  end if;
  if p_op_type in ('deposito', 'pago_servicio') and (v_agent.today_used + p_amount) > v_agent.daily_limit then
    raise exception 'TOPE_DIARIO_EXCEDIDO: Disponible S/ %', (v_agent.daily_limit - v_agent.today_used);
  end if;

  v_comm := round(p_amount * v_agent.commission_rate, 2);
  v_settle := case when p_op_type = 'retiro' then -round(p_amount - v_comm, 2) else round(p_amount + v_comm, 2) end;

  insert into public.operations (
    agent_id, op_type, dest_bank, account_number, recipient_name,
    amount, commission_rate, commission_amount, total_to_settle, voucher_path, notes
  ) values (
    v_agent.id, p_op_type, p_dest_bank, trim(p_account_number), upper(trim(p_recipient_name)),
    p_amount, v_agent.commission_rate, v_comm, v_settle,
    case when p_notes like 'VOUCHER:%' then substring(p_notes from 9) else null end,
    p_notes
  ) returning * into v_op;

  return v_op;
end;
$$;

-- 2. Completar operación (Keyla / Neisser)
create or replace function public.complete_operation(
  p_operation_id bigint,
  p_voucher_path text default null
) returns public.operations
language plpgsql security definer as $$
declare
  v_op public.operations;
begin
  if public.current_role() not in ('admin', 'operator') then
    raise exception 'SOLO_OPERADOR_O_ADMIN';
  end if;

  select * into v_op from public.operations where id = p_operation_id for update;
  if not found or v_op.status not in ('pendiente', 'en_proceso') then
    raise exception 'OPERACION_NO_DISPONIBLE';
  end if;

  update public.operations
  set status = 'completado',
      voucher_path = coalesce(p_voucher_path, voucher_path),
      processed_by = auth.uid(),
      completed_at = now()
  where id = p_operation_id
  returning * into v_op;

  if v_op.op_type in ('deposito', 'pago_servicio') then
    update public.agents set today_used = today_used + v_op.total_to_settle, updated_at = now() where id = v_op.agent_id;
  else
    update public.agents set today_used = greatest(0, today_used + v_op.total_to_settle), updated_at = now() where id = v_op.agent_id;
  end if;

  return v_op;
end;
$$;

-- 2b. Rechazar operación / No llegó el dinero (Keyla / Neisser)
create or replace function public.reject_operation(
  p_operation_id bigint,
  p_reason text default 'No llegó el dinero'
) returns public.operations
language plpgsql security definer as $$
declare
  v_op public.operations;
begin
  if public.current_role() not in ('admin', 'operator') then
    raise exception 'SOLO_OPERADOR_O_ADMIN';
  end if;

  select * into v_op from public.operations where id = p_operation_id for update;
  if not found or v_op.status not in ('pendiente', 'en_proceso') then
    raise exception 'OPERACION_NO_DISPONIBLE';
  end if;

  update public.operations
  set status = 'rechazado',
      notes = coalesce(p_reason, notes),
      processed_by = auth.uid(),
      completed_at = now()
  where id = p_operation_id
  returning * into v_op;

  return v_op;
end;
$$;

-- 3. Reportar abono BN (Agente)
create or replace function public.report_settlement(
  p_amount numeric,
  p_bn_code text default null,
  p_voucher_path text default null
) returns public.settlements
language plpgsql security definer as $$
declare
  v_agent public.agents;
  v_set public.settlements;
begin
  select * into v_agent from public.agents where profile_id = auth.uid();
  if not found then raise exception 'AGENTE_NO_VINCULADO'; end if;

  insert into public.settlements (agent_id, kind, amount, bn_operation_code, voucher_path, status)
  values (v_agent.id, 'abono_bn', p_amount, p_bn_code, p_voucher_path, 'pendiente')
  returning * into v_set;

  return v_set;
end;
$$;

-- 4. Confirmar abono BN directo (Keyla / Neisser)
create or replace function public.confirm_agent_deposit(
  p_agent_id uuid,
  p_amount numeric,
  p_notes text default 'Abono BN verificado'
) returns public.agents
language plpgsql security definer as $$
declare
  v_agent public.agents;
  v_rem numeric(12,2);
begin
  if public.current_role() not in ('admin', 'operator') then
    raise exception 'SOLO_OPERADOR_O_ADMIN';
  end if;

  select * into v_agent from public.agents where id = p_agent_id for update;
  if not found then raise exception 'AGENTE_NO_ENCONTRADO'; end if;

  insert into public.settlements (agent_id, kind, amount, status, notes, reviewed_by, reviewed_at)
  values (p_agent_id, 'abono_bn', p_amount, 'aprobado', p_notes, auth.uid(), now());

  v_rem := p_amount;
  if v_agent.previous_day_due >= v_rem then
    v_agent.previous_day_due := v_agent.previous_day_due - v_rem;
  else
    v_rem := v_rem - v_agent.previous_day_due;
    v_agent.previous_day_due := 0;
    v_agent.today_used := greatest(0, v_agent.today_used - v_rem);
  end if;

  update public.agents
  set previous_day_due = v_agent.previous_day_due,
      today_used = v_agent.today_used,
      is_blocked = case when v_agent.previous_day_due = 0 then false else is_blocked end,
      block_reason = case when v_agent.previous_day_due = 0 then null else block_reason end,
      updated_at = now()
  where id = p_agent_id
  returning * into v_agent;

  return v_agent;
end;
$$;

-- 5. Corte 12:01 p. m. (bloquea agente + recarga comisión)
create or replace function public.apply_noon_penalty(p_agent_id uuid)
returns public.agents
language plpgsql security definer as $$
declare
  v_agent public.agents;
  v_penalty numeric(12,2);
begin
  if public.current_role() not in ('admin', 'operator') then
    raise exception 'SOLO_OPERADOR_O_ADMIN';
  end if;

  select * into v_agent from public.agents where id = p_agent_id for update;
  if not found or v_agent.previous_day_due <= 0 then
    raise exception 'SIN_SALDO_VENCIDO';
  end if;

  v_penalty := round(v_agent.previous_day_due * v_agent.commission_rate, 2);

  insert into public.settlements (agent_id, kind, amount, status, notes, reviewed_by, reviewed_at)
  values (p_agent_id, 'penalidad_retraso', v_penalty, 'aprobado', 'Penalidad corte 12:01 p. m.', auth.uid(), now());

  update public.agents
  set previous_day_due = previous_day_due + v_penalty,
      is_blocked = true,
      block_reason = 'Corte 12:01 p. m.: saldo vencido pendiente de depósito en BN.',
      updated_at = now()
  where id = p_agent_id
  returning * into v_agent;

  return v_agent;
end;
$$;

-- 6. Afiliar nuevo agente (solo Admin / Neisser)
create or replace function public.admin_create_agent(
  p_business_name text,
  p_owner_name text,
  p_owner_dni text,
  p_owner_email text,
  p_district text,
  p_commission_rate numeric default 0.0030
) returns public.agents
language plpgsql security definer as $$
declare
  v_code text;
  v_pid uuid;
  v_agent public.agents;
begin
  if public.current_role() <> 'admin' then raise exception 'SOLO_ADMIN'; end if;

  v_code := 'AG-' || lpad((select count(*) + 1 from public.agents)::text, 3, '0');
  select id into v_pid from public.profiles where lower(email) = lower(trim(p_owner_email));

  insert into public.agents (
    profile_id, code, business_name, owner_name, owner_dni, owner_email, district,
    commission_rate, credit_tier, daily_limit
  ) values (
    v_pid, v_code, trim(p_business_name), trim(p_owner_name), trim(p_owner_dni),
    lower(trim(p_owner_email)), trim(p_district), p_commission_rate, 1, 2000.00
  ) returning * into v_agent;

  return v_agent;
end;
$$;

-- 7. Subir nivel de escalera de crédito (1 -> 2 -> 3)
create or replace function public.admin_upgrade_tier(p_agent_id uuid)
returns public.agents
language plpgsql security definer as $$
declare
  v_agent public.agents;
  v_new_tier int;
  v_new_limit numeric(12,2);
begin
  if public.current_role() <> 'admin' then raise exception 'SOLO_ADMIN'; end if;
  select * into v_agent from public.agents where id = p_agent_id for update;
  if not found then raise exception 'AGENTE_NO_ENCONTRADO'; end if;

  v_new_tier := least(3, v_agent.credit_tier + 1);
  v_new_limit := case v_new_tier when 1 then 2000.00 when 2 then 3500.00 else 5000.00 end;

  update public.agents
  set credit_tier = v_new_tier, daily_limit = v_new_limit, updated_at = now()
  where id = p_agent_id
  returning * into v_agent;

  return v_agent;
end;
$$;

-- 8. Bloquear / Desbloquear agente (Admin / Operadora)
create or replace function public.set_agent_blocked(p_agent_id uuid, p_blocked boolean, p_reason text default null)
returns public.agents
language plpgsql security definer as $$
declare
  v_agent public.agents;
begin
  if public.current_role() not in ('admin', 'operator') then raise exception 'SOLO_OPERADOR_O_ADMIN'; end if;

  update public.agents
  set is_blocked = p_blocked,
      block_reason = case when p_blocked then coalesce(p_reason, 'Bloqueado manualmente') else null end,
      updated_at = now()
  where id = p_agent_id
  returning * into v_agent;

  return v_agent;
end;
$$;

-- 9. Cierre de día (pasa today_used a previous_day_due al terminar la jornada)
create or replace function public.admin_rollover_day()
returns void
language plpgsql security definer as $$
begin
  if public.current_role() <> 'admin' then raise exception 'SOLO_ADMIN'; end if;
  update public.agents
  set previous_day_due = previous_day_due + today_used,
      today_used = 0,
      updated_at = now()
  where today_used > 0;
end;
$$;

grant execute on function
  public.create_operation,
  public.complete_operation,
  public.reject_operation,
  public.report_settlement,
  public.confirm_agent_deposit,
  public.apply_noon_penalty,
  public.admin_create_agent,
  public.admin_upgrade_tier,
  public.set_agent_blocked,
  public.admin_rollover_day
to authenticated;

-- 6. CHAT DE SOPORTE (Mensajes, capturas y visto)
create table if not exists public.support_messages (
  id bigserial primary key,
  agent_id uuid not null references public.agents(id) on delete cascade,
  sender_role text not null check (sender_role in ('agent', 'staff')),
  sender_id uuid references public.profiles(id),
  sender_name text,
  message text,
  image_path text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

grant select on public.support_messages to authenticated;
alter table public.support_messages enable row level security;

drop policy if exists "support_read" on public.support_messages;
create policy "support_read" on public.support_messages for select
  using (
    public.current_role() in ('admin', 'operator')
    or agent_id in (select id from public.agents where profile_id = auth.uid())
  );

do $$
begin
  alter publication supabase_realtime add table public.support_messages;
exception when duplicate_object then null;
end $$;

create or replace function public.send_support_message(
  p_agent_id uuid,
  p_message text default null,
  p_image_path text default null
) returns public.support_messages
language plpgsql security definer as $$
declare
  v_role text;
  v_sender_role text;
  v_sender_name text;
  v_agent_id uuid;
  v_msg public.support_messages;
begin
  if coalesce(trim(p_message), '') = '' and coalesce(trim(p_image_path), '') = '' then
    raise exception 'MENSAJE_VACIO';
  end if;

  select role, coalesce(full_name, email) into v_role, v_sender_name
  from public.profiles where id = auth.uid();

  if v_role in ('admin', 'operator') then
    v_sender_role := 'staff';
    v_agent_id := p_agent_id;
  else
    select id, business_name into v_agent_id, v_sender_name
    from public.agents where profile_id = auth.uid();
    if not found then raise exception 'AGENTE_NO_VINCULADO'; end if;
    v_sender_role := 'agent';
  end if;

  insert into public.support_messages (
    agent_id, sender_role, sender_id, sender_name, message, image_path
  ) values (
    v_agent_id, v_sender_role, auth.uid(), v_sender_name, nullif(trim(p_message), ''), nullif(trim(p_image_path), '')
  ) returning * into v_msg;

  return v_msg;
end;
$$;

create or replace function public.mark_support_read(
  p_agent_id uuid
) returns integer
language plpgsql security definer as $$
declare
  v_role text;
  v_agent_id uuid;
  v_count integer;
begin
  v_role := public.current_role();
  if v_role in ('admin', 'operator') then
    update public.support_messages
    set read_at = now()
    where agent_id = p_agent_id
      and sender_role = 'agent'
      and read_at is null;
  else
    select id into v_agent_id from public.agents where profile_id = auth.uid();
    if not found then return 0; end if;
    update public.support_messages
    set read_at = now()
    where agent_id = v_agent_id
      and sender_role = 'staff'
      and read_at is null;
  end if;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

grant execute on function
  public.send_support_message(uuid, text, text),
  public.mark_support_read(uuid)
to authenticated;

