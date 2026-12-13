-- ============================================================================
-- PROPUESTA: tablas para el agente de WhatsApp de Madre del Pan.
-- NO ESTÁ APLICADA. No se ha ejecutado en Supabase.
-- ============================================================================
--
-- En palabras simples
-- -------------------
-- El agente contesta el WhatsApp de la panadería (+56 9 3313 2627). Para
-- hacerlo necesita guardar algunas cosas nuevas:
--
--   contactos     La lista de personas que escriben, marcadas como cliente,
--                 proveedor o equipo. Es el "CRM": nombre, notas y si el
--                 agente está en pausa con esa persona (porque Olga le
--                 contestó a mano desde el celular).
--   wa_mensajes   Cada mensaje que entra o sale. Sirve para que el agente
--                 recuerde la conversación, para no contestar dos veces el
--                 mismo mensaje y para contar cuántas respuestas van en el
--                 mes (el tope es 950).
--   pedidos       Los encargos que toma el agente. Siempre quedan
--   pedido_items  "pendiente" hasta que Olga los confirma.
--   horarios      Horario de atención por día y días cerrados, para que el
--   dias_cerrados agente no invente.
--   wa_avisos     Avisos para Olga: llegó un pedido, un cliente pidió hablar
--                 con una persona, se llegó al tope del mes, etc.
--
-- Además crea una carpeta privada "boletas" para guardar las fotos de
-- boletas que Olga manda por WhatsApp. Esas boletas quedan en "facturas"
-- como "pendiente" y solo pasan a "revisada" (y a Compras / Gastos) cuando
-- Olga responde que están bien.
--
-- Qué NO hace
-- -----------
-- - No cambia ni borra ninguna tabla ni dato que ya exista.
-- - No abre nada al público: todo queda solo para el equipo de la
--   panadería, con las mismas reglas que el resto de la app.
-- - Los permisos del equipo siguen igual: cualquiera del equipo ve; solo
--   dueño/a o encargado/a corrigen o borran.
--
-- El agente escribe con la llave de servicio desde la función
-- "whatsapp-webhook", así que no necesita permisos de usuario.
-- ============================================================================

-- ---------- contactos (CRM) ----------
create table if not exists public.contactos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  telefono text not null check (telefono ~ '^[0-9]{8,15}$'),
  nombre text,
  tipo text not null default 'cliente' check (tipo in ('cliente','proveedor','equipo')),
  notas text,
  ultimo_entrante_at timestamptz,
  pausado_hasta timestamptz,
  necesita_olga boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (negocio_id, telefono)
);
create index if not exists contactos_negocio_tipo on public.contactos (negocio_id, tipo);

-- ---------- mensajes ----------
create table if not exists public.wa_mensajes (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  contacto_id uuid references public.contactos(id) on delete set null,
  wa_id text not null,
  direccion text not null check (direccion in ('entrante','saliente','eco')),
  clase text not null default 'texto' check (clase in ('texto','imagen','otro')),
  texto text,
  media_path text,
  enviado_por text not null default 'agente' check (enviado_por in ('agente','cliente','olga')),
  created_at timestamptz not null default now(),
  unique (negocio_id, wa_id)
);
create index if not exists wa_mensajes_contacto on public.wa_mensajes (contacto_id, created_at desc);
create index if not exists wa_mensajes_salientes on public.wa_mensajes (negocio_id, created_at) where direccion = 'saliente';

-- ---------- pedidos ----------
create table if not exists public.pedidos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  contacto_id uuid references public.contactos(id) on delete set null,
  estado text not null default 'pendiente'
    check (estado in ('pendiente','confirmado','rechazado','entregado','cancelado')),
  retiro_at timestamptz,
  nombre_cliente text,
  total_estimado numeric,
  notas text,
  origen text not null default 'whatsapp' check (origen in ('whatsapp','app')),
  confirmado_por uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pedidos_negocio_estado on public.pedidos (negocio_id, estado, retiro_at);

create table if not exists public.pedido_items (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  pedido_id uuid not null references public.pedidos(id) on delete cascade,
  producto_id uuid references public.productos(id) on delete set null,
  descripcion text not null,
  cantidad numeric not null check (cantidad > 0),
  unidad text not null default 'unidad' check (unidad in ('unidad','g')),
  precio_unitario numeric,
  subtotal numeric
);
create index if not exists pedido_items_pedido on public.pedido_items (pedido_id);

