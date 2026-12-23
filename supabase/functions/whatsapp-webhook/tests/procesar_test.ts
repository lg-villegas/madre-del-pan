import { assert, assertEquals, assertMatch } from "jsr:@std/assert@1";
import { procesarEvento, type Deps } from "../procesar.ts";
import type { Evento, Pedido } from "../tipos.ts";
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
const foto = (de: string, id = `in-${++n}`): Evento => ({ tipo: "entrante", id, de, nombre: "Ana", fecha: AHORA, clase: "imagen", imagen: { id: "media-1", mime: "image/jpeg" } });
const audio = (de: string, id = `in-${++n}`): Evento => ({ tipo: "entrante", id, de, nombre: "Ana", fecha: AHORA, clase: "audio", audio: { id: "media-2", mime: "audio/ogg; codecs=opus" } });

/** Deja un pedido abierto en la base falsa, como si el bot lo hubiera tomado. */
function pedidoFalso(db: DbFalsa, contactoId: string, extra: Partial<Pedido> = {}) {
  const id = `ped${db.pedidos.length + 1}abcdef`;
  db.pedidos.push({ id, estado: "confirmado", contacto_id: contactoId, nombre_cliente: "Ana", retiro_at: "2026-12-19T21:00:00.000Z", notas: null, total_estimado: 2000, tipo_pago: "al_retirar", pago_estado: "pendiente", created_at: AHORA.toISOString(), telefono: CLIENTE, items: [{ producto_id: "p-hal", descripcion: "Hallullas", cantidad: 10, unidad: "unidad", precio_unitario: 200, subtotal: 2000 }], ...extra });
  return id;
}

const resultadoHerramienta = (claude: ClaudeFalso, i: number) => JSON.parse((claude.llamadas[i].messages.at(-1)!.content as { content: string }[])[0].content);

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

Deno.test("pedido para mañana: se confirma solo, con precio por peso, y no se molesta a Olga", async () => {
  const { db, prov, claude, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "crear_pedido", input: { items: [{ producto: "hallullas", cantidad: 10 }, { producto: "jamon", cantidad: 250 }], fecha_retiro: "2026-12-20", hora_retiro: "10:00", tipo_pago: "al_retirar", nombre: "Ana", notas: "" } }]),
      respuesta("end_turn", [{ type: "text", text: "Listo Ana, tu pedido quedó confirmado." }]),
    ],
  });
  const o = await db.crearContacto({ telefono: OLGA, nombre: "Olga", tipo: "equipo" });
  o.ultimo_entrante_at = AHORA.toISOString();
  assertEquals(await procesarEvento(deps, texto(CLIENTE, "sí, confírmalo")), "contestado");
  assertEquals(db.pedidos.length, 1);
  assertEquals(db.pedidos[0].estado, "confirmado");
  assertEquals(db.pedidos[0].total_estimado, 10 * 200 + Math.round(250 * 8.5));
  assertEquals(db.pedidos[0].retiro_at, "2026-12-20T13:00:00.000Z");
  assertEquals(prov.enviados.map((e) => e.para), [CLIENTE]); // Olga lo ve en el resumen
  assert(db.avisos.some((a) => a.tipo === "pedido" && /Confirmado solo/.test(a.texto)));
  assertEquals(resultadoHerramienta(claude, 1).estado, "confirmado");
});

Deno.test("pedido sin hora: se retira a la hora de siempre (18:00)", async () => {
  const { db, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "crear_pedido", input: { items: [{ producto: "Multigrano", cantidad: 2 }], fecha_retiro: "2026-12-20", hora_retiro: "", tipo_pago: "al_retirar", nombre: "Ana", notas: "" } }]),
      respuesta("end_turn", [{ type: "text", text: "Listo." }]),
    ],
  });
  await procesarEvento(deps, texto(CLIENTE, "2 multigrano para mañana"));
  assertEquals(db.pedidos[0].retiro_at, "2026-12-20T21:00:00.000Z");
});

