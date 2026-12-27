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
  /** Otros números que administran como Olga (por ejemplo el dueño). */
  numerosAdmin: string[];
  /** Texto con los datos para transferir (banco, cuenta, RUT, correo). Lo da el bot solo al confirmar un pedido por transferencia. */
  datosTransferencia: string | null;
  /** Nombre del titular de la cuenta, para revisar que el comprobante vaya a la panadería. */
  titularTransferencia: string | null;
  /** Hora de retiro si el cliente no dice otra (HH:MM). */
  horaRetiro: string;
  /** Horas de Chile en que Olga recibe el resumen de pedidos. */
  horasResumen: number[];
  /** Plantilla aprobada en Meta para avisar del resumen cuando Olga no ha escrito en 24 horas (tiene costo). */
  plantillaResumen: string | null;
  /** Clave que usa el reloj de Supabase para pedir el resumen. */
  cronToken: string | null;
  /** Llave de Gemini para transcribir notas de voz (plan gratis de Google). Sin llave, el bot pide que escriban. */
  geminiKey: string | null;
  modeloVoz: string;
  /** Máximo de notas de voz que se transcriben al día (el plan gratis permite 300). */
  topeVozDia: number;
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
    // Con YCloud (coexistencia con la app WhatsApp Business) el número es el de la panadería; las llaves de Meta
    // del número de prueba quedan guardadas para volver atrás cambiando solo WA_PROVEEDOR.
    numeroNegocio: soloDigitos((proveedor === "ycloud" ? env("WA_YCLOUD_NUMERO") : undefined) ?? env("WA_NUMERO_NEGOCIO") ?? "56933132627"),
    numeroOlga: soloDigitos(req("WA_NUMERO_OLGA")),
    numerosEquipo: lista(env("WA_NUMEROS_EQUIPO")),
    soloNumeros: lista(env("WA_SOLO_NUMEROS")),
    topeMes: Number(env("WA_TOPE_MES") ?? 950),
    pausaHoras: Number(env("WA_PAUSA_HORAS") ?? 4),
    webhookToken: req("WA_WEBHOOK_TOKEN"),
    appSecret: env("WA_APP_SECRET") ?? null,
    ycloudSecret: env("WA_YCLOUD_SECRETO_FIRMA") ?? null,
    waToken: proveedor === "ycloud" ? (env("WA_YCLOUD_API_KEY") ?? req("WA_TOKEN")) : req("WA_TOKEN"),
    metaPhoneNumberId: env("WA_META_PHONE_NUMBER_ID") ?? null,
    wabaId: env("WA_WABA_ID") ?? null,
    numerosAdmin: lista(env("WA_NUMEROS_ADMIN")),
    datosTransferencia: env("WA_DATOS_TRANSFERENCIA")?.trim() || null,
    titularTransferencia: env("WA_TRANSFERENCIA_TITULAR")?.trim() || null,
    horaRetiro: /^\d{1,2}:\d{2}$/.test(env("WA_HORA_RETIRO") ?? "") ? env("WA_HORA_RETIRO")! : "18:00",
    horasResumen: (env("WA_HORAS_RESUMEN") ?? "7,10,12,17,20").split(",").map((h) => Number(h.trim())).filter((h) => Number.isInteger(h) && h >= 0 && h <= 23),
    plantillaResumen: env("WA_PLANTILLA_RESUMEN")?.trim() || null,
    cronToken: env("WA_CRON_TOKEN")?.trim() || null,
    geminiKey: env("GEMINI_API_KEY")?.trim() || null,
    modeloVoz: env("WA_MODELO_VOZ") ?? "gemini-transcribe-1",
    topeVozDia: Number(env("WA_TOPE_VOZ_DIA") ?? 280),
    modeloChat: env("WA_MODELO_CHAT") ?? "claude-haiku-5-5",
    modeloBoletas: env("WA_MODELO_BOLETAS") ?? "claude-sonnet-5-5",
    apagado: (env("WA_APAGADO") ?? "") === "1",
  };
}
