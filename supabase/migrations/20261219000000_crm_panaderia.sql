-- ============================================================================
-- BORRADOR: CRM con WhatsApp para Madre del Pan.
-- NO ESTÁ APLICADO. Espera el sí del dueño.
-- ============================================================================
--
-- En palabras simples
-- -------------------
-- Junta en un solo lugar a las personas con las que trabaja la panadería y lo
-- conecta con lo que ya está en la app:
--
--   contactos       Clientes, proveedores y equipo. Un cliente puede tener
--                   teléfono (llega por WhatsApp) o no (cliente de mesón que
--                   compra fiado). "alias" guarda cómo Olga lo anota en Ventas,
--                   para unir su historial sin reescribir nada.
--   ventas          + contacto_id y pedido_id (opcionales). Las ventas que
--                   llegan de un pedido de WhatsApp quedan con origen 'whatsapp'.
--   compras         + proveedor_id (opcional).
--   fiado_abonos    Lo que un cliente paga de lo que debe. Con las ventas
--                   "Debe" da el saldo de fiado por cliente.
--   pedidos         Encargos (por WhatsApp o anotados en la app). Quedan
--   pedido_items    "pendiente" hasta que Olga los confirma.
--   wa_mensajes     Cada mensaje que entra o sale: memoria de la conversación,
--                   evitar respuestas dobles y contar el tope del mes.
--   horarios        Horario por día y días cerrados, para que el agente no
--   dias_cerrados   invente.
--   wa_avisos       Avisos para Olga: pedido nuevo, cliente que pide hablar con
--                   una persona, tope del mes, etc.
--   demanda_perdida + origen y contacto_id: lo que un cliente pidió por
--                   WhatsApp y no había queda anotado como demanda perdida.
--   entregar_pedido Función que pasa un pedido entregado a Ventas.
--   wa_stock,       Funciones de solo lectura para el agente de WhatsApp (solo
--   wa_fiado        con la llave de servicio).
--
-- Y vistas de solo lectura en el esquema "agente" (clientes, fiado y pedidos
-- abiertos) para el rol agente_lectura que ya existe.
--
-- Qué NO hace
-- -----------
-- - No borra ni cambia ningún dato que ya exista. Las columnas nuevas parten
--   vacías. La única regla que cambia es la lista de orígenes de una venta,
--   que se amplía con 'whatsapp' (las ventas actuales siguen valiendo).
-- - No crea contactos a partir de los nombres anotados en Ventas: eso es un
--   paso aparte, al final del archivo, comentado.
-- - No abre nada al público: mismas reglas que el resto de la app (todo el
--   equipo ve; solo dueño/a o encargado/a corrigen o borran).
-- ============================================================================

-- ---------- contactos (el CRM) ----------
create table if not exists public.contactos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  tipo text not null default 'cliente' check (tipo in ('cliente','proveedor','equipo')),
  nombre text check (nombre is null or length(nombre) <= 80),
  telefono text check (telefono is null or telefono ~ '^[0-9]{8,15}$'),
  alias text[] not null default '{}',
  origen text not null default 'whatsapp' check (origen in ('whatsapp','meson','web','app')),
  rubro text check (rubro is null or length(rubro) <= 60),          -- proveedores: lácteos, harina, bebidas…
  acepta_avisos boolean not null default false,                      -- consintió avisos fuera de la ventana de 24 h
  acepta_avisos_at timestamptz,
  notas text check (notas is null or length(notas) <= 500),
  ultimo_entrante_at timestamptz,
  pausado_hasta timestamptz,
  necesita_olga boolean not null default false,
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (nombre is not null or telefono is not null),
  unique (negocio_id, id),
  unique (negocio_id, telefono)   -- varios contactos sin teléfono están permitidos (null no se repite)
);
create index if not exists contactos_negocio_tipo on public.contactos (negocio_id, tipo) where activo;
create index if not exists contactos_alias on public.contactos using gin (alias);

