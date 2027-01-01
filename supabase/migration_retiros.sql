-- ============================================================================
-- Migración: Soporte completo para Retiros (confirmar / rechazar llegada de dinero)
-- Ejecutar una sola vez en Supabase -> SQL Editor
-- ============================================================================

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
