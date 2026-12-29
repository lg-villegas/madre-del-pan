-- Stock en tiempo real para el asistente de WhatsApp (23 dic).
--
-- Hasta ahora agente.stock_actual solo sabía cuánto hay de un producto si Olga había hecho al menos un
-- cierre del día (stock_cierres). Como todavía no hay ninguno, wa_disponible devolvía vacío para todo y el
-- asistente dejaba cada pedido "por confirmar".
--
-- Cambio: si un producto no tiene cierre pero hoy se anotó producción, una compra a Stock o un traspaso
-- desde Inventario, se parte de cero al comienzo del día: lo que debería haber es lo que entró hoy menos lo
-- vendido y la merma de hoy. Sin cierre y sin nada entrado hoy, sigue vacío (el asistente lo deja por
-- confirmar, como antes). Con cierre, todo sigue igual.
--
-- wa_disponible no cambia: ya resta lo apartado en pedidos abiertos con retiro hoy (pendiente, confirmado,
-- listo). Al marcar un pedido como entregado pasa a ventas y deja de estar apartado, así que no se descuenta
-- dos veces.
--
-- Solo reemplaza una vista y le agrega una columna al final (base: 'cierre' o 'dia'). No toca datos.

create or replace view agente.stock_actual as
with ult as (
  select distinct on (c.producto_id) c.producto_id, c.fecha, c.cantidad, c.created_at
  from public.stock_cierres c
  order by c.producto_id, c.fecha desc, c.created_at desc
), hoy as (
  select (now() at time zone 'America/Santiago')::date as d
)
select p.id as producto_id,
  p.negocio_id,
  p.nombre,
  p.tipo,
  p.unidad_venta,
  u.fecha as fecha_cierre,
  u.cantidad as contado_en_cierre,
  case
    when u.producto_id is not null then
      u.cantidad + coalesce((select sum(m.cantidad * m.signo::numeric) from agente.movimientos m
        where m.producto_id = p.id and (m.fecha > u.fecha or (m.fecha = u.fecha and m.momento > u.created_at))), 0)
    when exists (select 1 from agente.movimientos m, hoy where m.producto_id = p.id and m.fecha = hoy.d and m.signo > 0) then
      coalesce((select sum(m.cantidad * m.signo::numeric) from agente.movimientos m, hoy
        where m.producto_id = p.id and m.fecha = hoy.d), 0)
  end as deberia_haber,
  case
    when u.producto_id is not null then 'cierre'
    when exists (select 1 from agente.movimientos m, hoy where m.producto_id = p.id and m.fecha = hoy.d and m.signo > 0) then 'dia'
  end as base
from public.productos p
left join ult u on u.producto_id = p.id
where p.activo;

comment on view agente.stock_actual is
  'Lo que debería haber de cada producto. base=cierre: último cierre + movimientos posteriores. base=dia: sin cierre, lo entrado hoy menos lo vendido y la merma de hoy. Vacío: sin cierre y sin nada entrado hoy.';
