# Agente Móvil Perú — Mesa B2B Interna (PWA + Supabase)

Panel privado en tiempo real para **Keyla (Operadora)**, **Neisser (Gerencia)** y los **Agentes Banco de la Nación (Multired)**.

- **Web / PWA:** `https://neissermichel.github.io/agente-movil-panel/`
- **Base de datos:** Supabase (PostgreSQL + RLS + Realtime + Storage privado para vouchers)

## Cómo activar Supabase en 3 minutos

1. Entra a [Supabase](https://supabase.com) → **New project** → nombre `agente-movil-panel`, región **South America (São Paulo)**.
2. En **SQL Editor → New query**, pega todo el contenido de `supabase/schema.sql` y pulsa **Run**.
3. En **Authentication → Providers → Email**, puedes desactivar *Confirm email* si deseas que tus agentes entren al instante sin confirmar correo.
4. En **Project Settings → API**, copia tu **Project URL** y tu clave pública (**anon / publishable**) y pégalas en `config.js` (o pásamelas en el chat y yo lo actualizo y subo a GitHub).
5. Registra las cuentas de Neisser y Keyla en la web y ejecuta en **SQL Editor**:
```sql
update public.profiles set role = 'admin' where email = 'CORREO_DE_NEISSER';
update public.profiles set role = 'operator' where email = 'CORREO_DE_KEYLA';
```
6. Desde la pestaña **Gerencia**, crea cada agente con su correo: en cuanto el agente se registre desde su celular con ese correo, quedará vinculado automáticamente a su tope diario y verá solo sus operaciones.
