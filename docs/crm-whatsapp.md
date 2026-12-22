# CRM con WhatsApp para Madre del Pan (propuesta)

Estado: **hecho en la rama `crm-panaderia`, sin publicar**. Nada aplicado en Supabase, nada publicado en la app de Olga, ninguna cuenta de Meta creada.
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

## Cambio del 20 de diciembre: el asistente atiende solo

Olga no anota ni confirma pedidos de WhatsApp. El asistente contesta, toma el pedido y lo confirma solo según el stock; Olga revisa todo a las 10:00 y a las 12:00.

**Pedidos**
- Stock que se puede vender hoy = conteo de la noche + producción del día − ventas − lo reservado en pedidos que se retiran hoy (`wa_disponible`).
- `wa_crear_pedido` guarda el pedido con un candado para que dos clientes no se lleven lo mismo: si alcanza, queda *confirmado*; si no alcanza, no se guarda y el asistente dice cuánto queda; si hoy no hay conteo de un producto, queda *por confirmar* y aparece en el resumen.
- Cada pedido dice cómo se paga: *por transferencia* ahora o *al retirar*. Si el cliente no dice hora, se retira a las 18:00 (`WA_HORA_RETIRO`).
- Encargos especiales (canapés, pan sin gluten): cada producto tiene días de anticipación y "solo por encargo". Se cambian en Más → WhatsApp → Encargos con anticipación, o pidiéndoselo al asistente desde el número de Olga.

**Pagos por transferencia**
- Al confirmar un pedido por transferencia, el asistente da los datos de `WA_DATOS_TRANSFERENCIA` y el monto exacto, y pide el pantallazo.
- Cuando el cliente manda la imagen, Claude la lee (monto, fecha, banco, destinatario, número de operación), se compara con el total del pedido y con el titular (`WA_TRANSFERENCIA_TITULAR`), y la foto queda guardada en la carpeta privada `boletas/…/comprobantes`.
- El pago queda *por revisar en el banco*: el asistente ve una imagen, no el banco. Olga toca "Pago verificado" en Pedidos (queda registrado como transferencia) o "No llegó"; también puede escribir "pago CÓDIGO ok".

**Resúmenes del día: 7, 10, 12, 17 y 20 horas** (`?resumen=1`, horas en `WA_HORAS_RESUMEN`; pedido del 22 de diciembre)
- Por confirmar, pagos por revisar, pedidos de hoy, lo apartado para hoy por producto (para no venderlo de vitrina), encargos de mañana en adelante, los que no se retiraron, lo que pidieron y no había, clientes que esperan respuesta y mensajes de proveedores.
- Cinco resúmenes al día son unos 150 mensajes al mes de las 1.000 respuestas gratis de Meta. Si Olga no escribió al asistente en las últimas 24 horas, Meta no deja mandarlo gratis: el de las 7 suele quedar en la app salvo que ella escriba algo la noche anterior.
- Sale una sola vez por hora (`wa_resumenes`) y queda en Más → Pedidos aunque no se pueda mandar por WhatsApp (Olga no escribió en 24 horas). Con `WA_PLANTILLA_RESUMEN` sale por plantilla, que Meta cobra.
- Lo pide el reloj de Supabase cada hora. Se activa con su sí, así (no aplicado):

```sql
select cron.schedule('resumen-olga', '0 * * * *', $$
  select net.http_post(
    url := 'https://xhgzyiqamordqdmuubxg.supabase.co/functions/v1/whatsapp-webhook?resumen=1',
    headers := jsonb_build_object('x-madre-cron', (select decrypted_secret from vault.decrypted_secrets where name = 'wa_cron_token'))
  ) $$);
```

**Notas de voz**
- Se transcriben con Gemini Transcribe 1 en el plan gratis (`GEMINI_API_KEY`), con los nombres de los productos como vocabulario, y el asistente las contesta como texto.
- El plan gratis permite 300 al día y 30 por minuto; el asistente se detiene en 280 (`WA_TOPE_VOZ_DIA`) y pide que escriban. Más → WhatsApp muestra cuántas escuchó hoy y en el mes, para medir hasta dónde alcanza lo gratis.
- En el plan gratis Google usa los audios para mejorar sus productos; en el pagado (unos US$0,003 por minuto) no.
- Sin verificar con una cuenta real: la forma exacta de la respuesta de Google (se leen `output_text` y `outputs[].text`).

**Proveedores**
- Se marcan como proveedor en Clientes (o pidiéndoselo al asistente). Sus mensajes no se contestan solos: aparecen en el resumen.
- Olga puede dictarle al asistente un mensaje para un proveedor; sale solo si ese proveedor escribió en las últimas 24 horas.

**Días de horneado y avisos** (pedido del 20 de diciembre)
- Cada pan puede tener sus días de horneado (multigrano lunes y jueves; centeno y avena martes y viernes). Si hoy no es su día y no queda, o lo piden para un día en que no se hace, el asistente no toma el pedido para ese día y ofrece primero el próximo día de horneado, que es la opción más corta. Si quedan de otro día, se venden hoy.
- "Lo que el asistente debe saber": avisos en palabras de Olga o del dueño (por ejemplo, "esta semana hay pan de jamón grande, sale a las 17:00"), con fecha de término. El asistente los usa al contestar; no cambian sus reglas ni los precios.
- Las dos cosas se cargan en Más → WhatsApp, o dictándoselas al asistente desde el número de Olga o de un administrador.

