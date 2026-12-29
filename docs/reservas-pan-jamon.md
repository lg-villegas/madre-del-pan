# Reservas de pan de jamón (23 dic)

- En **Ventas**, al elegir un producto con «pan de jamón» en el nombre (incluido el combo) aparece la casilla **Reserva**. Al marcarla: abono en dinero (viene con la mitad; botones La mitad, Todo, Nada), fecha del pedido, día y hora de retiro, nombre del cliente, RUT (obligatorio), quién retira (opcional) y color clave. «Forma de pago» pasa a llamarse «Cómo abonó».
- La reserva se guarda como pedido (`pedidos` + `pedido_items`, origen `app`, estado `confirmado`), no como venta. Así aparta stock para el día de retiro y el asistente de WhatsApp la ve.
- **Más → Reservas diciembre**: tabla por día y hora con color, cliente, RUT, quién retira, pedido, lo que falta y lo abonado. Filtros por día y «solo las que faltan». Incluye los pedidos de pan de jamón que toma el asistente de WhatsApp.
- **Listo/Entregado**: pregunta cómo pagó lo que faltaba y llama a `entregar_pedido`, que registra la venta completa ese día y tacha la fila. Desmarcar (solo dueño o encargado) borra esa venta y reabre la reserva.
- Base: migración `20261223020000_reservas_pan_jamon` (columnas `abonado`, `rut`, `retira_nombre`, `color`, `fecha_pedido` en `pedidos`; productos «Pan de jamón con queso crema» $16.000 y «Pan de jamón combo pan de queso grande» $20.000, con la receta del Pan de Jamon hasta tener una propia).
- Pendiente: registrar abonos parciales después de reservar (hoy se ve lo que falta y se cobra al entregar); el combo no descuenta del stock el pan de jamón ni el pan de queso grande por separado.
