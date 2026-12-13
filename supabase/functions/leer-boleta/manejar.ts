// Recibe { factura_id, comentario? } de la app, lee el archivo de esa boleta y guarda lo leído
// en facturas.datos_leidos. Nunca crea compras: eso pasa recién cuando alguien del
// equipo revisa la boleta en la app y la confirma (función confirmar_boleta).
import type { DatosBoleta } from "../_shared/boletas.ts";
import { TIPOS_ARCHIVO } from "../_shared/boletas.ts";

export interface FacturaLeida {
  id: string;
  negocio_id: string;
  foto_path: string | null;
  datos_leidos: DatosBoleta | null;
  estado: string;
}

/** Lo que se puede hacer con la sesión de quien usa la app (con sus permisos). */
export interface ComoUsuario {
  factura(id: string): Promise<FacturaLeida | null>;
  descargar(path: string): Promise<{ bytes: Uint8Array; mime: string } | null>;
  ingredientes(): Promise<string[]>;
}

export interface Deps {
  /** null si la sesión no es válida. */
  usuario(authorization: string | null): Promise<ComoUsuario | null>;
  /** Escribe con la llave de servicio, solo en la boleta que el usuario pudo leer. */
  guardarLectura(id: string, d: DatosBoleta): Promise<void>;
  lecturasDelMes(negocioId: string): Promise<number>;
  leer(o: { bytes: Uint8Array; mime: string; ingredientes: string[]; nota?: string }): Promise<DatosBoleta | null>;
  hayLlave: boolean;
  topeMes: number;
}

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_COMENTARIO = 300;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(status: number, cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}
const error = (status: number, codigo: string, mensaje: string) => json(status, { error: codigo, mensaje });

function mimeDe(path: string, tipo: string): string {
  if (TIPOS_ARCHIVO.includes(tipo)) return tipo;
  const ext = path.split(".").pop()?.toLowerCase();
  return ext === "pdf" ? "application/pdf" : ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
}

export async function manejar(req: Request, deps: Deps): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return error(405, "metodo", "Solo POST.");

  let id = "", releer = false, comentario = "";
  try {
    const b = await req.json();
    id = typeof b?.factura_id === "string" ? b.factura_id : "";
    releer = b?.releer === true;
    comentario = typeof b?.comentario === "string" ? b.comentario.trim().slice(0, MAX_COMENTARIO) : "";
  } catch { /* cuerpo vacío o no JSON */ }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return error(400, "falta_boleta", "Falta el identificador de la boleta.");

  const u = await deps.usuario(req.headers.get("Authorization"));
  if (!u) return error(401, "sesion", "La sesión venció. Entra de nuevo a la app.");

  const f = await u.factura(id);
  if (!f) return error(404, "no_existe", "No encontré esa boleta.");
  if (f.estado !== "pendiente") return error(409, "ya_guardada", "Esta boleta ya fue guardada.");
  if (f.datos_leidos && !releer) return json(200, { datos: f.datos_leidos });

  if (!deps.hayLlave) {
    return error(503, "sin_llave", "La lectura automática todavía no está activada. Puedes anotar la boleta a mano.");
  }
  if (!f.foto_path || !f.foto_path.startsWith(f.negocio_id + "/")) return error(400, "sin_archivo", "La boleta no tiene foto.");
  if ((await deps.lecturasDelMes(f.negocio_id)) >= deps.topeMes) {
    return error(429, "tope", "Se llegó al máximo de boletas leídas este mes. Anótala a mano o pídele al dueño que suba el tope.");
  }

  const a = await u.descargar(f.foto_path);
  if (!a) return error(404, "sin_archivo", "No pude abrir la foto de la boleta.");
  if (a.bytes.length > MAX_BYTES) return error(413, "muy_grande", "El archivo pesa más de 10 MB.");
  const mime = mimeDe(f.foto_path, a.mime);

  let datos: DatosBoleta | null = null;
  try {
    datos = await deps.leer({ bytes: a.bytes, mime, ingredientes: await u.ingredientes(), nota: comentario || undefined });
  } catch (e) {
    console.error("leer-boleta: error al leer", e instanceof Error ? e.message : e);
    return error(502, "lectura", "No pude leer la boleta ahora. Inténtalo de nuevo en un rato o anótala a mano.");
  }
  if (!datos) return error(422, "no_se_pudo_leer", "No pude leer bien la boleta. Prueba con otra foto, con más luz, o anótala a mano.");

  await deps.guardarLectura(f.id, datos);
  return json(200, { datos });
}
