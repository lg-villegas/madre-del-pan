# M3: Stock de productos de venta

Pantalla nueva en Más → Stock, para todos los miembros. Necesita señal.

## Cómo calcula lo que debería haber
Lo que debería haber = último cierre + producción + compras a Stock + traspasos desde Inventario − ventas − mermas, todo lo registrado después del cierre.

- Cantidades en la unidad de venta del producto: unidades, o gramos si se vende por peso.
- Sin un cierre, la app no sabe con qué se partió: muestra solo lo de hoy, y el primer paso es cerrar el día.
- Al abrir el día siguiente, la lista parte del cierre de la noche anterior (T3.8).

## Cierre del día (T3.6, T3.7)
"Cerrar el día" lista todos los productos con lo que debería haber. Se anota lo que quedó; lo vacío no se guarda.
Cada fila va a `stock_cierres` con lo contado (`cantidad`) y lo esperado (`teorico`). La diferencia es el ajuste del día,
y la lista de Stock muestra los ajustes del último cierre (sobró o faltó).

## Traspaso Inventario → Stock (T3.9, caso queso)
En Inventario, al anotar una salida con motivo "Pasó a Stock", se elige el producto de venta y cuánto queda para vender.
Si el ingrediente y el producto van en gramos, por defecto pasa lo mismo que salió. Se guarda en
`inventario_salidas.producto_id` y `cantidad_producto`, y suma al stock de ese producto. Los retazos simplemente se quedan en Inventario.

## Base de datos
Migración `20261214030000_m3_stock_cierres.sql` (solo agrega): tabla `stock_cierres` y dos columnas nuevas en `inventario_salidas`.

## Ya estaba
- T3.1 lista de productos (elaborados y reventa) y T3.2 registro de producción: pestaña Producción.
