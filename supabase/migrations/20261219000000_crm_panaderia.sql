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
--   wa_fiado,       Funciones de solo lectura para el agente de WhatsApp (solo
--                   con la llave de servicio). wa_disponible resta lo ya
--   wa_disponible   reservado en pedidos que se retiran hoy.
--   wa_crear_pedido El bot crea el pedido y lo confirma solo si hay stock
--                   (o si es un encargo con la anticipación pedida).
--   wa_resumenes    Los resúmenes de las 10:00 y 12:00 para Olga.
--   productos       + anticipacion_dias y por_encargo (canapés, sin gluten) y
--                   dias_horneado (multigrano lunes y jueves, etc.).
--   wa_indicaciones Lo que Olga o el dueño quieren que el asistente sepa y diga
--   wa_marca        Cómo es la marca y cómo habla el asistente (uno por negocio)
--                   (pan de jamón grande estos días, a qué hora sale…), con fecha de término.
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
  etiquetas text[] not null default '{}',                            -- para armar el buyer persona: "eventos", "sin gluten", "mayorista"…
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
  tipo_pago text not null default 'al_retirar' check (tipo_pago in ('al_retirar','transferencia')),
  pago_estado text not null default 'pendiente' check (pago_estado in ('pendiente','comprobante','verificado','rechazado')),
  comprobante_path text,
  comprobante_datos jsonb,                                           -- lo que el bot leyó del comprobante: monto, fecha, banco, destinatario
  notas text check (notas is null or length(notas) <= 500),
  origen text not null default 'whatsapp' check (origen in ('whatsapp','app','web')),
  confirmado_auto boolean not null default false,                    -- true: lo confirmó el bot porque había stock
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

-- ---------- productos por encargo ----------
-- anticipacion_dias: con cuántos días de anticipación se piden (canapés y pan sin gluten: 1).
-- por_encargo: no se vende de vitrina, solo se hace cuando lo piden.
alter table public.productos add column if not exists anticipacion_dias smallint not null default 0;
alter table public.productos add column if not exists por_encargo boolean not null default false;
-- dias_horneado: días de la semana en que se hace (0 domingo … 6 sábado). null = todos los días.
alter table public.productos add column if not exists dias_horneado smallint[];
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'productos_anticipacion_check') then
    alter table public.productos add constraint productos_anticipacion_check check (anticipacion_dias between 0 and 14);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'productos_dias_horneado_check') then
    alter table public.productos add constraint productos_dias_horneado_check
      check (dias_horneado is null or (cardinality(dias_horneado) between 1 and 7 and dias_horneado <@ array[0,1,2,3,4,5,6]::smallint[]));
  end if;
end $$;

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
  clase text not null default 'texto' check (clase in ('texto','imagen','audio','plantilla','otro')),
  texto text,
  media_path text,
  enviado_por text not null default 'agente' check (enviado_por in ('agente','cliente','olga')),
  created_at timestamptz not null default now(),
  unique (negocio_id, wa_id),
  foreign key (negocio_id, contacto_id) references public.contactos(negocio_id, id) on delete set null (contacto_id)
);
create index if not exists wa_mensajes_contacto on public.wa_mensajes (contacto_id, created_at desc);
create index if not exists wa_mensajes_salientes on public.wa_mensajes (negocio_id, created_at) where direccion = 'saliente';
-- Para contar las notas de voz del día (límite gratis de Gemini).
create index if not exists wa_mensajes_audios on public.wa_mensajes (negocio_id, created_at) where clase = 'audio';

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
  tipo text not null check (tipo in ('pedido','pago','derivado','sin_stock','tope_mes','proveedor','error')),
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

-- ---------- lo que el asistente debe saber (lo escriben Olga o el dueño) ----------
create table if not exists public.wa_indicaciones (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  texto text not null check (length(trim(texto)) between 3 and 600),
  hasta date, -- último día en que vale; null = hasta que se quite
  activo boolean not null default true,
  creado_por text not null default 'app' check (creado_por in ('app','whatsapp')),
  created_at timestamptz not null default now()
);
create index if not exists wa_indicaciones_activas on public.wa_indicaciones (negocio_id) where activo;

