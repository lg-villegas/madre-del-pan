import { assert, assertEquals, assertMatch } from "jsr:@std/assert@1";
import { procesarEvento, type Deps } from "../procesar.ts";
import type { Evento } from "../tipos.ts";
import { cfgPrueba, ClaudeBetaFalso, ClaudeFalso, CLIENTE, DbFalsa, OLGA, PROVEEDOR, ProveedorFalso, respuesta } from "./dobles.ts";
import type { Config } from "../config.ts";

// sábado 19 dic 2026, 11:00 en Chile
const AHORA = new Date("2026-12-19T14:00:00Z");

function armar(opts: { cfg?: Partial<Config>; guion?: ReturnType<typeof respuesta>[]; boleta?: unknown } = {}) {
  const db = new DbFalsa();
  db.reloj = () => AHORA;
  const prov = new ProveedorFalso();
  const claude = new ClaudeFalso(opts.guion ?? []);
  const beta = new ClaudeBetaFalso(opts.boleta ?? {});
  const deps: Deps = { cfg: cfgPrueba(opts.cfg), db, proveedor: prov, llamador: claude, llamadorBeta: beta, ahora: () => AHORA };
  return { db, prov, claude, beta, deps };
}

let n = 0;
const texto = (de: string, t: string, id = `in-${++n}`): Evento => ({ tipo: "entrante", id, de, nombre: "Ana", fecha: AHORA, clase: "texto", texto: t });

Deno.test("contesta a un cliente con precio buscado en la base", async () => {
  const { db, prov, claude, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "buscar_productos", input: { texto: "hallulla" } }]),
      respuesta("end_turn", [{ type: "text", text: "¡Hola Ana! La hallulla está a $200 c/u." }]),
    ],
  });
  assertEquals(await procesarEvento(deps, texto(CLIENTE, "Hola, ¿a cuánto la hallulla?")), "contestado");
  assertEquals(prov.enviados, [{ para: CLIENTE, texto: "¡Hola Ana! La hallulla está a $200 c/u." }]);
  // El resultado de la herramienta trae el precio real
  const segunda = claude.llamadas[1].messages.at(-1)!.content as { content: string }[];
  assertMatch(segunda[0].content, /\$200 c\/u/);
  // Usa Haiku 5.5, esfuerzo bajo, herramientas estrictas y sin forzar herramienta
  assertEquals(claude.llamadas[0].model, "claude-haiku-5-5");
  assertEquals(claude.llamadas[0].output_config?.effort, "low");
  assertEquals(claude.llamadas[0].tool_choice, { type: "auto" });
  assert(claude.llamadas[0].tools!.every((t) => "strict" in t && t.strict));
  assertEquals(db.contactos[0].nombre, "Ana");
  assertEquals(db.mensajes.map((m) => m.direccion), ["entrante", "saliente"]);
});

Deno.test("no contesta dos veces el mismo mensaje", async () => {
  const { prov, deps } = armar({ guion: [respuesta("end_turn", [{ type: "text", text: "Hola" }])] });
  const ev = texto(CLIENTE, "hola", "dup-1");
  await procesarEvento(deps, ev);
  assertEquals(await procesarEvento(deps, ev), "repetido");
  assertEquals(prov.enviados.length, 1);
});

Deno.test("modo prueba: ignora números fuera de la lista", async () => {
  const { db, prov, deps } = armar({ cfg: { soloNumeros: ["56999999999"] } });
  assertMatch(await procesarEvento(deps, texto(CLIENTE, "hola")), /ignorado/);
  assertEquals(prov.enviados.length, 0);
  assertEquals(db.mensajes.length, 0);
});

Deno.test("si Olga contesta a mano, el agente se calla en ese chat", async () => {
  const { db, prov, deps } = armar();
  await db.crearContacto({ telefono: CLIENTE, nombre: "Ana", tipo: "cliente" });
  assertEquals(await procesarEvento(deps, { tipo: "eco", id: "eco-1", para: CLIENTE, fecha: AHORA, texto: "Hola Ana, soy Olga" }), "pausado");
  assert(db.contactos[0].pausado_hasta! > AHORA.toISOString());
  assertMatch(await procesarEvento(deps, texto(CLIENTE, "gracias Olga")), /registrado/);
  assertEquals(prov.enviados.length, 0);
});