-- ---------- pedidos ----------
create table if not exists public.pedidos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  contacto_id uuid,
  estado text not null default 'pendiente'
    check (estado in ('pendiente','confirmado','listo','entregado','rechazado','cancelado')),
  retiro_at timestamptz,
  nombre_cliente text check (nombre_cliente is null or length(nombre_cliente) <= 80),
  total_estimado numeric check (total_estimado is null or total_estimado >= 0),
  forma_pago text check (forma_pago is null or forma_pago in ('efectivo','transbank','transferencia','debe','otro')),
  notas text check (notas is null or length(notas) <= 500),
  origen text not null default 'whatsapp' check (origen in ('whatsapp','app','web')),
  confirmado_por uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (negocio_id, id),
  foreign key (negocio_id, contacto_id) references public.contactos(negocio_id, id) on delete set null (contacto_id)
);
create index if not exists pedidos_negocio_estado on public.pedidos (negocio_id, estado, retiro_at);

create table if not exists public.pedido_items (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  pedido_id uuid not null,
  producto_id uuid,
  descripcion text not null check (length(descripcion) <= 120),
  cantidad numeric not null check (cantidad > 0),               -- unidades, o gramos si el producto se vende por peso
  unidad text not null default 'unidad' check (unidad in ('unidad','g')),
  precio_unitario numeric check (precio_unitario is null or precio_unitario >= 0),
  subtotal numeric check (subtotal is null or subtotal >= 0),
  foreign key (negocio_id, pedido_id) references public.pedidos(negocio_id, id) on delete cascade,
  foreign key (negocio_id, producto_id) references public.productos(negocio_id, id) on delete set null (producto_id)
);
create index if not exists pedido_items_pedido on public.pedido_items (pedido_id);

-- ---------- ventas y compras: a quién (todo opcional) ----------
alter table public.ventas add column if not exists contacto_id uuid;
alter table public.ventas add column if not exists pedido_id uuid;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ventas_contacto_fk') then
    alter table public.ventas add constraint ventas_contacto_fk
      foreign key (negocio_id, contacto_id) references public.contactos(negocio_id, id) on delete set null (contacto_id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ventas_pedido_fk') then
    alter table public.ventas add constraint ventas_pedido_fk
      foreign key (negocio_id, pedido_id) references public.pedidos(negocio_id, id) on delete set null (pedido_id);
  end if;
end $$;
create index if not exists ventas_contacto on public.ventas (contacto_id) where contacto_id is not null;

-- Se amplía la lista de orígenes; las ventas actuales ('app', 'excel', 'tally') siguen valiendo.
alter table public.ventas drop constraint if exists ventas_origen_check;
alter table public.ventas add constraint ventas_origen_check check (origen in ('app','excel','tally','whatsapp','web'));

alter table public.compras add column if not exists proveedor_id uuid;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'compras_proveedor_fk') then
    alter table public.compras add constraint compras_proveedor_fk
      foreign key (negocio_id, proveedor_id) references public.contactos(negocio_id, id) on delete set null (proveedor_id);
  end if;
end $$;

-- ---------- fiado: abonos ----------
create table if not exists public.fiado_abonos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  contacto_id uuid not null,
  fecha date not null default current_date,
  monto numeric not null check (monto > 0),
  forma_pago text not null default 'efectivo' check (forma_pago in ('efectivo','transbank','transferencia','otro')),
  notas text check (notas is null or length(notas) <= 200),
  registrado_por uuid default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (negocio_id, contacto_id) references public.contactos(negocio_id, id) on delete restrict
);
create index if not exists fiado_abonos_contacto on public.fiado_abonos (contacto_id, fecha);

-- ---------- demanda perdida desde WhatsApp ----------
alter table public.demanda_perdida add column if not exists origen text not null default 'app';
alter table public.demanda_perdida add column if not exists contacto_id uuid;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'demanda_perdida_origen_check') then
    alter table public.demanda_perdida add constraint demanda_perdida_origen_check check (origen in ('app','whatsapp','web'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'demanda_perdida_contacto_fk') then
    alter table public.demanda_perdida add constraint demanda_perdida_contacto_fk
      foreign key (negocio_id, contacto_id) references public.contactos(negocio_id, id) on delete set null (contacto_id);
  end if;
end $$;

-- ---------- mensajes de WhatsApp ----------
create table if not exists public.wa_mensajes (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  contacto_id uuid,
  wa_id text not null,
  direccion text not null check (direccion in ('entrante','saliente','eco')),
  clase text not null default 'texto' check (clase in ('texto','imagen','plantilla','otro')),
  texto text,
  media_path text,
  enviado_por text not null default 'agente' check (enviado_por in ('agente','cliente','olga')),
  created_at timestamptz not null default now(),
  unique (negocio_id, wa_id),
  foreign key (negocio_id, contacto_id) references public.contactos(negocio_id, id) on delete set null (contacto_id)
);
create index if not exists wa_mensajes_contacto on public.wa_mensajes (contacto_id, created_at desc);
create index if not exists wa_mensajes_salientes on public.wa_mensajes (negocio_id, created_at) where direccion = 'saliente';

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
  motivo text check (motivo is null or length(motivo) <= 120),
  primary key (negocio_id, fecha)
);

