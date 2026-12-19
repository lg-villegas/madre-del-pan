// Boletas por WhatsApp: se leen con la misma lectura que usa la app (supabase/functions/_shared/boletas.ts)
// y quedan como "pendiente" en facturas hasta que Olga responde sí. Al decir sí se guardan con la misma
// regla de la base que usa la app (registrar_boleta_automatica), así reconocen ingredientes y categorías igual.

import type { DatosBoleta } from "../_shared/boletas.ts";
export { leerBoleta, llamadorBetaReal } from "../_shared/boletas.ts";
export type { LlamadorBeta } from "../_shared/boletas.ts";

const clp = (n: number) => "$" + Math.round(n).toLocaleString("es-CL");

export function resumenParaOlga(d: DatosBoleta): string {
  const lineas = d.lineas.slice(0, 15).map((l) => `• ${l.descripcion}${l.cantidad ? ` (${l.cantidad})` : ""}: ${clp(l.total)}${l.tipo === "general" ? " · gasto general" : ""}`);
  if (d.lineas.length > 15) lineas.push(`• y ${d.lineas.length - 15} líneas más`);
  return [
    `Leí esta boleta${d.proveedor ? ` de *${d.proveedor}*` : ""}${d.fecha ? ` del ${d.fecha.split("-").reverse().join("/")}` : ""}:`,
    ...lineas,
    `*Total: ${d.total != null ? clp(d.total) : "no se lee"}*`,
    d.dudas ? `Ojo: ${d.dudas}` : "",
    `Responde *sí* para guardarla en Compras / Gastos, o *no* para descartarla. El destino y la categoría de cada línea los puedes corregir después en la app.`,
  ].filter(Boolean).join("\n");
}
