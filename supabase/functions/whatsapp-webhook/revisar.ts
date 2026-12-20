// Revisión de la conexión con Meta, paso a paso, para la pantalla Más → WhatsApp de la app.
// Cada paso dice si está bien, qué falta y cómo arreglarlo. Nunca devuelve el valor de un secreto.
//
// La idea de revisar la conexión por pasos viene del CRM de WhatsApp de AILINK
// (github.com/cuentas-Ailink/crm-whatsapp-ia, licencia MIT). Este código es propio de Madre del Pan.

import { soloDigitos } from "./config.ts";

export interface Paso {
  paso: string;
  ok: boolean | null; // null: no se pudo revisar (falta un paso anterior)
  detalle: string;
}

type Env = (k: string) => string | undefined;
type Fetch = typeof fetch;

export const GRAPH = "https://graph.facebook.com/v23.0";

const SECRETOS = [
  ["WA_TOKEN", "el token permanente del usuario del sistema de Meta"],
  ["WA_APP_SECRET", "la clave secreta de la app de Meta"],
  ["WA_META_PHONE_NUMBER_ID", "el identificador del número en Meta"],
  ["WA_WEBHOOK_TOKEN", "una clave larga inventada para el webhook"],
  ["WA_NEGOCIO_ID", "el identificador de la panadería en la app"],
  ["WA_NUMERO_OLGA", "el celular de Olga, con 56"],
  ["ANTHROPIC_API_KEY", "la llave de Claude"],
] as const;

async function hmacHex(secreto: string, datos: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(datos)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("");
}

// deno-lint-ignore no-explicit-any
async function graph(f: Fetch, ruta: string, token: string): Promise<{ status: number; datos: any; mensaje: string }> {
  try {
    const r = await f(`${GRAPH}${ruta}`, { headers: { Authorization: `Bearer ${token}` } });
    const datos = await r.json().catch(() => null);
    return { status: r.status, datos, mensaje: String(datos?.error?.message ?? "") };
  } catch (e) {
    return { status: 0, datos: null, mensaje: (e as Error).message };
  }
}