-- ---------- avisos para Olga ----------
create table if not exists public.wa_avisos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  tipo text not null check (tipo in ('pedido','derivado','sin_stock','tope_mes','proveedor','error')),
  texto text not null,
  contacto_id uuid,
  pedido_id uuid,
  mes text, -- 'AAAA-MM', para no repetir el aviso de tope
  leido boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (negocio_id, contacto_id) references public.contactos(negocio_id, id) on delete set null (contacto_id),
  foreign key (negocio_id, pedido_id) references public.pedidos(negocio_id, id) on delete set null (pedido_id)
);
create unique index if not exists wa_avisos_tope_unico on public.wa_avisos (negocio_id, mes) where tipo = 'tope_mes';
create index if not exists wa_avisos_sin_leer on public.wa_avisos (negocio_id, created_at desc) where not leido;

-- ---------- updated_at ----------
drop trigger if exists contactos_updated_at on public.contactos;
create trigger contactos_updated_at before update on public.contactos
  for each row execute function public.tocar_updated_at();
drop trigger if exists pedidos_updated_at on public.pedidos;
create trigger pedidos_updated_at before update on public.pedidos
  for each row execute function public.tocar_updated_at();

-- ---------- permisos (mismo patrón que el resto de la app) ----------
do $$
declare t text;
begin
  foreach t in array array['contactos','pedidos','pedido_items','fiado_abonos','wa_mensajes','horarios','dias_cerrados','wa_avisos'] loop
    execute format('alter table public.%1$s enable row level security', t);
    execute format('drop policy if exists %1$s_ver on public.%1$s', t);
    execute format('create policy %1$s_ver on public.%1$s for select using (privado.es_miembro(negocio_id))', t);
    execute format('drop policy if exists %1$s_corregir on public.%1$s', t);
    execute format('create policy %1$s_corregir on public.%1$s for update using (privado.es_gestor(negocio_id)) with check (privado.es_gestor(negocio_id))', t);
    execute format('drop policy if exists %1$s_borrar on public.%1$s', t);
    execute format('create policy %1$s_borrar on public.%1$s for delete using (privado.es_gestor(negocio_id))', t);
  end loop;
end $$;

-- Desde la app el equipo anota contactos, pedidos y abonos; horario solo dueño/a o encargado/a.
-- Mensajes y avisos solo los escribe el agente (con la llave de servicio, que no pasa por estas reglas).
do $$
declare t text;
begin
  foreach t in array array['contactos','pedidos','pedido_items','fiado_abonos'] loop
    execute format('drop policy if exists %1$s_ingresar on public.%1$s', t);
    execute format('create policy %1$s_ingresar on public.%1$s for insert with check (privado.es_miembro(negocio_id))', t);
  end loop;
  foreach t in array array['horarios','dias_cerrados'] loop
    execute format('drop policy if exists %1$s_ingresar on public.%1$s', t);
    execute format('create policy %1$s_ingresar on public.%1$s for insert with check (privado.es_gestor(negocio_id))', t);
  end loop;
end $$;
-- Olga marca los avisos como leídos desde la app.
drop policy if exists wa_avisos_leer_miembro on public.wa_avisos;
create policy wa_avisos_leer_miembro on public.wa_avisos for update using (privado.es_miembro(negocio_id)) with check (privado.es_miembro(negocio_id));

-- ---------- respuestas del mes (tope de respuestas del agente) ----------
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