-- ---------- cómo es la marca (valores y forma de hablar; se edita en la app) ----------
create table if not exists public.wa_marca (
  negocio_id uuid primary key references public.negocios(id) on delete cascade,
  texto text not null check (length(trim(texto)) between 20 and 3000),
  updated_at timestamptz not null default now()
);
-- Primera versión, resumida del manual de marca de Madre del Pan en Notion.
insert into public.wa_marca (negocio_id, texto)
select id, $marca$Madre del Pan es una panadería artesanal: pan de masa madre y prefermentos, panes integrales, de centeno, avena y sin gluten, y el pan tradicional chileno y venezolano de cada día.
Personalidad: cuidadora y cercana. Nos importa que la familia coma rico y bien, que el pan llegue fresco y que todo se haga con higiene.
Tono: cálido, familiar y artesanal. Habla del pan recién horneado, de compartirlo en la mesa y del cuidado con que se hace; sin exagerar.
Servicio: atento, ordenado y confiable, para que cada pedido se sienta bien cuidado.
Cuando calce, cuenta que el pan es de masa madre o que sale recién horneado. No prometas efectos en la salud y no cuentes recetas ni fórmulas.$marca$
from public.negocios where nombre ilike '%madre del pan%'
on conflict (negocio_id) do nothing;

-- ---------- resúmenes para Olga (10:00 y 12:00) ----------
-- Uno por día y hora: así el resumen nunca sale dos veces aunque el reloj lo pida de nuevo.
create table if not exists public.wa_resumenes (
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  fecha date not null,
  hora smallint not null check (hora between 0 and 23),
  texto text not null,
  enviado boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (negocio_id, fecha, hora)
);

-- ---------- updated_at ----------
drop trigger if exists contactos_updated_at on public.contactos;
create trigger contactos_updated_at before update on public.contactos
  for each row execute function public.tocar_updated_at();
drop trigger if exists pedidos_updated_at on public.pedidos;
create trigger pedidos_updated_at before update on public.pedidos
  for each row execute function public.tocar_updated_at();
drop trigger if exists wa_marca_updated_at on public.wa_marca;
create trigger wa_marca_updated_at before update on public.wa_marca
  for each row execute function public.tocar_updated_at();

-- ---------- permisos (mismo patrón que el resto de la app) ----------
do $$
declare t text;
begin
  foreach t in array array['contactos','pedidos','pedido_items','fiado_abonos','wa_mensajes','horarios','dias_cerrados','wa_avisos','wa_resumenes','wa_indicaciones','wa_marca'] loop
    execute format('alter table public.%1$s enable row level security', t);
    execute format('drop policy if exists %1$s_ver on public.%1$s', t);
    execute format('create policy %1$s_ver on public.%1$s for select using (privado.es_miembro(negocio_id))', t);
    execute format('drop policy if exists %1$s_corregir on public.%1$s', t);
    execute format('create policy %1$s_corregir on public.%1$s for update using (privado.es_gestor(negocio_id)) with check (privado.es_gestor(negocio_id))', t);
    execute format('drop policy if exists %1$s_borrar on public.%1$s', t);
    execute format('create policy %1$s_borrar on public.%1$s for delete using (privado.es_gestor(negocio_id))', t);
  end loop;
end $$;

-- Desde la app el equipo anota contactos, pedidos y abonos; horario e indicaciones del asistente solo dueño/a o encargado/a.
-- Mensajes y avisos solo los escribe el agente (con la llave de servicio, que no pasa por estas reglas).
do $$
declare t text;
begin
  foreach t in array array['contactos','pedidos','pedido_items','fiado_abonos'] loop
    execute format('drop policy if exists %1$s_ingresar on public.%1$s', t);
    execute format('create policy %1$s_ingresar on public.%1$s for insert with check (privado.es_miembro(negocio_id))', t);
  end loop;
  foreach t in array array['horarios','dias_cerrados','wa_indicaciones','wa_marca'] loop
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

