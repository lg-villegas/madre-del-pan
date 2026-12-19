// Herramientas que el agente puede usar. Las de clientes leen precios, stock y
// horarios, anotan pedidos "pendiente" y lo que pidieron y no había; las de Olga
// administran pedidos, contactos y consultan el fiado.

import type Anthropic from "@anthropic-ai/sdk";
import type { Config } from "./config.ts";
import { soloDigitos } from "./config.ts";
import { chileAInstante, enChile, NOMBRE_DIA, textoFechaHora } from "./fechas.ts";
import type { Contacto, Db, FormaPago, ItemPedido, Producto, Proveedor, Stock } from "./tipos.ts";
import { ventanaAbierta } from "./reglas.ts";

export interface Contexto {
  db: Db;
  cfg: Config;
  contacto: Contacto;
  ahora: Date;
  /** Envía un mensaje respetando ventana y tope. Devuelve false si no se pudo. */
  enviarA: (telefono: string, texto: string) => Promise<boolean>;
  /** Avisa a Olga por WhatsApp si se puede (ventana abierta y bajo el tope). */
  avisarOlga?: (texto: string) => Promise<boolean>;
  proveedor?: Proveedor;
}

type Herramienta = Anthropic.Tool;

const obj = (properties: Record<string, unknown>, required = Object.keys(properties)) => ({
  type: "object" as const,
  properties,
  required,
  additionalProperties: false,
});

export const HERRAMIENTAS_CLIENTE: Herramienta[] = [
  {
    name: "buscar_productos",
    description: "Busca productos de la panadería por nombre y devuelve su precio. Úsala antes de decir cualquier precio. Con texto vacío devuelve la lista completa.",
    input_schema: obj({ texto: { type: "string", description: "Parte del nombre, por ejemplo 'hallulla' o 'queso'. Vacío para ver todo." } }),
    strict: true,
  },
  {
    name: "ver_stock",
    description:
      "Dice si queda un producto hoy y cuánto, con el mismo cálculo que usa Olga en la app (último cierre + lo producido − lo vendido). Úsala cuando pregunten si hay o quedan productos. Si el resultado dice que no se sabe, no prometas nada: di que Olga confirma.",
    input_schema: obj({ texto: { type: "string", description: "Parte del nombre del producto, por ejemplo 'marraqueta'" } }),
    strict: true,
  },
  {
    name: "anotar_sin_stock",
    description:
      "Anota que el cliente quería un producto que no hay (o que no vendemos). Úsala una vez por producto cuando ver_stock diga que no queda o el producto no existe y el cliente lo quería. Sirve para producir más la próxima vez.",
    input_schema: obj({
      producto: { type: "string", description: "Nombre del producto como sale en buscar_productos, o lo que pidió si no lo vendemos" },
      cantidad: { type: "number", description: "Cuánto quería (unidades o gramos); 0 si no lo dijo" },
    }),
    strict: true,
  },
  {
    name: "ver_horario",
    description: "Devuelve el horario de atención de la semana y los próximos días cerrados.",
    input_schema: obj({}),
    strict: true,
  },
  {
    name: "crear_pedido",
    description:
      "Anota un encargo del cliente. Queda pendiente hasta que Olga lo confirme. Úsala solo cuando el cliente ya dijo qué productos, cuántos y cuándo retira, y te confirmó el resumen.",
    input_schema: obj({
      items: {
        type: "array",
        items: obj({
          producto: { type: "string", description: "Nombre del producto tal como sale en buscar_productos" },
          cantidad: { type: "number", description: "Unidades, o gramos si el producto se vende por peso" },
        }),
      },
      fecha_retiro: { type: "string", description: "AAAA-MM-DD en hora de Chile" },
      hora_retiro: { type: "string", description: "HH:MM en hora de Chile (24 horas)" },
      nombre: { type: "string", description: "Nombre de quien retira" },
      notas: { type: "string", description: "Detalles extra; vacío si no hay" },
    }),
    strict: true,
  },
  {
    name: "ver_mis_pedidos",
    description: "Muestra los últimos pedidos de este cliente y en qué estado están.",
    input_schema: obj({}),
    strict: true,
  },
  {
    name: "guardar_nombre",
    description: "Guarda el nombre del cliente cuando lo dice, para saludarlo la próxima vez.",
    input_schema: obj({ nombre: { type: "string" } }),
    strict: true,
  },
  {
    name: "derivar_a_olga",
    description:
      "Pasa la conversación a Olga y deja de contestar en este chat. Úsala con reclamos, alergias o ingredientes que no sabes, pedidos grandes o para eventos, precios especiales, pagos, o si el cliente pide hablar con una persona.",
    input_schema: obj({ motivo: { type: "string", description: "Resumen corto para Olga" } }),
    strict: true,
  },
];

