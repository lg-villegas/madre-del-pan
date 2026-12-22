// Resumen de pedidos para Olga, a las 7, 10, 12, 17 y 20 horas de Chile (WA_HORAS_RESUMEN).
// Lo pide el reloj de Supabase (pg_cron) cada hora; solo sale en las horas configuradas y una vez por hora.
// Queda guardado en wa_resumenes, así Olga también lo ve en la app aunque no se le pueda escribir.

import type { Config } from "./config.ts";
import { enChile, textoFechaHora } from "./fechas.ts";
import { ventanaAbierta } from "./reglas.ts";
import { clp, codigo, detalleItems } from "./texto.ts";
import type { Db, Pedido, Proveedor } from "./tipos.ts";

const LIMITE_WHATSAPP = 3900; // WhatsApp corta en 4096 caracteres

function linea(p: Pedido, conDia = false): string {
  const quien = p.nombre_cliente ?? (p.telefono ? "+" + p.telefono : "sin nombre");
  const hora = p.retiro_at ? (conDia ? textoFechaHora(new Date(p.retiro_at)).replace(" a las", "") : enChile(new Date(p.retiro_at)).hora) : "";
  const pago = p.tipo_pago === "transferencia"
    ? (p.pago_estado === "verificado" ? "pagado" : p.pago_estado === "comprobante" ? "comprobante por revisar" : "transferencia sin pagar")
    : "paga al retirar";
  const total = p.total_estimado != null ? ` ${clp(p.total_estimado)}` : "";
  return `• ${codigo(p.id)} ${quien}${hora ? ` ${hora}` : ""}: ${detalleItems(p.items)}.${total}, ${pago}.`;
}

export interface DatosResumen {
  pedidos: Pedido[];
  sinStock: { producto: string; veces: number }[];
  avisos: { tipo: string; texto: string; created_at: string }[];
  /** Cuándo salió el resumen anterior, para contar lo nuevo. */
  desde: string | null;
  ahora: Date;
}

export function armarResumen(d: DatosResumen): string {
  const hoy = enChile(d.ahora).fecha;
  const deHoy = d.pedidos.filter((p) => p.retiro_at && enChile(new Date(p.retiro_at)).fecha === hoy);
  const despues = d.pedidos.filter((p) => p.retiro_at && enChile(new Date(p.retiro_at)).fecha > hoy);
  const atrasados = d.pedidos.filter((p) => p.retiro_at && enChile(new Date(p.retiro_at)).fecha < hoy);
  const porConfirmar = d.pedidos.filter((p) => p.estado === "pendiente");
  const pagos = d.pedidos.filter((p) => p.tipo_pago === "transferencia" && p.pago_estado === "comprobante");
  const nuevos = d.desde ? d.pedidos.filter((p) => p.created_at > d.desde!).length : d.pedidos.length;

  const partes: string[] = [`*Resumen de pedidos*, ${textoFechaHora(d.ahora)}`];
  partes.push(nuevos ? `${nuevos} ${nuevos === 1 ? "pedido nuevo" : "pedidos nuevos"} desde el resumen anterior.` : "Sin pedidos nuevos desde el resumen anterior.");
  if (porConfirmar.length) partes.push(`*Te toca confirmar* (no había conteo de stock):\n${porConfirmar.map((p) => linea(p)).join("\n")}\nEscríbeme "confirmar CÓDIGO" o "rechazar CÓDIGO".`);
  if (pagos.length) partes.push(`*Pagos por revisar en el banco*:\n${pagos.map((p) => linea(p)).join("\n")}\nCuando lo veas, escríbeme "pago CÓDIGO ok" o "pago CÓDIGO no".`);
  partes.push(deHoy.length ? `*Para hoy* (${deHoy.length}):\n${deHoy.map((p) => linea(p)).join("\n")}` : "*Para hoy*: ningún pedido.");
  const apartado = new Map<string, { descripcion: string; unidad: string; cantidad: number }>();
  for (const p of deHoy) for (const i of p.items ?? []) {
    const k = `${i.producto_id ?? i.descripcion}|${i.unidad}`;
    const a = apartado.get(k) ?? { descripcion: i.descripcion, unidad: i.unidad, cantidad: 0 };
    a.cantidad += Number(i.cantidad) || 0;
    apartado.set(k, a);
  }
  if (apartado.size) partes.push(`*Apartado para hoy* (no vender de vitrina): ${[...apartado.values()].sort((a, b) => a.descripcion.localeCompare(b.descripcion, "es")).map((a) => a.unidad === "g" ? `${a.cantidad} g de ${a.descripcion}` : `${a.cantidad} ${a.descripcion}`).join(", ")}.`);
  if (despues.length) partes.push(`*Encargos de mañana en adelante* (${despues.length}):\n${despues.map((p) => linea(p, true)).join("\n")}`);
  if (atrasados.length) partes.push(`*No se retiraron* (quedaron abiertos):\n${atrasados.map((p) => linea(p, true)).join("\n")}`);
  if (d.sinStock.length) partes.push(`*Pidieron y no había hoy*: ${d.sinStock.slice(0, 8).map((s) => `${s.producto} (${s.veces})`).join(", ")}.`);
  const derivados = d.avisos.filter((a) => a.tipo === "derivado");
  if (derivados.length) partes.push(`*Clientes que esperan tu respuesta*:\n${derivados.slice(0, 8).map((a) => `• ${a.texto}`).join("\n")}`);
  const prov = d.avisos.filter((a) => a.tipo === "proveedor");
  if (prov.length) partes.push(`*Mensajes de proveedores*:\n${prov.slice(0, 8).map((a) => `• ${a.texto}`).join("\n")}`);

  let t = partes.join("\n\n");
  if (t.length > LIMITE_WHATSAPP) t = t.slice(0, LIMITE_WHATSAPP - 60).replace(/\n[^\n]*$/, "") + "\n\n(Sigue en la app: Más → Pedidos.)";
  return t;
}

