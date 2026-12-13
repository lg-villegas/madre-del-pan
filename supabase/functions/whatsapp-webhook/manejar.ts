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
import { type Deps, procesarEvento } from "./procesar.ts";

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
  };
}

export async function manejar(req: Request, d: () => Deps = deps): Promise<Response> {
  const url = new URL(req.url);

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


