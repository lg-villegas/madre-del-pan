import { assertEquals } from "jsr:@std/assert@1";
import { type Deps, type FacturaLeida, manejar } from "../manejar.ts";
import type { DatosBoleta } from "../../_shared/boletas.ts";

const NEG = "44b1e944-aad8-4ab9-8bb0-447a3d3e0771";
const FID = "0b6f1c2e-3d4a-4b5c-8d9e-0f1a2b3c4d5e";
const LEIDO: DatosBoleta = { es_boleta: true, proveedor: "Quesería", numero: "9", fecha: "2026-12-12", total: 15980, medio_pago: null, dudas: null, lineas: [{ descripcion: "QUESO GAUDA", cantidad: 2, total: 15980, tipo: "materia_prima", ingrediente: "Queso gauda" }] };

function deps(o: { factura?: FacturaLeida | null; sesion?: boolean; llave?: boolean; leidas?: number; leer?: () => Promise<DatosBoleta | null> } = {}) {
  const guardadas: { id: string; d: DatosBoleta }[] = [];
  let lecturas = 0;
  const notas: (string | undefined)[] = [];
  const f = o.factura === undefined ? { id: FID, negocio_id: NEG, foto_path: `${NEG}/2026-12-12/a.jpg`, datos_leidos: null, estado: "pendiente" } : o.factura;
  const d: Deps = {
    hayLlave: o.llave ?? true,
    topeMes: 300,
    usuario: () => Promise.resolve(o.sesion === false ? null : {
      factura: () => Promise.resolve(f),
      descargar: () => Promise.resolve({ bytes: new Uint8Array([1, 2]), mime: "image/jpeg" }),
      ingredientes: () => Promise.resolve(["Queso gauda"]),
    }),
    guardarLectura: (id, datos) => { guardadas.push({ id, d: datos }); return Promise.resolve(); },
    lecturasDelMes: () => Promise.resolve(o.leidas ?? 0),
    leer: (p) => { lecturas++; notas.push(p.nota); return o.leer ? o.leer() : Promise.resolve(LEIDO); },
  };
  return { d, guardadas, notas, lecturas: () => lecturas };
}
const pedir = (cuerpo: unknown) => new Request("http://x/leer-boleta", { method: "POST", headers: { Authorization: "Bearer t" }, body: JSON.stringify(cuerpo) });

Deno.test("lee y guarda lo leído en la boleta", async () => {
  const x = deps();
  const r = await manejar(pedir({ factura_id: FID }), x.d);
  assertEquals(r.status, 200);
  assertEquals((await r.json()).datos.proveedor, "Quesería");
  assertEquals(x.guardadas.length, 1);
  assertEquals(r.headers.get("Access-Control-Allow-Origin"), "*");
});

Deno.test("si ya estaba leída no vuelve a gastar en Claude", async () => {
  const x = deps({ factura: { id: FID, negocio_id: NEG, foto_path: `${NEG}/a.jpg`, datos_leidos: LEIDO, estado: "pendiente" } });
  const r = await manejar(pedir({ factura_id: FID }), x.d);
  assertEquals(r.status, 200);
  assertEquals(x.lecturas(), 0);
});

Deno.test("sin llave de Claude avisa que falta activarla", async () => {
  const r = await manejar(pedir({ factura_id: FID }), deps({ llave: false }).d);
  assertEquals(r.status, 503);
  assertEquals((await r.json()).error, "sin_llave");
});

Deno.test("sin sesión, boleta ajena, ya guardada o tope del mes", async () => {
  assertEquals((await manejar(pedir({ factura_id: FID }), deps({ sesion: false }).d)).status, 401);
  assertEquals((await manejar(pedir({ factura_id: FID }), deps({ factura: null }).d)).status, 404);
  assertEquals((await manejar(pedir({ factura_id: FID }), deps({ factura: { id: FID, negocio_id: NEG, foto_path: null, datos_leidos: null, estado: "revisada" } }).d)).status, 409);
  assertEquals((await manejar(pedir({ factura_id: FID }), deps({ leidas: 300 }).d)).status, 429);
  assertEquals((await manejar(pedir({ factura_id: "nada" }), deps().d)).status, 400);
});

Deno.test("una foto fuera de la carpeta de la panadería no se lee", async () => {
  const x = deps({ factura: { id: FID, negocio_id: NEG, foto_path: "otro-negocio/a.jpg", datos_leidos: null, estado: "pendiente" } });
  assertEquals((await manejar(pedir({ factura_id: FID }), x.d)).status, 400);
  assertEquals(x.lecturas(), 0);
});

Deno.test("si Claude falla o no entiende, no guarda nada", async () => {
  const a = deps({ leer: () => Promise.reject(new Error("caído")) });
  assertEquals((await manejar(pedir({ factura_id: FID }), a.d)).status, 502);
  const b = deps({ leer: () => Promise.resolve(null) });
  assertEquals((await manejar(pedir({ factura_id: FID }), b.d)).status, 422);
  assertEquals(a.guardadas.length + b.guardadas.length, 0);
});

Deno.test("responde a la consulta previa del navegador (CORS)", async () => {
  const r = await manejar(new Request("http://x", { method: "OPTIONS" }), deps().d);
  assertEquals(r.status, 200);
});

Deno.test("el comentario de la app llega a la lectura, recortado", async () => {
  const x = deps();
  await manejar(pedir({ factura_id: FID, comentario: "  Es de don Juan, puro queso llanero  " }), x.d);
  assertEquals(x.notas, ["Es de don Juan, puro queso llanero"]);
  const y = deps();
  await manejar(pedir({ factura_id: FID, comentario: "a".repeat(500) }), y.d);
  assertEquals(y.notas[0]?.length, 300);
  const z = deps();
  await manejar(pedir({ factura_id: FID, comentario: 42 }), z.d);
  assertEquals(z.notas, [undefined]);
});
