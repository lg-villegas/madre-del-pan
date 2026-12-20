import { assert, assertEquals, assertMatch } from "jsr:@std/assert@1";
import { revisarConexion } from "../revisar.ts";
import { manejarRevision } from "../manejar.ts";

const BASE = {
  WA_TOKEN: "tok-sistema",
  WA_APP_SECRET: "secreto",
  WA_META_PHONE_NUMBER_ID: "111",
  WA_WEBHOOK_TOKEN: "x",
  WA_NEGOCIO_ID: "neg",
  WA_NUMERO_OLGA: "56911111111",
  ANTHROPIC_API_KEY: "k",
  WA_NUMERO_NEGOCIO: "56933132627",
  SUPABASE_URL: "https://xhg.supabase.co",
} as Record<string, string>;

function metaFalsa(o: { numero?: string; expira?: number; callback?: string; campos?: string[]; secretoMalo?: boolean } = {}) {
  const pedidos: string[] = [];
  const f = (u: string | URL | Request) => {
    const url = String(u);
    pedidos.push(url);
    const r = (s: number, b: unknown) => Promise.resolve(new Response(JSON.stringify(b), { status: s }));
    if (url.includes("/111?")) return r(200, { display_phone_number: o.numero ?? "+56 9 3313 2627", verified_name: "Madre del Pan" });
    if (url.includes("/me?appsecret_proof")) return o.secretoMalo ? r(400, { error: { message: "Invalid appsecret_proof provided in the API argument" } }) : r(200, { id: "1" });
    if (url.includes("/app?fields=id")) return r(200, { id: "999" });
    if (url.includes("/debug_token")) return r(200, { data: { expires_at: o.expira ?? 0 } });
    if (url.includes("/999/subscriptions")) return r(200, { data: [{ object: "whatsapp_business_account", callback_url: o.callback ?? "https://xhg.supabase.co/functions/v1/whatsapp-webhook", fields: (o.campos ?? ["messages"]).map((name) => ({ name })) }] });
    return r(404, {});
  };
  return { f: f as typeof fetch, pedidos };
}

Deno.test("revisar: todo bien", async () => {
  const { f, pedidos } = metaFalsa();
  const pasos = await revisarConexion((k) => ({ ...BASE, GEMINI_API_KEY: "g", WA_DATOS_TRANSFERENCIA: "Banco", WA_CRON_TOKEN: "r" } as Record<string, string>)[k], f);
  assert(pasos.every((p) => p.ok === true), JSON.stringify(pasos));
  // sin los opcionales no hay error, solo aviso
  const sinOpcionales = await revisarConexion((k) => BASE[k], metaFalsa().f);
  assert(sinOpcionales.every((p) => p.ok !== false), JSON.stringify(sinOpcionales));
  // la clave secreta nunca va en una dirección; el token solo en debug_token, que Meta pide así
  assert(pedidos.every((u) => !u.includes("secreto")));
  assert(pedidos.filter((u) => u.includes("tok-sistema")).every((u) => u.includes("/debug_token")));
});

Deno.test("revisar: secretos que faltan, sin mostrar valores", async () => {
  const env = { ...BASE };
  delete env.WA_APP_SECRET;
  const pasos = await revisarConexion((k) => env[k], metaFalsa().f);
  assertEquals(pasos[0].ok, false);
  assertMatch(pasos[0].detalle, /WA_APP_SECRET/);
  assert(!JSON.stringify(pasos).includes("tok-sistema"));
});

Deno.test("revisar: número equivocado, secreto malo, token que vence y webhook a otra dirección", async () => {
  const a = await revisarConexion((k) => BASE[k], metaFalsa({ numero: "+56 9 1234 5678" }).f);
  assertEquals(a.find((p) => p.paso === "Token y número")!.ok, false);
  const b = await revisarConexion((k) => BASE[k], metaFalsa({ secretoMalo: true }).f);
  assertEquals(b.find((p) => p.paso === "Clave secreta de la app")!.ok, false);
  const c = await revisarConexion((k) => BASE[k], metaFalsa({ expira: 1800000000, callback: "https://abc.ngrok.app/webhook" }).f);
  assertEquals(c.find((p) => p.paso === "Token sin vencimiento")!.ok, false);
  assertEquals(c.find((p) => p.paso === "Webhook")!.ok, false);
});

Deno.test("revisar desde la app: solo dueño o encargada", async () => {
  const req = () => new Request("https://x/functions/v1/whatsapp-webhook?revisar=1", { method: "POST", headers: { Authorization: "Bearer abc" } });
  const no = await manejarRevision(req(), () => Promise.resolve(false), () => Promise.resolve([]));
  assertEquals(no.status, 403);
  const si = await manejarRevision(req(), () => Promise.resolve(true), () => Promise.resolve([{ paso: "Modo", ok: true, detalle: "ok" }]));
  assertEquals(si.status, 200);
  assertEquals((await si.json()).pasos[0].paso, "Modo");
});
