# Gastos y lectura de boletas

Rama `gastos-boletas` (parte de la rama `recetario`, porque las dos cambian `index.html`; conviene unir primero `recetario`).

## Qué hay

La pestaña **Compras / Gastos** recibe gastos de tres orígenes. Todos quedan en la misma tabla `compras`, así el Resumen y el Excel los suman igual.

| Origen | Cómo llega | ¿Alguien revisa? | `compras.origen` |
|---|---|---|---|
| A mano en la app | Formulario «Anotar a mano». Funciona sin señal (cola del teléfono). | No hace falta | `app` |
| Boleta subida en la app | «Sacar foto» o «Subir foto o PDF». La app la lee y muestra cada línea para corregir antes de guardar. | Sí, quien la sube | `app` (con `factura_id`) |
| WhatsApp (cuando se una esa rama) | Boleta que manda un proveedor conocido al número de la panadería, o foto que Olga se manda a su propio chat (por ejemplo, de una compra en el Líder). | No: queda como gasto de inmediato | `whatsapp` o `whatsapp_propio` |

### Anotar a mano
- Tipo: Materia prima o Gasto general. La categoría se elige sola (por ejemplo, Lácteos para el queso) y se puede cambiar en «Más datos».
- La materia prima reconoce el ingrediente por su nombre o por cómo lo escribe el proveedor (alias aprendidos de boletas anteriores).
- Cantidad en paquetes, kilos, gramos, litros o unidades. Se guarda en paquetes del ingrediente, como la usa el Recetario; lo que llegó queda en la nota («Llegó: 50 kg»).
- Muestra el precio que sale («Sale a $956 el kilo; el precio guardado es $916 el kilo»). Dueño/a y encargado/a pueden marcar «Actualizar el precio del ingrediente» (con Deshacer).

### Boleta en la app
1. La foto se achica a 2.000 px (JPG) en el teléfono; el PDF va tal cual (máximo 10 MB).
2. Se guarda en la carpeta privada `boletas/<negocio>/<fecha>/<id>` de Supabase y queda una fila en `facturas` como `pendiente`.
3. La función `leer-boleta` la lee con Claude (Sonnet 5.5) y guarda lo leído en `facturas.datos_leidos`, para no pagar dos veces la misma lectura.
4. La persona revisa: proveedor, fecha, número, total, forma de pago y cada línea (ingrediente, cantidad, monto, categoría). Avisa si la suma no calza con el total.
5. «Guardar gastos» llama a `confirmar_boleta`: guarda todas las líneas de una vez (si una está mala, no se guarda ninguna), marca la boleta como revisada y recuerda cómo escribe el proveedor cada ingrediente.
6. Si la lectura no está activada o falla, se anotan las líneas a mano en la misma pantalla y la foto queda guardada igual. Las boletas sin terminar aparecen en «Boletas por revisar».

Antes de subir la foto se puede escribir un comentario para la lectura (por ejemplo «es de don Juan, puro queso llanero»). Sirve cuando la boleta no dice el proveedor o el producto; la lectura lo usa para completar esos datos, pero no para inventar montos.

## Lo que falta para activarlo (pide un sí antes)

Estado al 12 de diciembre de 2026: los pasos 1 y 2 ya están hechos, con el sí del dueño. Faltan el 3 y el 4.

1. ✓ **Aplicar la migración** `supabase/migrations/20261213010000_gastos_boletas.sql` al proyecto de Supabase. Crea la carpeta privada `boletas` con sus permisos y las funciones `confirmar_boleta`, `descartar_boleta` y `registrar_boleta_automatica`. No cambia ni borra datos existentes. Se puede aplicar dos veces sin error.
2. ✓ **Publicar la función** `supabase/functions/leer-boleta` (lleva `_shared/boletas.ts`).
3. **Clave de Claude:** crear una cuenta en la consola de Claude (platform.claude.com), cargar crédito prepago y crear una clave. Guardarla **solo** como secreto de Supabase (Edge Functions → Secrets) con el nombre `ANTHROPIC_API_KEY`. **Nunca en el repositorio**, que es público.
   - Opcionales: `BOLETAS_MODELO` (por defecto `claude-sonnet-5-5`) y `BOLETAS_TOPE_MES` (por defecto 300 lecturas al mes, para no gastar de más).
4. **Publicar la app** (unir la rama a `main` para GitHub Pages).

Sin la clave, todo funciona igual salvo la lectura: la app avisa «La lectura automática todavía no está activada» y deja anotar las líneas a mano.

## Costo

- Supabase: alcanza el plan gratis (las fotos achicadas pesan unos 300 KB; el plan trae 1 GB).
- Claude: se paga por uso, unos 2 a 3 centavos de dólar por boleta. Con el tope de 300 al mes, como mucho unos US$9.
- No hace falta pagar alojamiento: la app sigue en GitHub Pages y la función corre en Supabase.

## Para la rama de WhatsApp

- Usar `supabase/functions/_shared/boletas.ts` (`leerBoleta`) en lugar de su lector propio: los campos de siempre son los mismos y trae además unidad, peso total, ingrediente y marca, que sirven para reconocer la materia prima.
- Usa la misma carpeta `boletas` y la misma política `boletas_ver` (son idénticas; la migración no la duplica).
- Cuando llega una boleta de un contacto que es proveedor conocido, o una foto del chat propio de la panadería: guardar la fila en `facturas` con `datos_leidos` y llamar con la llave de servicio a `registrar_boleta_automatica(p_factura, 'whatsapp')` o `(p_factura, 'whatsapp_propio')`. Queda como gasto sin aprobación de Olga. No cambia precios; eso lo decide una persona en la app.
- Esa función solo la puede llamar la llave de servicio, nunca la app.

## Sin revisar todavía

- No se probó contra la base real ni con la función publicada (solo con una copia local de la base y pruebas automáticas).
- No se probó con una boleta real ni con Claude (falta la clave).
- La pantalla se probó con un navegador simulado; falta verla en el teléfono de Olga.
- Los datos antiguos de `compras` siguen como estaban (algunas cantidades en kilos y algunos ingredientes mal asociados); no se limpiaron.