Deno.test("proveedor: se guarda y avisa a Olga, no contesta", async () => {
  const { db, prov, deps } = armar();
  await db.crearContacto({ telefono: PROVEEDOR, nombre: "Molino", tipo: "proveedor" });
  assertMatch(await procesarEvento(deps, texto(PROVEEDOR, "Mañana llega la harina")), /registrado/);
  assertEquals(prov.enviados.length, 0);
  assertEquals(db.avisos[0].tipo, "proveedor");
});

Deno.test("tope del mes: no contesta y avisa una sola vez", async () => {
  const { db, prov, deps } = armar({ cfg: { topeMes: 950 }, guion: [respuesta("end_turn", [{ type: "text", text: "Hola" }]), respuesta("end_turn", [{ type: "text", text: "Hola" }])] });
  db.salientesExtra = 950;
  await procesarEvento(deps, texto(CLIENTE, "hola"));
  await procesarEvento(deps, texto(CLIENTE, "hola?"));
  assertEquals(prov.enviados.length, 0); // Olga no ha escrito en 24 h, así que tampoco se le puede avisar por WhatsApp
  assertEquals(db.avisos.filter((a) => a.tipo === "tope_mes").length, 1);
});

Deno.test("tope del mes: avisa a Olga por WhatsApp si tiene la ventana abierta", async () => {
  const { db, prov, deps } = armar({ guion: [respuesta("end_turn", [{ type: "text", text: "Hola" }])] });
  const o = await db.crearContacto({ telefono: OLGA, nombre: "Olga", tipo: "equipo" });
  o.ultimo_entrante_at = new Date(AHORA.getTime() - 3600_000).toISOString();
  db.salientesExtra = 950;
  await procesarEvento(deps, texto(CLIENTE, "hola"));
  assertEquals(prov.enviados.length, 1);
  assertEquals(prov.enviados[0].para, OLGA);
});

Deno.test("pedido: se guarda pendiente, con precio por peso, y se avisa a Olga", async () => {
  const { db, prov, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "crear_pedido", input: { items: [{ producto: "hallullas", cantidad: 10 }, { producto: "jamon", cantidad: 250 }], fecha_retiro: "2026-12-20", hora_retiro: "10:00", nombre: "Ana", notas: "" } }]),
      respuesta("end_turn", [{ type: "text", text: "Listo Ana, tu pedido quedó pendiente hasta que Olga lo confirme." }]),
    ],
  });
  const o = await db.crearContacto({ telefono: OLGA, nombre: "Olga", tipo: "equipo" });
  o.ultimo_entrante_at = AHORA.toISOString();
  assertEquals(await procesarEvento(deps, texto(CLIENTE, "sí, confírmalo")), "contestado");
  assertEquals(db.pedidos.length, 1);
  assertEquals(db.pedidos[0].estado, "pendiente");
  assertEquals(db.pedidos[0].total_estimado, 10 * 200 + Math.round(250 * 8.5));
  assertEquals(db.pedidos[0].retiro_at, "2026-12-20T13:00:00.000Z");
  assertEquals(prov.enviados.map((e) => e.para), [OLGA, CLIENTE]);
  assertMatch(prov.enviados[0].texto, /Pedido nuevo/);
});

Deno.test("pedido fuera de horario no se guarda", async () => {
  const { db, claude, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "crear_pedido", input: { items: [{ producto: "Multigrano", cantidad: 2 }], fecha_retiro: "2026-12-20", hora_retiro: "23:00", nombre: "Ana", notas: "" } }]),
      respuesta("end_turn", [{ type: "text", text: "A esa hora estamos cerrados, ¿te sirve más temprano?" }]),
    ],
  });
  db.horas = [{ dia_semana: 0, abre: "08:00:00", cierra: "14:00:00" }];
  await procesarEvento(deps, texto(CLIENTE, "para mañana a las 11 de la noche"));
  assertEquals(db.pedidos.length, 0);
  const res = claude.llamadas[1].messages.at(-1)!.content as { content: string }[];
  assertMatch(res[0].content, /fuera del horario/);
});

Deno.test("nombre ambiguo: pide aclarar en vez de adivinar", async () => {
  const { db, claude, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "crear_pedido", input: { items: [{ producto: "queso", cantidad: 1 }], fecha_retiro: "2026-12-20", hora_retiro: "10:00", nombre: "Ana", notas: "" } }]),
      respuesta("end_turn", [{ type: "text", text: "¿Pan de queso mini o queso gauda?" }]),
    ],
  });
  await procesarEvento(deps, texto(CLIENTE, "uno de queso"));
  assertEquals(db.pedidos.length, 0);
  const res = claude.llamadas[1].messages.at(-1)!.content as { content: string }[];
  assertMatch(res[0].content, /Pan de queso mini/);
});

