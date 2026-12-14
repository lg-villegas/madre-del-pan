# M1: gastos y compras con categoría y destino

Base (migración `20261214010000_m1_categorias_destino`, aplicada el 14 dic 2026, solo agrega):
- `categorias_gasto`: lista editable (Más → Categorías de gasto). `cuenta_como_gasto=false` para Ahorro y Crédito.
- `reglas_categoria`: concepto (minúsculas, sin tildes) → categoría que alguien corrigió a mano.
- `compras.destino` (inventario | stock | gasto), `compras.producto_id` (producto de reventa) y `compras.tipo_documento` (boleta | factura | otro).
  Las compras antiguas quedan con destino vacío: se leen como Inventario (materia prima) o Solo gasto (gasto general).

App:
- Anotar a mano: «A dónde va» con Inventario, Stock o Solo gasto. Stock elige un producto de reventa y guarda la cantidad
  en la unidad en que se vende (unidades o gramos), para que M3 la sume al stock.
- Categoría sugerida (T1.2): corrección guardada → categoría del ingrediente → la más usada antes para ese concepto →
  corrección por palabra contenida → palabras conocidas (luz, sueldo, cloro…) → la de siempre.
- Si alguien cambia la sugerida (a mano o al revisar una boleta), se guarda en `reglas_categoria` (T1.3).
- Resumen → Gastos: barras por categoría, detalle al tocar, periodos hasta trimestre, semestre y año (T1.5–T1.7).
- Pendiente: las líneas de boleta guardadas con `confirmar_boleta` todavía no llevan destino ni tipo de documento
  (la función de la base no los recibe; cambiarla es otro cambio de base).
