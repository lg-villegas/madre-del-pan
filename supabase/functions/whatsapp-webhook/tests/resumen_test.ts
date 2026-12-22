import { assert, assertEquals, assertMatch } from "jsr:@std/assert@1";
import { armarResumen, enviarResumen } from "../resumen.ts";
import { manejarResumen } from "../manejar.ts";
import { enviar, type Deps } from "../procesar.ts";
import { cfgPrueba, ClaudeBetaFalso, ClaudeFalso, CLIENTE, DbFalsa, OLGA, ProveedorFalso } from "./dobles.ts";
import type { Config } from "../config.ts";
import type { Pedido } from "../tipos.ts";

const A_LAS_10 = new Date("2026-12-19T13:00:00Z"); // sábado 10:00 en Chile
const A_LAS_11 = new Date("2026-12-19T14:00:00Z");

function armar(ahora: Date, cfg: Partial<Config> = {}) {
  const db = new DbFalsa();
  db.reloj = () => ahora;
  const prov = new ProveedorFalso();
  const deps: Deps = { cfg: cfgPrueba(cfg), db, proveedor: prov, llamador: new ClaudeFalso([]), llamadorBeta: new ClaudeBetaFalso({}), ahora: () => ahora };
  return { db, prov, deps, envio: { db, cfg: deps.cfg, proveedor: prov, enviar: (t: string, x: string) => enviar(deps, t, x), ahora } };
}

const ped = (p: Partial<Pedido> & { id: string }): Pedido & { contacto_id: string } => ({
  estado: "confirmado", retiro_at: "2026-12-19T21:00:00.000Z", nombre_cliente: "Ana", total_estimado: 2000, notas: null, created_at: "2026-12-19T12:00:00.000Z",
  tipo_pago: "al_retirar", pago_estado: "pendiente", contacto_id: "c-1",
  items: [{ producto_id: "p-hal", descripcion: "Hallullas", cantidad: 10, unidad: "unidad", precio_unitario: 200, subtotal: 2000 }], ...p,
});

Deno.test("resumen: separa hoy, por confirmar, pagos por revisar, encargos, faltantes y proveedores", () => {
  const t = armarResumen({
    ahora: A_LAS_10,
    desde: null,
    pedidos: [
      ped({ id: "aaaaaa1" }),
      ped({ id: "bbbbbb2", estado: "pendiente", nombre_cliente: "Luis" }),
      ped({ id: "cccccc3", tipo_pago: "transferencia", pago_estado: "comprobante", nombre_cliente: "Rosa" }),
      ped({ id: "dddddd4", retiro_at: "2026-12-20T21:00:00.000Z", nombre_cliente: "Pía", items: [{ producto_id: "p-can", descripcion: "Canapes surtidos", cantidad: 50, unidad: "unidad", precio_unitario: 600, subtotal: 30000 }] }),
    ],
    sinStock: [{ producto: "Pan de queso mini", veces: 3 }],
    avisos: [{ tipo: "proveedor", texto: "Molino Sur: mañana llega la harina", created_at: "" }],
  });
  assertMatch(t, /4 pedidos nuevos/);
  assertMatch(t, /Te toca confirmar[^]*BBBBBB Luis/);
  assertMatch(t, /Pagos por revisar[^]*CCCCCC Rosa[^]*comprobante por revisar/);
  assertMatch(t, /Para hoy\* \(3\)[^]*AAAAAA Ana 18:00: 10 Hallullas\. \$2\.000, paga al retirar/);
  assertMatch(t, /Encargos de mañana[^]*DDDDDD Pía domingo 20\/12\/2026 18:00: 50 Canapes surtidos/);
  assertMatch(t, /Pan de queso mini \(3\)/);
  assertMatch(t, /Apartado para hoy\* \(no vender de vitrina\): 30 Hallullas\./);
  assertMatch(t, /Molino Sur/);
  assert(t.length < 4096);
});

Deno.test("resumen: por defecto sale a las 7, 10, 12, 17 y 20", async () => {
  const { leerConfig } = await import("../config.ts");
  const env: Record<string, string> = { WA_NEGOCIO_ID: "n", WA_NUMERO_OLGA: "56911111111", WA_WEBHOOK_TOKEN: "w", WA_TOKEN: "t" };
  assertEquals(leerConfig((k) => env[k]).horasResumen, [7, 10, 12, 17, 20]);
  assertEquals(leerConfig((k) => ({ ...env, WA_HORAS_RESUMEN: "8,18" })[k]).horasResumen, [8, 18]);
});

Deno.test("resumen: a las 10 sale una sola vez a Olga, y a las 11 no sale", async () => {
  const { db, prov, envio } = armar(A_LAS_10);
  const o = await db.crearContacto({ telefono: OLGA, nombre: "Olga", tipo: "equipo" });
  o.ultimo_entrante_at = new Date(A_LAS_10.getTime() - 3600_000).toISOString();
  db.pedidos.push(ped({ id: "aaaaaa1" }));
  assertEquals(await enviarResumen(envio), "resumen enviado a 1");
  assertEquals(prov.enviados[0].para, OLGA);
  assertMatch(prov.enviados[0].texto, /Resumen de pedidos/);
  assert(db.resumenes[0].enviado);
  assertEquals(await enviarResumen(envio), "ya se armó el resumen de esta hora");
  assertEquals(prov.enviados.length, 1);
  assertMatch(await enviarResumen({ ...envio, ahora: A_LAS_11 }), /no es hora/);
});

Deno.test("resumen: si Olga no escribió en 24 horas queda en la app, o va por plantilla si está configurada", async () => {
  const a = armar(A_LAS_10);
  await a.db.crearContacto({ telefono: OLGA, nombre: "Olga", tipo: "equipo" });
  assertMatch(await enviarResumen(a.envio), /guardado en la app/);
  assertEquals(a.prov.enviados.length, 0);
  assertEquals(a.db.resumenes.length, 1);

  const b = armar(A_LAS_10, { plantillaResumen: "resumen_pedidos" });
  await b.db.crearContacto({ telefono: OLGA, nombre: "Olga", tipo: "equipo" });
  b.db.pedidos.push(ped({ id: "aaaaaa1" }), ped({ id: "bbbbbb2" }));
  assertEquals(await enviarResumen(b.envio), "resumen enviado a 1");
  assertEquals(b.prov.plantillas[0], { para: OLGA, nombre: "resumen_pedidos", parametros: ["2"] });
});

Deno.test("resumen: el reloj necesita su clave", async () => {
  const { deps } = armar(A_LAS_10);
  const sin = await manejarResumen(new Request("https://x/?resumen=1", { method: "POST" }), () => deps);
  assertEquals(sin.status, 401);
  const mal = await manejarResumen(new Request("https://x/?resumen=1", { method: "POST", headers: { "x-madre-cron": "otra" } }), () => deps);
  assertEquals(mal.status, 401);
  const bien = await manejarResumen(new Request("https://x/?resumen=1", { method: "POST", headers: { "x-madre-cron": "reloj" } }), () => deps);
  assertEquals(bien.status, 200);
  assertMatch((await bien.json()).resultado, /resumen/);
});

Deno.test("resumen: un cliente no lo recibe", async () => {
  const { db, prov, envio } = armar(A_LAS_10);
  const c = await db.crearContacto({ telefono: CLIENTE, nombre: "Ana", tipo: "cliente" });
  c.ultimo_entrante_at = A_LAS_10.toISOString();
  await enviarResumen(envio);
  assert(!prov.enviados.some((e) => e.para === CLIENTE));
});
