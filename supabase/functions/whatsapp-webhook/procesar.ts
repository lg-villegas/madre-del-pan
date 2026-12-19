// Qué hacer con cada aviso de WhatsApp. Recibe todo lo externo (base,
// proveedor, Claude) como parámetros para poder probarlo con dobles.

import type { Config } from "./config.ts";
import { type Llamador, responder } from "./agente.ts";
import { leerBoleta, type LlamadorBeta, resumenParaOlga } from "./boletas.ts";
import { enChile } from "./fechas.ts";
import type { Contexto } from "./herramientas.ts";
import { decidir, esNo, esSi, mesChile, pausaHasta, quedanRespuestas, tipoSegunNumero, ventanaAbierta } from "./reglas.ts";
import type { Contacto, Db, Evento, Proveedor } from "./tipos.ts";

export interface Deps {
  cfg: Config;
  db: Db;
  proveedor: Proveedor;
  llamador: Llamador;
  llamadorBeta: LlamadorBeta;
  ahora?: () => Date;
}

const HISTORIAL = 20;
const BOLETA_VIGENTE_HORAS = 48;

async function contactoDe(db: Db, cfg: Config, telefono: string, nombre?: string): Promise<Contacto> {
  const c = await db.contacto(telefono);
  if (c) return c;
  return db.crearContacto({ telefono, nombre: nombre?.trim() || null, tipo: tipoSegunNumero(telefono, cfg) ?? "cliente" });
}

/** Envía respetando la ventana de 24 horas y el tope del mes. */
export async function enviar(deps: Deps, telefono: string, texto: string): Promise<boolean> {
  const { cfg, db, proveedor } = deps;
  const ahora = (deps.ahora ?? (() => new Date()))();
  const c = await db.contacto(telefono);
  if (!c || !ventanaAbierta(c.ultimo_entrante_at, ahora)) return false;
  const usadas = await db.salientesDelMes();
  if (!quedanRespuestas(usadas, cfg.topeMes)) {
    const mes = mesChile(ahora);
    const nuevo = await db.avisarTope(mes, `Se llegó al tope de ${cfg.topeMes} respuestas del mes ${mes}. El agente dejó de contestar hasta el próximo mes.`);
    if (nuevo) {
      const olga = await db.contacto(cfg.numeroOlga);
      if (olga && ventanaAbierta(olga.ultimo_entrante_at, ahora)) {
        const id = await proveedor.enviarTexto(cfg.numeroOlga, `Aviso: el agente llegó al tope de ${cfg.topeMes} respuestas de este mes y dejó de contestar. Vuelve a contestar el día 1.`).catch(() => null);
        await db.registrarMensaje({ wa_id: id ?? `local-${crypto.randomUUID()}`, contacto_id: olga.id, direccion: "saliente", clase: "texto", texto: "[aviso de tope]", enviado_por: "agente" });
      }
    }
    return false;
  }
  const id = await proveedor.enviarTexto(telefono, texto);
  await db.registrarMensaje({ wa_id: id ?? `local-${crypto.randomUUID()}`, contacto_id: c.id, direccion: "saliente", clase: "texto", texto, enviado_por: "agente" });
  return true;
}

