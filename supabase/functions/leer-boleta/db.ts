// Piezas reales: Supabase (con la sesión del usuario y con la llave de servicio) y Claude.
import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";
import { leerBoleta, llamadorBetaReal } from "../_shared/boletas.ts";
import type { Deps } from "./manejar.ts";

export function depsReales(): Deps {
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const servicio = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const llave = Deno.env.get("ANTHROPIC_API_KEY") ?? "";
  const modelo = Deno.env.get("BOLETAS_MODELO") || "claude-sonnet-5-5";
  const tope = Number(Deno.env.get("BOLETAS_TOPE_MES") || "300");
  const admin = createClient(url, servicio, { auth: { persistSession: false } });
  const claude = llave ? llamadorBetaReal(new Anthropic({ apiKey: llave })) : null;

  return {
    hayLlave: !!claude,
    topeMes: Number.isFinite(tope) && tope > 0 ? tope : 300,
    async usuario(authorization) {
      if (!authorization?.startsWith("Bearer ")) return null;
      const sb = createClient(url, anon, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
      const { data, error } = await sb.auth.getUser(authorization.slice(7));
      if (error || !data?.user) return null;
      return {
        async factura(id) {
          const { data } = await sb.from("facturas").select("id,negocio_id,foto_path,datos_leidos,estado").eq("id", id).maybeSingle();
          return data ?? null;
        },
        async descargar(path) {
          const { data, error } = await sb.storage.from("boletas").download(path);
          if (error || !data) return null;
          return { bytes: new Uint8Array(await data.arrayBuffer()), mime: data.type };
        },
        async ingredientes() {
          const { data } = await sb.from("insumos").select("nombre").eq("activo", true).order("nombre");
          return (data ?? []).map((i: { nombre: string }) => i.nombre);
        },
      };
    },
    async guardarLectura(id, d) {
      const cambios: Record<string, unknown> = { datos_leidos: d };
      if (d.proveedor) cambios.proveedor = d.proveedor;
      if (d.numero) cambios.numero = d.numero;
      if (d.total != null) cambios.total = d.total;
      if (d.fecha) cambios.fecha = d.fecha;
      const { error } = await admin.from("facturas").update(cambios).eq("id", id).eq("estado", "pendiente");
      if (error) throw new Error("Guardar lectura: " + error.message);
    },
    async lecturasDelMes(negocioId) {
      const hoy = new Date().toLocaleDateString("sv", { timeZone: "America/Santiago" });
      const { count } = await admin.from("facturas").select("id", { count: "exact", head: true })
        .eq("negocio_id", negocioId).not("datos_leidos", "is", null).gte("created_at", hoy.slice(0, 8) + "01");
      return count ?? 0;
    },
    leer: (o) => {
      if (!claude) throw new Error("Sin llave de Claude");
      return leerBoleta({ llamador: claude, modelo, bytes: o.bytes, mime: o.mime, ingredientes: o.ingredientes, nota: o.nota });
    },
  };
}
