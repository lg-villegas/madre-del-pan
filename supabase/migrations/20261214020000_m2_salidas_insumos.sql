-- M2 del plan: salidas manuales de ingredientes (lo que se saca de bodega para producir, merma u otro).
-- Solo agrega una tabla nueva: no cambia ni borra datos existentes.
-- cantidad va en la unidad base del ingrediente (g, ml o unidad), igual que el Recetario.
create table if not exists public.inventario_salidas (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  fecha date not null default current_date,
  insumo_id uuid not null,
  cantidad numeric not null check (cantidad > 0),
  motivo text not null default 'produccion' check (motivo in ('produccion','merma','traspaso_stock','otro')),
  notas text check (notas is null or length(notas) <= 200),
  registrado_por uuid default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (negocio_id, insumo_id) references public.insumos(negocio_id, id) on delete cascade
);
create index if not exists inventario_salidas_insumo_fecha_idx on public.inventario_salidas (insumo_id, fecha);
alter table public.inventario_salidas enable row level security;
create policy inventario_salidas_ver on public.inventario_salidas for select using (privado.es_miembro(negocio_id));
create policy inventario_salidas_ingresar on public.inventario_salidas for insert with check (privado.es_miembro(negocio_id));
create policy inventario_salidas_corregir on public.inventario_salidas for update
  using (privado.es_gestor(negocio_id)) with check (privado.es_gestor(negocio_id));
create policy inventario_salidas_borrar on public.inventario_salidas for delete using (privado.es_gestor(negocio_id));