Deno.test("pedido de hoy: se confirma si hay stock y da los datos de transferencia; si no alcanza, no se guarda", async () => {
  const { db, claude, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "crear_pedido", input: { items: [{ producto: "Hallullas", cantidad: 20 }], fecha_retiro: "2026-12-19", hora_retiro: "", tipo_pago: "transferencia", nombre: "Ana", notas: "" } }]),
      respuesta("end_turn", [{ type: "text", text: "Confirmado. Transfiere a..." }]),
      respuesta("tool_use", [{ type: "tool_use", id: "t2", name: "crear_pedido", input: { items: [{ producto: "Hallullas", cantidad: 15 }], fecha_retiro: "2026-12-19", hora_retiro: "", tipo_pago: "al_retirar", nombre: "Luis", notas: "" } }]),
      respuesta("end_turn", [{ type: "text", text: "Solo quedan 10." }]),
    ],
  });
  db.conteo = { "p-hal": 30 };
  await procesarEvento(deps, texto(CLIENTE, "20 hallullas para hoy, transfiero"));
  const r1 = resultadoHerramienta(claude, 1);
  assertEquals(r1.estado, "confirmado");
  assertEquals(r1.total, "$4.000");
  assertMatch(r1.datos_transferencia, /Banco Estado/);
  assertMatch(r1.nota, /pantallazo/);
  await procesarEvento(deps, texto("56944444444", "15 hallullas para hoy"));
  const r2 = resultadoHerramienta(claude, 3);
  assertEquals(r2.guardado, false);
  assertEquals(r2.problemas[0].tipo, "falta");
  assertEquals(r2.problemas[0].disponible, 10);
  assertEquals(db.pedidos.length, 1);
});

Deno.test("pedido de hoy sin conteo: queda pendiente para Olga y no se piden datos de transferencia", async () => {
  const { db, claude, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "crear_pedido", input: { items: [{ producto: "Multigrano", cantidad: 3 }], fecha_retiro: "2026-12-19", hora_retiro: "", tipo_pago: "transferencia", nombre: "Ana", notas: "" } }]),
      respuesta("end_turn", [{ type: "text", text: "Olga lo confirma pronto." }]),
    ],
  });
  await procesarEvento(deps, texto(CLIENTE, "3 multigrano para hoy"));
  const r = resultadoHerramienta(claude, 1);
  assertEquals(r.estado, "pendiente");
  assertEquals(r.datos_transferencia, undefined);
  assertEquals(db.pedidos[0].estado, "pendiente");
});

Deno.test("encargo especial: canapés para hoy no; para mañana sí", async () => {
  const { db, claude, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "crear_pedido", input: { items: [{ producto: "canapes", cantidad: 50 }], fecha_retiro: "2026-12-19", hora_retiro: "", tipo_pago: "al_retirar", nombre: "Ana", notas: "" } }]),
      respuesta("tool_use", [{ type: "tool_use", id: "t2", name: "crear_pedido", input: { items: [{ producto: "canapes", cantidad: 50 }], fecha_retiro: "2026-12-20", hora_retiro: "", tipo_pago: "al_retirar", nombre: "Ana", notas: "" } }]),
      respuesta("end_turn", [{ type: "text", text: "Listo para mañana." }]),
    ],
  });
  await procesarEvento(deps, texto(CLIENTE, "50 canapés para hoy o si no mañana"));
  const r1 = resultadoHerramienta(claude, 1);
  assertEquals(r1.problemas[0].tipo, "anticipacion");
  assertEquals(r1.problemas[0].desde, "2026-12-20");
  assertEquals(resultadoHerramienta(claude, 2).estado, "confirmado");
  assertEquals(db.pedidos.length, 1);
});

Deno.test("pedido fuera de horario no se guarda", async () => {
  const { db, claude, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "crear_pedido", input: { items: [{ producto: "Multigrano", cantidad: 2 }], fecha_retiro: "2026-12-20", hora_retiro: "23:00", tipo_pago: "al_retirar", nombre: "Ana", notas: "" } }]),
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
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "crear_pedido", input: { items: [{ producto: "queso", cantidad: 1 }], fecha_retiro: "2026-12-20", hora_retiro: "10:00", tipo_pago: "al_retirar", nombre: "Ana", notas: "" } }]),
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
  assertMatch(prov.enviados[0].texto, /alguien de la panadería/);
  assertEquals(prov.enviados[0].texto.includes("Olga"), false);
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
  pedidoFalso(db, cli.id, { estado: "pendiente", retiro_at: "2026-12-20T13:00:00.000Z", items: [] });
  await procesarEvento(deps, texto(OLGA, "confirma el pedido PED1AB y avísale"));
  assertEquals(db.pedidos[0].estado, "confirmado");
  assertEquals(prov.enviados.map((e) => e.para), [CLIENTE, OLGA]);
  assertMatch(prov.enviados[0].texto, /confirmado/);
});