-- ---------- horarios ----------
create table if not exists public.horarios (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  dia_semana smallint not null check (dia_semana between 0 and 6), -- 0 = domingo
  abre time not null,
  cierra time not null,
  check (cierra > abre)
);
create index if not exists horarios_negocio on public.horarios (negocio_id, dia_semana);

create table if not exists public.dias_cerrados (
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  fecha date not null,
  motivo text,
  primary key (negocio_id, fecha)
);

-- ---------- avisos para Olga ----------
create table if not exists public.wa_avisos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  tipo text not null check (tipo in ('pedido','derivado','tope_mes','proveedor','error')),
  texto text not null,
  contacto_id uuid references public.contactos(id) on delete set null,
  pedido_id uuid references public.pedidos(id) on delete set null,
  mes text, -- 'AAAA-MM', para no repetir el aviso de tope
  leido boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists wa_avisos_tope_unico on public.wa_avisos (negocio_id, mes) where tipo = 'tope_mes';

-- ---------- updated_at ----------
drop trigger if exists contactos_updated_at on public.contactos;
create trigger contactos_updated_at before update on public.contactos
  for each row execute function public.tocar_updated_at();
drop trigger if exists pedidos_updated_at on public.pedidos;
create trigger pedidos_updated_at before update on public.pedidos
  for each row execute function public.tocar_updated_at();

-- ---------- permisos (mismo patrón que el resto de la app) ----------
alter table public.contactos     enable row level security;
alter table public.wa_mensajes   enable row level security;
alter table public.pedidos       enable row level security;
alter table public.pedido_items  enable row level security;
alter table public.horarios      enable row level security;
alter table public.dias_cerrados enable row level security;
alter table public.wa_avisos     enable row level security;

do $$
declare t text;
begin
  foreach t in array array['contactos','wa_mensajes','pedidos','pedido_items','horarios','dias_cerrados','wa_avisos'] loop
    execute format('drop policy if exists %1$s_ver on public.%1$s', t);
    execute format('create policy %1$s_ver on public.%1$s for select using (privado.es_miembro(negocio_id))', t);
    execute format('drop policy if exists %1$s_corregir on public.%1$s', t);
    execute format('create policy %1$s_corregir on public.%1$s for update using (privado.es_gestor(negocio_id)) with check (privado.es_gestor(negocio_id))', t);
    execute format('drop policy if exists %1$s_borrar on public.%1$s', t);
    execute format('create policy %1$s_borrar on public.%1$s for delete using (privado.es_gestor(negocio_id))', t);
  end loop;
end $$;

-- El equipo puede anotar pedidos y horarios desde la app; los mensajes y
-- avisos solo los escribe el agente.
drop policy if exists pedidos_ingresar on public.pedidos;
create policy pedidos_ingresar on public.pedidos for insert with check (privado.es_miembro(negocio_id));
drop policy if exists pedido_items_ingresar on public.pedido_items;
create policy pedido_items_ingresar on public.pedido_items for insert with check (privado.es_miembro(negocio_id));
drop policy if exists contactos_ingresar on public.contactos;
create policy contactos_ingresar on public.contactos for insert with check (privado.es_miembro(negocio_id));
drop policy if exists horarios_ingresar on public.horarios;
create policy horarios_ingresar on public.horarios for insert with check (privado.es_gestor(negocio_id));
drop policy if exists dias_cerrados_ingresar on public.dias_cerrados;
create policy dias_cerrados_ingresar on public.dias_cerrados for insert with check (privado.es_gestor(negocio_id));

-- ---------- respuestas del mes (para el tope de 950) ----------
-- Cuenta las respuestas del agente desde el día 1 del mes, en hora de Chile.
create or replace function public.wa_salientes_mes(p_negocio uuid)
returns integer
language sql stable
set search_path = public
as $$
  select count(*)::int from public.wa_mensajes
  where negocio_id = p_negocio
    and direccion = 'saliente'
    and created_at >= (date_trunc('month', now() at time zone 'America/Santiago') at time zone 'America/Santiago');
$$;
revoke all on function public.wa_salientes_mes(uuid) from public, anon, authenticated;
grant execute on function public.wa_salientes_mes(uuid) to service_role;

-- ---------- carpeta privada para fotos de boletas ----------
insert into storage.buckets (id, name, public)
values ('boletas', 'boletas', false)
on conflict (id) do nothing;

-- El equipo puede ver las fotos de su panadería (la carpeta empieza con el id del negocio).
drop policy if exists boletas_ver on storage.objects;
create policy boletas_ver on storage.objects for select
  using (bucket_id = 'boletas' and privado.es_miembro(((storage.foldername(name))[1])::uuid));
