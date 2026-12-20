// Recibe los avisos de WhatsApp del número de
// Madre del Pan y contesta con el agente.
//
// Responde 200 enseguida (los proveedores piden respuesta rápida) y sigue
// trabajando en segundo plano.

import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";
import { leerConfig } from "./config.ts";
import { crearDb } from "./db.ts";
import { llamadorReal } from "./agente.ts";
import { llamadorBetaReal } from "./boletas.ts";
import { crearProveedor, igualSeguro, leerAviso, verificarAviso } from "./proveedor.ts";
import { type Deps, enviar, procesarEvento } from "./procesar.ts";
import { revisarConexion } from "./revisar.ts";
import { enviarResumen } from "./resumen.ts";
import { transcriptorGemini } from "./voz.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

/** true si quien llama (con su sesión de la app) es dueño/a o encargado/a de la panadería. */
async function esGestor(authorization: string | null): Promise<boolean> {
  if (!authorization?.startsWith("Bearer ")) return false;
  const url = Deno.env.get("SUPABASE_URL")!;
  const sbUsuario = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false } });
  const { data, error } = await sbUsuario.auth.getUser(authorization.slice(7));
  if (error || !data?.user) return false;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  let q = admin.from("miembros").select("rol").eq("user_id", data.user.id).in("rol", ["dueno", "encargado"]);
  const negocio = Deno.env.get("WA_NEGOCIO_ID");
  if (negocio) q = q.eq("negocio_id", negocio);
  const r = await q.limit(1);
  return !r.error && (r.data?.length ?? 0) > 0;
}

/** Revisión de la conexión con Meta desde la app (Más → WhatsApp). Solo dueño/a o encargado/a. */
export async function manejarRevision(req: Request, gestor: (a: string | null) => Promise<boolean> = esGestor, revisar = () => revisarConexion((k) => Deno.env.get(k))): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const json = (status: number, cuerpo: unknown) => new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });
  if (req.method !== "POST") return json(405, { error: "Solo POST." });
  if (!(await gestor(req.headers.get("Authorization")))) return json(403, { error: "Solo el dueño o la encargada pueden revisar la conexión." });
  return json(200, { pasos: await revisar() });
}

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

function deps(): Deps {
  const cfg = leerConfig();
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const claude = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY"), maxRetries: 2, timeout: 60_000 });
  return {
    cfg,
    db: crearDb(sb, cfg.negocioId),
    proveedor: crearProveedor(cfg),
    llamador: llamadorReal(claude),
    llamadorBeta: llamadorBetaReal(claude),
    transcriptor: cfg.geminiKey ? transcriptorGemini(cfg.geminiKey, { modelo: cfg.modeloVoz }) : null,
  };
}

/**
 * Resumen de pedidos para Olga. Lo pide el reloj de Supabase (pg_cron + pg_net) cada hora con el
 * encabezado x-madre-cron; solo sale en las horas de WA_HORAS_RESUMEN y una vez por hora.
 */
export async function manejarResumen(req: Request, d: () => Deps = deps): Promise<Response> {
  if (req.method !== "POST") return new Response("no", { status: 405 });
  const dd = d();
  const token = req.headers.get("x-madre-cron") ?? "";
  if (!dd.cfg.cronToken || !igualSeguro(token, dd.cfg.cronToken)) return new Response("no", { status: 401 });
  const ahora = (dd.ahora ?? (() => new Date()))();
  const r = await enviarResumen({ db: dd.db, cfg: dd.cfg, proveedor: dd.proveedor, enviar: (tel, t) => enviar(dd, tel, t), ahora });
  return new Response(JSON.stringify({ resultado: r }), { status: 200, headers: { "Content-Type": "application/json" } });
}

export async function manejar(req: Request, d: () => Deps = deps): Promise<Response> {
  const url = new URL(req.url);
  if (url.searchParams.get("revisar") === "1") return manejarRevision(req);
  if (url.searchParams.get("resumen") === "1") return manejarResumen(req, d);

  // Verificación inicial que hace Meta al registrar el webhook.
  if (req.method === "GET") {
    const cfg = leerConfig();
    if (url.searchParams.get("hub.mode") === "subscribe" && igualSeguro(url.searchParams.get("hub.verify_token") ?? "", cfg.webhookToken)) {
      return new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 });
    }
    return new Response("no", { status: 403 });
  }
  if (req.method !== "POST") return new Response("no", { status: 405 });

  const cuerpo = await req.text();
  const dd = d();
  if (!(await verificarAviso(dd.cfg, req.headers, url, cuerpo))) return new Response("firma inválida", { status: 401 });

  let json: unknown;
  try {
    json = JSON.parse(cuerpo);
  } catch {
    return new Response("ok", { status: 200 });
  }
  const eventos = leerAviso(dd.cfg, json);

  const trabajo = (async () => {
    for (const ev of eventos) {
      try {
        const r = await procesarEvento(dd, ev);
        console.log(`[${ev.tipo}] ${r}`);
      } catch (e) {
        console.error("Error procesando aviso:", (e as Error).message);
        await dd.db.aviso({ tipo: "error", texto: `El agente tuvo un error: ${(e as Error).message.slice(0, 300)}` }).catch(() => {});
      }
    }
  })();
  if (typeof EdgeRuntime !== "undefined" && EdgeRuntime?.waitUntil) EdgeRuntime.waitUntil(trabajo);
  else await trabajo;
  return new Response("ok", { status: 200 });
}