Deno.test("stock: dice cuánto queda según la app, y lo que no se sabe no lo promete", async () => {
  const { db, claude, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "ver_stock", input: { texto: "hallulla" } }]),
      respuesta("end_turn", [{ type: "text", text: "Quedan 14 hallullas." }]),
      respuesta("tool_use", [{ type: "tool_use", id: "t2", name: "ver_stock", input: { texto: "multigrano" } }]),
      respuesta("end_turn", [{ type: "text", text: "Eso lo confirma Olga." }]),
    ],
  });
  db.conteo = { "p-hal": 20 };
  const cli = await db.crearContacto({ telefono: "56955555555", nombre: "Luis", tipo: "cliente" });
  pedidoFalso(db, cli.id, { items: [{ producto_id: "p-hal", descripcion: "Hallullas", cantidad: 6, unidad: "unidad", precio_unitario: 200, subtotal: 1200 }] });
  await procesarEvento(deps, texto(CLIENTE, "¿quedan hallullas?"));
  const r1 = JSON.parse((claude.llamadas[1].messages.at(-1)!.content as { content: string }[])[0].content);
  assertEquals(r1.productos[0].hay, "si");
  assertEquals(r1.productos[0].cuanto, "14 unidades");
  await procesarEvento(deps, texto(CLIENTE, "¿y multigrano?"));
  const r2 = JSON.parse((claude.llamadas[3].messages.at(-1)!.content as { content: string }[])[0].content);
  assertEquals(r2.productos[0].hay, "no_se_sabe");
});

Deno.test("sin stock: queda en demanda perdida con el cliente y Olga recibe el aviso", async () => {
  const { db, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "anotar_sin_stock", input: { producto: "Pan de queso mini", cantidad: 6 } }]),
      respuesta("end_turn", [{ type: "text", text: "Ya no quedan, lo siento. ¿Te anoto un encargo para mañana?" }]),
    ],
  });
  await procesarEvento(deps, texto(CLIENTE, "quiero 6 pan de queso mini"));
  assertEquals(db.sinStock.length, 1);
  assertEquals(db.sinStock[0].producto_id, "p-qm");
  assertEquals(db.sinStock[0].cantidad, 6);
  assertEquals(db.sinStock[0].contacto_id, db.contactos[0].id);
  assert(db.avisos.some((a) => a.tipo === "sin_stock"));
});

Deno.test("Olga marca listo (avisa al cliente) y luego entregado (pasa a ventas)", async () => {
  const { db, prov, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "cambiar_estado_pedido", input: { pedido: "PED1AB", estado: "listo", forma_pago: "", avisar_cliente: true, mensaje_cliente: "" } }]),
      respuesta("end_turn", [{ type: "text", text: "Avisé a Ana." }]),
      respuesta("tool_use", [{ type: "tool_use", id: "t2", name: "cambiar_estado_pedido", input: { pedido: "PED1AB", estado: "entregado", forma_pago: "", avisar_cliente: false, mensaje_cliente: "" } }]),
      respuesta("tool_use", [{ type: "tool_use", id: "t3", name: "cambiar_estado_pedido", input: { pedido: "PED1AB", estado: "entregado", forma_pago: "transferencia", avisar_cliente: false, mensaje_cliente: "" } }]),
      respuesta("end_turn", [{ type: "text", text: "Listo, entregado." }]),
    ],
  });
  const cli = await db.crearContacto({ telefono: CLIENTE, nombre: "Ana", tipo: "cliente" });
  cli.ultimo_entrante_at = AHORA.toISOString();
  pedidoFalso(db, cli.id, { retiro_at: "2026-12-20T13:00:00.000Z" });
  await procesarEvento(deps, texto(OLGA, "el PED1AB está listo, avísale"));
  assertEquals(db.pedidos[0].estado, "listo");
  assertMatch(prov.enviados[0].texto, /listo para retirar/);
  await procesarEvento(deps, texto(OLGA, "entregado el PED1AB, pagó por transferencia"));
  assertEquals(db.pedidos[0].estado, "entregado");
  assertEquals(db.ventas.length, 1);
  assertEquals(db.ventas[0].forma_pago, "transferencia");
});

