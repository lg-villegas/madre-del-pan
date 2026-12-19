# CRM con WhatsApp para Madre del Pan (propuesta)

Estado: **propuesta en la rama `crm-panaderia`**. Nada aplicado en Supabase, nada publicado, ninguna cuenta de Meta creada.
Borrador de base: `supabase/migrations/20261219000000_crm_panaderia.sql` (probado en una base local de prueba).

## Qué datos ya sirven (revisado en Supabase el 19 de diciembre, solo lectura)

| Dato | Estado | Para qué le sirve al CRM |
|---|---|---|
| Productos (82: 54 de panadería, lácteos, bebidas, abarrotes) | Con precio y unidad (unidad o gramos) | Precios y catálogo que da el WhatsApp |
| Ventas (256, desde el 1 de diciembre) | 8 nombres de cliente anotados, 11 ventas "Debe" | Historial por cliente y saldo de fiado |
| Stock (`agente.stock_actual`) | **Sin cierres todavía**, así que no da números | Responder "¿quedan hallullas?" |
| Demanda perdida | Vacía | Anotar lo que piden por WhatsApp y no hay |
| Compras (1.276) | El campo proveedor está vacío | Ficha de proveedores |
| Clientes / proveedores | **No hay tabla** | Es lo que agrega este CRM |

## Lo que ya estaba hecho

La rama `whatsapp-agente` (13 de diciembre) tiene un agente de WhatsApp completo con 27 pruebas: contesta precios y horario, toma encargos que Olga confirma, deriva a Olga, lee boletas por foto, respeta la ventana gratis de 24 horas y un tope mensual. Quedó sobre una versión vieja de la app, así que no se puede publicar tal cual: hay que pasarlo a la app de hoy.

## Cómo se personaliza para la panadería

1. **Una sola lista de contactos**: clientes, proveedores y equipo. Un cliente puede venir por WhatsApp (con teléfono) o ser de mesón (solo nombre, por ejemplo quien compra fiado). El campo *alias* une las ventas que Olga ya anotó con nombre, sin reescribir ninguna venta.
2. **Fiado**: saldo por cliente = ventas "Debe" − abonos. Se agrega la tabla de abonos.
3. **Pedido → venta**: cuando Olga marca un pedido como entregado, se registran sus ventas con el cliente y origen `whatsapp`. Así las ventas de WhatsApp entran solas a Resumen, Cruces y punto de equilibrio.
4. **Stock en vivo**: el WhatsApp lee `agente.stock_actual` (el mismo cálculo de la pantalla Stock). Necesita que Olga haga el primer cierre del día; sin cierre, responde "lo confirma Olga".
5. **Sin stock = demanda perdida**: si alguien pide algo que no hay, queda en Demanda perdida con origen WhatsApp y su contacto. Esto alimenta la sugerencia de producción (M7).
6. **Proveedores**: ficha con rubro y lo comprado (cuando Compras tenga proveedor). Sus mensajes se guardan pero el agente no les contesta.
7. **Boletas por WhatsApp**: se usa la lectura de boletas que ya está en la app (`leer-boleta` y `confirmar_boleta`) en vez de una segunda copia.

## Conversaciones de WhatsApp

**Clientes**
- "¿Cuánto vale…?" → precio desde Productos (por kilo si se vende por peso).
- "¿Quedan…?" → stock en vivo; si no hay, lo anota como demanda perdida y avisa a Olga.
- "Quiero encargar…" → arma el pedido, muestra el total estimado y lo deja *pendiente* hasta que Olga confirma.
- "¿Está listo mi pedido?" → estado del pedido.
- Reclamos, alergias, pedidos grandes, pagos → pasa a Olga y deja de contestar en ese chat.

**Olga (desde su número)**
- Pedidos abiertos; confirmar, marcar listo (avisa al cliente si escribió en las últimas 24 horas), entregado (registra la venta).
- "¿Quién me debe?" → saldos de fiado. Anotar un abono.
- Foto de boleta → la lee y espera su sí para pasarla a Compras.

