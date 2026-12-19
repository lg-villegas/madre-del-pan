// Implementación de Db sobre Supabase, con la llave de servicio.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Contacto, Db, Factura, Pedido, Stock } from "./tipos.ts";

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
          .eq("negocio_id", negocioId).in("estado", ["pendiente", "confirmado", "listo"]).order("retiro_at", { ascending: true }).limit(30),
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
    async confirmarFactura(id) {
      const r = ok(await sb.rpc("registrar_boleta_automatica", { p_factura: id, p_origen: "whatsapp" }), "Guardar boleta") as Record<string, unknown> | null;
      const n = Number(r?.compras ?? r?.lineas ?? r?.n_compras);
      return Number.isFinite(n) ? n : 0;
    },
    async ingredientes() {
      const filas = ok(await sb.from("insumos").select("nombre").eq("negocio_id", negocioId).eq("activo", true).order("nombre"), "Leer ingredientes") ?? [];
      return filas.map((i: { nombre: string }) => i.nombre);
    },
    async stock() {
      return (ok(await sb.rpc("wa_stock", { p_negocio: negocioId }), "Leer stock") ?? []) as Stock[];
    },
    async anotarSinStock(d) {
      const hoy = new Date().toLocaleDateString("sv", { timeZone: "America/Santiago" });
      ok(await sb.from("demanda_perdida").insert({ ...n, ...d, fecha: hoy, tipo: "consulta", origen: "whatsapp", notas: "Por WhatsApp", registrado_por: null }), "Anotar sin stock");
    },
    async fiadoPendiente() {
      const filas = ok(await sb.rpc("wa_fiado", { p_negocio: negocioId }), "Leer fiado") ?? [];
      // deno-lint-ignore no-explicit-any
      return filas.map((f: any) => ({ nombre: f.nombre, telefono: f.telefono, saldo: Number(f.saldo), ultimo_fiado: f.ultimo_fiado }));
    },
    async entregarPedido(id, formaPago) {
      return Number(ok(await sb.rpc("entregar_pedido", { p_pedido: id, p_forma_pago: formaPago }), "Entregar pedido") ?? 0);
    },
    async descartarFactura(id) {
      ok(await sb.from("facturas").delete().eq("id", id).eq("negocio_id", negocioId).eq("estado", "pendiente"), "Descartar factura");
    },
  };
}
