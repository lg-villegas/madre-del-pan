import { assert, assertEquals } from "jsr:@std/assert@1";
import { decidir, esNo, esSi, estaPausado, mesChile, ventanaAbierta } from "../reglas.ts";
import { chileAInstante, enChile } from "../fechas.ts";
import { cfgPrueba, CLIENTE, OLGA } from "./dobles.ts";
import type { Contacto } from "../tipos.ts";

const ahora = new Date("2026-12-13T15:00:00Z");
const c = (x: Partial<Contacto> = {}): Contacto => ({ id: "c", telefono: CLIENTE, nombre: null, tipo: "cliente", notas: null, ultimo_entrante_at: null, pausado_hasta: null, necesita_olga: false, ...x });

Deno.test("ventana de 24 horas", () => {
  assert(ventanaAbierta("2026-12-12T16:00:00Z", ahora));
  assert(!ventanaAbierta("2026-12-12T14:59:00Z", ahora));
  assert(!ventanaAbierta(null, ahora));
});

Deno.test("pausa después de que Olga contesta", () => {
  assert(estaPausado({ pausado_hasta: "2026-12-13T16:00:00Z" }, ahora));
  assert(!estaPausado({ pausado_hasta: "2026-12-13T14:00:00Z" }, ahora));
});

Deno.test("decidir: casos", () => {
  const cfg = cfgPrueba();
  assertEquals(decidir({ cfg, contacto: c(), clase: "texto", ahora }).accion, "cliente");
  assertEquals(decidir({ cfg, contacto: c({ telefono: OLGA, tipo: "equipo" }), clase: "imagen", ahora }).accion, "boleta");
  assertEquals(decidir({ cfg, contacto: c({ telefono: OLGA, tipo: "equipo" }), clase: "texto", ahora }).accion, "olga");
  assertEquals(decidir({ cfg, contacto: c({ tipo: "proveedor" }), clase: "texto", ahora }).accion, "registrar");
  assertEquals(decidir({ cfg, contacto: c({ pausado_hasta: "2026-12-13T18:00:00Z" }), clase: "texto", ahora }).accion, "registrar");
  assertEquals(decidir({ cfg, contacto: c({ necesita_olga: true }), clase: "texto", ahora }).accion, "registrar");
  assertEquals(decidir({ cfg: cfgPrueba({ soloNumeros: ["56900000000"] }), contacto: c(), clase: "texto", ahora }).accion, "ignorar");
  assertEquals(decidir({ cfg: cfgPrueba({ apagado: true }), contacto: c(), clase: "texto", ahora }).accion, "registrar");
});

Deno.test("sí y no de Olga", () => {
  for (const s of ["sí", "Si", "ok", "Dale!", "listo."]) assert(esSi(s), s);
  for (const s of ["no", "Descartar", "bórrala"]) assert(esNo(s), s);
  assert(!esSi("si pero el total está mal"));
});

Deno.test("hora de Chile con y sin horario de verano", () => {
  assertEquals(chileAInstante("2026-12-20", "10:30")!.toISOString(), "2026-12-20T13:30:00.000Z"); // verano UTC-3
  assertEquals(chileAInstante("2026-07-20", "10:30")!.toISOString(), "2026-07-20T14:30:00.000Z"); // invierno UTC-4
  assertEquals(enChile(new Date("2026-12-13T02:00:00Z")).fecha, "2026-12-12");
  assertEquals(mesChile(new Date("2027-01-01T02:00:00Z")), "2026-12");
  assertEquals(chileAInstante("mañana", "10"), null);
});