export const HERRAMIENTAS_OLGA: Herramienta[] = [
  {
    name: "ver_pedidos_abiertos",
    description: "Lista los pedidos pendientes, confirmados y listos que aún no se entregan.",
    input_schema: obj({}),
    strict: true,
  },
  {
    name: "cambiar_estado_pedido",
    description:
      "Cambia el estado de un pedido. Al marcarlo entregado se registra la venta en la app con el cliente y la forma de pago. Si avisar_cliente es true, le escribe al cliente (solo si escribió en las últimas 24 horas).",
    input_schema: obj({
      pedido: { type: "string", description: "Los primeros 6 caracteres del código del pedido, o el código completo" },
      estado: { type: "string", enum: ["confirmado", "listo", "rechazado", "entregado", "cancelado"] },
      forma_pago: { type: "string", enum: ["efectivo", "transbank", "transferencia", "debe", "otro", ""], description: "Solo para entregado: cómo pagó. 'debe' es fiado. Vacío si no es entregado; si Olga no lo dijo, pregúntale antes." },
      avisar_cliente: { type: "boolean" },
      mensaje_cliente: { type: "string", description: "Qué decirle al cliente; vacío para usar un mensaje estándar" },
    }),
    strict: true,
  },
  {
    name: "marcar_contacto",
    description: "Marca a un contacto como cliente, proveedor o equipo, y guarda su nombre y notas.",
    input_schema: obj({
      telefono: { type: "string", description: "Con código de país, por ejemplo 56912345678" },
      tipo: { type: "string", enum: ["cliente", "proveedor", "equipo"] },
      nombre: { type: "string", description: "Vacío para no cambiarlo" },
      notas: { type: "string", description: "Vacío para no cambiarlas" },
    }),
    strict: true,
  },
  {
    name: "ver_fiado",
    description: "Lista los clientes que deben (fiado) y cuánto, de mayor a menor.",
    input_schema: obj({}),
    strict: true,
  },
  {
    name: "reactivar_agente",
    description: "Vuelve a encender el agente en el chat de un cliente (después de que Olga lo atendió).",
    input_schema: obj({ telefono: { type: "string" } }),
    strict: true,
  },
];

export function normalizar(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
}

const clp = (n: number) => "$" + Math.round(n).toLocaleString("es-CL");

export function describirPrecio(p: Producto): string {
  return p.unidad_venta === "g" ? `${clp(p.precio_venta * 1000)} el kilo (${clp(p.precio_venta * 100)} los 100 g)` : `${clp(p.precio_venta)} c/u`;
}

/** Lo que el agente puede decir del stock de un producto, sin inventar. */
export function describirStock(s: Stock): { hay: "si" | "no" | "no_se_sabe"; cuanto?: string; nota?: string } {
  if (s.deberia_haber == null) return { hay: "no_se_sabe", nota: "Hoy no hay conteo de este producto: no prometas nada, dile que Olga confirma." };
  const q = Math.max(0, Math.floor(s.deberia_haber));
  if (q <= 0) return { hay: "no" };
  const cuanto = s.unidad_venta === "g" ? (q >= 1000 ? `${(q / 1000).toLocaleString("es-CL", { maximumFractionDigits: 1 })} kg` : `${q} g`) : `${q} ${q === 1 ? "unidad" : "unidades"}`;
  return { hay: "si", cuanto, nota: "Es lo que indica la app ahora; puede cambiar si alguien compra antes. No reserves: para apartar, toma un pedido." };
}

/** Busca un producto por nombre. Devuelve uno, varios candidatos o ninguno. */
export function encontrarProducto(productos: Producto[], nombre: string): { uno?: Producto; varios?: Producto[] } {
  const q = normalizar(nombre);
  const exacto = productos.filter((p) => normalizar(p.nombre) === q);
  if (exacto.length === 1) return { uno: exacto[0] };
  const palabras = q.split(" ").filter((w) => w.length > 2);
  const parcial = productos.filter((p) => {
    const n = normalizar(p.nombre);
    return n.includes(q) || (palabras.length > 0 && palabras.every((w) => n.includes(w)));
  });
  if (parcial.length === 1) return { uno: parcial[0] };
  return { varios: parcial };
}