export async function procesarEvento(deps: Deps, ev: Evento): Promise<string> {
  const { cfg, db } = deps;
  const ahora = (deps.ahora ?? (() => new Date()))();

  if (ev.tipo === "eco") {
    // Olga contestó a mano desde la app: el agente se calla en ese chat por unas horas.
    if (cfg.soloNumeros.length && !cfg.soloNumeros.includes(ev.para)) return "ignorado: modo prueba";
    const c = await contactoDe(db, cfg, ev.para);
    const nuevo = await db.registrarMensaje({ wa_id: ev.id, contacto_id: c.id, direccion: "eco", clase: "texto", texto: ev.texto ?? null, enviado_por: "olga" });
    if (!nuevo) return "repetido";
    if (c.tipo === "cliente") await db.actualizarContacto(c.id, { pausado_hasta: pausaHasta(ahora, cfg.pausaHoras) });
    return "pausado";
  }

  const c = await contactoDe(db, cfg, ev.de, ev.nombre);
  const d = decidir({ cfg, contacto: c, clase: ev.clase, ahora });
  if (d.accion === "ignorar") return `ignorado: ${d.motivo}`;

  let mediaPath: string | null = null;
  let foto: { bytes: Uint8Array; mime: string } | null = null;
  if (d.accion === "boleta" && ev.imagen) {
    try {
      foto = await deps.proveedor.descargarImagen(ev.imagen);
      mediaPath = await db.guardarFotoBoleta(foto.bytes, foto.mime);
    } catch (e) {
      console.error("No se pudo bajar la foto:", (e as Error).message);
    }
  }

  const nuevo = await db.registrarMensaje({ wa_id: ev.id, contacto_id: c.id, direccion: "entrante", clase: ev.clase, texto: ev.texto ?? null, media_path: mediaPath, enviado_por: ev.de === cfg.numeroOlga ? "olga" : "cliente" });
  if (!nuevo) return "repetido";
  const cambios: Partial<Contacto> = { ultimo_entrante_at: ev.fecha.toISOString() };
  if (!c.nombre && ev.nombre) cambios.nombre = ev.nombre;
  await db.actualizarContacto(c.id, cambios);
  c.ultimo_entrante_at = cambios.ultimo_entrante_at!;

  const responderA = (t: string) => enviar(deps, c.telefono, t);

  if (d.accion === "registrar") {
    if (c.tipo === "proveedor" && ev.texto) await db.aviso({ tipo: "proveedor", texto: `Mensaje de proveedor ${c.nombre ?? "+" + c.telefono}: ${ev.texto.slice(0, 300)}`, contacto_id: c.id });
    return `registrado: ${d.motivo}`;
  }

  if (d.accion === "boleta") {
    if (!foto || !mediaPath) {
      await responderA("No pude bajar la foto. ¿Me la mandas de nuevo?");
      return "boleta: sin foto";
    }
    const datos = await leerBoleta({ llamador: deps.llamadorBeta, modelo: cfg.modeloBoletas, bytes: foto.bytes, mime: foto.mime, nota: ev.imagen?.caption, ingredientes: await db.ingredientes() });
    if (!datos || !datos.es_boleta) {
      await responderA(datos ? "Esa foto no parece una boleta. Si lo es, mándala más de cerca y con buena luz." : "No pude leer la boleta. ¿La mandas de nuevo, más de cerca y con buena luz?");
      return "boleta: no leída";
    }
    await db.crearFactura({ fecha: datos.fecha ?? enChile(ahora).fecha, proveedor: datos.proveedor, numero: datos.numero, total: datos.total, foto_path: mediaPath, datos_leidos: datos });
    await responderA(resumenParaOlga(datos));
    return "boleta: pendiente";
  }

  const ctx: Contexto = {
    db,
    cfg,
    contacto: c,
    ahora,
    proveedor: deps.proveedor,
    enviarA: (tel, t) => enviar(deps, tel, t),
    avisarOlga: (t) => enviar(deps, cfg.numeroOlga, t),
  };

  if (d.accion === "olga") {
    const texto = ev.texto ?? "";
    const f = await db.ultimaFacturaPendiente();
    const vigente = f && ahora.getTime() - new Date(f.created_at).getTime() < BOLETA_VIGENTE_HORAS * 3600_000;
    if (vigente && esSi(texto)) {
      const n = await db.confirmarFactura(f!.id);
      await responderA(n > 0 ? `Listo, guardé la boleta en Compras / Gastos (${n} ${n === 1 ? "línea" : "líneas"}).` : "Listo, guardé la boleta en Compras / Gastos.");
      return "boleta: confirmada";
    }
    if (vigente && esNo(texto)) {
      await db.descartarFactura(f!.id);
      await responderA("Ok, descarté esa boleta.");
      return "boleta: descartada";
    }
  }

  const historial = (await db.historial(c.id, HISTORIAL + 1)).slice(0, -1); // sin el mensaje que acaba de entrar
  const r = await responder({ llamador: deps.llamador, modelo: cfg.modeloChat, ctx, historial, mensaje: ev.clase === "texto" ? (ev.texto ?? "") : ev.clase === "imagen" ? `[mandó una foto]${ev.texto ? " " + ev.texto : ""}` : (ev.texto ?? "[mensaje]"), esOlga: d.accion === "olga" });

  if (r.rechazado && d.accion === "cliente") {
    await db.actualizarContacto(c.id, { necesita_olga: true });
    await db.aviso({ tipo: "derivado", texto: `${c.nombre ?? "+" + c.telefono} escribió algo que el agente no pudo contestar.`, contacto_id: c.id });
    await responderA("Le paso tu mensaje a Olga para que te responda ella.");
    return "derivado (rechazo)";
  }
  if (r.texto) await responderA(r.texto);
  return r.derivado ? "derivado" : "contestado";
}
