# M6: Análisis en el Resumen

Resumen → **Análisis**. Usa el mismo periodo que el resto del Resumen (hoy, 7 días, mes, trimestre, semestre, año o fechas elegidas). No cambia la base: solo lee ventas, producción, merma, compras y gastos fijos.

## Qué muestra

- **Arriba:** vendido, margen bruto, utilidad aproximada y cuánto cambió lo vendido contra el periodo anterior del mismo largo.
- **Rentabilidad:** vendido, materia prima de lo vendido, margen bruto, merma, gastos fijos de los días con ventas y utilidad aproximada, cada uno como % de lo vendido. Aparte, lo que salió en el periodo: compras de materia prima, sueldos pagados (gastos con categoría Servicio humano) y "entró menos salió" (vendido menos compras y gastos, sin Ahorro ni Crédito).
- **Comparado con antes:** vendido, margen, merma, utilidad, días con ventas y vendido por día, contra el periodo anterior del mismo largo. Si hay ventas del mismo periodo del año pasado, también contra ese.
- **Productos:** cuántos productos hacen el 80% de lo vendido, cuánto pesan los 3 que más venden, y por producto: vendido, margen, producido (y qué parte se vendió) y merma. Marca los que venden bastante pero dejan bastante menos margen que el promedio.
- **Se venden menos:** productos que vendieron 30% o menos que en el periodo anterior.
- **Por día de la semana:** promedio vendido cada vez que tocó ese día.
- **Por hora:** según la hora en que se anotó cada venta (si se anotan al final del día, no dice mucho).

## Lo que todavía no se puede

- Ticket promedio y número de compras: las ventas se anotan por producto, no por boleta.
- Rotación del inventario: falta el valor del inventario.
- Ventas por hora trabajada: faltan las horas trabajadas.
- Retorno de la inversión (payback): falta el monto invertido.
- Estacionalidad: se verá con más de un año de datos.
- Hora en que se agota cada producto: sale de "Se agotó" (M5) cuando su paso en la base esté aplicado.

## Arreglo de unidades

La producción se anota en unidades. En los productos que se venden por gramo, ahora se pasa a gramos con el peso por unidad, en Stock (M3), en Análisis y en el borrador de vistas para el agente (M5). Hasta hoy solo se producen productos que se venden por unidad, así que no cambia ningún número actual.

## Cómo se probó

Pruebas con datos de ejemplo (scripts fuera del repo): totales, márgenes, utilidad, sueldos, Pareto, producto por gramo (4 unidades × 500 g = 2.000 g), día de la semana, hora, productos que bajan, periodo anterior, año anterior (29 de febrero → 28) y que la pantalla se arme sin errores. Las vistas del agente se volvieron a probar en una base local.

## Gráficos (rama plan-m6b, pendiente del sí del dueño)

Pedido del 14 de diciembre: hacer Cruces y Análisis más visuales, con barras, y mostrar una prueba antes de publicar.

- Barras sin librerías (SVG y HTML). Colores fijos por lo que representan: materia prima café, merma azul, gastos fijos ámbar; "antes" en azul.
- Cruces: barras en Merma vs. ventas y Punto de equilibrio; barra apilada en Costos vs. ventas; columnas por día, semana o mes con la línea del 100% de gastos fijos.
- Análisis: barra apilada en Rentabilidad; barras pareadas en Comparado con antes y Se venden menos; columnas por día de la semana y por hora.
- Al tocar una barra, su valor aparece bajo el gráfico. Las listas con los números siguen debajo.
- Arreglo de paso: en las filas con barra (Ventas, Productos, Por día) la barra tenía muy poco ancho cuando el texto chico era largo; ahora el texto chico va en su propia línea. Lo mismo en las listas de montos ("Entró menos salió" se partía letra por letra).
