-- Stock con vigencia de 48 horas (23 dic, pedido de Villegas).
--
-- El asistente solo trabaja con el stock de un producto si se registró algo en las últimas 48 horas:
-- - base 'cierre': el último cierre del día de ese producto se guardó hace 48 horas o menos. Cuenta el
--   cierre más todo lo posterior (producción, compras a Stock y traspasos suman; ventas y mermas restan).
-- - base 'ventana': no hay cierre reciente, pero en las últimas 48 horas se anotó producción, una compra a
--   Stock o un traspaso. Se parte de cero el día de la primera de esas entradas y se suma todo lo de ese día
--   en adelante (también lo vendido y la merma, que restan).
-- - vacío (incierto): nada registrado en 48 horas. wa_disponible devuelve vacío y el asistente deja el
--   pedido por confirmar y le dice al cliente que se lo confirman a la brevedad.
--
-- Reemplaza la versión anterior de la vista (que contaba un cierre de cualquier antigüedad o solo lo de hoy).
-- Mismas columnas. No toca datos.

create or replace view agente.stock_actual as
with ult as (
  select distinct on (c.producto_id) c.producto_id, c.fecha, c.cantidad, c.created_at
  from public.stock_cierres c
  order by c.producto_id, c.fecha desc, c.created_at desc
), lim as (
  select now() - interval '48 hours' as desde
), ven as (
  select m.producto_id, min(m.fecha) as dia
  from agente.movimientos m, lim
  where m.signo > 0 and m.momento >= lim.desde
  group by m.producto_id
)
select p.id as producto_id,
  p.negocio_id,
  p.nombre,
  p.tipo,
  p.unidad_venta,
  u.fecha as fecha_cierre,
  u.cantidad as contado_en_cierre,
  case
    when u.created_at >= (select desde from lim) then
      u.cantidad + coalesce((select sum(m.cantidad * m.signo::numeric) from agente.movimientos m
        where m.producto_id = p.id and (m.fecha > u.fecha or (m.fecha = u.fecha and m.momento > u.created_at))), 0)
    when v.dia is not null then
      coalesce((select sum(m.cantidad * m.signo::numeric) from agente.movimientos m
        where m.producto_id = p.id and m.fecha >= v.dia), 0)
  end as deberia_haber,
  case
    when u.created_at >= (select desde from lim) then 'cierre'
    when v.dia is not null then 'ventana'
  end as base
from public.productos p
left join ult u on u.producto_id = p.id
left join ven v on v.producto_id = p.id
where p.activo;

comment on view agente.stock_actual is
  'Lo que debería haber de cada producto, solo si se registró algo en las últimas 48 horas. base=cierre: cierre de hace 48 h o menos + lo posterior. base=ventana: sin cierre reciente, desde el día de la primera producción, compra a Stock o traspaso de las últimas 48 h. Vacío: incierto.';
