// Dobles de prueba: base en memoria, proveedor que anota envíos y Claude con
// respuestas escritas de antemano.

import type Anthropic from "@anthropic-ai/sdk";
import type { Config } from "../config.ts";
import type { Llamador } from "../agente.ts";
import type { LlamadorBeta } from "../boletas.ts";
import type { Contacto, DatosComprobante, Db, Disponible, Factura, FormaPago, Horario, Indicacion, MensajeGuardado, PagoEstado, Pedido, Producto, Proveedor, ResultadoPedido, TipoPago } from "../tipos.ts";
import { enChile } from "../fechas.ts";

export const OLGA = "56911111111";
export const CLIENTE = "56922222222";
export const PROVEEDOR = "56933333333";

export function cfgPrueba(c: Partial<Config> = {}): Config {
  return {
    proveedor: "360dialog",
    negocioId: "neg-1",
    numeroNegocio: "56933132627",
    numeroOlga: OLGA,
    numerosEquipo: [],
    soloNumeros: [],
    topeMes: 950,
    pausaHoras: 4,
    webhookToken: "tok",
    appSecret: "secreto-app",
    ycloudSecret: "secreto-ycloud",
    waToken: "wa",
    metaPhoneNumberId: "123",
    wabaId: null,
    numerosAdmin: [],
    datosTransferencia: "Banco Estado, Cuenta RUT 12345678-9, a nombre de Olga Pan",
    titularTransferencia: "Olga Pan",
    horaRetiro: "18:00",
    horasResumen: [10, 12],
    plantillaResumen: null,
    cronToken: "reloj",
    geminiKey: "gem",
    modeloVoz: "gemini-transcribe-1",
    topeVozDia: 280,
    modeloChat: "claude-haiku-5-5",
    modeloBoletas: "claude-sonnet-5-5",
    apagado: false,
    ...c,
  };
}

export const PRODUCTOS: Producto[] = [
  { id: "p-hal", nombre: "Hallullas", categoria: "pan", unidad_venta: "unidad", precio_venta: 200 },
  { id: "p-mul", nombre: "Multigrano", categoria: "pan", unidad_venta: "unidad", precio_venta: 350 },
  { id: "p-jam", nombre: "Jamon", categoria: "fiambre", unidad_venta: "g", precio_venta: 8.5 },
  { id: "p-qm", nombre: "Pan de queso mini", categoria: "pan", unidad_venta: "unidad", precio_venta: 2000 },
  { id: "p-qg", nombre: "Queso gauda", categoria: "fiambre", unidad_venta: "g", precio_venta: 15 },
  { id: "p-cen", nombre: "Pan de centeno", categoria: "pan", unidad_venta: "unidad", precio_venta: 300, dias_horneado: [2, 5] },
  { id: "p-can", nombre: "Canapes surtidos", categoria: "eventos", unidad_venta: "unidad", precio_venta: 600, anticipacion_dias: 1, por_encargo: true },
];

export class DbFalsa implements Db {
  contactos: Contacto[] = [];
  mensajes: (MensajeGuardado & { wa_id: string; contacto_id: string | null; enviado_por: string })[] = [];
  avisos: { tipo: string; texto: string; mes?: string }[] = [];
  pedidos: (Pedido & { contacto_id: string })[] = [];
  facturas: (Factura & { foto_path: string })[] = [];
  compras: Record<string, unknown>[] = [];
  fotos: string[] = [];
  horas: Horario[] = [];
  cerrados: { fecha: string; motivo: string | null }[] = [];
  salientesExtra = 0;
  /** Conteo de hoy por producto (null o ausente: no hay conteo). */
  conteo: Record<string, number | null> = {};
  resumenes: { fecha: string; hora: number; texto: string; enviado: boolean; created_at: string }[] = [];
  encargos: Record<string, { dias: number; porEncargo: boolean }> = {};
  indicacionesGuardadas: (Indicacion & { activo: boolean })[] = [];
  marcaTexto: string | null = null;
  horneado: Record<string, number[] | null> = {};
  sinStock: Record<string, unknown>[] = [];
  ventas: Record<string, unknown>[] = [];
  fiados: { nombre: string | null; telefono: string | null; saldo: number; ultimo_fiado: string | null }[] = [];
  reloj = () => new Date();

