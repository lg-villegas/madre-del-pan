import { assertEquals } from "jsr:@std/assert@1";
import { leerBoleta, validar } from "../../_shared/boletas.ts";
import type Anthropic from "@anthropic-ai/sdk";

const ING = ["Queso gauda", "Harina", "Sal"];

Deno.test("validar: ingrediente solo si está en la lista, sin importar tildes ni mayúsculas", () => {
  const d = validar({
    es_boleta: true, proveedor: " Distribuidora Sur ", numero: "123", fecha: "2026-12-12", total: 31960, medio_pago: null, dudas: null,
    lineas: [
      { descripcion: "QUESO GAUDA COLUN 1KG", cantidad: 2, unidad: "unidad", cantidad_base: 2000, total: 15980, tipo: "materia_prima", ingrediente: "queso GAUDA", marca: "Colún", categoria: "Lácteos" },
      { descripcion: "SALSA BBQ", cantidad: 1, unidad: "sin_dato", cantidad_base: null, total: 2990, tipo: "materia_prima", ingrediente: "Salsa barbecue", marca: null, categoria: "Inventada" },
    ],
  }, ING);
  assertEquals(d.proveedor, "Distribuidora Sur");
  assertEquals(d.lineas[0].ingrediente, "Queso gauda");
  assertEquals(d.lineas[0].cantidad_base, 2000);
  assertEquals(d.lineas[1].ingrediente, null); // no está en la lista: no se fuerza a "Sal"
  assertEquals(d.lineas[1].unidad, null);
  assertEquals(d.lineas[1].categoria, null);
});

Deno.test("validar: fecha mal escrita queda en null y montos raros en 0", () => {
  const d = validar({ es_boleta: true, fecha: "12/12/2026", lineas: [{ descripcion: "Gas", total: "abc", tipo: "general" }] });
  assertEquals(d.fecha, null);
  assertEquals(d.lineas[0].total, 0);
  assertEquals(d.lineas[0].tipo, "general");
});

function llamadorFalso(respuesta: string, stop = "end_turn") {
  const pedidos: Anthropic.Beta.MessageCreateParamsNonStreaming[] = [];
  return {
    pedidos,
    crear(p: Anthropic.Beta.MessageCreateParamsNonStreaming) {
      pedidos.push(p);
      return Promise.resolve({ stop_reason: stop, content: [{ type: "text", text: respuesta }] } as unknown as Anthropic.Beta.BetaMessage);
    },
  };
}

Deno.test("leerBoleta: un PDF va como documento y la lista de ingredientes va en el texto", async () => {
  const ll = llamadorFalso(JSON.stringify({ es_boleta: true, proveedor: "X", numero: null, fecha: null, total: 1000, medio_pago: null, lineas: [], dudas: null }));
  const d = await leerBoleta({ llamador: ll, modelo: "claude-sonnet-5-5", bytes: new Uint8Array([37, 80, 68, 70]), mime: "application/pdf", ingredientes: ING });
  assertEquals(d?.total, 1000);
  const p = ll.pedidos[0];
  const contenido = (p.messages[0].content as Anthropic.Beta.BetaContentBlockParam[]);
  assertEquals(contenido[0].type, "document");
  assertEquals((contenido[1] as { text: string }).text.includes("- Queso gauda"), true);
  assertEquals(p.model, "claude-sonnet-5-5");
  assertEquals((p as unknown as { fallbacks: string }).fallbacks, "default");
});

Deno.test("leerBoleta: una foto va como imagen; si el modelo se niega devuelve null", async () => {
  const ll = llamadorFalso("", "refusal");
  const d = await leerBoleta({ llamador: ll, modelo: "m", bytes: new Uint8Array([1, 2, 3]), mime: "image/heic" });
  assertEquals(d, null);
  const contenido = (ll.pedidos[0].messages[0].content as Anthropic.Beta.BetaContentBlockParam[]);
  assertEquals(contenido[0].type, "image");
});

Deno.test("leerBoleta: el comentario va junto al pedido de extraer los datos", async () => {
  const ll = llamadorFalso(JSON.stringify({ es_boleta: true, proveedor: "Juan", numero: null, fecha: null, total: 5000, medio_pago: null, lineas: [], dudas: null }));
  await leerBoleta({ llamador: ll, modelo: "m", bytes: new Uint8Array([1]), mime: "image/jpeg", ingredientes: ING, nota: "Es de don Juan" });
  const texto = ((ll.pedidos[0].messages[0].content as Anthropic.Beta.BetaContentBlockParam[])[1] as { text: string }).text;
  assertEquals(texto.includes("Comentario de quien envió la boleta: Es de don Juan"), true);
  assertEquals(texto.includes("Extrae los datos de esta boleta."), true);
});
