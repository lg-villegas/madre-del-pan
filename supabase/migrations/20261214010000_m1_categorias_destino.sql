-- M1 del plan: categorías de gasto editables, reglas aprendidas de categoría y destino de cada compra.
-- Solo agrega: no cambia ni borra datos existentes. Se puede aplicar dos veces sin error.

-- 1. Lista de categorías de gasto, editable por dueño/a y encargado/a.
create table if not exists public.categorias_gasto (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id),
  nombre text not null check (length(trim(nombre)) between 1 and 60),
  tipo text not null check (tipo in ('materia_prima','general')),
  cuenta_como_gasto boolean not null default true,  -- Ahorro y Crédito: se muestran aparte
  orden int not null default 100,
  activo boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (negocio_id, nombre)
);
alter table public.categorias_gasto enable row level security;
drop policy if exists categorias_gasto_ver on public.categorias_gasto;
create policy categorias_gasto_ver on public.categorias_gasto for select using (privado.es_miembro(negocio_id));
drop policy if exists categorias_gasto_gestionar on public.categorias_gasto;
create policy categorias_gasto_gestionar on public.categorias_gasto for all
  using (privado.es_gestor(negocio_id)) with check (privado.es_gestor(negocio_id));

insert into public.categorias_gasto (negocio_id, nombre, tipo, cuenta_como_gasto, orden)
select n.id, c.nombre, c.tipo, c.cuenta, c.orden
from public.negocios n
cross join (values
  ('Materia prima','materia_prima',true,10), ('Lácteos','materia_prima',true,20), ('Grasas','materia_prima',true,30),
  ('Embutidos','materia_prima',true,40), ('Packing','materia_prima',true,50), ('Bebidas','materia_prima',true,60),
  ('Víveres','materia_prima',true,70), ('Postre','materia_prima',true,80),
  ('Servicios','general',true,110), ('Servicio humano','general',true,120), ('Aseo','general',true,130),
  ('Mantenimiento','general',true,140), ('Maquinaria','general',true,150), ('Utensilios','general',true,160),
  ('Papelería','general',true,170), ('Uniformes','general',true,180), ('Consumo','general',true,190),
  ('Amortización de equipos','general',true,200), ('Otros','general',true,290),
  ('Ahorro','general',false,300), ('Crédito','general',false,310)
) as c(nombre, tipo, cuenta, orden)
on conflict (negocio_id, nombre) do nothing;

-- 2. Categoría aprendida: cuando alguien corrige la categoría de un concepto, la próxima vez se propone sola.
create table if not exists public.reglas_categoria (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id),
  texto text not null check (length(texto) between 2 and 120),   -- concepto en minúsculas, sin tildes
  tipo text not null check (tipo in ('materia_prima','general')),
  categoria text not null,
  veces int not null default 1,
  updated_at timestamptz not null default now(),
  unique (negocio_id, texto)
);
alter table public.reglas_categoria enable row level security;
drop policy if exists reglas_categoria_ver on public.reglas_categoria;
create policy reglas_categoria_ver on public.reglas_categoria for select using (privado.es_miembro(negocio_id));
drop policy if exists reglas_categoria_ingresar on public.reglas_categoria;
create policy reglas_categoria_ingresar on public.reglas_categoria for insert with check (privado.es_miembro(negocio_id));
drop policy if exists reglas_categoria_corregir on public.reglas_categoria;
create policy reglas_categoria_corregir on public.reglas_categoria for update
  using (privado.es_miembro(negocio_id)) with check (privado.es_miembro(negocio_id));
drop policy if exists reglas_categoria_borrar on public.reglas_categoria;
create policy reglas_categoria_borrar on public.reglas_categoria for delete using (privado.es_gestor(negocio_id));

-- 3. Destino de cada compra, producto de reventa y tipo de documento.
-- destino vacío en lo antiguo: la app lo lee como Inventario (materia prima) o Solo gasto (gasto general).
alter table public.compras add column if not exists destino text;
alter table public.compras add column if not exists producto_id uuid;
alter table public.compras add column if not exists tipo_documento text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname='compras_destino_check') then
    alter table public.compras add constraint compras_destino_check check (destino in ('inventario','stock','gasto')); end if;
  if not exists (select 1 from pg_constraint where conname='compras_tipo_documento_check') then
    alter table public.compras add constraint compras_tipo_documento_check check (tipo_documento in ('boleta','factura','otro')); end if;
  if not exists (select 1 from pg_constraint where conname='compras_negocio_id_producto_id_fkey') then
    alter table public.compras add constraint compras_negocio_id_producto_id_fkey
      foreign key (negocio_id, producto_id) references public.productos(negocio_id, id); end if;
end $$;
create index if not exists compras_producto_id_idx on public.compras (producto_id) where producto_id is not null;

drop trigger if exists categorias_gasto_updated on public.categorias_gasto;
create trigger categorias_gasto_updated before update on public.categorias_gasto for each row execute function public.tocar_updated_at();
drop trigger if exists reglas_categoria_updated on public.reglas_categoria;
create trigger reglas_categoria_updated before update on public.reglas_categoria for each row execute function public.tocar_updated_at();