Deno.test("Olga pregunta quién debe y ve el fiado", async () => {
  const { db, claude, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "ver_fiado", input: {} }]),
      respuesta("end_turn", [{ type: "text", text: "Debe Ana $3.000." }]),
    ],
  });
  db.fiados = [{ nombre: "Ana", telefono: null, saldo: 3000, ultimo_fiado: "2026-12-17" }];
  await procesarEvento(deps, texto(OLGA, "¿quién me debe?"));
  const r = JSON.parse((claude.llamadas[1].messages.at(-1)!.content as { content: string }[])[0].content);
  assertEquals(r.total, "$3.000");
  assertEquals(r.clientes[0].cliente, "Ana");
});

Deno.test("un cliente no puede usar las herramientas de Olga", async () => {
  const { claude, deps } = armar({ guion: [respuesta("end_turn", [{ type: "text", text: "Hola" }])] });
  await procesarEvento(deps, texto(CLIENTE, "hola"));
  const nombres = (claude.llamadas[0].tools ?? []).map((t) => (t as { name: string }).name);
  assert(!nombres.includes("ver_fiado"));
  assert(!nombres.includes("cambiar_estado_pedido"));
  assert(nombres.includes("ver_stock"));
});

// ---------- pagos por transferencia ----------

Deno.test("comprobante: si el monto calza queda por verificar, se avisa en el resumen y el cliente recibe el gracias", async () => {
  const { db, prov, beta, claude, deps } = armar({ boleta: { es_comprobante: true, monto: 4000, fecha: "2026-12-19", banco: "BancoEstado", destinatario: "Olga Pan", codigo: "123" } });
  const cli = await db.crearContacto({ telefono: CLIENTE, nombre: "Ana", tipo: "cliente" });
  const id = pedidoFalso(db, cli.id, { tipo_pago: "transferencia", total_estimado: 4000 });
  assertEquals(await procesarEvento(deps, foto(CLIENTE)), "comprobante: por verificar");
  assertEquals(beta.llamadas.length, 1);
  assertEquals(claude.llamadas.length, 0);
  assertEquals(db.pedidos[0].pago_estado, "comprobante");
  assertEquals(db.comprobantes[0].pedido, id);
  assertMatch(db.comprobantes[0].path!, /comprobantes/);
  assertMatch(prov.enviados[0].texto, /Recibí tu comprobante por \$4\.000/);
  assert(db.avisos.some((a) => a.tipo === "pago" && /monto calza/.test(a.texto)));
  assertEquals(db.facturas.length, 0); // no se confunde con una boleta
});

Deno.test("comprobante: si el monto no calza, se lo dice al cliente y queda marcado para Olga", async () => {
  const { db, prov, deps } = armar({ boleta: { es_comprobante: true, monto: 3500, fecha: "2026-12-19", banco: null, destinatario: "Olga Pan", codigo: null } });
  const cli = await db.crearContacto({ telefono: CLIENTE, nombre: "Ana", tipo: "cliente" });
  pedidoFalso(db, cli.id, { tipo_pago: "transferencia", total_estimado: 4000 });
  assertEquals(await procesarEvento(deps, foto(CLIENTE)), "comprobante: monto no calza");
  assertMatch(prov.enviados[0].texto, /\$3\.500.*\$4\.000/);
  assert(db.avisos.some((a) => a.tipo === "pago" && /NO calza/.test(a.texto)));
});

Deno.test("comprobante: si la imagen no es un comprobante, sigue la conversación normal", async () => {
  const { db, claude, deps } = armar({
    boleta: { es_comprobante: false, monto: null, fecha: null, banco: null, destinatario: null, codigo: null },
    guion: [respuesta("end_turn", [{ type: "text", text: "¡Qué buena foto!" }])],
  });
  const cli = await db.crearContacto({ telefono: CLIENTE, nombre: "Ana", tipo: "cliente" });
  pedidoFalso(db, cli.id, { tipo_pago: "transferencia" });
  assertEquals(await procesarEvento(deps, foto(CLIENTE)), "contestado");
  assertEquals(db.pedidos[0].pago_estado, "pendiente");
  assertEquals(claude.llamadas.length, 1);
});

