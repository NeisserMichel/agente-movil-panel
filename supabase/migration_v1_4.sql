-- ============================================================================
-- Migración Completa v1.4 (Idempotente — se puede ejecutar con seguridad una vez)
-- Incluye:
--   1. Otros bancos/cajas + Yape + Plin + Otras billeteras
--   2. Rechazo de Retiros ("No llegó el dinero")
--   3. Chat de Soporte en vivo con capturas y confirmación de lectura (Visto)
-- Ejecutar en Supabase -> SQL Editor -> Run
-- ============================================================================

-- 1. Permitir cualquier banco, caja o billetera en operations.dest_bank
alter table public.operations drop constraint if exists operations_dest_bank_check;
alter table public.operations add constraint operations_dest_bank_check check (length(trim(dest_bank)) > 0);

-- 2. Función para marcar "No llegó el dinero" en Retiros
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

grant execute on function public.reject_operation(bigint, text) to authenticated;

-- 3. Tabla de Chat de Soporte (mensajes + capturas + visto)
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

-- Enviar mensaje de soporte (Agente o Staff)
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

-- Marcar mensajes de la otra parte como leídos (Visto)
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
