// Implementación de Db sobre Supabase, con la llave de servicio.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Contacto, Db, Factura, Pedido } from "./tipos.ts";
import { normalizar } from "./herramientas.ts";

const CAMPOS_CONTACTO = "id,telefono,nombre,tipo,notas,ultimo_entrante_at,pausado_hasta,necesita_olga";

function ok<T>(r: { data: T; error: { message: string; code?: string } | null }, que: string): T {
  if (r.error) throw new Error(`${que}: ${r.error.message}`);
  return r.data;
}

export function crearDb(sb: SupabaseClient, negocioId: string): Db {
  const n = { negocio_id: negocioId };
  return {
    async registrarMensaje(m) {
      const r = await sb.from("wa_mensajes").insert({ ...n, ...m });
      if (r.error?.code === "23505") return false; // ya estaba
      ok(r, "Guardar mensaje");
      return true;
    },
    async contacto(telefono) {
      return ok(await sb.from("contactos").select(CAMPOS_CONTACTO).eq("negocio_id", negocioId).eq("telefono", telefono).maybeSingle(), "Leer contacto") as Contacto | null;
    },
    async crearContacto(c) {
      const r = await sb.from("contactos").upsert({ ...n, ...c }, { onConflict: "negocio_id,telefono", ignoreDuplicates: false }).select(CAMPOS_CONTACTO).single();
      return ok(r, "Crear contacto") as Contacto;
    },
    async actualizarContacto(id, cambios) {
      ok(await sb.from("contactos").update(cambios).eq("id", id).eq("negocio_id", negocioId), "Actualizar contacto");
    },
    async historial(contactoId, limite) {
      const filas = ok(await sb.from("wa_mensajes").select("direccion,texto,clase,created_at").eq("contacto_id", contactoId).order("created_at", { ascending: false }).limit(limite), "Leer historial") ?? [];
      return filas.reverse();
    },
    async salientesDelMes() {
      return ok(await sb.rpc("wa_salientes_mes", { p_negocio: negocioId }), "Contar respuestas") as number;
    },
    async avisarTope(mes, texto) {
      const r = await sb.from("wa_avisos").insert({ ...n, tipo: "tope_mes", mes, texto });
      if (r.error?.code === "23505") return false;
      ok(r, "Aviso de tope");
      return true;
    },
    async aviso(a) {
      ok(await sb.from("wa_avisos").insert({ ...n, ...a }), "Guardar aviso");
    },
    async productosActivos() {
      return ok(await sb.from("productos").select("id,nombre,categoria,unidad_venta,precio_venta").eq("negocio_id", negocioId).eq("activo", true).gt("precio_venta", 0).order("nombre"), "Leer productos") ?? [];
    },
    async horarios() {
      return ok(await sb.from("horarios").select("dia_semana,abre,cierra").eq("negocio_id", negocioId).order("dia_semana").order("abre"), "Leer horario") ?? [];
    },
    async diasCerrados(desde, hasta) {
      return ok(await sb.from("dias_cerrados").select("fecha,motivo").eq("negocio_id", negocioId).gte("fecha", desde).lte("fecha", hasta).order("fecha"), "Leer días cerrados") ?? [];
    },
    async crearPedido(p) {
      const { items, ...cab } = p;
      const ped = ok(await sb.from("pedidos").insert({ ...n, ...cab, origen: "whatsapp" }).select("id").single(), "Crear pedido") as { id: string };
      const r = await sb.from("pedido_items").insert(items.map((i) => ({ ...n, ...i, pedido_id: ped.id })));
      if (r.error) {
        await sb.from("pedidos").delete().eq("id", ped.id);
        throw new Error(`Guardar productos del pedido: ${r.error.message}`);
      }
      return ped.id;
    },
    async pedidosDeContacto(contactoId, limite) {
      return ok(await sb.from("pedidos").select("id,estado,retiro_at,nombre_cliente,total_estimado,notas,created_at").eq("contacto_id", contactoId).order("created_at", { ascending: false }).limit(limite), "Leer pedidos") ?? [];
    },
    async pedidosAbiertos() {
      const filas = ok(
        await sb.from("pedidos").select("id,estado,retiro_at,nombre_cliente,total_estimado,notas,created_at,contactos(telefono),pedido_items(producto_id,descripcion,cantidad,unidad,precio_unitario,subtotal)")
          .eq("negocio_id", negocioId).in("estado", ["pendiente", "confirmado"]).order("retiro_at", { ascending: true }).limit(30),
        "Leer pedidos abiertos",
      ) ?? [];
      // deno-lint-ignore no-explicit-any
      return filas.map((f: any) => ({ ...f, telefono: f.contactos?.telefono, items: f.pedido_items, contactos: undefined, pedido_items: undefined })) as Pedido[];
    },
    async cambiarEstadoPedido(id, estado) {
      return ok(await sb.from("pedidos").update({ estado }).eq("id", id).eq("negocio_id", negocioId).select("id,estado,retiro_at,nombre_cliente,total_estimado,notas,created_at").maybeSingle(), "Cambiar pedido") as Pedido | null;
    },
    async guardarFotoBoleta(bytes, mime) {
      const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
      const path = `${negocioId}/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${ext}`;
      ok(await sb.storage.from("boletas").upload(path, bytes, { contentType: mime, upsert: false }), "Subir foto");
      return path;
    },
    async crearFactura(f) {
      const r = ok(await sb.from("facturas").insert({ ...n, ...f, estado: "pendiente" }).select("id").single(), "Crear factura") as { id: string };
      return r.id;
    },
    async ultimaFacturaPendiente() {
      return ok(await sb.from("facturas").select("id,fecha,proveedor,numero,total,datos_leidos,estado,created_at").eq("negocio_id", negocioId).eq("estado", "pendiente").not("datos_leidos", "is", null).order("created_at", { ascending: false }).limit(1).maybeSingle(), "Leer factura") as Factura | null;
    },
    async confirmarFactura(id, medioPago) {
      const f = ok(await sb.from("facturas").select("id,fecha,proveedor,datos_leidos,estado").eq("id", id).eq("negocio_id", negocioId).single(), "Leer factura") as Factura;
      if (f.estado !== "pendiente") return 0;
      // Asocia cada línea a un insumo conocido si el nombre o un alias coincide.
      const [ins, ali] = await Promise.all([
        sb.from("insumos").select("id,nombre").eq("negocio_id", negocioId).eq("activo", true),
        sb.from("alias_nombres").select("alias,insumo_id").eq("negocio_id", negocioId).eq("tipo", "insumo"),
      ]);
      const mapa = new Map<string, string>();
      for (const i of ins.data ?? []) mapa.set(normalizar(i.nombre), i.id);
      // deno-lint-ignore no-explicit-any
      for (const a of (ali.data ?? []) as any[]) if (a.insumo_id) mapa.set(normalizar(a.alias), a.insumo_id);
      const filas = f.datos_leidos.lineas.map((l) => ({
        ...n,
        fecha: f.fecha,
        tipo: l.tipo,
        concepto: l.descripcion,
        insumo_id: l.tipo === "materia_prima" ? mapa.get(normalizar(l.descripcion)) ?? null : null,
        proveedor: f.proveedor,
        cantidad: l.cantidad,
        subtotal: l.total,
        total: l.total,
        medio_pago: medioPago,
        factura_id: f.id,
        origen: "whatsapp",
      }));
      if (filas.length) ok(await sb.from("compras").insert(filas), "Guardar compras");
      ok(await sb.from("facturas").update({ estado: "revisada" }).eq("id", id), "Marcar revisada");
      return filas.length;
    },
    async descartarFactura(id) {
      ok(await sb.from("facturas").delete().eq("id", id).eq("negocio_id", negocioId).eq("estado", "pendiente"), "Descartar factura");
    },
  };
}