export async function revisarConexion(env: Env, f: Fetch = fetch): Promise<Paso[]> {
  const pasos: Paso[] = [];
  const faltan = SECRETOS.filter(([k]) => !env(k));
  pasos.push({
    paso: "Secretos en Supabase",
    ok: faltan.length === 0,
    detalle: faltan.length
      ? `Faltan: ${faltan.map(([k, q]) => `${k} (${q})`).join("; ")}. Se pegan en Supabase → Edge Functions → Secrets.`
      : "Están todos.",
  });

  const token = env("WA_TOKEN") ?? "", secreto = env("WA_APP_SECRET") ?? "", telId = env("WA_META_PHONE_NUMBER_ID") ?? "";
  const proveedor = env("WA_PROVEEDOR") ?? "meta";
  if (proveedor !== "meta") {
    pasos.push({ paso: "Proveedor", ok: null, detalle: `WA_PROVEEDOR es ${proveedor}: esta revisión es solo para la API de Meta directa.` });
    return pasos;
  }

  // Token y número
  let numeroOk: boolean | null = null;
  if (token && telId) {
    const r = await graph(f, `/${encodeURIComponent(telId)}?fields=display_phone_number,verified_name,quality_rating`, token);
    if (r.status === 200 && r.datos?.display_phone_number) {
      const conectado = soloDigitos(r.datos.display_phone_number);
      const esperado = soloDigitos(env("WA_NUMERO_NEGOCIO") ?? "56933132627");
      numeroOk = conectado === esperado;
      pasos.push({
        paso: "Token y número",
        ok: numeroOk,
        detalle: numeroOk
          ? `El token abre el número ${r.datos.display_phone_number}${r.datos.verified_name ? ` (${r.datos.verified_name})` : ""}.`
          : `El token abre el número ${r.datos.display_phone_number}, pero el de la panadería es +${esperado}. Revisa WA_META_PHONE_NUMBER_ID.`,
      });
    } else {
      numeroOk = false;
      pasos.push({ paso: "Token y número", ok: false, detalle: `Meta no aceptó el token o el número${r.mensaje ? `: ${r.mensaje}` : ""}. El token debe ser del usuario del sistema, con los permisos whatsapp_business_messaging y whatsapp_business_management.` });
    }
  } else pasos.push({ paso: "Token y número", ok: null, detalle: "Falta el token o el identificador del número." });

  // Clave secreta de la app (firma los avisos que llegan)
  let secretoOk: boolean | null = null;
  if (token && secreto) {
    const prueba = await hmacHex(secreto, token);
    const r = await graph(f, `/me?appsecret_proof=${prueba}`, token);
    secretoOk = r.status === 200 ? true : /appsecret_proof/i.test(r.mensaje) ? false : null;
    pasos.push({
      paso: "Clave secreta de la app",
      ok: secretoOk,
      detalle: secretoOk ? "Es la de la app del token." : secretoOk === false ? "No es la clave de la app del token: cópiala de nuevo en Configuración de la app → Básica." : `No se pudo comprobar${r.mensaje ? `: ${r.mensaje}` : ""}.`,
    });
  } else pasos.push({ paso: "Clave secreta de la app", ok: null, detalle: "Falta el token o la clave secreta." });

  // Token que no caduca y webhook apuntando a la app
  if (token && secreto && secretoOk) {
    const app = await graph(f, "/app?fields=id", token);
    const appId = app.datos?.id ? String(app.datos.id) : "";
    const tokenApp = `${appId}|${secreto}`;
    if (appId) {
      const d = await graph(f, `/debug_token?input_token=${encodeURIComponent(token)}`, tokenApp);
      const exp = d.datos?.data?.expires_at;
      pasos.push({
        paso: "Token sin vencimiento",
        ok: exp === 0 ? true : typeof exp === "number" ? false : null,
        detalle: exp === 0
          ? "El token no caduca."
          : typeof exp === "number"
          ? `El token vence el ${new Date(exp * 1000).toLocaleDateString("es-CL", { timeZone: "America/Santiago" })}. Crea uno sin vencimiento en Usuarios del sistema; el de la pantalla de inicio de la app dura 24 horas.`
          : "No se pudo leer cuándo vence el token.",
      });
      const s = await graph(f, `/${encodeURIComponent(appId)}/subscriptions`, tokenApp);
      // deno-lint-ignore no-explicit-any
      const sus = (Array.isArray(s.datos?.data) ? s.datos.data : []).find((x: any) => x?.object === "whatsapp_business_account");
      const esperado = `${(env("SUPABASE_URL") ?? "").replace(/\/+$/, "")}/functions/v1/whatsapp-webhook`;
      // deno-lint-ignore no-explicit-any
      const conMensajes = Array.isArray(sus?.fields) && sus.fields.some((x: any) => x === "messages" || x?.name === "messages");
      const apunta = !!sus && sus.callback_url === esperado;
      pasos.push({
        paso: "Webhook",
        ok: !!sus && apunta && conMensajes,
        detalle: !sus
          ? `La app de Meta no tiene webhook de WhatsApp. En WhatsApp → Configuración, pon la URL ${esperado} y suscribe el campo messages.`
          : !apunta
          ? `El webhook apunta a ${sus.callback_url ?? "otra dirección"}; debería ser ${esperado}.`
          : !conMensajes
          ? "El webhook está, pero falta suscribir el campo messages."
          : "Meta manda los mensajes a la app.",
      });
    } else pasos.push({ paso: "Token sin vencimiento", ok: null, detalle: "No se pudo leer la app del token." });

    const waba = env("WA_WABA_ID");
    if (waba) {
      const r = await graph(f, `/${encodeURIComponent(waba)}/subscribed_apps`, token);
      const n = Array.isArray(r.datos?.data) ? r.datos.data.length : 0;
      pasos.push({ paso: "Cuenta de WhatsApp escuchada", ok: r.status === 200 && n > 0, detalle: n > 0 ? "La app de Meta escucha la cuenta de WhatsApp del número." : "La app de Meta no está suscrita a la cuenta de WhatsApp (POST /{WABA}/subscribed_apps)." });
    }
  }

  // Opcionales: no se prueban contra Google ni el banco; solo se dice si están.
  pasos.push({
    paso: "Notas de voz",
    ok: env("GEMINI_API_KEY") ? true : null,
    detalle: env("GEMINI_API_KEY") ? "Hay llave de Gemini: el asistente transcribe las notas de voz." : "Sin GEMINI_API_KEY: el asistente pide a los clientes que escriban en vez de mandar audios.",
  });
  pasos.push({
    paso: "Datos para transferir",
    ok: env("WA_DATOS_TRANSFERENCIA") ? true : null,
    detalle: env("WA_DATOS_TRANSFERENCIA") ? "El asistente da los datos al confirmar un pedido por transferencia." : "Sin WA_DATOS_TRANSFERENCIA: el asistente dice que Olga manda los datos.",
  });
  pasos.push({
    paso: "Resumen de las 10 y 12",
    ok: env("WA_CRON_TOKEN") ? true : null,
    detalle: env("WA_CRON_TOKEN") ? "El reloj de Supabase puede pedir el resumen." : "Sin WA_CRON_TOKEN: el resumen no sale solo (Olga puede pedirlo escribiendo \"resumen\").",
  });

  const solo = (env("WA_SOLO_NUMEROS") ?? "").split(",").map(soloDigitos).filter(Boolean);
  pasos.push({
    paso: "Modo",
    ok: env("WA_APAGADO") === "1" ? false : true,
    detalle: env("WA_APAGADO") === "1"
      ? "El asistente está apagado (WA_APAGADO=1)."
      : solo.length
      ? `Modo prueba: contesta solo a ${solo.length} ${solo.length === 1 ? "número" : "números"}.`
      : "Contesta a todos los clientes.",
  });
  return pasos;
}