Deno.test("Olga verifica el pago en el banco: queda registrado y se avisa al cliente", async () => {
  const { db, prov, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "verificar_pago", input: { pedido: "PED1AB", estado: "verificado", avisar_cliente: true } }]),
      respuesta("end_turn", [{ type: "text", text: "Listo, pago verificado." }]),
    ],
  });
  const cli = await db.crearContacto({ telefono: CLIENTE, nombre: "Ana", tipo: "cliente" });
  cli.ultimo_entrante_at = AHORA.toISOString();
  pedidoFalso(db, cli.id, { tipo_pago: "transferencia", pago_estado: "comprobante" });
  await procesarEvento(deps, texto(OLGA, "pago PED1AB ok"));
  assertEquals(db.pedidos[0].pago_estado, "verificado");
  assertMatch(prov.enviados[0].texto, /Recibimos tu pago/);
});

Deno.test("al confirmar Olga un pedido por transferencia, el cliente recibe los datos para pagar", async () => {
  const { db, prov, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "cambiar_estado_pedido", input: { pedido: "PED1AB", estado: "confirmado", forma_pago: "", avisar_cliente: true, mensaje_cliente: "" } }]),
      respuesta("end_turn", [{ type: "text", text: "Confirmado." }]),
    ],
  });
  const cli = await db.crearContacto({ telefono: CLIENTE, nombre: "Ana", tipo: "cliente" });
  cli.ultimo_entrante_at = AHORA.toISOString();
  pedidoFalso(db, cli.id, { estado: "pendiente", tipo_pago: "transferencia" });
  await procesarEvento(deps, texto(OLGA, "confirmar PED1AB"));
  assertMatch(prov.enviados[0].texto, /transfiere \$2\.000 a: Banco Estado/);
});

// ---------- notas de voz ----------

Deno.test("nota de voz: se transcribe, se guarda el texto y el agente la contesta como texto", async () => {
  const { db, claude, deps } = armar({ guion: [respuesta("end_turn", [{ type: "text", text: "¡Claro! ¿Para qué hora?" }])] });
  const oidos: string[] = [];
  let vocab: string[] = [];
  deps.transcriptor = (_b, mime, v) => { oidos.push(mime); vocab = v ?? []; return Promise.resolve("quiero dos hallullas para la tarde"); };
  assertEquals(await procesarEvento(deps, audio(CLIENTE)), "contestado");
  assertEquals(oidos, ["audio/ogg; codecs=opus"]);
  assert(vocab.includes("Hallullas")); // los nombres de productos ayudan a entender el audio
  assertEquals(db.mensajes[0].texto, "quiero dos hallullas para la tarde");
  assertEquals(await db.audiosHoy(), 1);
  const ultimo = claude.llamadas[0].messages.at(-1)!.content as string;
  assertMatch(ultimo, /^\[nota de voz\] quiero dos hallullas/);
});

Deno.test("nota de voz: pasado el tope diario (plan gratis) pide que escriban, sin gastar", async () => {
  const { db, prov, claude, deps } = armar();
  let llamado = false;
  deps.transcriptor = () => { llamado = true; return Promise.resolve("hola"); };
  db.audiosExtra = 280;
  assertEquals(await procesarEvento(deps, audio(CLIENTE)), "audio: sin transcribir");
  assertEquals(llamado, false);
  assertEquals(claude.llamadas.length, 0);
  assertMatch(prov.enviados[0].texto, /escribes/);
});

Deno.test("nota de voz: sin llave de Gemini pide que escriban", async () => {
  const { prov, deps } = armar();
  assertEquals(await procesarEvento(deps, audio(CLIENTE)), "audio: sin transcribir");
  assertMatch(prov.enviados[0].texto, /audio/);
});

Deno.test("nota de voz de Olga: se transcribe y la entiende el asistente interno", async () => {
  const { claude, deps } = armar({ guion: [respuesta("end_turn", [{ type: "text", text: "Ok" }])] });
  deps.transcriptor = () => Promise.resolve("cuáles pedidos hay hoy");
  await procesarEvento(deps, audio(OLGA));
  const nombres = (claude.llamadas[0].tools ?? []).map((t) => (t as { name: string }).name);
  assert(nombres.includes("ver_resumen"));
});

