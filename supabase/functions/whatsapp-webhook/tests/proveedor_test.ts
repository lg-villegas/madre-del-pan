import { assert, assertEquals } from "jsr:@std/assert@1";
import { crearProveedor, leerAvisoMeta, leerAvisoYcloud, verificarAviso } from "../proveedor.ts";
import { cfgPrueba } from "./dobles.ts";

const avisoMeta = {
  object: "whatsapp_business_account",
  entry: [{
    id: "waba",
    changes: [
      {
        field: "messages",
        value: {
          messaging_product: "whatsapp",
          contacts: [{ wa_id: "56922222222", profile: { name: "Ana" } }],
          messages: [
            { from: "56922222222", id: "wamid.A", timestamp: "1765638000", type: "text", text: { body: "Hola, ¿a cuánto la hallulla?" } },
            { from: "56922222222", id: "wamid.B", timestamp: "1765638001", type: "image", image: { id: "media-1", mime_type: "image/jpeg", caption: "boleta" } },
          ],
        },
      },
      {
        field: "smb_message_echoes",
        value: { message_echoes: [{ from: "56933132627", to: "56922222222", id: "wamid.E", timestamp: "1765638100", type: "text", text: { body: "Hola Ana, soy Olga" } }] },
      },
    ],
  }],
};

Deno.test("lee avisos con formato Meta / 360dialog", () => {
  const ev = leerAvisoMeta(avisoMeta);
  assertEquals(ev.length, 3);
  assertEquals(ev[0], { tipo: "entrante", id: "wamid.A", de: "56922222222", nombre: "Ana", fecha: new Date(1765638000 * 1000), clase: "texto", texto: "Hola, ¿a cuánto la hallulla?" });
  assertEquals(ev[1].tipo === "entrante" && ev[1].imagen?.id, "media-1");
  assertEquals(ev[2].tipo, "eco");
  assertEquals(ev[2].tipo === "eco" && ev[2].para, "56922222222");
});

Deno.test("ignora avisos de estado (entregado, leído)", () => {
  assertEquals(leerAvisoMeta({ entry: [{ changes: [{ field: "messages", value: { statuses: [{ id: "x", status: "read" }] } }] }] }), []);
});

Deno.test("lee avisos de YCloud", () => {
  const ent = leerAvisoYcloud({ id: "evt1", type: "whatsapp.inbound_message.received", whatsappInboundMessage: { id: "y1", wamid: "wamid.Y", from: "+56922222222", to: "+56933132627", type: "text", text: { body: "hola" }, sendTime: "2026-12-13T15:00:00.000Z", customerProfile: { name: "Ana" } } });
  assertEquals(ent[0].tipo === "entrante" && ent[0].de, "56922222222");
  const eco = leerAvisoYcloud({ id: "evt2", type: "whatsapp.smb.message.echoes", whatsappMessage: { wamid: "wamid.Z", from: "+56933132627", to: "+56922222222", type: "text", text: { body: "Hola" }, sendTime: "2026-12-13T15:01:00.000Z" } });
  assertEquals(eco[0].tipo, "eco");
});

async function hmac(secreto: string, datos: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(datos))), (b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.test("verifica la firma de Meta", async () => {
  const cfg = cfgPrueba({ proveedor: "meta" });
  const cuerpo = JSON.stringify(avisoMeta);
  const u = new URL("https://x/whatsapp-webhook");
  assert(await verificarAviso(cfg, new Headers({ "x-hub-signature-256": "sha256=" + (await hmac("secreto-app", cuerpo)) }), u, cuerpo));
  assert(!(await verificarAviso(cfg, new Headers({ "x-hub-signature-256": "sha256=00" }), u, cuerpo)));
  assert(!(await verificarAviso(cfg, new Headers(), u, cuerpo)));
});

Deno.test("verifica la firma de YCloud y rechaza avisos viejos", async () => {
  const cfg = cfgPrueba({ proveedor: "ycloud" });
  const ahora = new Date("2026-12-13T15:00:00Z");
  const t = String(Math.floor(ahora.getTime() / 1000));
  const cuerpo = '{"id":"evt1"}';
  const u = new URL("https://x/");
  const firma = await hmac("secreto-ycloud", `${t}.${cuerpo}`);
  assert(await verificarAviso(cfg, new Headers({ "YCloud-Signature": `t=${t},s=${firma}` }), u, cuerpo, ahora));
  assert(!(await verificarAviso(cfg, new Headers({ "YCloud-Signature": `t=${t},s=${firma}` }), u, cuerpo + " ", ahora)));
  assert(!(await verificarAviso(cfg, new Headers({ "YCloud-Signature": `t=${t},s=${firma}` }), u, cuerpo, new Date(ahora.getTime() + 600_000))));
});

Deno.test("360dialog: token en encabezado", async () => {
  const cfg = cfgPrueba();
  assert(await verificarAviso(cfg, new Headers({ "x-madre-token": "tok" }), new URL("https://x/"), "{}"));
  assert(!(await verificarAviso(cfg, new Headers({ "x-madre-token": "otro" }), new URL("https://x/"), "{}")));
});

Deno.test("360dialog: arma bien el envío", async () => {
  const llamadas: { url: string; init: RequestInit }[] = [];
  const f = ((url: string, init: RequestInit) => {
    llamadas.push({ url, init });
    return Promise.resolve(new Response(JSON.stringify({ messages: [{ id: "wamid.OUT" }] }), { status: 200 }));
  }) as unknown as typeof fetch;
  const p = crearProveedor(cfgPrueba(), f);
  assertEquals(await p.enviarTexto("56922222222", "Hola"), "wamid.OUT");
  assertEquals(llamadas[0].url, "https://waba-v2.360dialog.io/messages");
  assertEquals((llamadas[0].init.headers as Record<string, string>)["D360-API-KEY"], "wa");
  assertEquals(JSON.parse(String(llamadas[0].init.body)).to, "56922222222");
});

Deno.test("Meta: plantilla para escribir fuera de las 24 horas", async () => {
  const llamadas: { url: string; body: unknown }[] = [];
  const f = ((url: string, init: RequestInit) => {
    llamadas.push({ url, body: JSON.parse(String(init.body)) });
    return Promise.resolve(new Response(JSON.stringify({ messages: [{ id: "wamid.1" }] }), { status: 200 }));
  }) as unknown as typeof fetch;
  const p = crearProveedor(cfgPrueba({ proveedor: "meta" }), f);
  assertEquals(await p.enviarPlantilla!("56911111111", "resumen_pedidos", "es", ["3"]), "wamid.1");
  assertEquals(llamadas[0].body, { messaging_product: "whatsapp", to: "56911111111", type: "template", template: { name: "resumen_pedidos", language: { code: "es" }, components: [{ type: "body", parameters: [{ type: "text", text: "3" }] }] } });
});
