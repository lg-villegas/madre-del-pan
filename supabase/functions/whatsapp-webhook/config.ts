// Configuración leída de los secretos de Supabase (nunca del código).

export type NombreProveedor = "meta" | "360dialog" | "ycloud";

export interface Config {
  proveedor: NombreProveedor;
  negocioId: string;
  numeroNegocio: string; // 56933132627
  numeroOlga: string; // dueña: puede mandar boletas y administrar pedidos
  numerosEquipo: string[]; // otras personas del equipo (el agente no les contesta)
  /** Si tiene números, el agente solo contesta a esos (modo prueba). */
  soloNumeros: string[];
  topeMes: number;
  pausaHoras: number;
  webhookToken: string; // token compartido (verificación GET y 360dialog)
  appSecret: string | null; // Meta Cloud API: firma X-Hub-Signature-256
  ycloudSecret: string | null; // YCloud: secreto de firma del endpoint
  waToken: string; // token de envío (Meta Bearer, D360-API-KEY o X-API-Key)
  metaPhoneNumberId: string | null;
  /** Id de la cuenta de WhatsApp Business en Meta (solo para revisar la conexión). */
  wabaId: string | null;
  modeloChat: string;
  modeloBoletas: string;
  apagado: boolean;
}

export function soloDigitos(t: string | undefined | null): string {
  return (t ?? "").replace(/\D/g, "");
}

function lista(v: string | undefined): string[] {
  return (v ?? "").split(",").map(soloDigitos).filter(Boolean);
}

export function leerConfig(env: (k: string) => string | undefined = (k) => Deno.env.get(k)): Config {
  const req = (k: string) => {
    const v = env(k);
    if (!v) throw new Error(`Falta el secreto ${k}`);
    return v;
  };
  // Por defecto la API oficial de Meta, directo, sin intermediarios.
  const proveedor = (env("WA_PROVEEDOR") ?? "meta") as NombreProveedor;
  if (!["meta", "360dialog", "ycloud"].includes(proveedor)) throw new Error("WA_PROVEEDOR debe ser meta, 360dialog o ycloud");
  return {
    proveedor,
    negocioId: req("WA_NEGOCIO_ID"),
    numeroNegocio: soloDigitos(env("WA_NUMERO_NEGOCIO") ?? "56933132627"),
    numeroOlga: soloDigitos(req("WA_NUMERO_OLGA")),
    numerosEquipo: lista(env("WA_NUMEROS_EQUIPO")),
    soloNumeros: lista(env("WA_SOLO_NUMEROS")),
    topeMes: Number(env("WA_TOPE_MES") ?? 950),
    pausaHoras: Number(env("WA_PAUSA_HORAS") ?? 4),
    webhookToken: req("WA_WEBHOOK_TOKEN"),
    appSecret: env("WA_APP_SECRET") ?? null,
    ycloudSecret: env("WA_YCLOUD_SECRETO_FIRMA") ?? null,
    waToken: req("WA_TOKEN"),
    metaPhoneNumberId: env("WA_META_PHONE_NUMBER_ID") ?? null,
    wabaId: env("WA_WABA_ID") ?? null,
    modeloChat: env("WA_MODELO_CHAT") ?? "claude-haiku-5-5",
    modeloBoletas: env("WA_MODELO_BOLETAS") ?? "claude-sonnet-5-5",
    apagado: (env("WA_APAGADO") ?? "") === "1",
  };
}
