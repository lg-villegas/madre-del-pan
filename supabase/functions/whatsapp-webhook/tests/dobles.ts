// Dobles de prueba: base en memoria, proveedor que anota envíos y Claude con
// respuestas escritas de antemano.

import type Anthropic from "@anthropic-ai/sdk";
import type { Config } from "../config.ts";
import type { Llamador } from "../agente.ts";
import type { LlamadorBeta } from "../boletas.ts";
import type { Contacto, Db, Factura, FormaPago, Horario, MensajeGuardado, Pedido, Producto, Proveedor, Stock } from "../tipos.ts";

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
  existencias: Stock[] = [];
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
  crearPedido(p: Parameters<Db["crearPedido"]>[0]) {
    const id = `ped${this.pedidos.length + 1}abcdef`;
    this.pedidos.push({ id, estado: "pendiente", created_at: this.reloj().toISOString(), ...p, telefono: this.contactos.find((c) => c.id === p.contacto_id)?.telefono });
    return Promise.resolve(id);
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
  guardarFotoBoleta() {
    const p = `neg-1/foto-${this.fotos.length + 1}.jpg`;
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
  stock() {
    return Promise.resolve(this.existencias);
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
  enviarTexto(para: string, texto: string) {
    this.enviados.push({ para, texto });
    return Promise.resolve(`out-${this.enviados.length}`);
  }
  descargarImagen() {
    return Promise.resolve({ bytes: new Uint8Array([1, 2, 3]), mime: "image/jpeg" });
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