**Voz de la marca y cierre de venta** (pedido del 21 de diciembre)
- Tabla `wa_marca`, una por negocio: valores, personalidad y tono. La primera versión resume el manual "Madre del Pan (Manual)" de Notion (personalidad cuidadora, tono cálido, familiar y artesanal, higiene y frescura). Se edita en Más → WhatsApp → "Cómo habla el asistente" (dueño o encargada); otro negocio escribe la suya.
- El asistente la recibe solo al hablar con clientes. Describe la marca: no cambia reglas ni precios, y no lo autoriza a prometer efectos en la salud ni a contar recetas.
- Cierre de venta: después de un precio ofrece el paso siguiente (cuántos, para cuándo, guardarlo para retirar), sugiere a lo más una cosa más que acompañe sin insistir, y antes de guardar repite qué lleva, el total y la hora de retiro.
- La vista previa ya no trae el simulador "Probar el WhatsApp": la app es para Olga y la prueba real se hace con el número de prueba de Meta.

**Administradores**: además de Olga, `WA_NUMEROS_ADMIN` (por ejemplo el número del dueño) usa las mismas herramientas.

## Lo que quedó hecho en la rama

**En la app (Más)**
- **Pedidos:** abiertos por estado (por confirmar, confirmados, listos). Confirmar, rechazar, "Está listo", cancelar (dueño o encargada) y "Entregado" (cualquiera del equipo), que pide la forma de pago y registra la venta con el cliente. "Anotar un pedido" para los que llegan por teléfono o en el local.
- **Clientes:** fiado por cobrar, lista de clientes, proveedores y equipo, y los nombres ya anotados en Ventas con un botón "Crear ficha". La ficha muestra lo que compra, lo que más compra, el fiado con "Anotar pago", la conversación de WhatsApp y el botón "Lo atiendo yo / Devolver al asistente".
- **WhatsApp** (dueño o encargada): a quién le toca contestar, los avisos del asistente y "Revisar la conexión" con Meta, más los pasos que se hacen en Meta.
- Mientras la base no tenga el cambio, cada pantalla dice que falta un paso en vez de fallar.

**Asistente de WhatsApp** (`supabase/functions/whatsapp-webhook`, traído de la rama `whatsapp-agente` y puesto al día)
- Clientes: precios, stock con el mismo cálculo de la pantalla Stock, encargos pendientes de Olga, estado de sus pedidos, lo que pidieron y no había (va a Demanda perdida) y pasar la conversación a Olga.
- Olga: pedidos abiertos, confirmar, listo (avisa al cliente), entregado (registra la venta y pregunta cómo pagó), quién debe fiado, marcar contactos y boletas por foto con la misma lectura y la misma regla de la app.
- Meta directo por defecto, sin intermediarios. Solo contesta dentro de las 24 horas, con tope mensual y modo prueba.
- Revisión de la conexión por pasos (secretos, token y número, clave de la app, token sin vencimiento, webhook), que la app pide con la sesión de dueño o encargada.

**Base** (`supabase/migrations/20261219000000_crm_panaderia.sql`, borrador): además de las tablas, la función `entregar_pedido` (pedido a ventas), `wa_disponible` y `wa_crear_pedido` (confirmación por stock), `wa_fiado`, la tabla `wa_resumenes` y las columnas de pago y anticipación.

## Probado

- 20 de diciembre: asistente con 62 pruebas (confirmación por stock, falta de stock, sin conteo, encargos con anticipación, retiro a las 18:00, comprobante que calza y que no, pago verificado, notas de voz con y sin tope, Gemini con una respuesta de mentira, resumen una vez por hora y con plantilla, clave del reloj, proveedores, administradores). App con 40 revisiones (resumen, comprobantes, pago verificado, no llegó, notas de voz, encargos). Base probada otra vez en Postgres 16.
- Base: en Postgres 16 local, dos veces seguidas; un pedido entregado crea la venta con cliente, forma de pago y origen whatsapp, y no se puede entregar dos veces; sin sesión se rechaza.
- Asistente: 36 pruebas (`deno test --allow-env tests/`), entre ellas stock, sin stock, listo y entregado, fiado, que un cliente no tenga las herramientas de Olga y la revisión de Meta.
- App: 28 revisiones con una base de ejemplo en memoria (pedidos, entregado → venta fiada, nuevo pedido unido a la ficha, fiado y pagos, crear ficha, conversación, "Lo atiendo yo", avisos, revisión de Meta, permisos de quien no es dueño y aviso cuando falta la base). Sin errores de JavaScript.
- Vista previa con datos de ejemplo para tocar las pantallas: guardada como página privada del dueño.

## Lo que no hace todavía

- Avisar por WhatsApp desde la app: se le pide al asistente desde el número de Olga.
- Revisar el pago en el banco: lo hace Olga; el asistente solo compara el pantallazo.
- Imágenes de los panes del día y publicaciones programadas: etapa siguiente.
- Buyer persona, promociones, planes y suscripciones: se arman sobre las fichas de Clientes (etiquetas) cuando haya historial.
- Productos de un pedido que no están en la lista no pasan a Ventas; la app lo dice al entregar.
- Recordatorios o mensajes que inicie la panadería: necesitan plantillas de Meta, que tienen costo.

## Pasos que esperan tu sí

1. Aplicar el cambio de base en Supabase (solo agrega; amplía los orígenes de venta con whatsapp).
2. Publicar la app con Pedidos, Clientes y WhatsApp.
3. Publicar la función `whatsapp-webhook` en Supabase.
4. Crear la cuenta de Meta del número de la panadería, pegar los secretos y probar solo con tu número (`WA_SOLO_NUMEROS`).
5. Crear la llave gratis de Gemini en Google AI Studio y pegarla como `GEMINI_API_KEY`.
6. Pegar los datos para transferir (`WA_DATOS_TRANSFERENCIA`, `WA_TRANSFERENCIA_TITULAR`) y activar el reloj del resumen (`WA_CRON_TOKEN` y el `cron.schedule` de arriba).
