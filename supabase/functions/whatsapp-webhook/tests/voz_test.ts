import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { textoDeRespuesta, transcriptorGemini } from "../voz.ts";
import { revisarComprobante } from "../comprobantes.ts";

Deno.test("Gemini: manda el audio en base64 con la llave en el encabezado y lee el texto", async () => {
  const pedidos: { url: string; init: RequestInit }[] = [];
  const f = ((url: string, init: RequestInit) => {
    pedidos.push({ url, init });
    return Promise.resolve(new Response(JSON.stringify({ output_text: " Hola, quiero dos marraquetas " }), { status: 200 }));
  }) as unknown as typeof fetch;
  const t = transcriptorGemini("llave-secreta", { vocabulario: ["hallulla", "marraqueta"] }, f);
  assertEquals(await t(new Uint8Array([104, 111, 108, 97]), "audio/ogg; codecs=opus"), "Hola, quiero dos marraquetas");
  assertEquals(pedidos[0].url, "https://generativelanguage.googleapis.com/v1beta/interactions");
  assertEquals((pedidos[0].init.headers as Record<string, string>)["x-goog-api-key"], "llave-secreta");
  const cuerpo = JSON.parse(String(pedidos[0].init.body));
  assertEquals(cuerpo.model, "gemini-transcribe-1");
  assertEquals(cuerpo.input[0], { type: "audio", data: "aG9sYQ==", mime_type: "audio/ogg" });
  assertEquals(cuerpo.generation_config.transcription_config.language_codes, ["es-419"]);
  assertEquals(cuerpo.generation_config.transcription_config.custom_vocabulary, ["hallulla", "marraqueta"]);
  // la llave nunca va en la dirección
  assertEquals(pedidos[0].url.includes("llave-secreta"), false);
});

Deno.test("Gemini: si responde con error (por ejemplo, límite gratis), falla sin inventar texto", async () => {
  const f = (() => Promise.resolve(new Response("{}", { status: 429 }))) as unknown as typeof fetch;
  await assertRejects(() => transcriptorGemini("k", {}, f)(new Uint8Array([1]), "audio/ogg"), Error, "429");
});

Deno.test("Gemini: lee el texto en otras formas de respuesta", () => {
  assertEquals(textoDeRespuesta({ outputs: [{ content: [{ text: "uno" }, { text: "dos" }] }] }), "uno dos");
  assertEquals(textoDeRespuesta({ outputs: [{ text: "tres" }] }), "tres");
  assertEquals(textoDeRespuesta({ steps: [{ content: [{ type: "text", text: "Hola, quiero 10 hallullas" }] }] }), "Hola, quiero 10 hallullas");
  assertEquals(textoDeRespuesta({}), null);
});

Deno.test("comprobante: monto y titular", () => {
  const d = { es_comprobante: true, monto: 4000, fecha: null, banco: null, destinatario: "OLGA PAN SPA", codigo: null };
  assertEquals(revisarComprobante(d, 4000, "Olga Pan"), { montoOk: true, titularOk: true });
  assertEquals(revisarComprobante({ ...d, monto: 3999 }, 4000, "Olga Pan").montoOk, true); // redondeo
  assertEquals(revisarComprobante({ ...d, monto: 3500 }, 4000, "Olga Pan").montoOk, false);
  assertEquals(revisarComprobante({ ...d, destinatario: "Juan Pérez" }, 4000, "Olga Pan").titularOk, false);
  assertEquals(revisarComprobante({ ...d, monto: null }, 4000, null), { montoOk: null, titularOk: null });
});

Deno.test("días de la semana en palabras", async () => {
  const { diasTexto, fechaCorta } = await import("../texto.ts");
  assertEquals(diasTexto([4, 1]), "lunes y jueves");
  assertEquals(diasTexto([0, 2, 5]), "martes, viernes y domingo");
  assertEquals(fechaCorta("2026-12-22"), "martes 22/12");
});
