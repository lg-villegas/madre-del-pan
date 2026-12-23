// Implementación de Db sobre Supabase, con la llave de servicio.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Contacto, Db, Disponible, Factura, Indicacion, Pedido, ResultadoPedido } from "./tipos.ts";
import { chileAInstante, enChile } from "./fechas.ts";

/** Marca de lo que Olga anotó por WhatsApp (conteo o producción), para poder deshacerlo. */
const NOTA_WA = "Por WhatsApp";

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
      return ok(await sb.from("productos").select("id,nombre,categoria,unidad_venta,precio_venta,anticipacion_dias,por_encargo,dias_horneado").eq("negocio_id", negocioId).eq("activo", true).gt("precio_venta", 0).order("nombre"), "Leer productos") ?? [];
    },
    async horarios() {
      return ok(await sb.from("horarios").select("dia_semana,abre,cierra").eq("negocio_id", negocioId).order("dia_semana").order("abre"), "Leer horario") ?? [];
    },
    async diasCerrados(desde, hasta) {
      return ok(await sb.from("dias_cerrados").select("fecha,motivo").eq("negocio_id", negocioId).gte("fecha", desde).lte("fecha", hasta).order("fecha"), "Leer días cerrados") ?? [];
    },
    async pedidosDeContacto(contactoId, limite) {
      return ok(await sb.from("pedidos").select("id,estado,retiro_at,nombre_cliente,total_estimado,notas,created_at,tipo_pago,pago_estado").eq("contacto_id", contactoId).order("created_at", { ascending: false }).limit(limite), "Leer pedidos") ?? [];
    },
    async pedidosAbiertos() {
      const filas = ok(
        await sb.from("pedidos").select("id,estado,retiro_at,nombre_cliente,total_estimado,notas,created_at,tipo_pago,pago_estado,contactos(telefono),pedido_items(producto_id,descripcion,cantidad,unidad,precio_unitario,subtotal)")
          .eq("negocio_id", negocioId).in("estado", ["pendiente", "confirmado", "listo"]).order("retiro_at", { ascending: true }).limit(30),
        "Leer pedidos abiertos",
      ) ?? [];
      // deno-lint-ignore no-explicit-any
      return filas.map((f: any) => ({ ...f, telefono: f.contactos?.telefono, items: f.pedido_items, contactos: undefined, pedido_items: undefined })) as Pedido[];
    },
    async cambiarEstadoPedido(id, estado) {
      return ok(await sb.from("pedidos").update({ estado }).eq("id", id).eq("negocio_id", negocioId).select("id,estado,retiro_at,nombre_cliente,total_estimado,notas,created_at").maybeSingle(), "Cambiar pedido") as Pedido | null;
    },
    async guardarFotoBoleta(bytes, mime, carpeta) {
      const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : mime.includes("pdf") ? "pdf" : "jpg";
      const path = `${negocioId}/${carpeta ? carpeta + "/" : ""}${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${ext}`;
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
    async disponible(fecha) {
      const filas = ok(await sb.rpc("wa_disponible", { p_negocio: negocioId, p_fecha: fecha }), "Leer stock") ?? [];
      // deno-lint-ignore no-explicit-any
      return filas.map((f: any) => ({ ...f, deberia_haber: f.deberia_haber == null ? null : Number(f.deberia_haber), reservado: Number(f.reservado ?? 0), disponible: f.disponible == null ? null : Number(f.disponible) })) as Disponible[];
    },
    async crearPedidoAuto(p) {
      return ok(await sb.rpc("wa_crear_pedido", { p_negocio: negocioId, p_contacto: p.contacto_id, p_nombre: p.nombre, p_retiro: p.retiro_at, p_items: p.items, p_notas: p.notas, p_tipo_pago: p.tipo_pago }), "Crear pedido") as ResultadoPedido;
    },
    async pedidoPorPagar(contactoId) {
      return ok(await sb.from("pedidos").select("id,estado,retiro_at,nombre_cliente,total_estimado,notas,created_at,tipo_pago,pago_estado").eq("negocio_id", negocioId).eq("contacto_id", contactoId)
        .eq("tipo_pago", "transferencia").in("pago_estado", ["pendiente", "rechazado"]).in("estado", ["pendiente", "confirmado", "listo"]).order("created_at", { ascending: false }).limit(1).maybeSingle(), "Leer pedido por pagar") as Pedido | null;
    },
    async guardarComprobante(pedidoId, path, datos) {
      ok(await sb.from("pedidos").update({ pago_estado: "comprobante", comprobante_path: path, comprobante_datos: datos }).eq("id", pedidoId).eq("negocio_id", negocioId), "Guardar comprobante");
    },
    async marcarPago(pedidoId, estado) {
      ok(await sb.from("pedidos").update({ pago_estado: estado, ...(estado === "verificado" ? { forma_pago: "transferencia" } : {}) }).eq("id", pedidoId).eq("negocio_id", negocioId), "Marcar pago");
    },
    async pedidosParaResumen() {
      const filas = ok(
        await sb.from("pedidos").select("id,estado,retiro_at,nombre_cliente,total_estimado,notas,created_at,tipo_pago,pago_estado,confirmado_auto,contactos(telefono,nombre),pedido_items(producto_id,descripcion,cantidad,unidad,precio_unitario,subtotal)")
          .eq("negocio_id", negocioId).in("estado", ["pendiente", "confirmado", "listo"]).order("retiro_at", { ascending: true }).limit(200),
        "Leer pedidos para el resumen",
      ) ?? [];
      // deno-lint-ignore no-explicit-any
      return filas.map((f: any) => ({ ...f, nombre_cliente: f.nombre_cliente ?? f.contactos?.nombre ?? null, telefono: f.contactos?.telefono, items: f.pedido_items, contactos: undefined, pedido_items: undefined })) as Pedido[];
    },
    async sinStockHoy() {
      const hoy = enChile(new Date()).fecha;
      const filas = ok(await sb.from("demanda_perdida").select("producto_id,producto_texto,productos(nombre)").eq("negocio_id", negocioId).eq("fecha", hoy).eq("origen", "whatsapp"), "Leer sin stock") ?? [];
      const m = new Map<string, number>();
      // deno-lint-ignore no-explicit-any
      for (const f of filas as any[]) { const n = f.productos?.nombre ?? f.producto_texto ?? "otro"; m.set(n, (m.get(n) ?? 0) + 1); }
      return [...m.entries()].map(([producto, veces]) => ({ producto, veces })).sort((a, b) => b.veces - a.veces);
    },
    async registrarResumen(fecha, hora, texto) {
      const r = await sb.from("wa_resumenes").insert({ ...n, fecha, hora, texto });
      if (r.error?.code === "23505") return false;
      ok(r, "Guardar resumen");
      return true;
    },
    async ultimoResumen() {
      const r = ok(await sb.from("wa_resumenes").select("created_at").eq("negocio_id", negocioId).order("created_at", { ascending: false }).limit(1).maybeSingle(), "Leer último resumen") as { created_at: string } | null;
      return r?.created_at ?? null;
    },
    async marcarResumenEnviado(fecha, hora) {
      ok(await sb.from("wa_resumenes").update({ enviado: true }).eq("negocio_id", negocioId).eq("fecha", fecha).eq("hora", hora), "Marcar resumen");
    },
    async configurarEncargo(productoId, dias, porEncargo) {
      ok(await sb.from("productos").update({ anticipacion_dias: dias, por_encargo: porEncargo }).eq("id", productoId).eq("negocio_id", negocioId), "Guardar encargo");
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
    async marca() {
      const r = ok(await sb.from("wa_marca").select("texto").eq("negocio_id", negocioId).maybeSingle(), "Leer marca") as { texto: string } | null;
      return r?.texto?.trim() || null;
    },
    async indicaciones() {
      const hoy = enChile(new Date()).fecha;
      return (ok(await sb.from("wa_indicaciones").select("id,texto,hasta").eq("negocio_id", negocioId).eq("activo", true).or(`hasta.is.null,hasta.gte.${hoy}`).order("created_at").limit(30), "Leer indicaciones") ?? []) as Indicacion[];
    },
    async agregarIndicacion(texto, hasta) {
      const r = ok(await sb.from("wa_indicaciones").insert({ ...n, texto, hasta, creado_por: "whatsapp" }).select("id").single(), "Guardar indicación") as { id: string };
      return r.id;
    },
    async quitarIndicacion(id) {
      ok(await sb.from("wa_indicaciones").update({ activo: false }).eq("id", id).eq("negocio_id", negocioId), "Quitar indicación");
    },
    async configurarDiasHorneado(productoId, dias) {
      ok(await sb.from("productos").update({ dias_horneado: dias }).eq("id", productoId).eq("negocio_id", negocioId), "Guardar días de horneado");
    },
    async registrarStock(tipo, fecha, filas) {
      if (!filas.length) return 0;
      const base = { ...n, fecha, notas: NOTA_WA, registrado_por: null };
      if (tipo === "conteo") {
        ok(await sb.from("stock_cierres").insert(filas.map((f) => ({ ...base, producto_id: f.producto_id, cantidad: f.cantidad, teorico: f.teorico ?? null }))), "Guardar conteo");
      } else {
        ok(await sb.from("produccion").insert(filas.map((f) => ({ ...base, producto_id: f.producto_id, cantidad: f.cantidad, origen: "app" }))), "Guardar producción");
      }
      return filas.length;
    },
    async deshacerStockWhatsapp(desde) {
      // deno-lint-ignore no-explicit-any
      const leer = async (tabla: string): Promise<any[]> => ok(await sb.from(tabla).select("id,cantidad,created_at,productos(nombre)").eq("negocio_id", negocioId).eq("notas", NOTA_WA).gte("created_at", desde).order("created_at", { ascending: false }), "Leer lo anotado por WhatsApp") ?? [];
      const [c, p] = await Promise.all([leer("stock_cierres"), leer("produccion")]);
      const ultC = c[0]?.created_at ?? "", ultP = p[0]?.created_at ?? "";
      if (!ultC && !ultP) return [];
      const [tabla, tipo, filas, ult] = ultC >= ultP ? ["stock_cierres", "conteo" as const, c, ultC] : ["produccion", "produccion" as const, p, ultP];
      const lote = filas.filter((f) => f.created_at === ult);
      ok(await sb.from(tabla).delete().eq("negocio_id", negocioId).in("id", lote.map((f) => f.id)), "Deshacer lo anotado");
      return lote.map((f) => ({ tipo, producto: f.productos?.nombre ?? "producto", cantidad: Number(f.cantidad) }));
    },
    async guardarTranscripcion(waId, texto) {
      ok(await sb.from("wa_mensajes").update({ texto }).eq("negocio_id", negocioId).eq("wa_id", waId), "Guardar transcripción");
    },
    async audiosHoy() {
      const desde = chileAInstante(enChile(new Date()).fecha, "00:00")!.toISOString();
      const r = await sb.from("wa_mensajes").select("id", { count: "exact", head: true }).eq("negocio_id", negocioId).eq("clase", "audio").eq("direccion", "entrante").not("texto", "is", null).gte("created_at", desde);
      ok(r, "Contar notas de voz");
      return r.count ?? 0;
    },
    async proveedores() {
      return ok(await sb.from("contactos").select(CAMPOS_CONTACTO).eq("negocio_id", negocioId).eq("tipo", "proveedor").order("nombre"), "Leer proveedores") ?? [];
    },
    async avisosDesde(desde, tipos) {
      let q = sb.from("wa_avisos").select("tipo,texto,created_at").eq("negocio_id", negocioId).in("tipo", tipos).order("created_at").limit(50);
      if (desde) q = q.gt("created_at", desde);
      return ok(await q, "Leer avisos") ?? [];
    },
  };
}
