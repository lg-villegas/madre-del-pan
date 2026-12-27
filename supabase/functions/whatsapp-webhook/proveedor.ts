// Traduce los avisos de cada proveedor a un formato común, revisa que vengan
// de verdad del proveedor y envía/descarga por su API.
//
// - "meta" y "360dialog" usan el formato de la Cloud API de Meta.
// - "ycloud" usa su propio formato de eventos.
//
// Lo marcado como SIN VERIFICAR se confirma con la cuenta real antes de activar.

import type { Config } from "./config.ts";
import { soloDigitos } from "./config.ts";
import type { Evento, Proveedor } from "./tipos.ts";

const enc = new TextEncoder();

async function hmacHex(secreto: string, datos: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(datos)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function igualSeguro(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** Revisa que el aviso venga del proveedor. Devuelve true si es auténtico. */
export async function verificarAviso(cfg: Config, headers: Headers, url: URL, cuerpo: string, ahora = new Date()): Promise<boolean> {
  if (cfg.proveedor === "meta") {
    const firma = headers.get("x-hub-signature-256") ?? "";
    if (!cfg.appSecret || !firma.startsWith("sha256=")) return false;
    return igualSeguro(firma.slice(7), await hmacHex(cfg.appSecret, cuerpo));
  }
  if (cfg.proveedor === "ycloud") {
    const h = headers.get("ycloud-signature") ?? "";
    if (!cfg.ycloudSecret) return false;
    const partes = Object.fromEntries(h.split(",").map((p) => p.trim().split("=", 2) as [string, string]));
    const t = partes["t"], s = partes["s"];
    if (!t || !s) return false;
    if (Math.abs(ahora.getTime() / 1000 - Number(t)) > 300) return false; // más de 5 minutos: posible repetición
    return igualSeguro(s, await hmacHex(cfg.ycloudSecret, `${t}.${cuerpo}`));
  }
  // 360dialog: al registrar el webhook se le pide que mande este encabezado.
  const token = headers.get("x-madre-token") ?? url.searchParams.get("token") ?? "";
  return igualSeguro(token, cfg.webhookToken);
}

function fechaDe(segundos: unknown, iso?: unknown): Date {
  if (typeof iso === "string") return new Date(iso);
  const n = Number(segundos);
  return Number.isFinite(n) && n > 0 ? new Date(n * 1000) : new Date();
}

// deno-lint-ignore no-explicit-any
type J = any;

/** Formato Cloud API de Meta (también 360dialog). */
export function leerAvisoMeta(cuerpo: J): Evento[] {
  const out: Evento[] = [];
  for (const entry of cuerpo?.entry ?? []) {
    for (const ch of entry?.changes ?? []) {
      const v = ch?.value ?? {};
      if (ch?.field === "messages" || (!ch?.field && v.messages)) {
        const nombres = new Map<string, string>();
        for (const c of v.contacts ?? []) if (c?.wa_id) nombres.set(soloDigitos(c.wa_id), c?.profile?.name);
        for (const m of v.messages ?? []) {
          const de = soloDigitos(m.from);
          const base = { tipo: "entrante" as const, id: String(m.id), de, nombre: nombres.get(de), fecha: fechaDe(m.timestamp) };
          if (m.type === "text") out.push({ ...base, clase: "texto", texto: m.text?.body ?? "" });
          else if (m.type === "image") out.push({ ...base, clase: "imagen", imagen: { id: m.image?.id, mime: m.image?.mime_type, caption: m.image?.caption }, texto: m.image?.caption });
          else if (m.type === "audio") out.push({ ...base, clase: "audio", audio: { id: m.audio?.id, mime: m.audio?.mime_type } });
          else if (m.type === "button") out.push({ ...base, clase: "texto", texto: m.button?.text ?? "" });
          else if (m.type === "interactive") out.push({ ...base, clase: "texto", texto: m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "" });
          else out.push({ ...base, clase: "otro", texto: `[${m.type}]` });
        }
      }
      if (ch?.field === "smb_message_echoes") {
        for (const m of v.message_echoes ?? []) {
          out.push({ tipo: "eco", id: String(m.id), para: soloDigitos(m.to), fecha: fechaDe(m.timestamp), texto: m.text?.body ?? (m.type ? `[${m.type}]` : undefined) });
        }
      }
    }
  }
  return out;
}

/** Formato de eventos de YCloud (revisado con su documentación de webhooks, dic 2026). */
export function leerAvisoYcloud(cuerpo: J): Evento[] {
  if (cuerpo?.type === "whatsapp.inbound_message.received") {
    const m = cuerpo.whatsappInboundMessage ?? {};
    const base = {
      tipo: "entrante" as const,
      id: String(m.wamid ?? m.id ?? cuerpo.id),
      de: soloDigitos(m.from),
      nombre: m.customerProfile?.name,
      fecha: fechaDe(undefined, m.sendTime ?? cuerpo.createTime),
    };
    if (m.type === "text") return [{ ...base, clase: "texto", texto: m.text?.body ?? "" }];
    if (m.type === "image") return [{ ...base, clase: "imagen", imagen: { id: m.image?.id, link: m.image?.link, mime: m.image?.mime_type, caption: m.image?.caption }, texto: m.image?.caption }];
    if (m.type === "audio") return [{ ...base, clase: "audio", audio: { id: m.audio?.id, link: m.audio?.link, mime: m.audio?.mime_type } }];
    return [{ ...base, clase: "otro", texto: `[${m.type}]` }];
  }
  if (cuerpo?.type === "whatsapp.smb.message.echoes") {
    const m = cuerpo.whatsappMessage ?? {};
    return [{ tipo: "eco", id: String(m.wamid ?? m.id ?? cuerpo.id), para: soloDigitos(m.to), fecha: fechaDe(undefined, m.sendTime ?? m.createTime), texto: m.text?.body }];
  }
  return [];
}

export function leerAviso(cfg: Config, cuerpo: J): Evento[] {
  return cfg.proveedor === "ycloud" ? leerAvisoYcloud(cuerpo) : leerAvisoMeta(cuerpo);
}

async function revisar(r: Response, que: string): Promise<J> {
  const txt = await r.text();
  if (!r.ok) throw new Error(`${que} falló (${r.status}): ${txt.slice(0, 300)}`);
  try {
    return txt ? JSON.parse(txt) : {};
  } catch {
    return {};
  }
}

export function crearProveedor(cfg: Config, f: typeof fetch = fetch): Proveedor {
  if (cfg.proveedor === "ycloud") {
    const base = "https://api.ycloud.com/v2";
    const h = { "X-API-Key": cfg.waToken, "Content-Type": "application/json" };
    return {
      nombre: "ycloud",
      async enviarTexto(para, texto) {
        // POST /v2/whatsapp/messages/sendDirectly con X-API-Key (documentación de YCloud, dic 2026).
        const j = await revisar(
          await f(`${base}/whatsapp/messages/sendDirectly`, {
            method: "POST",
            headers: h,
            body: JSON.stringify({ from: `+${cfg.numeroNegocio}`, to: `+${para}`, type: "text", text: { body: texto } }),
          }),
          "Envío YCloud",
        );
        return j.wamid ?? j.id ?? null;
      },
      async descargarImagen(img) {
        // YCloud entrega un enlace en el aviso; se baja con X-API-Key (vale 30 días).
        if (!img.link) throw new Error("La imagen no trae enlace");
        const r = await f(img.link, { headers: { "X-API-Key": cfg.waToken } });
        if (!r.ok) throw new Error(`Descarga de imagen falló (${r.status})`);
        return { bytes: new Uint8Array(await r.arrayBuffer()), mime: img.mime ?? r.headers.get("content-type") ?? "image/jpeg" };
      },
    };
  }

  const es360 = cfg.proveedor === "360dialog";
  const base = es360 ? "https://waba-v2.360dialog.io" : "https://graph.facebook.com/v23.0";
  const auth: Record<string, string> = es360 ? { "D360-API-KEY": cfg.waToken } : { Authorization: `Bearer ${cfg.waToken}` };
  const rutaEnvio = es360 ? `${base}/messages` : `${base}/${cfg.metaPhoneNumberId}/messages`;
  return {
    nombre: cfg.proveedor,
    async enviarTexto(para, texto) {
      const j = await revisar(
        await f(rutaEnvio, {
          method: "POST",
          headers: { ...auth, "Content-Type": "application/json" },
          body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: para, type: "text", text: { preview_url: false, body: texto } }),
        }),
        "Envío WhatsApp",
      );
      return j.messages?.[0]?.id ?? null;
    },
    async enviarPlantilla(para, nombre, idioma, parametros) {
      const j = await revisar(
        await f(rutaEnvio, {
          method: "POST",
          headers: { ...auth, "Content-Type": "application/json" },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: para,
            type: "template",
            template: { name: nombre, language: { code: idioma }, components: parametros.length ? [{ type: "body", parameters: parametros.map((t) => ({ type: "text", text: t })) }] : [] },
          }),
        }),
        "Envío de plantilla",
      );
      return j.messages?.[0]?.id ?? null;
    },
    async descargarImagen(img) {
      if (!img.id) throw new Error("La imagen no trae id");
      const meta = await revisar(await f(`${base}/${img.id}`, { headers: auth }), "Datos de la imagen");
      let url: string = meta.url;
      if (!url) throw new Error("La imagen no trae url");
      // SIN VERIFICAR (360dialog): la descarga pasa por su servidor en vez del de Meta.
      if (es360) {
        const u = new URL(url);
        url = `${base}${u.pathname}${u.search}`;
      }
      const r = await f(url, { headers: auth });
      if (!r.ok) throw new Error(`Descarga de imagen falló (${r.status})`);
      return { bytes: new Uint8Array(await r.arrayBuffer()), mime: meta.mime_type ?? img.mime ?? "image/jpeg" };
    },
  };
}