  registrarMensaje(m: Parameters<Db["registrarMensaje"]>[0]) {
    if (this.mensajes.some((x) => x.wa_id === m.wa_id)) return Promise.resolve(false);
    this.mensajes.push({ ...m, texto: m.texto, created_at: this.reloj().toISOString() });
    return Promise.resolve(true);
  }
  contacto(t: string) {
    return Promise.resolve(this.contactos.find((c) => c.telefono === t) ?? null);
  }
  crearContacto(c: { telefono: string; nombre: string | null; tipo: Contacto["tipo"] }) {
    const n: Contacto = { id: `c-${this.contactos.length + 1}`, notas: null, ultimo_entrante_at: null, pausado_hasta: null, necesita_olga: false, ...c };
    this.contactos.push(n);
    return Promise.resolve(n);
  }
  actualizarContacto(id: string, cambios: Partial<Contacto>) {
    Object.assign(this.contactos.find((c) => c.id === id)!, cambios);
    return Promise.resolve();
  }
  historial(id: string, limite: number) {
    return Promise.resolve(this.mensajes.filter((m) => m.contacto_id === id).slice(-limite));
  }
  salientesDelMes() {
    return Promise.resolve(this.mensajes.filter((m) => m.direccion === "saliente").length + this.salientesExtra);
  }
  avisarTope(mes: string, texto: string) {
    if (this.avisos.some((a) => a.tipo === "tope_mes" && a.mes === mes)) return Promise.resolve(false);
    this.avisos.push({ tipo: "tope_mes", texto, mes });
    return Promise.resolve(true);
  }
  aviso(a: { tipo: string; texto: string }) {
    this.avisos.push(a);
    return Promise.resolve();
  }
  productosActivos() {
    return Promise.resolve(PRODUCTOS);
  }
  horarios() {
    return Promise.resolve(this.horas);
  }
  diasCerrados(desde: string, hasta: string) {
    return Promise.resolve(this.cerrados.filter((c) => c.fecha >= desde && c.fecha <= hasta));
  }
  pedidosDeContacto(id: string) {
    return Promise.resolve(this.pedidos.filter((p) => p.contacto_id === id));
  }
  pedidosAbiertos() {
    return Promise.resolve(this.pedidos.filter((p) => ["pendiente", "confirmado", "listo"].includes(p.estado)));
  }
  cambiarEstadoPedido(id: string, estado: string) {
    const p = this.pedidos.find((x) => x.id === id);
    if (p) p.estado = estado;
    return Promise.resolve(p ?? null);
  }
  guardarFotoBoleta(_b?: Uint8Array, _m?: string, carpeta?: string) {
    const p = `neg-1/${carpeta ? carpeta + "/" : ""}foto-${this.fotos.length + 1}.jpg`;
    this.fotos.push(p);
    return Promise.resolve(p);
  }
  crearFactura(f: Parameters<Db["crearFactura"]>[0]) {
    const id = `f-${this.facturas.length + 1}`;
    this.facturas.push({ id, estado: "pendiente", created_at: this.reloj().toISOString(), ...f });
    return Promise.resolve(id);
  }
  ultimaFacturaPendiente() {
    return Promise.resolve([...this.facturas].reverse().find((f) => f.estado === "pendiente") ?? null);
  }
  confirmarFactura(id: string) {
    const f = this.facturas.find((x) => x.id === id)!;
    for (const l of f.datos_leidos.lineas) this.compras.push({ concepto: l.descripcion, total: l.total, tipo: l.tipo, factura_id: id, medio_pago: f.datos_leidos.medio_pago, origen: "whatsapp" });
    f.estado = "revisada";
    return Promise.resolve(f.datos_leidos.lineas.length);
  }
  ingredientes() {
    return Promise.resolve(["Harina", "Queso llanero"]);
  }
  private reservadoHoy(productoId: string, hoy: string) {
    return this.pedidos.filter((p) => ["pendiente", "confirmado", "listo"].includes(p.estado) && p.retiro_at && enChile(new Date(p.retiro_at)).fecha === hoy)
      .flatMap((p) => p.items ?? []).filter((i) => i.producto_id === productoId).reduce((s, i) => s + i.cantidad, 0);
  }
  disponible(fecha: string): Promise<Disponible[]> {
    const hoy = enChile(this.reloj()).fecha;
    return Promise.resolve(PRODUCTOS.map((p) => {
      const deberia = fecha === hoy ? (this.conteo[p.id] ?? null) : null;
      const reservado = this.reservadoHoy(p.id, fecha);
      return { producto_id: p.id, nombre: p.nombre, unidad_venta: p.unidad_venta, por_encargo: !!p.por_encargo, anticipacion_dias: p.anticipacion_dias ?? 0, dias_horneado: p.dias_horneado ?? null, deberia_haber: deberia, reservado, disponible: deberia == null ? null : deberia - reservado };
    }));
  }
  /** Mismas reglas que wa_crear_pedido en la base. */
  crearPedidoAuto(p: { contacto_id: string; nombre: string | null; retiro_at: string; items: { producto_id: string; cantidad: number }[]; notas: string | null; tipo_pago: TipoPago }): Promise<ResultadoPedido> {
    const hoy = enChile(this.reloj()).fecha;
    const dia = enChile(new Date(p.retiro_at)).fecha;
    const problemas: NonNullable<ResultadoPedido["problemas"]> = [];
    const sinConteo: string[] = [];
    const diaSem = (f: string) => new Date(f + "T12:00:00Z").getUTCDay();
    for (const it of p.items) {
      const prod = PRODUCTOS.find((x) => x.id === it.producto_id)!;
      const ant = prod.anticipacion_dias ?? 0;
      const dias = prod.dias_horneado ?? null;
      let proximo: string | undefined;
      if (dias) for (let k = Math.max(ant, 1); k <= 21; k++) { const f = enChile(new Date(this.reloj().getTime() + k * 864e5)).fecha; if (dias.includes(diaSem(f))) { proximo = f; break; } }
      const horneaHoy = !dias || dias.includes(diaSem(hoy));
      if (dias && dia > hoy && !dias.includes(diaSem(dia))) { problemas.push({ tipo: "dia_horneado", detalle: `${prod.nombre} no se hace ese día.`, producto: prod.nombre, desde: proximo }); continue; }
      if (dias && dia === hoy && this.conteo[prod.id] == null && !horneaHoy) { problemas.push({ tipo: "dia_horneado", detalle: `${prod.nombre} no se hace hoy.`, producto: prod.nombre, desde: proximo }); continue; }
      if (ant > 0) {
        const desde = enChile(new Date(this.reloj().getTime() + ant * 864e5)).fecha;
        if (dia < desde) problemas.push({ tipo: "anticipacion", detalle: `${prod.nombre} se pide con ${ant} día(s) de anticipación.`, producto: prod.nombre, desde });
        continue;
      }
      if (dia !== hoy) continue;
      const c = this.conteo[prod.id];
      if (c == null) { sinConteo.push(prod.nombre); continue; }
      const disp = c - this.reservadoHoy(prod.id, hoy);
      if (it.cantidad > disp) problemas.push({ tipo: "falta", detalle: `De ${prod.nombre} quedan ${Math.max(0, disp)}.`, producto: prod.nombre, disponible: Math.max(0, disp) });
    }
    if (problemas.length) return Promise.resolve({ ok: false, problemas });
    const id = `ped${this.pedidos.length + 1}abcdef`;
    const items = p.items.map((it) => {
      const prod = PRODUCTOS.find((x) => x.id === it.producto_id)!;
      return { producto_id: prod.id, descripcion: prod.nombre, cantidad: it.cantidad, unidad: (prod.unidad_venta === "g" ? "g" : "unidad") as "g" | "unidad", precio_unitario: prod.precio_venta, subtotal: Math.round(prod.precio_venta * it.cantidad) };
    });
    const total = items.reduce((s, i) => s + i.subtotal, 0);
    const estado = sinConteo.length ? "pendiente" : "confirmado";
    this.pedidos.push({ id, estado, contacto_id: p.contacto_id, nombre_cliente: p.nombre, retiro_at: p.retiro_at, notas: p.notas, total_estimado: total, items, tipo_pago: p.tipo_pago, pago_estado: "pendiente", confirmado_auto: estado === "confirmado", created_at: this.reloj().toISOString(), telefono: this.contactos.find((c) => c.id === p.contacto_id)?.telefono });
    return Promise.resolve({ ok: true, pedido_id: id, estado, total, problemas: [], sin_conteo: sinConteo });
  }
  pedidoPorPagar(contactoId: string) {
    return Promise.resolve([...this.pedidos].reverse().find((p) => p.contacto_id === contactoId && p.tipo_pago === "transferencia" && ["pendiente", "rechazado"].includes(p.pago_estado ?? "") && ["pendiente", "confirmado", "listo"].includes(p.estado)) ?? null);
  }
  comprobantes: { pedido: string; path: string | null; datos: DatosComprobante }[] = [];
  guardarComprobante(pedido: string, path: string | null, datos: DatosComprobante) {
    this.comprobantes.push({ pedido, path, datos });
    this.pedidos.find((p) => p.id === pedido)!.pago_estado = "comprobante";
    return Promise.resolve();
  }
  marcarPago(pedido: string, estado: PagoEstado) {
    const p = this.pedidos.find((x) => x.id === pedido)!;
    p.pago_estado = estado;
    return Promise.resolve();
  }
  pedidosParaResumen() {
    return this.pedidosAbiertos();
  }
  sinStockHoy() {
    const m = new Map<string, number>();
    for (const d of this.sinStock) {
      const n = PRODUCTOS.find((p) => p.id === d.producto_id)?.nombre ?? String(d.producto_texto ?? "otro");
      m.set(n, (m.get(n) ?? 0) + 1);
    }
    return Promise.resolve([...m.entries()].map(([producto, veces]) => ({ producto, veces })));
  }
  registrarResumen(fecha: string, hora: number, texto: string) {
    if (this.resumenes.some((r) => r.fecha === fecha && r.hora === hora)) return Promise.resolve(false);
    this.resumenes.push({ fecha, hora, texto, enviado: false, created_at: this.reloj().toISOString() });
    return Promise.resolve(true);
  }
  ultimoResumen() {
    return Promise.resolve(this.resumenes.at(-1)?.created_at ?? null);
  }
  marcarResumenEnviado(fecha: string, hora: number) {
    this.resumenes.find((r) => r.fecha === fecha && r.hora === hora)!.enviado = true;
    return Promise.resolve();
  }
  configurarEncargo(id: string, dias: number, porEncargo: boolean) {
    this.encargos[id] = { dias, porEncargo };
    return Promise.resolve();
  }
  marca() {
    return Promise.resolve(this.marcaTexto);
  }
  indicaciones() {
    const hoy = enChile(this.reloj()).fecha;
    return Promise.resolve(this.indicacionesGuardadas.filter((x) => x.activo && (!x.hasta || x.hasta >= hoy)).map(({ id, texto, hasta }) => ({ id, texto, hasta })));
  }
  agregarIndicacion(texto: string, hasta: string | null) {
    const id = `ind-${this.indicacionesGuardadas.length + 1}`;
    this.indicacionesGuardadas.push({ id, texto, hasta, activo: true });
    return Promise.resolve(id);
  }
  quitarIndicacion(id: string) {
    this.indicacionesGuardadas.find((x) => x.id === id)!.activo = false;
    return Promise.resolve();
  }
  stockAnotado: { tipo: "conteo" | "produccion"; fecha: string; producto_id: string; cantidad: number; teorico: number | null; lote: number }[] = [];
  private lotes = 0;
  registrarStock(tipo: "conteo" | "produccion", fecha: string, filas: { producto_id: string; cantidad: number; teorico?: number | null }[]) {
    const lote = ++this.lotes;
    for (const f of filas) {
      this.stockAnotado.push({ tipo, fecha, producto_id: f.producto_id, cantidad: f.cantidad, teorico: f.teorico ?? null, lote });
      this.conteo[f.producto_id] = tipo === "conteo" ? f.cantidad : (this.conteo[f.producto_id] ?? 0) + f.cantidad;
    }
    return Promise.resolve(filas.length);
  }
  deshacerStockWhatsapp(_desde: string) {
    const ult = Math.max(0, ...this.stockAnotado.map((x) => x.lote));
    const lote = this.stockAnotado.filter((x) => x.lote === ult);
    this.stockAnotado = this.stockAnotado.filter((x) => x.lote !== ult);
    for (const x of lote) this.conteo[x.producto_id] = x.tipo === "conteo" ? (x.teorico ?? null) : (this.conteo[x.producto_id] ?? 0) - x.cantidad;
    return Promise.resolve(lote.map((x) => ({ tipo: x.tipo, producto: PRODUCTOS.find((p) => p.id === x.producto_id)?.nombre ?? "producto", cantidad: x.cantidad })));
  }
  configurarDiasHorneado(id: string, dias: number[] | null) {
    this.horneado[id] = dias;
    return Promise.resolve();
  }
  guardarTranscripcion(waId: string, texto: string) {
    const m = this.mensajes.find((x) => x.wa_id === waId);
    if (m) m.texto = texto;
    return Promise.resolve();
  }
  audiosExtra = 0;
  audiosHoy() {
    return Promise.resolve(this.mensajes.filter((m) => m.clase === "audio" && m.direccion === "entrante" && m.texto).length + this.audiosExtra);
  }
  proveedores() {
    return Promise.resolve(this.contactos.filter((c) => c.tipo === "proveedor"));
  }
  avisosDesde(desde: string | null, tipos: string[]) {
    return Promise.resolve(this.avisos.filter((a) => tipos.includes(a.tipo)).map((a) => ({ ...a, created_at: this.reloj().toISOString() })));
  }
  anotarSinStock(d: Record<string, unknown>) {
    this.sinStock.push(d);
    return Promise.resolve();
  }
  fiadoPendiente() {
    return Promise.resolve(this.fiados);
  }
  entregarPedido(id: string, forma: FormaPago) {
    const p = this.pedidos.find((x) => x.id === id)!;
    if (!["pendiente", "confirmado", "listo"].includes(p.estado)) return Promise.reject(new Error("Este pedido ya está " + p.estado));
    for (const i of p.items ?? []) if (i.producto_id) this.ventas.push({ producto_id: i.producto_id, cantidad: i.cantidad, total: i.subtotal, forma_pago: forma, origen: "whatsapp", pedido_id: id, contacto_id: p.contacto_id });
    p.estado = "entregado";
    return Promise.resolve((p.items ?? []).filter((i) => i.producto_id).length);
  }
  descartarFactura(id: string) {
    this.facturas = this.facturas.filter((f) => f.id !== id);
    return Promise.resolve();
  }
}

