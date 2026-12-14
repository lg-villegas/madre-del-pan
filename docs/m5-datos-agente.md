# M5 (fase 2): datos listos para un agente

Estado: en la rama plan-m5. La migración `20261214040000_m5_datos_agente.sql` es un BORRADOR sin aplicar; espera el sí del dueño.
Orden al publicar: primero aplicar la migración, después publicar la app (si no, el formulario de demanda perdida no puede guardar).

## T5.1 Demanda perdida
Tabla `demanda_perdida` (fecha, momento, tipo `agotado` o `consulta`, producto o texto libre, cuánto pidieron, nota).
En la app: Más → Stock → "Se agotó o lo pidieron y no había". Guarda la hora sola y muestra lo anotado hoy.

## T5.2 Una forma única de consultar
Esquema `agente` (la API de la app no lo publica) con vistas de solo lectura:
- `agente.productos`, `agente.movimientos` (historial por producto con su signo para el stock)
- `agente.ventas_dia`, `agente.produccion_dia`
- `agente.stock_actual` (mismo cálculo que la pantalla Stock: último cierre + entradas − salidas posteriores)
- `agente.demanda_perdida`

## T5.3 Acceso de solo lectura
Rol `agente_lectura`: solo puede leer el esquema `agente`; no ve las tablas ni puede escribir. Se crea sin poder entrar (nologin).
Darle contraseña lo hace el dueño en Supabase cuando exista el agente. Las vistas leen todos los negocios de la base (hoy hay uno); cada fila trae `negocio_id`.

## T5.4 Punto de equilibrio como dato
- Columna nueva `negocios.dias_trabajo_mes` (por defecto 26). La app la lee y la guarda al cambiar "Días de trabajo al mes"; si la columna no existe, sigue usando lo del teléfono.
- `agente.punto_equilibrio_dia` (por día con ventas) y `agente.punto_equilibrio_mes`: vendido, margen, gastos fijos y % cubierto, igual que la pantalla Punto de equilibrio.

## Probado
La migración se probó en una base local de prueba con datos de ejemplo: stock_actual da lo mismo que la app, el rol del agente lee las vistas y no puede leer `public.ventas`.

## Estado al publicar (14 de diciembre)

La app de M5 se publicó antes de aplicar el cambio de base. Mientras la tabla `demanda_perdida` no exista, la tarjeta "Se agotó o lo pidieron y no había" no aparece en Stock, y los días de trabajo siguen guardándose solo en el teléfono. Cuando se aplique la migración `20261214040000_m5_datos_agente.sql`, la tarjeta aparece sola, sin volver a publicar.

Actualización del mismo día: la migración se aplicó a las 12:30 con el sí del dueño. La tarjeta ya aparece en Stock.