// ---------- administración ----------

Deno.test("otro número administrador (por ejemplo el dueño) usa las herramientas de Olga", async () => {
  const { claude, deps } = armar({ cfg: { numerosAdmin: ["56966666666"] }, guion: [respuesta("end_turn", [{ type: "text", text: "Hola" }])] });
  await procesarEvento(deps, texto("56966666666", "¿cómo vamos?"));
  const nombres = (claude.llamadas[0].tools ?? []).map((t) => (t as { name: string }).name);
  assert(nombres.includes("verificar_pago"));
});

Deno.test("Olga cambia la anticipación de un producto", async () => {
  const { db, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "configurar_encargo", input: { producto: "Multigrano", anticipacion_dias: 1, por_encargo: false } }]),
      respuesta("end_turn", [{ type: "text", text: "Listo." }]),
    ],
  });
  await procesarEvento(deps, texto(OLGA, "el multigrano ahora con un día de anticipación"));
  assertEquals(db.encargos["p-mul"], { dias: 1, porEncargo: false });
});

Deno.test("proveedores: Olga le escribe a uno dentro de las 24 horas; fuera de ellas no se manda", async () => {
  const { db, prov, claude, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "escribir_a_proveedor", input: { proveedor: "molino", mensaje: "Hola, mañana necesito 4 sacos de harina." } }]),
      respuesta("end_turn", [{ type: "text", text: "Enviado." }]),
      respuesta("tool_use", [{ type: "tool_use", id: "t2", name: "escribir_a_proveedor", input: { proveedor: "lácteos", mensaje: "Hola" } }]),
      respuesta("end_turn", [{ type: "text", text: "No se pudo." }]),
    ],
  });
  const m = await db.crearContacto({ telefono: PROVEEDOR, nombre: "Molino Sur", tipo: "proveedor" });
  m.ultimo_entrante_at = AHORA.toISOString();
  await db.crearContacto({ telefono: "56977777777", nombre: "Lácteos Ríos", tipo: "proveedor" });
  await procesarEvento(deps, texto(OLGA, "dile al molino que mañana necesito 4 sacos de harina"));
  assertEquals(prov.enviados[0], { para: PROVEEDOR, texto: "Hola, mañana necesito 4 sacos de harina." });
  await procesarEvento(deps, texto(OLGA, "escríbele a lácteos hola"));
  assertEquals(resultadoHerramienta(claude, 3).enviado, false);
});

// ---------- días de horneado e indicaciones de Olga ----------

Deno.test("días de horneado: el centeno (martes y viernes) pedido para un día que no se hace ofrece el próximo martes", async () => {
  const { db, claude, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "ver_stock", input: { texto: "centeno" } }]),
      respuesta("tool_use", [{ type: "tool_use", id: "t2", name: "crear_pedido", input: { items: [{ producto: "Pan de centeno", cantidad: 4 }], fecha_retiro: "2026-12-21", hora_retiro: "", tipo_pago: "al_retirar", nombre: "Ana", notas: "" } }]),
      respuesta("tool_use", [{ type: "tool_use", id: "t3", name: "crear_pedido", input: { items: [{ producto: "Pan de centeno", cantidad: 4 }], fecha_retiro: "2026-12-22", hora_retiro: "", tipo_pago: "al_retirar", nombre: "Ana", notas: "" } }]),
      respuesta("end_turn", [{ type: "text", text: "Listo, para el martes." }]),
    ],
  });
  await procesarEvento(deps, texto(CLIENTE, "4 de centeno para el lunes"));
  const st = resultadoHerramienta(claude, 1).productos[0];
  assertEquals(st.hay, "no"); // sábado, sin stock y no se hace
  assertEquals(st.se_hace, "martes y viernes");
  const r = resultadoHerramienta(claude, 2);
  assertEquals(r.guardado, false);
  assertEquals(r.problemas[0].tipo, "dia_horneado");
  assertEquals(r.problemas[0].proximo_dia, "martes 22/12");
  assertEquals(resultadoHerramienta(claude, 3).estado, "confirmado");
  assertEquals(db.pedidos.length, 1);
});