-- ---------- vistas para la app y el agente (solo lectura) ----------
-- Ventas de cada cliente: por contacto_id y, mientras no estén unidas, por el nombre anotado (alias).
create or replace view agente.ventas_cliente as
  select c.negocio_id, c.id as contacto_id, v.id as venta_id, v.fecha, v.producto_id, v.cantidad, v.total, v.forma_pago, v.origen
  from public.contactos c
  join public.ventas v on v.negocio_id = c.negocio_id
   and (v.contacto_id = c.id
        or (v.contacto_id is null and v.cliente is not null
            and lower(trim(v.cliente)) in (select lower(trim(a)) from unnest(c.alias || coalesce(c.nombre, '')) a)))
  where c.tipo = 'cliente';

create or replace view agente.fiado_pendiente as
  with deuda as (select negocio_id, contacto_id, sum(coalesce(total,0)) as fiado, max(fecha) as ultimo_fiado
                 from agente.ventas_cliente where forma_pago = 'debe' group by 1,2),
       abonos as (select negocio_id, contacto_id, sum(monto) as abonado, max(fecha) as ultimo_abono
                  from public.fiado_abonos group by 1,2)
  select c.negocio_id, c.id as contacto_id, c.nombre, c.telefono,
    coalesce(d.fiado,0) as fiado, coalesce(a.abonado,0) as abonado,
    coalesce(d.fiado,0) - coalesce(a.abonado,0) as saldo, d.ultimo_fiado, a.ultimo_abono
  from public.contactos c
  left join deuda d on d.contacto_id = c.id
  left join abonos a on a.contacto_id = c.id
  where c.tipo = 'cliente' and (d.fiado is not null or a.abonado is not null);

create or replace view agente.clientes as
  with v as (select contacto_id, count(*) as compras, sum(coalesce(total,0)) as gastado,
                    min(fecha) as primera_compra, max(fecha) as ultima_compra
             from agente.ventas_cliente group by 1),
       fav as (select distinct on (vc.contacto_id) vc.contacto_id, p.nombre as producto_favorito
               from agente.ventas_cliente vc join public.productos p on p.id = vc.producto_id
               group by vc.contacto_id, p.nombre order by vc.contacto_id, count(*) desc, p.nombre),
       ped as (select contacto_id, count(*) filter (where estado in ('pendiente','confirmado','listo')) as pedidos_abiertos,
                      max(created_at) as ultimo_pedido
               from public.pedidos group by 1)
  select c.negocio_id, c.id as contacto_id, c.nombre, c.telefono, c.origen, c.acepta_avisos, c.notas,
    coalesce(v.compras,0) as compras, coalesce(v.gastado,0) as gastado, v.primera_compra, v.ultima_compra,
    fav.producto_favorito, coalesce(ped.pedidos_abiertos,0) as pedidos_abiertos, ped.ultimo_pedido,
    coalesce(f.saldo,0) as fiado_saldo, c.ultimo_entrante_at as ultimo_whatsapp
  from public.contactos c
  left join v on v.contacto_id = c.id
  left join fav on fav.contacto_id = c.id
  left join ped on ped.contacto_id = c.id
  left join agente.fiado_pendiente f on f.contacto_id = c.id
  where c.tipo = 'cliente' and c.activo;

create or replace view agente.proveedores as
  select c.negocio_id, c.id as contacto_id, c.nombre, c.telefono, c.rubro, c.notas,
    count(k.id) as compras, sum(coalesce(k.total,0)) as comprado, max(k.fecha) as ultima_compra
  from public.contactos c
  left join public.compras k on k.negocio_id = c.negocio_id
   and (k.proveedor_id = c.id
        or (k.proveedor_id is null and k.proveedor is not null
            and lower(trim(k.proveedor)) in (select lower(trim(a)) from unnest(c.alias || coalesce(c.nombre, '')) a)))
  where c.tipo = 'proveedor' and c.activo
  group by 1,2,3,4,5,6;

create or replace view agente.pedidos_abiertos as
  select p.negocio_id, p.id as pedido_id, p.estado, p.retiro_at, p.origen,
    coalesce(p.nombre_cliente, c.nombre) as cliente, c.telefono, p.total_estimado, p.notas,
    (select string_agg(i.descripcion || ' x' || trim(to_char(i.cantidad, 'FM999999990.##')), ', ') from public.pedido_items i where i.pedido_id = p.id) as detalle
  from public.pedidos p left join public.contactos c on c.id = p.contacto_id
  where p.estado in ('pendiente','confirmado','listo');

revoke all on all tables in schema agente from public, anon, authenticated;
grant select on all tables in schema agente to agente_lectura;

