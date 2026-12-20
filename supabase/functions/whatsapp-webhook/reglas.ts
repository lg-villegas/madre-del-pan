// Reglas que deciden si el agente contesta o no. Son funciones puras para
// poder probarlas sin WhatsApp ni base de datos.

import type { Config } from "./config.ts";
import type { Contacto, TipoContacto } from "./tipos.ts";

const HORA = 60 * 60 * 1000;

/** WhatsApp solo deja contestar gratis hasta 24 horas después del último mensaje del cliente. */
export function ventanaAbierta(ultimoEntrante: string | Date | null, ahora: Date): boolean {
  if (!ultimoEntrante) return false;
  const t = new Date(ultimoEntrante).getTime();
  return ahora.getTime() - t < 24 * HORA - 60_000; // un minuto de margen
}

export function estaPausado(c: Pick<Contacto, "pausado_hasta">, ahora: Date): boolean {
  return !!c.pausado_hasta && new Date(c.pausado_hasta).getTime() > ahora.getTime();
}

export function pausaHasta(ahora: Date, horas: number): string {
  return new Date(ahora.getTime() + horas * HORA).toISOString();
}

/** Mes en hora de Chile, como 'AAAA-MM'. */
export function mesChile(ahora: Date): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit" }).formatToParts(ahora);
  return `${p.find((x) => x.type === "year")!.value}-${p.find((x) => x.type === "month")!.value}`;
}

/** Olga y quienes administran como ella (por ejemplo el dueño). */
export function esAdmin(telefono: string, cfg: Config): boolean {
  return telefono === cfg.numeroOlga || cfg.numerosAdmin.includes(telefono);
}

export function tipoSegunNumero(telefono: string, cfg: Config): TipoContacto | null {
  if (esAdmin(telefono, cfg) || cfg.numerosEquipo.includes(telefono)) return "equipo";
  return null;
}

export type Decision =
  | { accion: "ignorar"; motivo: string }
  | { accion: "registrar"; motivo: string } // se guarda pero no se contesta
  | { accion: "boleta" }
  | { accion: "olga" } // Olga escribe texto: administración
  | { accion: "cliente" };

/** Decide qué hacer con un mensaje entrante. No cuenta el tope (eso se revisa al enviar). */
export function decidir(opts: {
  cfg: Config;
  contacto: Contacto;
  clase: "texto" | "imagen" | "audio" | "otro";
  ahora: Date;
}): Decision {
  const { cfg, contacto, clase, ahora } = opts;
  if (cfg.apagado) return { accion: "registrar", motivo: "agente apagado" };
  if (cfg.soloNumeros.length && !cfg.soloNumeros.includes(contacto.telefono)) {
    return { accion: "ignorar", motivo: "modo prueba: número fuera de la lista" };
  }
  if (esAdmin(contacto.telefono, cfg)) return clase === "imagen" ? { accion: "boleta" } : { accion: "olga" };
  if (contacto.tipo === "equipo") return { accion: "registrar", motivo: "persona del equipo" };
  if (contacto.tipo === "proveedor") return { accion: "registrar", motivo: "proveedor: lo ve Olga" };
  if (estaPausado(contacto, ahora)) return { accion: "registrar", motivo: "Olga está atendiendo este chat" };
  if (contacto.necesita_olga) return { accion: "registrar", motivo: "derivado a Olga" };
  return { accion: "cliente" };
}

export function quedanRespuestas(enviadasMes: number, tope: number): boolean {
  return enviadasMes < tope;
}

/** Respuestas sí/no de Olga para confirmar una boleta. */
export function esSi(texto: string): boolean {
  return /^\s*(s[ií]|si+|ok|okey|dale|listo|correcto|confirmo|confirmar|bien|está bien|esta bien|👍)\s*[.!]*\s*$/i.test(texto);
}
export function esNo(texto: string): boolean {
  return /^\s*(no|borrar|b[oó]rrala|descartar|desc[aá]rtala|cancelar)\s*[.!]*\s*$/i.test(texto);
}
