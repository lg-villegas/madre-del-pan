-- Reservas de pan de jamón (23 dic).
--
-- Las reservas se guardan como pedidos (la misma tabla que usa el asistente de WhatsApp), así cada reserva
-- aparta stock para su día de retiro y, al marcarla como entregada, entregar_pedido la pasa a ventas.
-- A los pedidos les faltaba lo propio de una reserva hecha en el local: cuánto abonó, el RUT del cliente,
-- quién retira, el color que la identifica y la fecha en que se pidió.
--
-- También agrega dos productos que no estaban: Pan de jamón con queso crema ($16.000) y el combo
-- Pan de jamón combo pan de queso grande ($20.000).
--
-- Solo agrega columnas (todas opcionales) y dos productos. No cambia ni borra datos.

alter table public.pedidos
  add column if not exists abonado numeric check (abonado is null or abonado >= 0),
  add column if not exists rut text check (rut is null or length(rut) <= 12),
  add column if not exists retira_nombre text check (retira_nombre is null or length(retira_nombre) <= 80),
  add column if not exists color text check (color is null or length(color) <= 30),
  add column if not exists fecha_pedido date;

comment on column public.pedidos.abonado is 'Dinero que el cliente ya pagó por adelantado (reserva). Lo que falta = total_estimado - abonado.';
comment on column public.pedidos.color is 'Color clave de la reserva (blanco, amarillo, azul…), para reconocerla al retirar.';

-- Un producto elaborado necesita receta y peso. Mientras no tengan receta propia en el Recetario, los dos
-- usan la del Pan de Jamon (su costo sale aproximado: al combo le falta el pan de queso grande).
insert into public.productos (negocio_id, nombre, categoria, tipo, receta_id, peso_unitario, unidad_venta, precio_venta, activo, notas)
select b.negocio_id, v.nombre, 'Panadería', 'elaborado', b.receta_id, b.peso_unitario, 'unidad', v.precio, true,
       'Usa la receta del Pan de Jamon hasta tener una propia'
from public.productos b
cross join (values ('Pan de jamón con queso crema', 16000), ('Pan de jamón combo pan de queso grande', 20000)) as v(nombre, precio)
where b.nombre = 'Pan de Jamon' and b.receta_id is not null
  and not exists (select 1 from public.productos p where p.negocio_id = b.negocio_id and lower(p.nombre) = lower(v.nombre));