-- ---------- lo que se puede vender: stock menos lo reservado ----------
-- Para hoy: lo que debería haber (último cierre + producción − ventas − merma) menos lo que ya está
-- reservado en pedidos abiertos que se retiran hoy. Para otro día todavía no hay producción: disponible null.
create or replace function public.wa_disponible(p_negocio uuid, p_fecha date)
returns table (producto_id uuid, nombre text, unidad_venta text, por_encargo boolean, anticipacion_dias smallint,
               deberia_haber numeric, reservado numeric, disponible numeric, dias_horneado smallint[])
language sql stable
security definer
set search_path = ''
as $$
  with res as (
    select i.producto_id, sum(i.cantidad) as cant
    from public.pedido_items i join public.pedidos p on p.id = i.pedido_id
    where p.negocio_id = p_negocio and p.estado in ('pendiente','confirmado','listo')
      and (p.retiro_at at time zone 'America/Santiago')::date = p_fecha and i.producto_id is not null
    group by 1)
  select pr.id, pr.nombre, pr.unidad_venta, pr.por_encargo, pr.anticipacion_dias, s.deberia_haber, coalesce(r.cant, 0),
    case when p_fecha = (now() at time zone 'America/Santiago')::date and s.deberia_haber is not null
         then s.deberia_haber - coalesce(r.cant, 0) end,
    pr.dias_horneado
  from public.productos pr
  left join agente.stock_actual s on s.producto_id = pr.id
  left join res r on r.producto_id = pr.id
  where pr.negocio_id = p_negocio and pr.activo;
$$;
revoke all on function public.wa_disponible(uuid, date) from public, anon, authenticated;
grant execute on function public.wa_disponible(uuid, date) to service_role;

