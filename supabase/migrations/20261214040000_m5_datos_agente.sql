-- M5 (fase 2): datos listos para un agente. Aplicado el 14 de diciembre de 2026 con el sí del dueño (m5_datos_agente).
-- Solo agrega: una tabla, una columna con valor por defecto, un esquema de vistas de solo lectura y un rol sin acceso de escritura.

-- T5.1 Demanda perdida: cuándo se agotó un producto y qué pidieron los clientes que no había.
create table if not exists public.demanda_perdida (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  fecha date not null default current_date,
  momento timestamptz not null default now(),
  tipo text not null check (tipo in ('agotado','consulta')),
  producto_id uuid,
  producto_texto text check (producto_texto is null or length(producto_texto) <= 80),
  cantidad numeric check (cantidad is null or cantidad > 0),
  notas text check (notas is null or length(notas) <= 200),
  registrado_por uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (producto_id is not null or producto_texto is not null),
  foreign key (negocio_id, producto_id) references public.productos(negocio_id, id) on delete set null (producto_id));
create index if not exists demanda_perdida_fecha on public.demanda_perdida (negocio_id, fecha);
alter table public.demanda_perdida enable row level security;
create policy demanda_perdida_ver on public.demanda_perdida for select using (privado.es_miembro(negocio_id));
create policy demanda_perdida_ingresar on public.demanda_perdida for insert with check (privado.es_miembro(negocio_id));
create policy demanda_perdida_corregir on public.demanda_perdida for update using (privado.es_gestor(negocio_id)) with check (privado.es_gestor(negocio_id));
create policy demanda_perdida_borrar on public.demanda_perdida for delete using (privado.es_gestor(negocio_id));

-- T5.4 Días que se trabaja al mes, para calcular el punto de equilibrio en la base (hoy vive solo en el teléfono).
alter table public.negocios add column if not exists dias_trabajo_mes integer not null default 26 check (dias_trabajo_mes between 1 and 31);

-- T5.2 Una forma única de consultar: vistas en el esquema "agente", que la API de la app no publica.
create schema if not exists agente;
revoke all on schema agente from public, anon, authenticated;

create or replace view agente.productos as
  select id as producto_id, negocio_id, nombre, categoria, tipo, unidad_venta, precio_venta, activo from public.productos;

-- Todo movimiento de un producto, con su signo para el stock: historial por producto.
-- La producción se anota en unidades: en los productos que se venden por gramo se pasa a gramos con el
-- peso por unidad (sin peso, no se cuenta), igual que la app.
create or replace view agente.movimientos as
  select r.negocio_id, r.fecha, r.created_at as momento, r.producto_id, 'produccion'::text as tipo,
    case when p.unidad_venta = 'g' then r.cantidad * nullif(p.peso_unitario, 0) else r.cantidad end as cantidad, 1 as signo
  from public.produccion r join public.productos p on p.id = r.producto_id
  where p.unidad_venta <> 'g' or coalesce(p.peso_unitario, 0) > 0
  union all select negocio_id, fecha, created_at, producto_id, 'venta', cantidad, -1 from public.ventas where producto_id is not null
  union all select negocio_id, fecha, created_at, producto_id, 'merma', cantidad, -1 from public.mermas where producto_id is not null
  union all select negocio_id, fecha, created_at, producto_id, 'compra', cantidad, 1 from public.compras where destino = 'stock' and producto_id is not null
  union all select negocio_id, fecha, created_at, producto_id, 'traspaso', cantidad_producto, 1 from public.inventario_salidas where producto_id is not null and cantidad_producto is not null;

create or replace view agente.ventas_dia as
  select v.negocio_id, v.fecha, v.producto_id, p.nombre, p.unidad_venta, sum(v.cantidad) as cantidad, sum(v.total) as total, count(*) as registros
  from public.ventas v left join public.productos p on p.id = v.producto_id group by 1,2,3,4,5;

create or replace view agente.produccion_dia as
  select r.negocio_id, r.fecha, r.producto_id, p.nombre, p.unidad_venta, sum(r.cantidad) as unidades_producidas, sum(r.costo_total) as costo_total
  from public.produccion r left join public.productos p on p.id = r.producto_id group by 1,2,3,4,5;

-- Lo que debería haber ahora, igual que la pantalla Stock: último cierre + entradas − salidas posteriores.
create or replace view agente.stock_actual as
  with ult as (
    select distinct on (producto_id) producto_id, fecha, cantidad, created_at
    from public.stock_cierres order by producto_id, fecha desc, created_at desc)
  select p.id as producto_id, p.negocio_id, p.nombre, p.tipo, p.unidad_venta,
    u.fecha as fecha_cierre, u.cantidad as contado_en_cierre,
    case when u.producto_id is null then null else u.cantidad + coalesce((
      select sum(m.cantidad * m.signo) from agente.movimientos m
      where m.producto_id = p.id and (m.fecha > u.fecha or (m.fecha = u.fecha and m.momento > u.created_at))), 0) end as deberia_haber
  from public.productos p left join ult u on u.producto_id = p.id
  where p.activo;

create or replace view agente.demanda_perdida as
  select d.negocio_id, d.fecha, d.momento, d.tipo, d.producto_id, coalesce(p.nombre, d.producto_texto) as producto, d.cantidad, d.notas
  from public.demanda_perdida d left join public.productos p on p.id = d.producto_id;

-- T5.4 Punto de equilibrio como dato: por día con ventas y por mes. Margen = vendido − materia prima de lo vendido.
create or replace view agente.punto_equilibrio_dia as
  with v as (select negocio_id, fecha, sum(coalesce(total,0)) as vendido, sum(coalesce(costo_unitario,0) * cantidad) as materia_prima
             from public.ventas group by 1,2),
       f as (select n.id as negocio_id, coalesce(sum(c.monto_mensual) filter (where c.activo), 0) as fijos_mes, n.dias_trabajo_mes
             from public.negocios n left join public.costos_fijos c on c.negocio_id = n.id group by n.id, n.dias_trabajo_mes)
  select v.negocio_id, v.fecha, v.vendido, v.materia_prima, v.vendido - v.materia_prima as margen,
    round(f.fijos_mes / f.dias_trabajo_mes, 2) as fijos_dia,
    case when f.fijos_mes > 0 then round((v.vendido - v.materia_prima) / (f.fijos_mes / f.dias_trabajo_mes) * 100) end as cubre_pct
  from v join f using (negocio_id);

create or replace view agente.punto_equilibrio_mes as
  select negocio_id, date_trunc('month', fecha)::date as mes, count(*) as dias_con_ventas, sum(vendido) as vendido, sum(margen) as margen,
    max(fijos_dia) * max(n.dias_trabajo_mes) as fijos_mes,
    case when max(fijos_dia) > 0 then round(sum(margen) / (max(fijos_dia) * max(n.dias_trabajo_mes)) * 100) end as cubre_pct
  from agente.punto_equilibrio_dia e join public.negocios n on n.id = e.negocio_id group by 1,2;

-- T5.3 Rol de solo lectura para el futuro agente: lee las vistas del esquema agente y nada más.
-- No puede entrar todavía (nologin). Darle una contraseña lo hace el dueño, desde Supabase, cuando exista el agente.
do $$ begin if not exists (select 1 from pg_roles where rolname = 'agente_lectura') then create role agente_lectura nologin; end if; end $$;
revoke all on all tables in schema agente from public, anon, authenticated;
grant usage on schema agente to agente_lectura;
grant select on all tables in schema agente to agente_lectura;
