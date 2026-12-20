// Ayudas de texto compartidas (sin dependencias, para no crear ciclos entre archivos).

import type { ItemPedido } from "./tipos.ts";

export function normalizar(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
}

export const clp = (n: number) => "$" + Math.round(n).toLocaleString("es-CL");

/** Código corto del pedido que ven Olga y el cliente. */
export function codigo(id: string) {
  return id.slice(0, 6).toUpperCase();
}

export function detalleItems(items: ItemPedido[] | undefined): string {
  return (items ?? []).map((i) => `${i.unidad === "g" ? `${i.cantidad} g` : i.cantidad} ${i.descripcion}`).join(", ");
}