export async function datosResumen(db: Db, ahora: Date): Promise<DatosResumen> {
  const desde = await db.ultimoResumen();
  const [pedidos, sinStock, avisos] = await Promise.all([db.pedidosParaResumen(), db.sinStockHoy(), db.avisosDesde(desde, ["derivado", "proveedor"])]);
  return { pedidos, sinStock, avisos, desde, ahora };
}

export interface EnvioResumen {
  db: Db;
  cfg: Config;
  proveedor: Proveedor;
  /** Envía dentro de la ventana de 24 horas y bajo el tope; false si no se pudo. */
  enviar: (telefono: string, texto: string) => Promise<boolean>;
  ahora: Date;
}

/** Arma, guarda y manda el resumen de esta hora. Devuelve qué pasó. */
export async function enviarResumen(e: EnvioResumen, forzar = false): Promise<string> {
  const { db, cfg, ahora } = e;
  const c = enChile(ahora);
  const hora = Number(c.hora.slice(0, 2));
  if (!forzar && !cfg.horasResumen.includes(hora)) return `no es hora de resumen (${c.hora})`;
  const texto = armarResumen(await datosResumen(db, ahora));
  if (!(await db.registrarResumen(c.fecha, hora, texto))) return "ya se armó el resumen de esta hora";

  let enviados = 0;
  for (const tel of [cfg.numeroOlga, ...cfg.numerosAdmin]) {
    if (await e.enviar(tel, texto)) { enviados++; continue; }
    // Fuera de las 24 horas: solo con plantilla aprobada (Meta la cobra).
    const k = await db.contacto(tel);
    if (cfg.plantillaResumen && e.proveedor.enviarPlantilla && !(k && ventanaAbierta(k.ultimo_entrante_at, ahora))) {
      const n = (await db.pedidosParaResumen()).length;
      const id = await e.proveedor.enviarPlantilla(tel, cfg.plantillaResumen, "es", [String(n)]).catch(() => null);
      if (id) {
        enviados++;
        if (k) await db.registrarMensaje({ wa_id: id, contacto_id: k.id, direccion: "saliente", clase: "plantilla", texto: `[plantilla ${cfg.plantillaResumen}]`, enviado_por: "agente" });
      }
    }
  }
  if (enviados) await db.marcarResumenEnviado(c.fecha, hora);
  return enviados ? `resumen enviado a ${enviados}` : "resumen guardado en la app (no se pudo mandar por WhatsApp)";
}