-- ---------- entregar un pedido: pasa a ventas ----------
-- Lo usan la app (Pedidos → Entregado) y el agente de WhatsApp (cuando Olga escribe "entregado").
-- Crea una venta por cada producto del pedido, con el cliente y el pedido, y deja el pedido entregado.
-- Costo y total los completa la regla que ya tienen las ventas.
create or replace function public.entregar_pedido(p_pedido uuid, p_forma_pago text default 'efectivo')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare p record; n int;
begin
  select * into p from public.pedidos where id = p_pedido for update;
  if p.id is null or (coalesce(auth.role(), '') <> 'service_role' and not privado.es_miembro(p.negocio_id)) then
    raise exception 'Pedido no encontrado' using errcode = '42501';
  end if;
  if p.estado not in ('pendiente','confirmado','listo') then
    raise exception 'Este pedido ya está %', p.estado using errcode = 'P0001';
  end if;
  if coalesce(p_forma_pago, '') not in ('efectivo','transbank','transferencia','debe','otro') then
    raise exception 'Forma de pago no válida' using errcode = '23514';
  end if;
  insert into public.ventas (negocio_id, fecha, cliente, producto_id, cantidad, precio_unitario, total, forma_pago,
                             origen, notas, registrado_por, contacto_id, pedido_id)
  select p.negocio_id, (now() at time zone 'America/Santiago')::date,
         coalesce(p.nombre_cliente, c.nombre), i.producto_id, i.cantidad, i.precio_unitario, i.subtotal, p_forma_pago,
         case when p.origen = 'whatsapp' then 'whatsapp' when p.origen = 'web' then 'web' else 'app' end,
         'Pedido ' || upper(left(p.id::text, 6)), auth.uid(), p.contacto_id, p.id
  from public.pedido_items i
  left join public.contactos c on c.id = p.contacto_id
  where i.pedido_id = p.id and i.producto_id is not null;
  get diagnostics n = row_count;
  update public.pedidos set estado = 'entregado', forma_pago = p_forma_pago where id = p.id;
  return n;
end $$;
revoke all on function public.entregar_pedido(uuid, text) from public, anon;
grant execute on function public.entregar_pedido(uuid, text) to authenticated, service_role;

-- ---------- stock para el agente de WhatsApp ----------
-- El esquema "agente" no se publica por la API; la función del agente lo lee por aquí, solo con la llave de servicio.
create or replace function public.wa_stock(p_negocio uuid)
returns table (producto_id uuid, nombre text, unidad_venta text, fecha_cierre date, deberia_haber numeric)
language sql stable
security definer
set search_path = ''
as $$
  select s.producto_id, s.nombre, s.unidad_venta, s.fecha_cierre, s.deberia_haber
  from agente.stock_actual s where s.negocio_id = p_negocio;
$$;
revoke all on function public.wa_stock(uuid) from public, anon, authenticated;
grant execute on function public.wa_stock(uuid) to service_role;

-- Saldo de fiado, para que Olga lo pregunte por WhatsApp. Solo la llave de servicio.
create or replace function public.wa_fiado(p_negocio uuid)
returns table (contacto_id uuid, nombre text, telefono text, saldo numeric, ultimo_fiado date)
language sql stable
security definer
set search_path = ''
as $$
  select f.contacto_id, f.nombre, f.telefono, f.saldo, f.ultimo_fiado
  from agente.fiado_pendiente f where f.negocio_id = p_negocio and f.saldo > 0 order by f.saldo desc;
$$;
revoke all on function public.wa_fiado(uuid) from public, anon, authenticated;
grant execute on function public.wa_fiado(uuid) to service_role;

-- ============================================================================
-- PASO APARTE (no se ejecuta): crear un contacto por cada nombre anotado en
-- Ventas, con ese nombre como alias. Las ventas no se tocan: se unen por alias
-- en las vistas. Correr solo con el sí del dueño, después de revisar la lista.
-- ============================================================================
-- insert into public.contactos (negocio_id, tipo, nombre, alias, origen)
-- select negocio_id, 'cliente', min(trim(cliente)), array[lower(trim(cliente))], 'meson'
-- from public.ventas where coalesce(trim(cliente),'') <> ''
-- group by negocio_id, lower(trim(cliente))
-- on conflict do nothing;
