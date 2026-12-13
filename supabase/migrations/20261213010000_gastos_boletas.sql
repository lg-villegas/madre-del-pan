-- ============================================================================
-- Gastos con lectura de boletas (Compras / Gastos en la app)
-- Aplicada en la base el 12 de diciembre de 2026, con el sí del dueño.
-- ============================================================================
-- Qué hace
-- --------
-- 1. Crea la carpeta privada "boletas" para las fotos y PDF de boletas que se
--    suben desde la app (la misma carpeta que usará el agente de WhatsApp).
--    Cada panadería guarda en su propia subcarpeta: <negocio_id>/<fecha>/<archivo>.
-- 2. Recibe gastos de tres orígenes, todos en Compras / Gastos:
--    - a mano en la app (como hoy, sin funciones nuevas);
--    - confirmar_boleta: una foto o PDF que se sube en la app, se lee y una
--      persona revisa antes de guardar;
--    - registrar_boleta_automatica: para el agente de WhatsApp, cuando escribe
--      un proveedor conocido o Olga se manda la foto de una compra (por ejemplo
--      en el Líder) a su propio chat: queda como gasto de inmediato.
--    Los dos últimos guardan todas las líneas de una vez, marcan la boleta como
--    revisada y recuerdan cómo escribe cada proveedor el ingrediente, para
--    reconocerlo la próxima vez sin importar la marca.
--    - descartar_boleta: borra una boleta que todavía no se guardó (por
--      ejemplo, una foto equivocada).
--
-- Qué NO hace
-- -----------
-- - No cambia ni borra tablas ni datos que ya existan.
-- - No cambia los permisos de hoy: cualquiera del equipo puede anotar compras
--   (como ya puede); cambiar precios sigue siendo solo de dueño/a o encargado/a.
-- - No abre nada al público.
--
-- Se puede aplicar antes o después de la migración del agente de WhatsApp:
-- las dos crean la misma carpeta y la misma regla "boletas_ver" sin chocar.
-- ============================================================================

-- ---------- carpeta privada para fotos y PDF de boletas ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('boletas', 'boletas', false, 10485760,
        array['image/jpeg','image/png','image/webp','image/gif','application/pdf'])
on conflict (id) do update
  set file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- El id de la panadería es la primera carpeta del archivo. Si no es un id válido,
