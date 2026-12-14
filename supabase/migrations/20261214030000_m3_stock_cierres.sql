-- M3: stock de productos de venta. Solo agrega: no cambia ni borra datos que ya existen.
-- Cierre del día (T3.6, T3.7): lo que se contó de cada producto al cerrar y lo que la app esperaba.
-- La diferencia (cantidad - teorico) es el ajuste o merma del día, guardado con fecha y producto.
-- Cantidades en la unidad de venta del producto: unidades, o gramos si se vende por peso.
create table if not exists public.stock_cierres (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  fecha date not null default current_date,
  producto_id uuid not null,
  cantidad numeric not null check (cantidad >= 0),
  teorico numeric,
  notas text check (notas is null or length(notas) <= 200),
  registrado_por uuid default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (negocio_id, producto_id) references public.productos(negocio_id, id) on delete cascade);
create index if not exists stock_cierres_producto_fecha on public.stock_cierres (producto_id, fecha);
alter table public.stock_cierres enable row level security;
create policy stock_cierres_ver on public.stock_cierres for select using (privado.es_miembro(negocio_id));
create policy stock_cierres_ingresar on public.stock_cierres for insert with check (privado.es_miembro(negocio_id));
create policy stock_cierres_corregir on public.stock_cierres for update using (privado.es_gestor(negocio_id)) with check (privado.es_gestor(negocio_id));
create policy stock_cierres_borrar on public.stock_cierres for delete using (privado.es_gestor(negocio_id));

-- Traspaso Inventario -> Stock (T3.9, caso queso): una salida de ingrediente con motivo traspaso_stock
-- puede decir a qué producto de venta pasa y cuánto, en la unidad de venta de ese producto.
alter table public.inventario_salidas add column if not exists producto_id uuid;
alter table public.inventario_salidas add column if not exists cantidad_producto numeric check (cantidad_producto is null or cantidad_producto > 0);
alter table public.inventario_salidas add constraint inventario_salidas_producto_fk
  foreign key (negocio_id, producto_id) references public.productos(negocio_id, id) on delete set null (producto_id);
