# Agente de WhatsApp de Madre del Pan

Contesta el WhatsApp de la panadería (+56 9 3313 2627) sin cambiar de número:
Olga sigue usando la app WhatsApp Business en su celular y el agente trabaja al
lado (modo "coexistencia" de Meta).

Estado: **código listo en la rama `whatsapp-agente`, nada aplicado ni conectado.**

## Qué hace

**Con clientes**
- Da precios sacados de la app (nunca de memoria). Lo que se vende por peso lo da por kilo.
- Da el horario (cuando esté cargado en la tabla `horarios`).
- Toma encargos: productos, cantidades, día y hora de retiro y nombre. Quedan
  **pendientes hasta que Olga los confirme**, y Olga recibe un aviso.
- Cuenta en qué estado está un pedido.
- Pasa a Olga los reclamos, alergias, pedidos grandes, pagos o a quien pida
  hablar con una persona, y deja de contestar en ese chat.
- No pide pagos ni datos de tarjeta, no promete stock, no inventa.

**Con Olga** (desde su número)
- Si manda una **foto de boleta**, la lee y le responde con el detalle. Queda
  como *pendiente* en `facturas`; al responder **sí** pasa a *revisada* y se
  crean las líneas en Compras / Gastos (origen `whatsapp`); con **no** se descarta.
- Por texto: ver pedidos abiertos, confirmar/rechazar/marcar entregado y avisar
  al cliente, marcar contactos como cliente/proveedor/equipo, volver a encender
  el agente en un chat.

**Reglas fijas**
- Solo contesta dentro de las 24 horas desde el último mensaje del cliente
  (gratis, sin plantillas pagadas). Nunca inicia conversaciones.
- Tope de **950 respuestas al mes** (hora de Chile). Al llegar, deja de
  contestar y avisa a Olga una sola vez.
- Si Olga contesta a mano desde el celular, el agente se calla en ese chat por
  4 horas (`WA_PAUSA_HORAS`).
- Proveedores y equipo: guarda sus mensajes, no les contesta.
- Modo prueba: con `WA_SOLO_NUMEROS` solo contesta a esos números y no guarda nada de los demás.
- Para apagarlo de inmediato: secreto `WA_APAGADO=1`.

**Modelos**: Claude Haiku 5.5 para conversar (esfuerzo bajo) y Claude Sonnet 5.5
para leer boletas, con respaldo automático del servidor de Anthropic si Sonnet
se niega a leer una imagen.

## Archivos

| Archivo | Para qué |
|---|---|
| `supabase/migrations/20261213000000_whatsapp_agente.sql` | Tablas nuevas (contactos, wa_mensajes, pedidos, pedido_items, horarios, dias_cerrados, wa_avisos) y carpeta privada `boletas`. Propuesta, no aplicada. |
| `supabase/functions/whatsapp-webhook/` | La función que recibe y contesta. |
| `supabase/functions/whatsapp-webhook/tests/` | 27 pruebas: `deno test --allow-env tests/` |

## Secretos (en Supabase → Edge Functions → Secrets, nunca en el código)

| Secreto | Valor |
|---|---|
| `ANTHROPIC_API_KEY` | Llave de la cuenta de Claude API (crédito prepagado, sin recarga automática) |
| `WA_PROVEEDOR` | `360dialog`, `ycloud` o `meta` |
| `WA_TOKEN` | Llave del proveedor (360dialog: D360-API-KEY · YCloud: X-API-Key · Meta: token permanente) |
| `WA_WEBHOOK_TOKEN` | Una clave larga inventada; se usa para validar los avisos |
| `WA_YCLOUD_SECRETO_FIRMA` | Solo YCloud: secreto de firma del webhook |
| `WA_APP_SECRET` / `WA_META_PHONE_NUMBER_ID` | Solo Meta directo |
| `WA_NEGOCIO_ID` | `44b1e944-aad8-4ab9-8bb0-447a3d3e0771` |
| `WA_NUMERO_NEGOCIO` | `56933132627` |
| `WA_NUMERO_OLGA` | Celular personal de Olga, con 56 |
| `WA_NUMEROS_EQUIPO` | Otros números del equipo, separados por coma (opcional) |
| `WA_SOLO_NUMEROS` | Para la prueba: tu número. Se borra cuando quede bien. |

Dirección del webhook: `https://xhgzyiqamordqdmuubxg.supabase.co/functions/v1/whatsapp-webhook`
(con 360dialog se registra con el encabezado `x-madre-token: <WA_WEBHOOK_TOKEN>`).

## Pasos que son tuyos (o de Olga)

1. Elegir proveedor autorizado por Meta con coexistencia (YCloud si su plan gratis permite API y webhooks; si no, 360dialog).
2. Crear la cuenta en el proveedor y hacer el registro con Meta del número (lo hace la dueña de la cuenta Business; se escanea un QR desde la app WhatsApp Business del celular de la panadería).
3. Crear la cuenta de Claude API con crédito prepagado y sin recarga automática.
4. Pegar los secretos de arriba en Supabase.
5. Con Olga: horario de atención, días cerrados, anticipación mínima para encargos, cómo se paga (para que el agente lo derive).

## Pasos que hago yo, cuando digas que sí

1. Aplicar la migración en Supabase.
2. Publicar la función `whatsapp-webhook`.
3. Registrar el webhook en el proveedor y probar solo con tu número.
4. Quitar el modo prueba cuando lo apruebes.

## Sin verificar todavía (se confirma con la cuenta real)

- YCloud: el formato exacto del mensaje de texto/foto entrante y la ruta de envío.
- 360dialog: la descarga de fotos (pasa por su servidor en vez del de Meta).
- Si el plan gratis de YCloud incluye API y webhooks.