-- devuelve null (y entonces nadie tiene permiso), en vez de dar error.
create or replace function privado.carpeta_negocio(p_name text) returns uuid
language sql stable set search_path to '' as $$
  select case when (storage.foldername(p_name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then ((storage.foldername(p_name))[1])::uuid end
$$;

-- Ver: todo el equipo de esa panadería (la carpeta empieza con el id del negocio).
drop policy if exists boletas_ver on storage.objects;
create policy boletas_ver on storage.objects for select
  using (bucket_id = 'boletas' and privado.es_miembro(privado.carpeta_negocio(name)));

-- Subir: todo el equipo, solo dentro de la carpeta de su panadería.
drop policy if exists boletas_subir on storage.objects;
create policy boletas_subir on storage.objects for insert
  with check (bucket_id = 'boletas' and privado.es_miembro(privado.carpeta_negocio(name)));

-- Borrar fotos: solo dueño/a o encargado/a.
drop policy if exists boletas_borrar on storage.objects;
create policy boletas_borrar on storage.objects for delete
  using (bucket_id = 'boletas' and privado.es_gestor(privado.carpeta_negocio(name)));

-- ---------- reconocer el ingrediente de una línea ----------
-- Primero por cómo lo escribió antes algún proveedor (alias), después por el nombre
-- del ingrediente. Sin importar mayúsculas ni tildes.
create or replace function privado.texto_simple(t text) returns text
language sql immutable set search_path to '' as $$
  select translate(lower(trim(regexp_replace(coalesce(t,''), '\s+', ' ', 'g'))), 'áéíóúüñàèìòù', 'aeiouunaeiou')
$$;

create or replace function privado.reconocer_insumo(p_negocio uuid, p_descripcion text, p_ingrediente text)
returns uuid
language sql stable security definer set search_path to '' as $$
  select coalesce(
    (select a.insumo_id from public.alias_nombres a join public.insumos i on i.id = a.insumo_id
      where a.negocio_id = p_negocio and a.tipo = 'insumo' and i.activo
        and a.alias = privado.texto_simple(p_descripcion) limit 1),
    (select i.id from public.insumos i
      where i.negocio_id = p_negocio and i.activo
        and privado.texto_simple(i.nombre) in (privado.texto_simple(p_ingrediente), privado.texto_simple(p_descripcion))
      order by privado.texto_simple(i.nombre) = privado.texto_simple(p_ingrediente) desc limit 1))
$$;

-- ---------- guardar las líneas de una boleta (uso interno) ----------
-- p_lineas: arreglo de líneas:
--   { "concepto": "Queso gauda", "tipo": "materia_prima" | "general",
--     "categoria": "Lácteos", "insumo_id": uuid | null, "marca": "Colún" | null,
--     "cantidad": 2 (paquetes del ingrediente, como ya usa el Recetario) | null,
--     "total": 15980, "notas": "Llegó: 2 kg" | null,
--     "alias": "QUESO GAUDA LAMINADO 1KG" (como venía escrito en la boleta) | null,
--     "precio": { "costo_presentacion": 7990 } | null }
-- Todo o nada: si una línea está mal, no se guarda ninguna.
create or replace function privado.guardar_boleta(
  p_factura uuid, p_fecha date, p_proveedor text, p_numero text, p_total numeric,
  p_medio_pago text, p_lineas jsonb, p_origen text, p_cambia_precios boolean
) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  v_neg uuid; v_estado text; l jsonb; v_ins uuid; v_tipo text; v_total numeric;
  v_alias text; v_costo numeric; n_compras int := 0; n_precios int := 0;
begin
  select negocio_id, estado into v_neg, v_estado from public.facturas where id = p_factura for update;
  if v_neg is null then raise exception 'Boleta no encontrada' using errcode = '42501'; end if;
  if v_estado <> 'pendiente' then raise exception 'Esta boleta ya fue guardada' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) = 0 then
    raise exception 'La boleta no tiene líneas' using errcode = '23514';
  end if;

  for l in select * from jsonb_array_elements(p_lineas) loop
    v_tipo := case when l->>'tipo' = 'general' then 'general' else 'materia_prima' end;
    v_total := nullif(l->>'total','')::numeric;
    if v_total is null or v_total < 0 or coalesce(trim(l->>'concepto'),'') = '' then
      raise exception 'Hay una línea sin detalle o sin monto' using errcode = '23514';
    end if;
    -- El ingrediente tiene que ser de esta misma panadería.
    v_ins := null;
    if v_tipo = 'materia_prima' and nullif(l->>'insumo_id','') is not null then
      select id into v_ins from public.insumos where id = (l->>'insumo_id')::uuid and negocio_id = v_neg;
    end if;

    insert into public.compras (negocio_id, fecha, tipo, concepto, insumo_id, categoria,
                                proveedor, marca, cantidad, subtotal, total, medio_pago,
                                factura_id, origen, notas)
    values (v_neg, coalesce(p_fecha, current_date), v_tipo, trim(l->>'concepto'), v_ins,
            nullif(trim(l->>'categoria'),''), nullif(trim(p_proveedor),''),
            nullif(trim(l->>'marca'),''), nullif(l->>'cantidad','')::numeric,
            v_total, v_total, nullif(trim(p_medio_pago),''), p_factura, p_origen,
            nullif(trim(l->>'notas'),''));
    n_compras := n_compras + 1;

    if v_ins is not null then
      -- Recordar cómo venía escrito, para reconocerlo la próxima vez sin importar la marca.
      v_alias := privado.texto_simple(l->>'alias');
      if length(v_alias) between 2 and 120 then
        insert into public.alias_nombres (negocio_id, tipo, alias, insumo_id)
        values (v_neg, 'insumo', v_alias, v_ins)
        on conflict (negocio_id, tipo, alias)
          do update set insumo_id = excluded.insumo_id, veces = public.alias_nombres.veces + 1;
      end if;
      v_costo := nullif(l->'precio'->>'costo_presentacion','')::numeric;
      if p_cambia_precios and v_costo is not null and v_costo >= 0 then
        update public.insumos set costo_presentacion = round(v_costo) where id = v_ins and negocio_id = v_neg;
        n_precios := n_precios + 1;
      end if;
    end if;
  end loop;

  update public.facturas
     set estado = 'revisada', fecha = coalesce(p_fecha, fecha),
         proveedor = nullif(trim(p_proveedor),''), numero = nullif(trim(p_numero),''), total = p_total
   where id = p_factura;

  return jsonb_build_object('compras', n_compras, 'precios', n_precios);
end $$;

revoke all on function privado.guardar_boleta(uuid, date, text, text, numeric, text, jsonb, text, boolean) from public, anon, authenticated;

-- ---------- 1) boleta revisada en la app ----------
-- La llama la app cuando alguien del equipo revisa una boleta (foto o PDF subido)
-- y toca Guardar. El precio del ingrediente cambia solo si quien guarda es
-- dueño/a o encargado/a y lo marcó.
create or replace function public.confirmar_boleta(
  p_factura uuid, p_fecha date, p_proveedor text, p_numero text, p_total numeric,
  p_medio_pago text, p_lineas jsonb
) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_neg uuid;
begin
  select negocio_id into v_neg from public.facturas where id = p_factura;
  if v_neg is null or not privado.es_miembro(v_neg) then
    raise exception 'Boleta no encontrada' using errcode = '42501';
  end if;
  return privado.guardar_boleta(p_factura, p_fecha, p_proveedor, p_numero, p_total, p_medio_pago,
                                p_lineas, 'app', privado.es_gestor(v_neg));