function codigo(id: string) {
  return id.slice(0, 6).toUpperCase();
}

export async function ejecutar(nombre: string, input: Record<string, unknown>, ctx: Contexto): Promise<{ texto: string; derivado?: boolean }> {
  const { db, contacto, ahora } = ctx;
  const j = (x: unknown) => ({ texto: JSON.stringify(x) });
  switch (nombre) {
    case "buscar_productos": {
      const todos = await db.productosActivos();
      const q = normalizar(String(input.texto ?? ""));
      const lista = q ? todos.filter((p) => normalizar(p.nombre).includes(q) || q.split(" ").some((w) => w.length > 3 && normalizar(p.nombre).includes(w))) : todos;
      if (!lista.length) return j({ encontrados: 0, nota: "No hay productos con ese nombre. Ofrece ver la lista o pregúntale a Olga." });
      return j({ encontrados: lista.length, productos: lista.slice(0, 40).map((p) => ({ nombre: p.nombre, precio: describirPrecio(p), se_vende_por: p.unidad_venta === "g" ? "peso (gramos)" : "unidad" })) });
    }
    case "ver_stock": {
      const q = normalizar(String(input.texto ?? ""));
      const st = await db.stock();
      const lista = q ? st.filter((s) => normalizar(s.nombre).includes(q) || q.split(" ").some((w) => w.length > 3 && normalizar(s.nombre).includes(w))) : [];
      if (!lista.length) return j({ encontrados: 0, nota: "No vendemos un producto con ese nombre. Si lo quería, usa anotar_sin_stock y ofrécele otra cosa." });
      return j({ productos: lista.slice(0, 10).map((s) => ({ nombre: s.nombre, ...describirStock(s) })) });
    }
    case "anotar_sin_stock": {
      const txt = String(input.producto ?? "").trim().slice(0, 80);
      if (!txt) return j({ error: "Falta el producto." });
      const r = encontrarProducto(await db.productosActivos(), txt);
      const cant = Number(input.cantidad);
      await db.anotarSinStock({ producto_id: r.uno?.id ?? null, producto_texto: r.uno ? null : txt, cantidad: cant > 0 ? cant : null, contacto_id: contacto.id });
      await db.aviso({ tipo: "sin_stock", texto: `${contacto.nombre ?? "+" + contacto.telefono} pidió ${r.uno?.nombre ?? txt}${cant > 0 ? ` (${cant})` : ""} y no había.`, contacto_id: contacto.id });
      return j({ anotado: true });
    }
    case "ver_horario": {
      const hs = await db.horarios();
      const hoy = enChile(ahora).fecha;
      const en30 = enChile(new Date(ahora.getTime() + 30 * 864e5)).fecha;
      const cerrados = await db.diasCerrados(hoy, en30);
      if (!hs.length) return j({ horario: "sin cargar", nota: "El horario no está cargado. No inventes horarios: dile que Olga le confirma." });
      const semana = NOMBRE_DIA.map((d, i) => {
        const tramos = hs.filter((h) => h.dia_semana === i).map((h) => `${h.abre.slice(0, 5)} a ${h.cierra.slice(0, 5)}`);
        return `${d}: ${tramos.length ? tramos.join(" y ") : "cerrado"}`;
      });
      return j({ semana, proximos_dias_cerrados: cerrados });
    }
    case "crear_pedido": {
      const productos = await db.productosActivos();
      const itemsIn = (input.items as { producto: string; cantidad: number }[]) ?? [];
      if (!itemsIn.length) return j({ error: "El pedido no tiene productos." });
      const items: ItemPedido[] = [];
      for (const it of itemsIn) {
        const r = encontrarProducto(productos, it.producto);
        if (!r.uno) {
          return j({ error: `No encontré un único producto para "${it.producto}".`, opciones: (r.varios ?? []).slice(0, 8).map((p) => p.nombre) });
        }
        if (!(it.cantidad > 0)) return j({ error: `Cantidad inválida para ${r.uno.nombre}.` });
        const unidad = r.uno.unidad_venta === "g" ? "g" : "unidad";
        items.push({ producto_id: r.uno.id, descripcion: r.uno.nombre, cantidad: it.cantidad, unidad, precio_unitario: r.uno.precio_venta, subtotal: Math.round(r.uno.precio_venta * it.cantidad) });
      }
      const retiro = chileAInstante(String(input.fecha_retiro ?? ""), String(input.hora_retiro ?? ""));
      if (!retiro) return j({ error: "Falta la fecha u hora de retiro en formato AAAA-MM-DD y HH:MM." });
      if (retiro.getTime() < ahora.getTime()) return j({ error: "La hora de retiro ya pasó." });
      const local = enChile(retiro);
      const hs = await db.horarios();
      const cerrados = await db.diasCerrados(local.fecha, local.fecha);
      const advertencias: string[] = [];
      if (cerrados.length) advertencias.push(`Ese día está cerrado${cerrados[0].motivo ? ` (${cerrados[0].motivo})` : ""}.`);
      if (hs.length) {
        const abierto = hs.some((h) => h.dia_semana === local.dia && h.abre.slice(0, 5) <= local.hora && local.hora <= h.cierra.slice(0, 5));
        if (!abierto) advertencias.push("Esa hora está fuera del horario de atención.");
      }
      if (advertencias.length) return j({ error: advertencias.join(" "), nota: "Pídele otra fecha u hora. El pedido no se guardó." });
      const total = items.reduce((s, i) => s + (i.subtotal ?? 0), 0);
      const nombreCliente = String(input.nombre ?? "").trim() || contacto.nombre;
      const id = await db.crearPedido({ contacto_id: contacto.id, nombre_cliente: nombreCliente, retiro_at: retiro.toISOString(), notas: String(input.notas ?? "").trim() || null, items, total_estimado: total });
      if (nombreCliente && !contacto.nombre) await db.actualizarContacto(contacto.id, { nombre: nombreCliente });
      const resumen = items.map((i) => `${i.unidad === "g" ? `${i.cantidad} g` : i.cantidad} ${i.descripcion}`).join(", ");
      const avisoPedido = `Pedido nuevo ${codigo(id)} de ${nombreCliente ?? "+" + contacto.telefono}: ${resumen}. Retira ${textoFechaHora(retiro)}. Total estimado ${clp(total)}.`;
      await db.aviso({ tipo: "pedido", texto: avisoPedido, contacto_id: contacto.id, pedido_id: id });
      await ctx.avisarOlga?.(avisoPedido + " Escríbeme \"confirmar " + codigo(id) + "\" o \"rechazar " + codigo(id) + "\".");
      return j({ guardado: true, codigo: codigo(id), resumen, retiro: textoFechaHora(retiro), total_estimado: clp(total), estado: "pendiente: Olga lo confirma" });
    }
    case "ver_mis_pedidos": {
      const ps = await db.pedidosDeContacto(contacto.id, 5);
      return j({ pedidos: ps.map((p) => ({ codigo: codigo(p.id), estado: p.estado, retiro: p.retiro_at ? textoFechaHora(new Date(p.retiro_at)) : null, total_estimado: p.total_estimado != null ? clp(p.total_estimado) : null })) });
    }
    case "guardar_nombre": {
      const n = String(input.nombre ?? "").trim().slice(0, 80);
      if (n) await db.actualizarContacto(contacto.id, { nombre: n });
      return j({ guardado: !!n });
    }
    case "derivar_a_olga": {
      const motivo = String(input.motivo ?? "").slice(0, 500);
      await db.actualizarContacto(contacto.id, { necesita_olga: true });
      const avisoDerivado = `${contacto.nombre ?? "+" + contacto.telefono} (+${contacto.telefono}) necesita que le contestes: ${motivo}`;
      await db.aviso({ tipo: "derivado", texto: avisoDerivado, contacto_id: contacto.id });
      await ctx.avisarOlga?.(avisoDerivado);
      return { texto: JSON.stringify({ derivado: true, nota: "Dile que Olga le va a responder personalmente. No sigas atendiendo." }), derivado: true };
    }

    // ---------- solo Olga ----------
    case "ver_pedidos_abiertos": {
      const ps = await db.pedidosAbiertos();
      return j({
        pedidos: ps.map((p) => ({
          codigo: codigo(p.id),
          estado: p.estado,
          cliente: p.nombre_cliente ?? (p.telefono ? "+" + p.telefono : null),
          retiro: p.retiro_at ? textoFechaHora(new Date(p.retiro_at)) : null,
          detalle: (p.items ?? []).map((i) => `${i.unidad === "g" ? `${i.cantidad} g` : i.cantidad} ${i.descripcion}`).join(", "),
          total_estimado: p.total_estimado != null ? clp(p.total_estimado) : null,
        })),
      });
    }
    case "cambiar_estado_pedido": {
      const ref = String(input.pedido ?? "").trim().toLowerCase();
      const abiertos = await db.pedidosAbiertos();
      const cand = abiertos.filter((p) => p.id.toLowerCase().startsWith(ref));
      if (cand.length !== 1) return j({ error: cand.length ? "Hay más de un pedido con ese código." : "No encontré ese pedido entre los abiertos." });
      const estado = String(input.estado);
      let ventas = 0;
      if (estado === "entregado") {
        const fp = String(input.forma_pago ?? "") as FormaPago | "";
        if (!fp) return j({ error: "Falta cómo pagó (efectivo, transbank, transferencia, debe u otro). Pregúntale a Olga." });
        ventas = await db.entregarPedido(cand[0].id, fp);
      }
      const p = estado === "entregado" ? { ...cand[0], estado } : await db.cambiarEstadoPedido(cand[0].id, estado);
      if (!p) return j({ error: "No se pudo cambiar." });
      let avisado = false;
      if (input.avisar_cliente && cand[0].telefono) {
        const estandar: Record<string, string> = {
          listo: `¡Hola! Tu pedido ${codigo(p.id)} ya está listo para retirar en Madre del Pan.`,
          confirmado: `¡Hola! Tu pedido ${codigo(p.id)} quedó confirmado${p.retiro_at ? ` para el ${textoFechaHora(new Date(p.retiro_at))}` : ""}. Te esperamos en Madre del Pan.`,
          rechazado: `Hola, lamentablemente no vamos a poder preparar tu pedido ${codigo(p.id)}. Si quieres te ayudo a cambiar la fecha o los productos.`,
          entregado: `¡Gracias por tu compra en Madre del Pan!`,
          cancelado: `Tu pedido ${codigo(p.id)} quedó cancelado.`,
        };
        const msg = String(input.mensaje_cliente ?? "").trim() || estandar[String(input.estado)];
        avisado = await ctx.enviarA(cand[0].telefono, msg);
      }
      return j({ cambiado: true, codigo: codigo(p.id), estado: p.estado, ventas_registradas: estado === "entregado" ? ventas : undefined, cliente_avisado: avisado, nota: input.avisar_cliente && !avisado ? "No se pudo avisar: el cliente no escribió en las últimas 24 horas o se llegó al tope del mes." : undefined });
    }
    case "marcar_contacto": {
      const tel = soloDigitos(String(input.telefono));
      if (tel.length < 8) return j({ error: "Teléfono inválido." });
      const tipo = String(input.tipo) as Contacto["tipo"];
      const nombre = String(input.nombre ?? "").trim() || null;
      const notas = String(input.notas ?? "").trim() || null;
      const c = await db.contacto(tel);
      if (c) await db.actualizarContacto(c.id, { tipo, ...(nombre ? { nombre } : {}), ...(notas ? { notas } : {}) });
      else await db.crearContacto({ telefono: tel, nombre, tipo }).then((n) => (notas ? db.actualizarContacto(n.id, { notas }) : undefined));
      return j({ guardado: true, telefono: tel, tipo });
    }
    case "ver_fiado": {
      const fs = await db.fiadoPendiente();
      if (!fs.length) return j({ nadie_debe: true });
      return j({ total: clp(fs.reduce((s, f) => s + f.saldo, 0)), clientes: fs.slice(0, 20).map((f) => ({ cliente: f.nombre ?? (f.telefono ? "+" + f.telefono : "sin nombre"), debe: clp(f.saldo), ultimo_fiado: f.ultimo_fiado })) });
    }
    case "reactivar_agente": {
      const c = await db.contacto(soloDigitos(String(input.telefono)));
      if (!c) return j({ error: "No conozco ese número." });
      await db.actualizarContacto(c.id, { pausado_hasta: null, necesita_olga: false });
      return j({ reactivado: true, ventana_abierta: ventanaAbierta(c.ultimo_entrante_at, ahora) });
    }
  }
  return j({ error: `Herramienta desconocida: ${nombre}` });
}
