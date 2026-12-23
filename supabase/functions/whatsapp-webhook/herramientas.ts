// Herramientas que el agente puede usar. Las de clientes leen precios, stock y
// horarios, toman pedidos (que se confirman solos si hay stock) y anotan lo que
// pidieron y no había; las de Olga revisan el resumen, pagos, pedidos, encargos,
// proveedores y el fiado.

import type Anthropic from "@anthropic-ai/sdk";
import type { Config } from "./config.ts";
import { soloDigitos } from "./config.ts";
import { chileAInstante, enChile, NOMBRE_DIA, textoFechaHora } from "./fechas.ts";
import type { Contacto, Db, Disponible, FormaPago, Producto, Proveedor, TipoPago } from "./tipos.ts";
import { ventanaAbierta } from "./reglas.ts";
import { clp, codigo, detalleItems, diasTexto, fechaCorta, normalizar } from "./texto.ts";
import { armarResumen, datosResumen } from "./resumen.ts";

export { normalizar };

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
      "Dice si queda un producto hoy y cuánto se puede pedir: el conteo de Olga más lo producido hoy, menos lo vendido y lo ya reservado en pedidos. Úsala cuando pregunten si hay o quedan productos. Si el resultado dice que no se sabe, no prometas nada.",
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
      "Guarda el pedido del cliente. Se confirma solo si hay stock (o si es un encargo pedido con la anticipación necesaria); si no hay, no se guarda y dice cuánto queda. Úsala solo cuando el cliente ya dijo qué productos, cuántos, cuándo retira y cómo paga, y te confirmó el resumen.",
    input_schema: obj({
      items: {
        type: "array",
        items: obj({
          producto: { type: "string", description: "Nombre del producto tal como sale en buscar_productos" },
          cantidad: { type: "number", description: "Unidades, o gramos si el producto se vende por peso" },
        }),
      },
      fecha_retiro: { type: "string", description: "AAAA-MM-DD en hora de Chile" },
      hora_retiro: { type: "string", description: "HH:MM en hora de Chile (24 horas). Vacío si el cliente no dijo: se usa la hora de retiro de siempre." },
      tipo_pago: { type: "string", enum: ["al_retirar", "transferencia"], description: "transferencia si paga ahora por transferencia; al_retirar si paga cuando lo retira" },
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
      "Pasa la conversación a Olga y deja de contestar en este chat. Úsala con reclamos, alergias o ingredientes que no sabes, pedidos grandes o para eventos que no están en la lista, precios especiales, problemas con un pago, o si el cliente pide hablar con una persona.",
    input_schema: obj({ motivo: { type: "string", description: "Resumen corto para Olga" } }),
    strict: true,
  },
];