-- ---------- el bot crea el pedido y lo confirma solo si hay stock ----------
-- Todo en un paso y con candado por negocio, para que dos clientes no se lleven la misma última unidad.
--   · Encargos (anticipacion_dias > 0): solo si el retiro es con esa anticipación.
--   · Para hoy: solo si hay disponible. Si hoy no hay conteo (falta el cierre), queda pendiente para Olga.
--   · Para otro día: se confirma y entra en lo que hay que producir.
--   · Panes con días de horneado: para otro día, solo un día en que se hace. Para hoy, si no es su día,
--     solo lo que quede; si no queda, se ofrece el próximo día de horneado (la opción más corta).
-- p_items: [{ "producto_id": "...", "cantidad": 12 }]. Devuelve { ok, pedido_id, estado, total, problemas, sin_conteo }.
create or replace function public.wa_crear_pedido(p_negocio uuid, p_contacto uuid, p_nombre text, p_retiro timestamptz,
                                                  p_items jsonb, p_notas text, p_tipo_pago text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fecha date := (p_retiro at time zone 'America/Santiago')::date;
  v_hoy date := (now() at time zone 'America/Santiago')::date;
  it jsonb; pr record; d record; v_cant numeric; v_prox date; v_hornea_hoy boolean;
  problemas jsonb := '[]'; sin_conteo jsonb := '[]'; lineas jsonb := '[]';
  v_total numeric := 0; v_id uuid := gen_random_uuid(); v_estado text;
begin
  perform pg_advisory_xact_lock(hashtext('pedidos:' || p_negocio::text));
  if p_retiro is null or p_retiro < now() then
    return jsonb_build_object('ok', false, 'problemas', jsonb_build_array(jsonb_build_object('tipo','hora','detalle','La hora de retiro ya pasó o falta.')));
  end if;
  if coalesce(p_tipo_pago,'') not in ('al_retirar','transferencia') then
    return jsonb_build_object('ok', false, 'problemas', jsonb_build_array(jsonb_build_object('tipo','pago','detalle','Falta cómo paga: al retirar o por transferencia.')));
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    return jsonb_build_object('ok', false, 'problemas', jsonb_build_array(jsonb_build_object('tipo','vacio','detalle','El pedido no tiene productos.')));
  end if;
  for it in select * from jsonb_array_elements(p_items) loop
    v_cant := nullif(it->>'cantidad','')::numeric;
    select id, nombre, precio_venta, unidad_venta, anticipacion_dias, por_encargo, dias_horneado into pr
      from public.productos where id = (it->>'producto_id')::uuid and negocio_id = p_negocio and activo;
    if pr.id is null or not (v_cant > 0) then
      problemas := problemas || jsonb_build_object('tipo','producto','detalle','Producto o cantidad no válidos.');
      continue;
    end if;
    v_prox := null;
    if pr.dias_horneado is not null then
      select min(x)::date into v_prox from generate_series(v_hoy + greatest(pr.anticipacion_dias, 1), v_hoy + 21, interval '1 day') x
        where extract(dow from x)::smallint = any(pr.dias_horneado);
    end if;
    v_hornea_hoy := pr.dias_horneado is null or extract(dow from v_hoy)::smallint = any(pr.dias_horneado);
    if pr.dias_horneado is not null and v_fecha > v_hoy and not (extract(dow from v_fecha)::smallint = any(pr.dias_horneado)) then
      problemas := problemas || jsonb_build_object('tipo','dia_horneado','producto',pr.nombre,'desde',v_prox::text,
        'detalle', pr.nombre || ' no se hace ese día.');
    elsif pr.anticipacion_dias > 0 and v_fecha < v_hoy + pr.anticipacion_dias then
      problemas := problemas || jsonb_build_object('tipo','anticipacion','producto',pr.nombre,
        'desde', (v_hoy + pr.anticipacion_dias)::text,
        'detalle', pr.nombre || ' se pide con ' || pr.anticipacion_dias || ' día(s) de anticipación.');
    elsif pr.anticipacion_dias = 0 and not pr.por_encargo and v_fecha = v_hoy then
      select * into d from public.wa_disponible(p_negocio, v_hoy) x where x.producto_id = pr.id;
      if d.disponible is null and not v_hornea_hoy then
        problemas := problemas || jsonb_build_object('tipo','dia_horneado','producto',pr.nombre,'desde',v_prox::text,
          'detalle', pr.nombre || ' no se hace hoy.');
      elsif d.disponible is null then
        sin_conteo := sin_conteo || to_jsonb(pr.nombre);
      elsif d.disponible < v_cant then
        problemas := problemas || (jsonb_build_object('tipo','falta','producto',pr.nombre,'disponible',greatest(floor(d.disponible),0),
          'detalle', 'De ' || pr.nombre || ' quedan ' || greatest(floor(d.disponible),0) || '.')
          || case when v_prox is not null then jsonb_build_object('desde', v_prox::text) else '{}'::jsonb end);
      end if;
    end if;
    lineas := lineas || jsonb_build_object('producto_id', pr.id, 'descripcion', pr.nombre, 'cantidad', v_cant,
      'unidad', case when pr.unidad_venta = 'g' then 'g' else 'unidad' end, 'precio_unitario', pr.precio_venta,
      'subtotal', round(pr.precio_venta * v_cant));
    v_total := v_total + round(pr.precio_venta * v_cant);
  end loop;
  if jsonb_array_length(problemas) > 0 then
    return jsonb_build_object('ok', false, 'problemas', problemas);
  end if;
  v_estado := case when jsonb_array_length(sin_conteo) > 0 then 'pendiente' else 'confirmado' end;
  insert into public.pedidos (id, negocio_id, contacto_id, estado, retiro_at, nombre_cliente, total_estimado, tipo_pago, notas, origen, confirmado_auto)
  values (v_id, p_negocio, p_contacto, v_estado, p_retiro, nullif(trim(p_nombre),''), v_total, p_tipo_pago, nullif(trim(p_notas),''), 'whatsapp', v_estado = 'confirmado');
  insert into public.pedido_items (negocio_id, pedido_id, producto_id, descripcion, cantidad, unidad, precio_unitario, subtotal)
  select p_negocio, v_id, (l->>'producto_id')::uuid, l->>'descripcion', (l->>'cantidad')::numeric, l->>'unidad',
         (l->>'precio_unitario')::numeric, (l->>'subtotal')::numeric
  from jsonb_array_elements(lineas) l;
  return jsonb_build_object('ok', true, 'pedido_id', v_id, 'estado', v_estado, 'total', v_total, 'sin_conteo', sin_conteo);
end $$;
revoke all on function public.wa_crear_pedido(uuid, uuid, text, timestamptz, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.wa_crear_pedido(uuid, uuid, text, timestamptz, jsonb, text, text) to service_role;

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
