// Ayudas de texto compartidas (sin dependencias, para no crear ciclos entre archivos).

import type { ItemPedido } from "./tipos.ts";

export function normalizar(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
}

export const clp = (n: number) => "$" + Math.round(n).toLocaleString("es-CL");

/** Código corto del pedido que ven Olga y el cliente. */
export function codigo(id: string) {
  return id.slice(0, 6).toUpperCase();
}

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** [1, 4] → "lunes y jueves". */
export function diasTexto(dias: number[]): string {
  const n = [...new Set(dias)].filter((d) => d >= 0 && d <= 6).sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => DIAS[d]);
  return n.length <= 1 ? (n[0] ?? "") : `${n.slice(0, -1).join(", ")} y ${n.at(-1)}`;
}

/** "2026-12-22" → "martes 22/12". */
export function fechaCorta(fecha: string): string {
  const [y, m, d] = fecha.split("-").map(Number);
  const dia = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
  return `${DIAS[dia]} ${d}/${m}`;
}

export function detalleItems(items: ItemPedido[] | undefined): string {
  return (items ?? []).map((i) => `${i.unidad === "g" ? `${i.cantidad} g` : i.cantidad} ${i.descripcion}`).join(", ");
}