end $$;

revoke all on function public.confirmar_boleta(uuid, date, text, text, numeric, text, jsonb) from public, anon;
grant execute on function public.confirmar_boleta(uuid, date, text, text, numeric, text, jsonb) to authenticated;

-- ---------- 2) boleta que llega sola por WhatsApp ----------
-- Para el agente de WhatsApp (solo con la llave de servicio): una boleta de un
-- proveedor conocido, o la foto que Olga se manda a su propio chat desde el
-- teléfono de la panadería, queda como gasto de inmediato, sin aprobación.
-- Usa lo que ya está leído en facturas.datos_leidos: reconoce cada ingrediente
-- (por alias o por nombre) y pasa la cantidad a paquetes cuando se sabe el peso.
-- No cambia precios: eso lo decide una persona en la app.
create or replace function public.registrar_boleta_automatica(p_factura uuid, p_origen text default 'whatsapp')
returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  f record; l jsonb; v_ins uuid; v_pres numeric; v_ub text; v_base numeric; v_cant numeric; v_nota text;
  v_tipo text; v_lineas jsonb := '[]'::jsonb;
begin
  select id, negocio_id, fecha, proveedor, numero, total, datos_leidos into f
    from public.facturas where id = p_factura;
  if f.id is null then raise exception 'Boleta no encontrada' using errcode = '42501'; end if;
  if f.datos_leidos is null or jsonb_typeof(f.datos_leidos->'lineas') <> 'array' then
    raise exception 'La boleta todavía no está leída' using errcode = '23514';
  end if;

  for l in select * from jsonb_array_elements(f.datos_leidos->'lineas') loop
    v_tipo := case when l->>'tipo' = 'general' then 'general' else 'materia_prima' end;
    v_ins := null; v_pres := null; v_ub := null; v_nota := null;
    v_cant := nullif(l->>'cantidad','')::numeric;
    if v_tipo = 'materia_prima' then
      v_ins := privado.reconocer_insumo(f.negocio_id, l->>'descripcion', l->>'ingrediente');
    end if;
    if v_ins is not null then
      select presentacion, unidad_base into v_pres, v_ub from public.insumos where id = v_ins;
      v_base := nullif(l->>'cantidad_base','')::numeric;
      if v_base > 0 and v_pres > 0 then
        v_cant := trim_scale(round(v_base / v_pres, 3));
        v_nota := 'Llegó: ' || trim_scale(round(v_base, 3))::text || ' ' || coalesce(v_ub, '');
      end if;
    end if;
    v_lineas := v_lineas || jsonb_build_object(
      'concepto', coalesce(nullif(trim(l->>'descripcion'),''), '(sin detalle)'),
      'tipo', v_tipo,
      'categoria', coalesce(nullif(l->>'categoria',''), case when v_tipo = 'general' then 'Otros' else 'Materia prima' end),
      'insumo_id', v_ins, 'marca', l->>'marca', 'cantidad', v_cant,
      'total', coalesce(nullif(l->>'total','')::numeric, 0), 'notas', v_nota,
      'alias', l->>'descripcion');
  end loop;

  return privado.guardar_boleta(p_factura, f.fecha, coalesce(f.proveedor, f.datos_leidos->>'proveedor'),
    coalesce(f.numero, f.datos_leidos->>'numero'), coalesce(f.total, nullif(f.datos_leidos->>'total','')::numeric),
    f.datos_leidos->>'medio_pago', v_lineas, coalesce(nullif(p_origen,''), 'whatsapp'), false);
end $$;

revoke all on function public.registrar_boleta_automatica(uuid, text) from public, anon, authenticated;
grant execute on function public.registrar_boleta_automatica(uuid, text) to service_role;

-- ---------- descartar una boleta que todavía no se revisó ----------
-- La foto queda en la carpeta; dueño/a o encargado/a la pueden borrar.
create or replace function public.descartar_boleta(p_factura uuid)
returns boolean
language plpgsql
security definer
set search_path to ''
as $$
declare v_neg uuid;
begin
  select negocio_id into v_neg from public.facturas where id = p_factura and estado = 'pendiente';
  if v_neg is null or not privado.es_miembro(v_neg) then return false; end if;
  delete from public.facturas where id = p_factura and estado = 'pendiente';
  return true;
end $$;

revoke all on function public.descartar_boleta(uuid) from public, anon;
grant execute on function public.descartar_boleta(uuid) to authenticated;