Deno.test("días de horneado: si quedan de otro día, se venden hoy aunque no sea su día", async () => {
  const { db, claude, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "crear_pedido", input: { items: [{ producto: "Pan de centeno", cantidad: 3 }], fecha_retiro: "2026-12-19", hora_retiro: "", tipo_pago: "al_retirar", nombre: "Ana", notas: "" } }]),
      respuesta("end_turn", [{ type: "text", text: "Listo." }]),
    ],
  });
  db.conteo = { "p-cen": 5 };
  await procesarEvento(deps, texto(CLIENTE, "3 de centeno para hoy"));
  assertEquals(resultadoHerramienta(claude, 1).estado, "confirmado");
});

Deno.test("indicaciones: Olga dicta el aviso del pan de jamón y el asistente lo sabe al contestar a clientes", async () => {
  const { db, claude, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "agregar_indicacion", input: { texto: "Esta semana hay pan de jamón grande, sale a las 17:00.", hasta: "2026-12-24" } }]),
      respuesta("end_turn", [{ type: "text", text: "Anotado, lo diré hasta el jueves." }]),
      respuesta("end_turn", [{ type: "text", text: "Sí, sale a las 17:00." }]),
    ],
  });
  await procesarEvento(deps, texto(OLGA, "avisa que esta semana hay pan de jamón grande, sale a las 17:00, hasta el jueves"));
  assertEquals(db.indicacionesGuardadas[0].hasta, "2026-12-24");
  await procesarEvento(deps, texto(CLIENTE, "¿a qué hora sale el pan de jamón?"));
  const sistema = (claude.llamadas[2].system as { text: string }[]).map((b) => b.text).join("\n");
  assertMatch(sistema, /Avisos de la panadería:\n- Esta semana hay pan de jamón grande, sale a las 17:00\./);
});

Deno.test("con clientes no se nombra a Olga ni se cuenta lo interno", async () => {
  const { claude, deps } = armar({ guion: [respuesta("end_turn", [{ type: "text", text: "Hola" }])] });
  await procesarEvento(deps, texto(CLIENTE, "hola"));
  const sistema = (claude.llamadas[0].system as { text: string }[]).map((b) => b.text).join("\n");
  assertEquals(sistema.replaceAll("derivar_a_olga", "").includes("Olga"), false);
  assertMatch(sistema, /Nunca nombras a nadie del equipo/);
  assertMatch(sistema, /Nunca cuentas información interna/);
});

Deno.test("marca: el asistente recibe la voz de la marca con clientes, pero no con Olga", async () => {
  const { db, claude, deps } = armar({
    guion: [
      respuesta("end_turn", [{ type: "text", text: "¡Hola! Sí, hay pan amasado recién horneado." }]),
      respuesta("end_turn", [{ type: "text", text: "Hoy van 3 pedidos." }]),
    ],
  });
  db.marcaTexto = "Panadería artesanal de masa madre. Tono cálido y familiar.";
  await procesarEvento(deps, texto(CLIENTE, "hola, ¿hay pan amasado?"));
  const sisCliente = (claude.llamadas[0].system as { text: string }[]).map((b) => b.text).join("\n");
  assertMatch(sisCliente, /Cómo es Madre del Pan \(lo escribe el negocio\):\nPanadería artesanal de masa madre/);
  assertMatch(sisCliente, /Cómo cierras una venta:/);
  await procesarEvento(deps, texto(OLGA, "¿cuántos pedidos van?"));
  const sisOlga = (claude.llamadas[1].system as { text: string }[]).map((b) => b.text).join("\n");
  assertEquals(sisOlga.includes("Cómo es Madre del Pan"), false);
});

Deno.test("marca: sin texto de marca el asistente funciona igual", async () => {
  const { claude, deps } = armar({ guion: [respuesta("end_turn", [{ type: "text", text: "Hola." }])] });
  await procesarEvento(deps, texto(CLIENTE, "hola"));
  const sis = (claude.llamadas[0].system as { text: string }[]).map((b) => b.text).join("\n");
  assertEquals(sis.includes("Cómo es Madre del Pan (lo escribe"), false);
});