export class ProveedorFalso implements Proveedor {
  nombre = "falso";
  enviados: { para: string; texto: string }[] = [];
  plantillas: { para: string; nombre: string; parametros: string[] }[] = [];
  enviarTexto(para: string, texto: string) {
    this.enviados.push({ para, texto });
    return Promise.resolve(`out-${this.enviados.length}`);
  }
  enviarPlantilla(para: string, nombre: string, _idioma: string, parametros: string[]) {
    this.plantillas.push({ para, nombre, parametros });
    return Promise.resolve(`tpl-${this.plantillas.length}`);
  }
  descargarImagen(m: { mime?: string }) {
    return Promise.resolve({ bytes: new Uint8Array([1, 2, 3]), mime: m?.mime ?? "image/jpeg" });
  }
}

type Bloque = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: unknown };

export function respuesta(stop: string, bloques: Bloque[]): Anthropic.Message {
  return { id: "msg", type: "message", role: "assistant", model: "claude-haiku-5-5", stop_reason: stop, content: bloques, usage: {} } as unknown as Anthropic.Message;
}

export class ClaudeFalso implements Llamador {
  llamadas: Anthropic.MessageCreateParamsNonStreaming[] = [];
  constructor(public guion: Anthropic.Message[]) {}
  crear(p: Anthropic.MessageCreateParamsNonStreaming) {
    this.llamadas.push(structuredClone(p));
    const r = this.guion.shift();
    if (!r) throw new Error("Claude falso sin más respuestas");
    return Promise.resolve(r);
  }
}

export class ClaudeBetaFalso implements LlamadorBeta {
  llamadas: Anthropic.Beta.MessageCreateParamsNonStreaming[] = [];
  constructor(public json: unknown, public stop = "end_turn") {}
  crear(p: Anthropic.Beta.MessageCreateParamsNonStreaming) {
    this.llamadas.push(p);
    return Promise.resolve({ stop_reason: this.stop, content: [{ type: "text", text: JSON.stringify(this.json) }] } as unknown as Anthropic.Beta.BetaMessage);
  }
}
