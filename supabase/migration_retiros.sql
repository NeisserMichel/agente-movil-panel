-- ============================================================================
-- Migración: Soporte para Retiros (rechazo) + Otros bancos/cajas manuales
-- Ejecutar una sola vez en Supabase -> SQL Editor
-- ============================================================================

-- 1. Permitir cualquier banco o caja escrito manualmente en "Otros"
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