**Fuera de las 24 horas** el agente no escribe: avisar "pedido listo" fuera de esa ventana requiere una plantilla de Meta, que tiene costo. Para eso existe `acepta_avisos` en el contacto, pero queda apagado.

## En la app (Más)

- **Clientes**: lista con última compra, lo que más compra, pedidos abiertos y fiado; ficha con historial y botón "Anotar abono".
- **Pedidos**: abiertos por hora de retiro; cambiar estado; al entregar se registra la venta.
- **Avisos**: lo que el agente le deja a Olga.

## Vistas nuevas de solo lectura (esquema `agente`)

`ventas_cliente`, `clientes`, `fiado_pendiente`, `proveedores`, `pedidos_abiertos`. Las lee el rol `agente_lectura` que ya existe.

## Probado

En una base local de prueba: la migración corre dos veces sin error; las ventas anotadas como "Ana " y "ana" quedan en el mismo cliente; fiado 3.000 − abono 1.000 = saldo 2.000; un pedido de WhatsApp entregado aparece como venta con origen `whatsapp`; el rol del agente lee las vistas y no puede leer `public.ventas`; una venta con origen desconocido se rechaza.

## Comparación con el CRM del video (crm-whatsapp-ia v1.0.2)

Revisado el 19 de diciembre en su repositorio público (cuentas-Ailink/crm-whatsapp-ia), solo leyendo.

- **Licencia MIT:** se puede modificar y usar para la panadería, también con fines comerciales, siempre que se mantenga el aviso de copyright de su autor en las partes copiadas.
- **Para qué está hecho:** captar clientes y dar citas a negocios de servicios (reformas, inmobiliaria, clínica). Sus herramientas son ver huecos, reservar o anular visita, guardar un dato, pasar a una persona y marcar publicidad. No tiene productos, precios, encargos, stock ni fiado.
- **Dónde corre:** en el computador, con Next.js y un túnel de ngrok, así que el computador tiene que estar prendido para que conteste. Está probado en Mac; Windows aparece como no soportado.
- **Base:** sus propias tablas genéricas (leads, mensajes, visitas, notas, tareas, ajustes) en una base local, o en Supabase con la cadena de conexión completa. Si se apunta a la base de Madre del Pan, crea esas tablas al lado de las de la app sin unirlas a productos ni ventas.
- **Modo prueba por QR (Baileys):** no es oficial de Meta. Para el número real de la panadería conviene no usarlo.

### Qué conviene tomar

1. **El panel:** "Hoy" con "Te toca a ti", la ficha del cliente con su conversación y la pastilla "Lo llevo yo / Devolver al asistente". Se rehace como Más → Clientes y Pedidos dentro de la app, con el diseño de la app.
2. **La conexión con Meta:** su revisión paso a paso (token, clave secreta, cuenta y número, suscripción del webhook, plantillas) y su guía de lo que hay que hacer en Meta. Se lleva a la función de Supabase, que no necesita ngrok ni el computador prendido.
3. **El asistente:** callarse cuando una persona contesta, pasar a Olga con el motivo, marcar publicidad y guardar datos del cliente en su ficha. Las citas se cambian por encargos con hora de retiro.

### Recomendación

Llevar sus piezas a la app actual, en vez de cambiar la base de ese CRM por Supabase. La app ya tiene los productos, las ventas y el stock, corre siempre en la nube, y la rama `whatsapp-agente` ya contesta por la API oficial de Meta. Adaptar el CRM del video obligaría a reescribir casi toda su lógica de citas y a dejar el computador prendido.

## Falta

- Pasar la función del agente a la app de hoy, con las conversaciones de arriba (siguiente paso en esta rama).

## Pasos que esperan tu sí

1. Aplicar el borrador de base en Supabase.
2. (Opcional) Crear un contacto por cada nombre ya anotado en Ventas (paso comentado al final del borrador).
3. Publicar las pantallas Clientes y Pedidos en la app de Olga.
4. Crear la cuenta de Meta para el número de la panadería, pegar los secretos en Supabase y probar solo con tu número.