export const HERRAMIENTAS_OLGA: Herramienta[] = [
  {
    name: "ver_resumen",
    description: "Arma ahora el resumen de pedidos (lo mismo que llega a las 7, 10, 12, 17 y 20): pedidos de hoy, por confirmar, pagos por revisar, encargos, lo que faltó y mensajes de proveedores.",
    input_schema: obj({}),
    strict: true,
  },
  {
    name: "verificar_pago",
    description:
      "Marca el pago por transferencia de un pedido como verificado (Olga lo vio en el banco; queda registrado en la app) o rechazado (no llegó o no calza). Si avisar_cliente es true, le escribe al cliente.",
    input_schema: obj({
      pedido: { type: "string", description: "Los primeros 6 caracteres del código del pedido" },
      estado: { type: "string", enum: ["verificado", "rechazado"] },
      avisar_cliente: { type: "boolean" },
    }),
    strict: true,
  },
  {
    name: "configurar_encargo",
    description: "Cambia con cuántos días de anticipación se pide un producto (canapés, pan sin gluten: 1) y si se hace solo por encargo. Úsala solo cuando Olga lo pida.",
    input_schema: obj({
      producto: { type: "string", description: "Nombre del producto" },
      anticipacion_dias: { type: "number", description: "0 a 14. 0 = se vende de vitrina." },
      por_encargo: { type: "boolean", description: "true si solo se hace cuando lo piden" },
    }),
    strict: true,
  },
  {
    name: "ver_indicaciones",
    description: "Lista lo que el asistente les está diciendo a los clientes por indicación de Olga (avisos como el pan de jamón de estos días), con su número.",
    input_schema: obj({}),
    strict: true,
  },
  {
    name: "agregar_indicacion",
    description:
      "Guarda algo que Olga quiere que el asistente sepa y les diga a los clientes, tal como lo dijo (por ejemplo: 'esta semana hay pan de jamón grande, sale a las 17:00'). hasta es el último día en que vale (AAAA-MM-DD) o vacío si vale hasta que lo quite.",
    input_schema: obj({ texto: { type: "string" }, hasta: { type: "string" } }),
    strict: true,
  },
  {
    name: "quitar_indicacion",
    description: "Deja de usar una indicación. numero es el que muestra ver_indicaciones.",
    input_schema: obj({ numero: { type: "number" } }),
    strict: true,
  },
  {
    name: "configurar_dias_horneado",
    description: "Guarda qué días se hace un pan (0 domingo, 1 lunes … 6 sábado). Lista vacía = todos los días. Úsala solo cuando Olga lo pida.",
    input_schema: obj({ producto: { type: "string" }, dias: { type: "array", items: { type: "number" } } }),
    strict: true,
  },
  {
    name: "registrar_stock",
    description:
      "Guarda en la app lo que Olga dicta del stock. tipo 'conteo' es lo que quedó al cerrar (o lo que hay ahora contado): reemplaza el stock de ese producto. tipo 'produccion' es lo que salió del horno: se suma a lo que había. Una llamada por tipo, con todos los productos que dijo. Los productos por peso (jamón, quesos) se cuentan en gramos ('2 kilos' = 2000); la producción va en unidades.",
    input_schema: obj({
      tipo: { type: "string", enum: ["conteo", "produccion"] },
      fecha: { type: "string", description: "AAAA-MM-DD si Olga dijo otro día (por ejemplo el cierre de anoche); vacío para hoy" },
      items: {
        type: "array",
        items: obj({ producto: { type: "string", description: "Nombre del producto como lo dijo" }, cantidad: { type: "number" } }),
      },
    }),
    strict: true,
  },
  {
    name: "deshacer_stock",
    description: "Borra lo último que se anotó de conteo o producción por WhatsApp (en las últimas 12 horas), por si quedó mal. Úsala solo cuando Olga lo pida.",
    input_schema: obj({}),
    strict: true,
  },
  {
    name: "ver_stock_hoy",
    description: "Muestra cuánto debería quedar hoy de cada producto según la app (conteo más producción, menos ventas) y cuánto está reservado en pedidos.",
    input_schema: obj({}),
    strict: true,
  },
  {
    name: "ver_proveedores",
    description: "Lista los proveedores guardados y si se les puede escribir ahora por WhatsApp (escribieron en las últimas 24 horas).",
    input_schema: obj({}),
    strict: true,
  },
  {
    name: "escribir_a_proveedor",
    description:
      "Le manda a un proveedor el mensaje que Olga dictó, palabra por palabra. Solo funciona si el proveedor escribió en las últimas 24 horas. Úsala solo si Olga dijo claramente a quién y qué decir.",
    input_schema: obj({
      proveedor: { type: "string", description: "Nombre o teléfono del proveedor" },
      mensaje: { type: "string", description: "El texto exacto que Olga quiere mandar" },
    }),
    strict: true,
  },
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

export function describirPrecio(p: Producto): string {
  return p.unidad_venta === "g" ? `${clp(p.precio_venta * 1000)} el kilo (${clp(p.precio_venta * 100)} los 100 g)` : `${clp(p.precio_venta)} c/u`;
}

function cantidad(q: number, unidad: string): string {
  return unidad === "g" ? (q >= 1000 ? `${(q / 1000).toLocaleString("es-CL", { maximumFractionDigits: 1 })} kg` : `${q} g`) : `${q} ${q === 1 ? "unidad" : "unidades"}`;
}

/** Lo que el agente puede decir del stock de hoy de un producto, sin inventar. */
export function describirDisponible(s: Disponible, hoyDia?: number): { hay: "si" | "no" | "no_se_sabe" | "por_encargo"; cuanto?: string; se_hace?: string; nota?: string } {
  const dias = s.dias_horneado?.length ? s.dias_horneado : null;
  const seHace = dias ? diasTexto(dias) : undefined;
  if (dias && hoyDia != null && !dias.includes(hoyDia) && !(s.disponible != null && s.disponible > 0)) {
    return { hay: "no", se_hace: seHace, nota: `Hoy no se hace: se hace los ${seHace}. Ofrécele tomar el pedido para el próximo de esos días (el más cercano).` };
  }
  if (s.por_encargo || s.anticipacion_dias > 0) {
    const d = Math.max(1, s.anticipacion_dias);
    return { hay: "por_encargo", nota: `Se hace por encargo: hay que pedirlo con ${d} ${d === 1 ? "día" : "días"} de anticipación. Ofrécele tomar el pedido.` };
  }
  if (s.disponible == null) return { hay: "no_se_sabe", nota: "Dato interno, no lo cuentes: hoy no se sabe cuánto queda. No prometas cantidad ni expliques por qué. Si quiere pedir, toma el pedido y dile que se lo confirmamos a la brevedad." };
  const q = Math.max(0, Math.floor(s.disponible));
  if (q <= 0) return { hay: "no", se_hace: seHace, nota: [s.reservado > 0 ? "Lo que queda ya está reservado en otros pedidos." : "", seHace ? `Se hace los ${seHace}: ofrece el próximo de esos días.` : ""].filter(Boolean).join(" ") || undefined };
  return { hay: "si", cuanto: cantidad(q, s.unidad_venta), se_hace: seHace, nota: "Puede cambiar si alguien compra en el local. Para asegurarlo, toma el pedido." };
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

export async function ejecutar(nombre: string, input: Record<string, unknown>, ctx: Contexto): Promise<{ texto: string; derivado?: boolean }> {
  const { db, contacto, ahora } = ctx;
  const j = (x: unknown) => ({ texto: JSON.stringify(x) });
  switch (nombre) {
    case "buscar_productos": {
      const todos = await db.productosActivos();
      const q = normalizar(String(input.texto ?? ""));
      const lista = q ? todos.filter((p) => normalizar(p.nombre).includes(q) || q.split(" ").some((w) => w.length > 3 && normalizar(p.nombre).includes(w))) : todos;
      if (!lista.length) return j({ encontrados: 0, nota: "No hay productos con ese nombre. Ofrece los productos que sí hay." });
      return j({ encontrados: lista.length, productos: lista.slice(0, 40).map((p) => ({ nombre: p.nombre, precio: describirPrecio(p), se_vende_por: p.unidad_venta === "g" ? "peso (gramos)" : "unidad", ...((p.anticipacion_dias ?? 0) > 0 || p.por_encargo ? { encargo: `pedir con ${Math.max(1, p.anticipacion_dias ?? 0)} día(s) de anticipación` } : {}), ...(p.dias_horneado?.length ? { se_hace: `solo los ${diasTexto(p.dias_horneado)}` } : {}) })) });
    }
    case "ver_stock": {
      const q = normalizar(String(input.texto ?? ""));
      const st = await db.disponible(enChile(ahora).fecha);
      const lista = q ? st.filter((s) => normalizar(s.nombre).includes(q) || q.split(" ").some((w) => w.length > 3 && normalizar(s.nombre).includes(w))) : [];
      if (!lista.length) return j({ encontrados: 0, nota: "No vendemos un producto con ese nombre. Si lo quería, usa anotar_sin_stock y ofrécele otra cosa." });
      const hoyDia = enChile(ahora).dia;
      return j({ productos: lista.slice(0, 10).map((s) => ({ nombre: s.nombre, ...describirDisponible(s, hoyDia) })) });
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
      if (!hs.length) return j({ horario: "sin cargar", nota: "No hay horario disponible. No inventes horarios ni digas que no está cargado: dile que se lo confirmamos a la brevedad." });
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
      const items: { producto_id: string; cantidad: number }[] = [];
      const nombres: string[] = [];
      for (const it of itemsIn) {
        const r = encontrarProducto(productos, it.producto);
        if (!r.uno) return j({ error: `No encontré un único producto para "${it.producto}".`, opciones: (r.varios ?? []).slice(0, 8).map((p) => p.nombre) });
        if (!(it.cantidad > 0)) return j({ error: `Cantidad inválida para ${r.uno.nombre}.` });
        items.push({ producto_id: r.uno.id, cantidad: it.cantidad });
        nombres.push(`${r.uno.unidad_venta === "g" ? `${it.cantidad} g` : it.cantidad} ${r.uno.nombre}`);
      }
      const tipoPago = String(input.tipo_pago ?? "") as TipoPago;
      if (tipoPago !== "al_retirar" && tipoPago !== "transferencia") return j({ error: "Falta saber si paga al retirar o por transferencia." });
      const hora = String(input.hora_retiro ?? "").trim() || ctx.cfg.horaRetiro;
      const retiro = chileAInstante(String(input.fecha_retiro ?? ""), hora);
      if (!retiro) return j({ error: "Falta la fecha de retiro en formato AAAA-MM-DD (y la hora en HH:MM si no es la de siempre)." });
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
      const nombreCliente = String(input.nombre ?? "").trim() || contacto.nombre;
      const r = await db.crearPedidoAuto({ contacto_id: contacto.id, nombre: nombreCliente, retiro_at: retiro.toISOString(), items, notas: String(input.notas ?? "").trim() || null, tipo_pago: tipoPago });
      if (!r.ok || !r.pedido_id) {
        const problemas = (r.problemas ?? []).map((p) => {
          const prod = p.producto ? productos.find((x) => x.nombre === p.producto) : undefined;
          return { ...p, ...(p.desde ? { proximo_dia: fechaCorta(p.desde) } : {}), ...(prod?.dias_horneado?.length ? { se_hace: diasTexto(prod.dias_horneado) } : {}) };
        });
        return j({ guardado: false, problemas, nota: "El pedido NO se guardó. Explícale al cliente qué falta y ofrécele primero la opción más cercana: el proximo_dia si viene (es el próximo día en que se hace o se puede pedir), o cambiar la cantidad. Si acepta, vuelve a usar crear_pedido con esa fecha." });
      }
      if (nombreCliente && !contacto.nombre) await db.actualizarContacto(contacto.id, { nombre: nombreCliente });
      const resumen = nombres.join(", ");
      const total = r.total ?? 0;
      const confirmado = r.estado === "confirmado";
      await db.aviso({ tipo: "pedido", texto: `Pedido ${codigo(r.pedido_id)} de ${nombreCliente ?? "+" + contacto.telefono}: ${resumen}. Retira ${textoFechaHora(retiro)}. ${clp(total)}, ${tipoPago === "transferencia" ? "por transferencia" : "paga al retirar"}. ${confirmado ? "Confirmado solo." : "Te toca confirmarlo (no había conteo)."}`, contacto_id: contacto.id, pedido_id: r.pedido_id });
      const out: Record<string, unknown> = { guardado: true, codigo: codigo(r.pedido_id), resumen, retiro: textoFechaHora(retiro), total: clp(total) };
      if (confirmado) {
        out.estado = "confirmado";
        if (tipoPago === "transferencia") {
          if (ctx.cfg.datosTransferencia) {
            out.datos_transferencia = ctx.cfg.datosTransferencia;
            out.nota = `Dale estos datos tal cual, el monto exacto (${clp(total)}) y pídele que mande el pantallazo de la transferencia por este chat.`;
          } else out.nota = "Dile que le mandamos los datos para transferir a la brevedad; no inventes datos bancarios.";
        } else out.nota = "Paga al retirar.";
      } else {
        out.estado = "pendiente";
        out.nota = `Queda pendiente: hoy no hay conteo de ${(r.sin_conteo ?? []).join(", ") || "algunos productos"}. Dato interno, no lo cuentes. Al cliente dile solo que quedó anotado y que se lo confirmamos a la brevedad. ${tipoPago === "transferencia" ? "No pidas la transferencia todavía: los datos se dan cuando esté confirmado." : ""}`;
      }
      return j(out);
    }
    case "ver_mis_pedidos": {
      const ps = await db.pedidosDeContacto(contacto.id, 5);
      return j({ pedidos: ps.map((p) => ({ codigo: codigo(p.id), estado: p.estado, retiro: p.retiro_at ? textoFechaHora(new Date(p.retiro_at)) : null, total: p.total_estimado != null ? clp(p.total_estimado) : null, pago: p.tipo_pago === "transferencia" ? (p.pago_estado ?? "pendiente") : "al retirar" })) });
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
      return { texto: JSON.stringify({ derivado: true, nota: "Dile que alguien de la panadería le va a responder personalmente, sin nombrar a nadie. No sigas atendiendo." }), derivado: true };
    }

    // ---------- solo Olga ----------
    case "ver_resumen": {
      return { texto: armarResumen(await datosResumen(db, ahora)) };
    }
    case "verificar_pago": {
      const ref = String(input.pedido ?? "").trim().toLowerCase();
      const cand = (await db.pedidosAbiertos()).filter((p) => p.id.toLowerCase().startsWith(ref) && p.tipo_pago === "transferencia");
      if (cand.length !== 1) return j({ error: cand.length ? "Hay más de un pedido con ese código." : "No encontré un pedido abierto por transferencia con ese código." });
      const estado = String(input.estado) === "verificado" ? "verificado" : "rechazado";
      await db.marcarPago(cand[0].id, estado);
      let avisado = false;
      if (input.avisar_cliente && cand[0].telefono) {
        avisado = await ctx.enviarA(cand[0].telefono, estado === "verificado"
          ? `¡Recibimos tu pago! Tu pedido ${codigo(cand[0].id)} está pagado. Te esperamos en Madre del Pan.`
          : `Hola, no encontramos tu transferencia del pedido ${codigo(cand[0].id)}. ¿Me mandas de nuevo el comprobante o lo revisas con tu banco?`);
      }
      return j({ guardado: true, codigo: codigo(cand[0].id), pago: estado, cliente_avisado: avisado });
    }
    case "configurar_encargo": {
      const r = encontrarProducto(await db.productosActivos(), String(input.producto ?? ""));
      if (!r.uno) return j({ error: "No encontré un único producto con ese nombre.", opciones: (r.varios ?? []).slice(0, 8).map((p) => p.nombre) });
      const dias = Math.round(Number(input.anticipacion_dias));
      if (!(dias >= 0 && dias <= 14)) return j({ error: "Los días de anticipación van de 0 a 14." });
      await db.configurarEncargo(r.uno.id, dias, Boolean(input.por_encargo));
      return j({ guardado: true, producto: r.uno.nombre, anticipacion_dias: dias, por_encargo: Boolean(input.por_encargo) });
    }
    case "ver_indicaciones": {
      const xs = await db.indicaciones();
      return j({ indicaciones: xs.map((x, i) => ({ numero: i + 1, texto: x.texto, hasta: x.hasta ? fechaCorta(x.hasta) : "hasta que la quites" })) });
    }
    case "agregar_indicacion": {
      const texto = String(input.texto ?? "").trim().slice(0, 600);
      if (texto.length < 3) return j({ error: "Falta el texto." });
      const h = String(input.hasta ?? "").trim();
      if (h && !/^\d{4}-\d{2}-\d{2}$/.test(h)) return j({ error: "La fecha va como AAAA-MM-DD." });
      if (h && h < enChile(ahora).fecha) return j({ error: "Esa fecha ya pasó." });
      await db.agregarIndicacion(texto, h || null);
      return j({ guardado: true, texto, hasta: h ? fechaCorta(h) : "hasta que la quites" });
    }
    case "quitar_indicacion": {
      const xs = await db.indicaciones();
      const x = xs[Math.round(Number(input.numero)) - 1];
      if (!x) return j({ error: "No hay una indicación con ese número.", indicaciones: xs.map((y, i) => ({ numero: i + 1, texto: y.texto })) });
      await db.quitarIndicacion(x.id);
      return j({ quitada: x.texto });
    }
    case "configurar_dias_horneado": {
      const r = encontrarProducto(await db.productosActivos(), String(input.producto ?? ""));
      if (!r.uno) return j({ error: "No encontré un único producto con ese nombre.", opciones: (r.varios ?? []).slice(0, 8).map((p) => p.nombre) });
      const dias = [...new Set(((input.dias as number[]) ?? []).map((d) => Math.round(Number(d))))].filter((d) => d >= 0 && d <= 6);
      await db.configurarDiasHorneado(r.uno.id, dias.length && dias.length < 7 ? dias : null);
      return j({ guardado: true, producto: r.uno.nombre, se_hace: dias.length && dias.length < 7 ? diasTexto(dias) : "todos los días" });
    }
    case "registrar_stock": {
      const tipo = input.tipo === "produccion" ? "produccion" : "conteo";
      const hoy = enChile(ahora).fecha;
      const f = String(input.fecha ?? "").trim();
      let fecha = hoy;
      if (f) {
        const dias = (Date.parse(hoy + "T12:00:00Z") - Date.parse(f + "T12:00:00Z")) / 86400000;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(f) || !(dias >= 0 && dias <= 2)) return j({ error: "Solo se puede anotar para hoy o los dos días anteriores." });
        fecha = f;
      }
      const items = Array.isArray(input.items) ? input.items as { producto?: unknown; cantidad?: unknown }[] : [];
      if (!items.length) return j({ error: "Faltan los productos y las cantidades." });
      const productos = await db.productosActivos();
      const filas: { producto_id: string; cantidad: number; nombre: string; unidad: string }[] = [];
      const dudas: { dijo: string; problema: string; opciones?: string[] }[] = [];
      for (const it of items) {
        const dijo = String(it.producto ?? "").trim();
        const q = Number(it.cantidad);
        const r = encontrarProducto(productos, dijo);
        if (!r.uno) { dudas.push({ dijo, problema: (r.varios ?? []).length ? "hay varios con ese nombre" : "no existe ese producto", opciones: (r.varios ?? []).slice(0, 6).map((p) => p.nombre) }); continue; }
        if (!Number.isFinite(q) || q < 0 || (tipo === "produccion" && q === 0)) { dudas.push({ dijo, problema: "la cantidad no se entiende" }); continue; }
        if (filas.some((x) => x.producto_id === r.uno!.id)) { dudas.push({ dijo, problema: "lo dijo dos veces" }); continue; }
        filas.push({ producto_id: r.uno.id, cantidad: q, nombre: r.uno.nombre, unidad: r.uno.unidad_venta });
      }
      if (dudas.length) return j({ guardado: false, nota: "No se guardó nada. Pregúntale a Olga por estos productos y vuelve a llamar con la lista completa.", dudas });
      const teoricos = tipo === "conteo" && fecha === hoy ? new Map((await db.disponible(hoy)).map((d) => [d.producto_id, d.deberia_haber])) : new Map();
      const n = await db.registrarStock(tipo, fecha, filas.map((x) => ({ producto_id: x.producto_id, cantidad: x.cantidad, teorico: teoricos.get(x.producto_id) ?? null })));
      return j({
        guardado: true,
        tipo: tipo === "conteo" ? "conteo (reemplaza lo que había)" : "producción (se suma)",
        fecha: fecha === hoy ? "hoy" : fechaCorta(fecha),
        productos: n,
        detalle: filas.map((x) => ({ producto: x.nombre, cantidad: cantidad(x.cantidad, tipo === "produccion" ? "u" : x.unidad), ...(teoricos.get(x.producto_id) != null ? { la_app_esperaba: cantidad(Math.round(teoricos.get(x.producto_id)!), x.unidad) } : {}) })),
        nota: "Repítele a Olga lo guardado en una lista corta para que lo revise; si algo quedó mal, puede pedir deshacer.",
      });
    }
    case "deshacer_stock": {
      const borrado = await db.deshacerStockWhatsapp(new Date(ahora.getTime() - 12 * 3600_000).toISOString());
      if (!borrado.length) return j({ borrado: false, nota: "No hay nada anotado por WhatsApp en las últimas 12 horas." });
      return j({ borrado: true, tipo: borrado[0].tipo, productos: borrado.map((b) => `${b.producto}: ${b.cantidad}`) });
    }
    case "ver_stock_hoy": {
      const hoy = enChile(ahora).fecha;
      const xs = (await db.disponible(hoy)).filter((d) => d.deberia_haber != null || d.reservado > 0);
      if (!xs.length) return j({ productos: [], nota: "Hoy no hay conteo ni producción anotados." });
      return j({ productos: xs.map((d) => ({ producto: d.nombre, deberia_haber: d.deberia_haber == null ? "sin conteo" : cantidad(Math.round(d.deberia_haber), d.unidad_venta), reservado: d.reservado, libre: d.disponible == null ? null : Math.max(0, Math.floor(d.disponible)) })) });
    }
    case "ver_proveedores": {
      const ps = await db.proveedores();
      if (!ps.length) return j({ proveedores: [], nota: "No hay proveedores guardados. Se marcan con marcar_contacto (tipo proveedor)." });
      return j({ proveedores: ps.map((p) => ({ nombre: p.nombre ?? "sin nombre", telefono: "+" + p.telefono, notas: p.notas, se_le_puede_escribir: ventanaAbierta(p.ultimo_entrante_at, ahora) })) });
    }
    case "escribir_a_proveedor": {
      const q = String(input.proveedor ?? "").trim();
      const msg = String(input.mensaje ?? "").trim().slice(0, 1000);
      if (!q || !msg) return j({ error: "Falta a quién o qué decirle." });
      const ps = await db.proveedores();
      const tel = soloDigitos(q);
      const cand = tel.length >= 8 ? ps.filter((p) => p.telefono.endsWith(tel)) : ps.filter((p) => p.nombre && normalizar(p.nombre).includes(normalizar(q)));
      if (cand.length !== 1) return j({ error: cand.length ? "Hay más de un proveedor con ese nombre." : "No encontré ese proveedor.", opciones: cand.slice(0, 6).map((p) => p.nombre) });
      const enviado = await ctx.enviarA(cand[0].telefono, msg);
      return j({ enviado, proveedor: cand[0].nombre, nota: enviado ? undefined : "No se pudo: el proveedor no escribió en las últimas 24 horas (WhatsApp cobra por escribir fuera de ese plazo). Que Olga le escriba desde la app de WhatsApp Business." });
    }
    case "ver_pedidos_abiertos": {
      const ps = await db.pedidosAbiertos();
      return j({
        pedidos: ps.map((p) => ({
          codigo: codigo(p.id),
          estado: p.estado,
          cliente: p.nombre_cliente ?? (p.telefono ? "+" + p.telefono : null),
          retiro: p.retiro_at ? textoFechaHora(new Date(p.retiro_at)) : null,
          detalle: detalleItems(p.items),
          total: p.total_estimado != null ? clp(p.total_estimado) : null,
          pago: p.tipo_pago === "transferencia" ? `transferencia: ${p.pago_estado ?? "pendiente"}` : "al retirar",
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
          confirmado: `¡Hola! Tu pedido ${codigo(p.id)} quedó confirmado${p.retiro_at ? ` para el ${textoFechaHora(new Date(p.retiro_at))}` : ""}.` +
            (cand[0].tipo_pago === "transferencia" && ctx.cfg.datosTransferencia && cand[0].pago_estado !== "verificado"
              ? ` Para pagar, transfiere ${cand[0].total_estimado != null ? clp(cand[0].total_estimado) : "el total"} a: ${ctx.cfg.datosTransferencia}. Mándame el pantallazo por aquí.`
              : " Te esperamos en Madre del Pan."),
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