Deno.test("indicaciones: una vencida ya no se usa, y Olga puede quitar una", async () => {
  const { db, claude, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "quitar_indicacion", input: { numero: 1 } }]),
      respuesta("end_turn", [{ type: "text", text: "Quitada." }]),
    ],
  });
  db.indicacionesGuardadas = [{ id: "a", texto: "Vieja", hasta: "2026-12-10", activo: true }, { id: "b", texto: "Pan de pascua desde el lunes", hasta: null, activo: true }];
  assertEquals((await db.indicaciones()).map((x) => x.texto), ["Pan de pascua desde el lunes"]);
  await procesarEvento(deps, texto(OLGA, "quita la del pan de pascua"));
  assertEquals(db.indicacionesGuardadas[1].activo, false);
  assertEquals(resultadoHerramienta(claude, 1).quitada, "Pan de pascua desde el lunes");
});

Deno.test("Olga cambia los días en que se hace un pan", async () => {
  const { db, claude, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "configurar_dias_horneado", input: { producto: "Multigrano", dias: [1, 4] } }]),
      respuesta("end_turn", [{ type: "text", text: "Listo." }]),
    ],
  });
  await procesarEvento(deps, texto(OLGA, "el multigrano se hace lunes y jueves"));
  assertEquals(db.horneado["p-mul"], [1, 4]);
  assertEquals(resultadoHerramienta(claude, 1).se_hace, "lunes y jueves");
});

Deno.test("Olga dicta el conteo y la producción por WhatsApp y queda en la app", async () => {
  const { db, claude, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "registrar_stock", input: { tipo: "conteo", fecha: "", items: [{ producto: "hallulla", cantidad: 40 }, { producto: "jamon", cantidad: 2000 }] } }]),
      respuesta("end_turn", [{ type: "text", text: "Anotado." }]),
      respuesta("tool_use", [{ type: "tool_use", id: "t2", name: "registrar_stock", input: { tipo: "produccion", fecha: "", items: [{ producto: "hallullas", cantidad: 60 }] } }]),
      respuesta("end_turn", [{ type: "text", text: "Sumado." }]),
    ],
  });
  await procesarEvento(deps, texto(OLGA, "conteo: 40 hallullas y 2 kilos de jamón"));
  assertEquals(db.stockAnotado.map((x) => [x.tipo, x.producto_id, x.cantidad]), [["conteo", "p-hal", 40], ["conteo", "p-jam", 2000]]);
  assertEquals(resultadoHerramienta(claude, 1).guardado, true);
  await procesarEvento(deps, texto(OLGA, "salieron 60 hallullas"));
  assertEquals(db.conteo["p-hal"], 100);
});

Deno.test("registrar stock no guarda nada si un producto no se entiende", async () => {
  const { db, claude, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "registrar_stock", input: { tipo: "conteo", fecha: "", items: [{ producto: "hallullas", cantidad: 40 }, { producto: "pan", cantidad: 5 }] } }]),
      respuesta("end_turn", [{ type: "text", text: "¿Cuál pan?" }]),
    ],
  });
  await procesarEvento(deps, texto(OLGA, "quedaron 40 hallullas y 5 pan"));
  assertEquals(db.stockAnotado.length, 0);
  const r = resultadoHerramienta(claude, 1);
  assertEquals(r.guardado, false);
  assertEquals(r.dudas[0].dijo, "pan");
});

Deno.test("Olga deshace el último registro de stock", async () => {
  const { db, claude, deps } = armar({
    guion: [
      respuesta("tool_use", [{ type: "tool_use", id: "t1", name: "registrar_stock", input: { tipo: "produccion", fecha: "", items: [{ producto: "multigrano", cantidad: 30 }] } }]),
      respuesta("end_turn", [{ type: "text", text: "Sumado." }]),
      respuesta("tool_use", [{ type: "tool_use", id: "t2", name: "deshacer_stock", input: {} }]),
      respuesta("end_turn", [{ type: "text", text: "Borrado." }]),
    ],
  });
  await procesarEvento(deps, texto(OLGA, "salieron 30 multigrano"));
  await procesarEvento(deps, texto(OLGA, "no, eso quedó mal, bórralo"));
  assertEquals(db.stockAnotado.length, 0);
  assertEquals(db.conteo["p-mul"], 0);
  assertEquals(resultadoHerramienta(claude, 3).borrado, true);
});