Deno.test("derivar a Olga: el agente deja de contestar ese chat", async () => {
  const { db, prov, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "derivar_a_olga", input: { motivo: "pregunta por alergia al maní" } }]),
      respuesta("end_turn", [{ type: "text", text: "Le paso tu pregunta a Olga, ella te responde." }]),
    ],
  });
  assertEquals(await procesarEvento(deps, texto(CLIENTE, "¿el pan tiene maní? soy alérgica")), "derivado");
  assert(db.contactos[0].necesita_olga);
  assertMatch(await procesarEvento(deps, texto(CLIENTE, "¿y?")), /registrado/);
  assertEquals(prov.enviados.length, 1);
});

Deno.test("si Claude se niega, se deriva a Olga con un mensaje amable", async () => {
  const { db, prov, deps } = armar({ guion: [respuesta("refusal", [])] });
  assertEquals(await procesarEvento(deps, texto(CLIENTE, "algo raro")), "derivado (rechazo)");
  assert(db.contactos[0].necesita_olga);
  assertMatch(prov.enviados[0].texto, /Olga/);
});

Deno.test("boleta de Olga: se lee, queda pendiente y se guarda al decir sí", async () => {
  const lectura = {
    es_boleta: true,
    proveedor: "Distribuidora Sur",
    numero: "123",
    fecha: "2026-12-18",
    total: 25980,
    medio_pago: "débito",
    lineas: [
      { descripcion: "Harina 25 kg", cantidad: 1, total: 21990, tipo: "materia_prima" },
      { descripcion: "Bolsas", cantidad: null, total: 3990, tipo: "general" },
    ],
    dudas: null,
  };
  const { db, prov, beta, deps } = armar({ boleta: lectura });
  const foto: Evento = { tipo: "entrante", id: "img-1", de: OLGA, fecha: AHORA, clase: "imagen", imagen: { id: "m1", mime: "image/jpeg" } };
  assertEquals(await procesarEvento(deps, foto), "boleta: pendiente");
  assertEquals(db.facturas[0].estado, "pendiente");
  assertEquals(db.facturas[0].total, 25980);
  assertMatch(prov.enviados[0].texto, /Distribuidora Sur[\s\S]*Total: \$25\.980/);
  // Sonnet 5.5 con salida estructurada y respaldo del servidor
  assertEquals(beta.llamadas[0].model, "claude-sonnet-5-5");
  assertEquals(beta.llamadas[0].fallbacks, "default");
  assertEquals(beta.llamadas[0].output_config?.format?.type, "json_schema");
  assertEquals(db.compras.length, 0);

  assertEquals(await procesarEvento(deps, texto(OLGA, "sí")), "boleta: confirmada");
  assertEquals(db.facturas[0].estado, "revisada");
  assertEquals(db.compras.length, 2);
  assertEquals(db.compras[0].medio_pago, "débito");
});

Deno.test("una foto de un cliente no se lee como boleta", async () => {
  const { db, beta, deps } = armar({ guion: [respuesta("end_turn", [{ type: "text", text: "¡Qué rica foto!" }])] });
  await procesarEvento(deps, { tipo: "entrante", id: "img-2", de: CLIENTE, fecha: AHORA, clase: "imagen", imagen: { id: "m2" } });
  assertEquals(beta.llamadas.length, 0);
  assertEquals(db.facturas.length, 0);
});

Deno.test("Olga confirma un pedido y se avisa al cliente", async () => {
  const { db, prov, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "cambiar_estado_pedido", input: { pedido: "PED1AB", estado: "confirmado", avisar_cliente: true, mensaje_cliente: "" } }]),
      respuesta("end_turn", [{ type: "text", text: "Listo, confirmado y avisé a Ana." }]),
    ],
  });
  const cli = await db.crearContacto({ telefono: CLIENTE, nombre: "Ana", tipo: "cliente" });
  cli.ultimo_entrante_at = AHORA.toISOString();
  await db.crearPedido({ contacto_id: cli.id, nombre_cliente: "Ana", retiro_at: "2026-12-20T13:00:00.000Z", notas: null, items: [], total_estimado: 2000 });
  await procesarEvento(deps, texto(OLGA, "confirma el pedido PED1AB y avísale"));
  assertEquals(db.pedidos[0].estado, "confirmado");
  assertEquals(prov.enviados.map((e) => e.para), [CLIENTE, OLGA]);
  assertMatch(prov.enviados[0].texto, /confirmado/);
});
