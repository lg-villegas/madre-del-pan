# M2: Inventario de ingredientes

Pantalla nueva en Más → Inventario, para todos los miembros. Necesita señal (calcula con los datos del servidor).

## Cómo calcula lo que hay
Lo que hay = último conteo + compras que llegaron a Inventario después del conteo − salidas anotadas después del conteo.

- Todo va en la unidad base del ingrediente (g, ml o unidad).
- Las compras se guardan en paquetes, así que suman paquetes × presentación.
- Cuentan las compras con destino Inventario y las antiguas sin destino. Las de Stock o Solo gasto no suman.
- "Después" es una fecha mayor, o la misma fecha con hora de registro posterior.
- Sin conteo, el ingrediente aparece como "Sin contar todavía": el primer paso es contar.

## Qué se puede hacer
- Contar ahora: guarda en `inventario_conteos` (cualquier miembro).
- Anotar una salida: guarda en `inventario_salidas` con motivo Producción, Merma, Pasó a Stock u Otro (cualquier miembro).
- Mínimo para avisar (solo dueño o encargado): guarda `stock_minimo` en la unidad base y activa `controla_stock`.
- La lista muestra arriba los ingredientes en el mínimo o bajo él.

Conteos y salidas usan la cola sin señal como el resto de los registros.

## Base de datos
Tabla nueva `inventario_salidas` (migración `20261214020000_m2_salidas_insumos.sql`, solo agrega).

## Pendiente
- T2.5: descontar ingredientes solos al registrar producción, según las recetas.
- Las boletas por foto (`confirmar_boleta`) aún no guardan destino; hoy cuentan como Inventario.
