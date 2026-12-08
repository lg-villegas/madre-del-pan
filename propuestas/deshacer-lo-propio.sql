-- ============================================================================
-- PROPUESTA: que cualquier persona del equipo pueda deshacer lo que ACABA de
-- guardar. NO ESTÁ APLICADA. No se ha ejecutado en Supabase.
-- ============================================================================
--
-- En palabras simples
-- -------------------
-- Hoy solo el dueño/a o el encargado/a pueden anular ventas, producción,
-- mermas y compras. Si un operador/a guarda algo por error, no puede
-- deshacerlo: tiene que pedírselo a alguien más.
--
-- Esta regla agrega un permiso pequeño y acotado:
--
--   Una persona del equipo puede borrar un registro solo si se cumplen
--   las tres cosas a la vez:
--     1. es de su propia panadería,
--     2. lo guardó ella misma (su usuario aparece como "registrado_por"),
--     3. llegó a la base hace menos de 10 minutos.
--
-- Pasados los 10 minutos, o si el registro lo guardó otra persona, todo
-- sigue igual que hoy: solo dueño/a o encargado/a pueden anularlo.
-- Los permisos del dueño/a y del encargado/a no cambian.
--
-- Qué NO hace
-- -----------
-- - No permite ver ni borrar datos de otra panadería.
-- - No permite borrar lo que guardó otra persona del equipo.
-- - No permite corregir (editar) registros; eso sigue igual.
-- - No cambia ninguna tabla ni ningún dato existente.
--
-- Algo a saber
-- ------------
-- Los 10 minutos se cuentan desde que el registro LLEGA a la base. Una venta
-- guardada sin señal y enviada más tarde se puede deshacer durante los 10
-- minutos siguientes a su llegada.
--
-- "registrado_por" y la hora de llegada los pone la base sola. Una persona
-- con conocimientos técnicos podría guardar un registro con otra hora a
-- propósito, para tener más tiempo de borrarlo. Igual solo podría borrar
-- registros guardados por ella misma. Si eso preocupa, se puede agregar
-- después una regla para que la base ignore esos datos cuando vienen del
-- teléfono.
--
-- Después de aplicarla, la app necesita un cambio aparte, que todavía no
-- está hecho: mostrar "Deshacer" en el aviso de "Venta guardada" para todos.
--
-- Cómo aplicarla (solo con aprobación): copiar desde BEGIN hasta COMMIT en
-- el editor SQL de Supabase y ejecutar.
-- Cómo quitarla: ejecutar el bloque "PARA QUITARLA" del final.
-- ============================================================================

BEGIN;

CREATE POLICY ventas_deshacer_propio ON public.ventas
  FOR DELETE TO authenticated
  USING (
    privado.es_miembro(negocio_id)
    AND registrado_por = (SELECT auth.uid())
    AND created_at > now() - interval '10 minutes'
  );

CREATE POLICY produccion_deshacer_propio ON public.produccion
  FOR DELETE TO authenticated
  USING (
    privado.es_miembro(negocio_id)
    AND registrado_por = (SELECT auth.uid())
    AND created_at > now() - interval '10 minutes'
  );

CREATE POLICY mermas_deshacer_propio ON public.mermas
  FOR DELETE TO authenticated
  USING (
    privado.es_miembro(negocio_id)
    AND registrado_por = (SELECT auth.uid())
    AND created_at > now() - interval '10 minutes'
  );

CREATE POLICY compras_deshacer_propio ON public.compras
  FOR DELETE TO authenticated
  USING (
    privado.es_miembro(negocio_id)
    AND registrado_por = (SELECT auth.uid())
    AND created_at > now() - interval '10 minutes'
  );

COMMIT;

-- ----------------------------------------------------------------------------
-- PARA QUITARLA (deja todo como estaba antes):
--
-- BEGIN;
-- DROP POLICY IF EXISTS ventas_deshacer_propio     ON public.ventas;
-- DROP POLICY IF EXISTS produccion_deshacer_propio ON public.produccion;
-- DROP POLICY IF EXISTS mermas_deshacer_propio     ON public.mermas;
-- DROP POLICY IF EXISTS compras_deshacer_propio    ON public.compras;
-- COMMIT;
-- ----------------------------------------------------------------------------
