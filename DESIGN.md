---
name: Madre del Pan
description: Registro diario de la panadería Madre del Pan, cálido como el pan del día.
colors:
  corteza-tostada: "#7a4a21"
  miga: "#f6efe6"
  corteza-quemada: "#2a2118"
  ceniza: "#5a4c3f"
  placeholder: "#776a5d"
  salvado: "#e4d8c9"
  blanco: "#ffffff"
  verde-listo: "#2f7d4f"
  verde-listo-fondo: "#e6f4ea"
  rojo-horno: "#b3261e"
  rojo-horno-fondo: "#fbe9e7"
  dorado: "#e8b668"
  logo-tinta: "#a3540e"
typography:
  headline:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "24px"
    fontWeight: 700
    lineHeight: 1.25
  title:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "20px"
    fontWeight: 700
    lineHeight: 1.25
  body:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "18px"
    fontWeight: 400
    lineHeight: 1.45
  button:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "18px"
    fontWeight: 700
    lineHeight: 1.45
  label:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.45
  secondary:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.45
rounded:
  sm: "8px"
  md: "10px"
  lg: "12px"
  xl: "14px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "10px"
  base: "14px"
  lg: "16px"
components:
  button-primary:
    backgroundColor: "{colors.corteza-tostada}"
    textColor: "{colors.blanco}"
    typography: "{typography.button}"
    rounded: "{rounded.lg}"
    padding: "14px"
    width: "100%"
  button-link:
    textColor: "{colors.corteza-tostada}"
    padding: "8px"
  header:
    backgroundColor: "{colors.blanco}"
    textColor: "{colors.corteza-tostada}"
  button-header:
    textColor: "{colors.corteza-tostada}"
    rounded: "{rounded.sm}"
    padding: "6px 10px"
  input:
    backgroundColor: "{colors.blanco}"
    textColor: "{colors.corteza-quemada}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "12px"
    width: "100%"
  card:
    backgroundColor: "{colors.blanco}"
    rounded: "{rounded.xl}"
    padding: "14px"
  nav-tab:
    textColor: "{colors.ceniza}"
    padding: "12px 8px"
  nav-tab-active:
    textColor: "{colors.corteza-tostada}"
  kpi-tile:
    backgroundColor: "{colors.miga}"
    textColor: "{colors.corteza-quemada}"
    typography: "{typography.headline}"
    rounded: "{rounded.lg}"
    padding: "12px"
  message-error:
    backgroundColor: "{colors.rojo-horno-fondo}"
    textColor: "{colors.rojo-horno}"
    rounded: "{rounded.md}"
    padding: "10px 12px"
  message-ok:
    backgroundColor: "{colors.verde-listo-fondo}"
    textColor: "{colors.verde-listo}"
    rounded: "{rounded.md}"
    padding: "10px 12px"
  toast:
    backgroundColor: "{colors.corteza-quemada}"
    textColor: "{colors.blanco}"
    rounded: "{rounded.pill}"
    padding: "10px 16px"
---

# Design System: Madre del Pan

## Overview

**Creative North Star: "Pan del día"**

The app should feel like the day's bread: a toasted crust around a soft, cream-colored crumb. It is warm, honest and has nothing extra. The bakery's own logo, in its single burnt-orange ink, sits on a light header. A single deep crust brown carries text, links, the main button and the active tab. Everything else sits on cream and white, the way bread sits on a floured counter. There are no gradients, photos, illustrations or ornaments. The warmth comes from the color temperature and the soft corners, never from decoration.

The interface is a single column on a phone. Content is stacked in white cards on a cream background, under a light header carrying the logo and a sticky row of tabs. Each card holds one job: log a sale, log a batch, see today. Components feel **warm and familiar**. Corners are gently rounded, buttons are full width, and every color, even the greys, leans toward the bread's own browns.

**Decided on 2026-12-08:** the header is white and carries the logo in its own color (built); deep crust brown stays for text and links because it has the higher contrast; and the golden loaf is ornament only until the final wheat yellow is chosen.

This document records the system as it is built today. PRODUCT.md sets the stricter targets of large type and high contrast. Where today's values fall short of those targets, the Do's and Don'ts below say so, and new work moves toward the target rather than copying the shortfall.

**Key Characteristics:**
- One interface color, deep crust brown, used for text, links and the main action; the logo's burnt orange stays inside the logo.
- Warm neutrals throughout: cream background, white cards, beige borders, brown-black text.
- Flat surfaces with no shadows. Depth comes from the white card on the cream background and a hairline beige border.
- Gentle corners that grow with the size of the element (8 → 10 → 12 → 14px).
- The system font stack, so it reads as native on every phone.

## Colors

Bread colors: one toasted crust brown over cream crumb, with warm brown-greys, and green and red kept only for status.

### Primary
- **Corteza tostada** (deep crust brown): the main action button, the active tab's text and underline, text links and, from now on, the header's text. It is also the app icon's background. It no longer fills the header. On white it reaches 7.4:1, so text in it is always legible. **Decided:** it remains the color for text and links because its contrast is higher than the logo's ink.

### Neutral
- **Miga** (cream crumb): the page background behind everything, and the fill of the stat tiles inside a card. It is also the PWA splash background.
- **Blanco** (white): card and input surfaces, and text on brown or dark backgrounds.
- **Corteza quemada** (burnt crust, brown-black): all body text, and the toast background. It reaches 13.9:1 on cream.
- **Ceniza** (ash brown): secondary text such as subtitles, list metadata, stat captions and inactive tabs. Darkened on 2026-12-08 from the old `#8a7d70` (4.0:1) so it reaches 8.3:1 on white and 7.3:1 on cream. Field labels no longer use it; they are brown-black.
- **Placeholder** (light ash): hint text inside empty fields only, such as "Escribe parte del nombre". It reaches 5.2:1 on white: readable, but lighter than a typed value so the two are not confused.
- **Salvado** (bran beige): every border and divider, including card outlines, input strokes, the bottom of the tab bar and the lines between list rows.

### Status
- **Verde listo** (ready green) on its pale green fill: success messages, such as "check your email" after sign-up.
- **Rojo horno** (oven red) on its pale red fill: error messages. The red alone colors the "Anular" (void) action in list rows.

### Brand Asset
- **Tinta del logo** (burnt orange, logo ink): the only color in `logo.png`, used for the figure, the lettering and the wheat wreath on a white background. `logo-marca-de-agua.png` is the same ink with transparency. It reaches 5.5:1 on white. Use it only inside the logo; it is not a text or interface color, because deep crust brown reads better.
- **Dorado** (golden loaf): appears only in `icon.svg`, as the loaf on the brown square. **Decided:** it is ornament only (fills, small accents) and is never used for text; it reaches only 1.85:1 on white. It is a stand-in until the final wheat yellow (*amarillo trigo*) is chosen; that color is still undecided.

### Named Rules
**The Single Crust Rule.** Deep crust brown is the only interface color with weight on screen. It marks text, links and the one main action per card. Never use it for decoration or for a second competing action. Identity comes from the logo, not from a colored bar.

**The Logo On Light Rule.** The logo is always shown in its own ink on white. Never place it on deep crust brown or any dark surface, where its burnt orange disappears, and never recolor it.

**The Warm Neutral Rule.** Every neutral leans toward bread brown. Never introduce cool greys or blue-tinted neutrals.

## Typography

**Body Font:** the system stack (`system-ui`, then `-apple-system`, `Segoe UI`, `Roboto`, `sans-serif`)

**Character:** the phone's own type, with no web fonts. It loads instantly, looks native, and lets the warmth come from color rather than letterforms.

### Hierarchy

Four sizes only: 24, 20, 18 and 16px. Nothing is smaller than 16px. Roles are told apart by size, weight and tone together, never by size alone.

- **Headline** (700, 24px, 1.25, tabular figures): stat values in the summary tiles. These are the numbers the owner reads first.
- **Title** (700, 20px, 1.25, balanced wrap): card headings ("Nueva venta", "Registrado hoy") and the header's business name.
- **Body** (400, 18px, 1.45): the base size of the whole app. Typed values in fields, list rows, links and the toast. Amounts and quantities use tabular figures so they line up.
- **Button** (700, 18px): the main action button. Every button inherits the app's font; none falls back to the browser default.
- **Label** (600, 16px, brown-black): field labels, the void action ("Anular", in oven red) and tabs (inactive in ash, active in crust brown at 700).
- **Secondary** (400, 16px, in ceniza): card subtitles, list metadata ("$7.500 · efectivo"), stat captions, inline messages and the header's email and role line.

### Named Rules
**The No Tiny Text Rule.** Nothing goes below 16px, anywhere. The base size is 18px.

**The Browser Surfaces Rule.** The caret and native controls (date picker, checkboxes) use crust brown. Selected text is highlighted in the golden loaf color, with brown-black text (8.5:1). Keyboard focus shows a 3px crust-brown outline, white on the brown header.

## Layout

The layout is a single centered column, at most 640px wide with 14px of padding, under a full-width header and a sticky tab bar. Everything is designed for a phone held in one hand. On wider screens the column simply stays narrow and centered, and there are no breakpoints.

- The spacing rhythm is built on 14px: card padding, the gap between cards and the column's padding. Tighter steps of 10px (between fields in a row, between stat tiles) and 8px (small inline gaps) sit inside it.
- Forms stack a label (16px above it, 6px below) over a full-width input. Two related fields can sit side by side in a row with a 12px gap. Each field is at least 150px wide, so on narrow phones (360px) the pair stacks into one column instead of squeezing the date.
- Stats use a two-column grid with a 10px gap.
- Navigation is a bar fixed to the bottom of the screen, within thumb reach, never at the top.
- Main content leaves room at the bottom for the bar (64px plus the safe area).
- **While typing on a touch screen:** the bottom bar hides (`body.escribiendo`) and the page resizes above the keyboard (`interactive-widget=resizes-content`), so the sticky save bar sits right on top of the keyboard.
- Phone-first. The 640px column centers on wider screens, and the bottom bar centers its items, each at most 160px wide.
- The layout respects safe areas on every phone: the header's top padding, the bottom bar, the sheet and the toast all include `env(safe-area-inset-*)`.

## Elevation & Depth

The system is flat. No element casts a shadow. Depth comes only from tone: white cards with a 1px bran-beige border sit on the cream page, and stat tiles reverse this, with cream sitting inside white. Floating elements stand out by color and position, never by shadow: the toast (a dark pill above the bottom bar), the bottom bar (white with a beige top line) and the "Más" sheet. When the sheet is open, a translucent brown-black veil (40%) dims the page behind it.

### Named Rules
**The Floured Counter Rule.** Surfaces are flat. Separate them with the white–cream contrast and a hairline beige border, never with shadows.

## Shapes

Corners are soft, and they grow with the size of the element. The small header button uses 8px. Inputs and messages use 10px, main buttons and stat tiles 12px, and cards 14px. The toast is a pill. Borders are always 1px bran beige. The one heavier line is the active tab's 3px underline in crust brown. Nothing is fully square, and nothing is decoratively round.

## Components

### Buttons
- **Primary:** warm and solid. It is full width, crust brown with white 18px bold text, has 15px of padding and 12px corners, and sits 18px below the last field. When disabled it drops to 50% opacity.
- **Link:** text-only actions such as "Crear cuenta nueva" and "Salir". They are crust brown, underlined with a 3px offset, with 10px 8px of padding.
- **Header button:** "Salir" is 16px semibold crust-brown text on white, with a 1px bran-beige outline, 8px corners and at least 44px of height.
- **Row action:** "Anular" (void) is borderless 16px semibold text in oven red, aligned right in each list row, with a touch area of at least 48×48px.
- **States:** there are no hover or focus styles yet. Elements rely on the browser's default focus ring.

### Cards / Containers
- **Corner Style:** gently curved (14px).
- **Background:** white on the cream page.
- **Shadow Strategy:** none (see Elevation & Depth).
- **Border:** 1px bran beige.
- **Internal Padding:** 16px, with 14px between cards.

### Inputs / Fields
- **Style:** full width, white, with a 1px bran-beige stroke, 10px corners, 12px of padding, and type in the body size (18px). Selects and text areas share this style. Product and ingredient fields suggest names from a list as the person types.
- **Labels:** 16px semibold brown-black text above the field.
- **Placeholder:** light ash (see Colors).
- **Focus:** a 3px crust-brown outline, 2px away from the field.

### Navigation
- **Header:** a white bar with a 1px bran-beige line below it. From the left: the logo at 56px, in its own color; then the business name (20px bold, crust brown) with the email and role below it (16px, ash); then the **"Más"** button (Header button style, 48px tall). While a section from "Más" is open, the button shows a 2px crust-brown border on cream, bold. The header uses `logo-192.png`, a copy of `logo.png` cropped to the artwork and exported at 192px (31 KB). The header is white rather than cream because the logo has an opaque white background. The browser theme color (`theme-color`, manifest `theme_color`) is white to match.
- **Bottom bar:** white, fixed to the bottom, with a bran-beige top line. It holds only the day-to-day sections: Ventas, Producción, Mermas, Compras and Resumen (Resumen for encargado/a and dueño/a only). Each button is as wide as its label (`flex:1 1 auto`, no wrapping), so the five fit on a 360px phone; each is at least 63px tall, with 16px labels. Inactive labels are ash. The active one is crust-brown bold on a cream fill, with a 3px crust-brown line on top, and carries `aria-current="page"`. Long names get a short form in the bar ("Compras"). Below 340px wide the bar scrolls sideways instead of cutting labels.
- **"Más" sheet:** opened from the header's "Más" button. Everything used now and then lives here, so new sections are added to it and never to the bar: Recetario (everyone), Importar historial (encargado/a and dueño/a) and Equipo (dueño/a), each row with its name and a 16px ash line saying what it holds, then "Salir de la cuenta" and "Cerrar". A white panel rising from the bottom, with 14px top corners, over the veil; rows are at least 56px and separated by beige lines. It closes with Escape, a tap on the veil, or "Cerrar".

### Quantity Stepper
Two square 56px buttons (− and +) on a cream fill with a beige border and crust-brown drawn icons, either side of a centered 24px bold number. The step follows the product: 1 for items sold by the unit, 100 g for items sold by weight. Tapping the number selects it, so typing replaces it. Below it sits a row of four quick amounts in 48px white buttons: 2, 3, 6 and 12 by the unit, and ¼ kg, ½ kg, 1 kg and 2 kg by weight.

Some products have their own quick amounts, set in code by product id: for example 5, 10 and 20 for Frances, and 4, 6 and 8 for the whole-grain breads. All other products sold by the unit get 1, 2 and 3. A quick amount can also be a package. Dulce has "1 paquete", "2 paquetes" and "3 paquetes": each sets the units (6, 12 or 18) and the exact total ($2.000, $4.000 or $6.000). Natilla works the same way with pots: "1 pote", "2 potes" and "3 potes" set 250 g, 500 g or 750 g and the exact total ($2.500, $5.000 or $7.500), in place of the ¼ kg to 2 kg buttons; Natilla has no "Por monto" selector. The package total is dropped if the quantity or product changes, or another total is typed.

### Weighing Total ("Total del pesaje")
For products asked for by the unit but charged by what the scale shows (Marraquetas, Hallullas). It sits right below the quick amounts, always visible, never inside "Más opciones".
- **Label:** "Total del pesaje" (16px semibold, brown-black), with an **"Estimado"** tag beside it while the amount is the estimate. The tag is a cream pill with 16px semibold crust-brown text.
- **Field:** 56px tall, white with a beige border. A "$" prefix and the amount are both in 20px bold brown-black tabular figures. Tapping it selects the amount, so typing replaces it.
- **Help line:** 16px ash below the field. While estimated it explains the sum ("3 unidades × 104 g a $2.500 el kilo. Cámbialo por lo que marque la balanza."). Once typed: "Lo que marcó la balanza. Si cambias la cantidad, vuelve al estimado."
- **Behavior:** the estimate is units × average baked weight × the price per kilo, rounded to the peso. Typing a value removes the "Estimado" tag. Changing the quantity or the product brings back the estimate, so the visible number always matches the sale. Emptying the field and leaving it also brings back the estimate. Saving with no amount is blocked with a plain message. The exact amount written is what gets saved.
- **Bottom total line:** "Total: **$780** · 3 unidades, estimado" or "…, según balanza".
- For these products the "Total cobrado" field in "Más opciones" is hidden, so there is only one total. The price per kilo is a temporary constant in code (`PRECIO_KILO_PESAJE`) until the prices in Supabase are adjusted.

### Weight or Amount Selector ("Por peso | Por monto")
For every product sold by weight except Natilla (cheeses, ham, bacon, and any future weight product). It sits above the quantity, titled "Cómo lo pide el cliente", and uses the Choice Buttons style: two 56px buttons side by side.
- **Por peso** (default): the usual grams stepper and quick amounts.
- **Por monto:** the stepper is replaced by "Monto que pagó", a 56px field with a "$" prefix in 20px bold. Below it, the grams are shown as **≈ 312 g** in 24px bold brown-black, followed by "a $8.500 el kilo" in 16px ash. Grams are the amount ÷ the saved price per gram, rounded to the gram. The exact amount typed is saved as the total, and the rounded grams as the quantity.
- If the product has no saved price, the line below the field turns into an error box (red on pale red): "Este producto no tiene precio por kilo guardado…". Saving is blocked. Saving is also blocked with no amount, or with an amount too small for 1 g.
- Changing the product always returns to "Por peso" and clears the amount. In "Por monto", the "Total cobrado" field in "Más opciones" is hidden, so there is only one total.
- Bottom total line: "Total: **$2.650** · ≈ 312 g a $8.500 el kilo".

### Product Search and Full List (Ventas, Producción, Mermas)
"Producto": a search field directly above a scrollable list (max 288px, 48px rows, white with hairline dividers) of the screen's products (see the Chosen Product Card for which ones). The full list is visible as soon as the screen opens, with no tap needed. There are no product shortcut buttons. Typing filters the list by any part of the name. A product is chosen by tapping its row, by Enter (the first row of the filtered list; focus then moves to the quantity), or on its own when the text has at least 3 letters and leaves exactly one product. When several remain, nothing is chosen. With no match, the list says so and suggests another part of the name.

**Chosen Product Card.** One shared component (`selectorHTML` + `selectorProducto`) used by Ventas, Producción and Mermas; there are no per-screen copies. Ventas lists every product, Producción every product that is not resale, Mermas every product. The list starts collapsed so it never hides the quantity, payment or the rest of the form: it opens when the search field is tapped or typed in, and closes on a tap anywhere outside the field and list, or with Escape. Once a product is chosen (by tap, Enter or the automatic choice), the search field and list are replaced by a card: 60px tall, cream fill, 2px crust-brown border, 12px radius, the product name in 20px bold crust brown, and on the same row, at the right, a "Cambiar" button in the Header button style (16px semibold crust brown on white, 1px bran-beige border, 8px corners, 48px tall, so at least 44px of touch area; it fits at 360px wide). The page then scrolls only as much as needed for "Producto" through the quick amounts to be visible above the Sticky Save Bar (instant when the person prefers reduced motion).

"Cambiar" clears the choice: the card goes away, the search field comes back empty with the focus in it and the full list visible, so no letters need to be deleted by hand. Whatever depended on the product is cleared too. Ventas returns to a just-opened form: quantity 1, no typed total, no package, no weighing total, back to "Por peso" with no amount. Producción drops the dough and cost line and returns to the standard quick amounts (the typed quantity stays). Mermas clears the quantity, returns to units and drops the estimated loss. "Cambiar" never saves anything. It all runs in the page, so it also works offline.

In Ventas the normal case keeps the same number of taps: type a few letters and tap the product (as with the old suggestions), or tap it straight from the list without typing; quantity 1 and Efectivo are still preselected.

### Raw-Material Estimate (Producción)
Producción's quick amounts are 10, 20, 30 and 50 units, adjustable per product id. Shown in the Sticky Save Bar before saving: "**30 Frances** = 3.150 g de masa · materia prima aprox. **$2.587**", with "Solo ingredientes (con su merma), sin ganancia." below in 16px ash. Grams are units × the product’s weight per unit. The cost follows the recipe: ingredients, sub-recipes in proportion to their yield, plus the recipe’s waste percentage, never the target profit. If any ingredient has no cost, only the grams are shown with "Sin costo: falta el costo de algún ingrediente de la receta."; no amount is ever estimated. Without a weight per unit, only the units are shown.

### Product, Quantity and Reasons (Mermas)
Seven Choice Buttons, two per row, with none selected at the start: Accidente, Quemado, Estética, Prueba de producto, Añejo, Vencido and Otro. A reason is required to save. Below them, a short help line in 16px ash: "Añejo: pan viejo · Vencido: quesos con hongos o que expiraron". "Producto" works exactly like Producción (search field, list that opens on tap, Chosen Product Card with "Cambiar", choosing on its own with 3+ letters and one match, Enter for the first row), but here the list includes resale products too (cheeses, ham, bacon, Natilla). As soon as a product sold per gram is chosen, before the page scrolls, the whole quantity block switches to grams, so the card and the grams controls appear together: the label reads "Cantidad (gramos)", a 20px bold ash "g" sits inside the number field on the right, the stepper moves 50 g, the quick amounts are 100 g, 250 g, ½ kg and 1 kg, and a 16px ash line gives the kilo equivalent when it helps ("250 g = ¼ kg", "1.500 g = 1,5 kg"; nothing for amounts like 350 g). The word "unidades" and the 1, 2, 5, 10 buttons never appear in grams mode. Other products use "Cantidad (unidades)", with 1, 2, 5 and 10. Switching between a unit product and a weight product clears the quantity. Sticky bar line: "**250 g de Queso gauda** · vencido · pérdida aprox. **$2.125**", with "A costo: lo que costó hacerlo o comprarlo." below in 16px ash. The loss is the raw-material cost for made products (same calculation as Producción) and the resale cost × quantity for resale products (per gram for weight products). Without a cost, no amount is shown and the bar says why: no resale cost saved, no recipe, no weight per unit, or an ingredient without cost (each ending in "Se registra sin monto."). With a quantity but no product chosen, the bar says "Falta elegir el producto: tócalo en la lista." The day summary adds the known losses and says how many were left out.

### Compras / Gastos (receipts and manual entry)
Two cards, then the day's list. **"Leer una boleta"**: two full-width buttons side by side, "Sacar foto" (primary, opens the camera) and "Subir foto o PDF" (secondary: white with a bran-beige border and crust-brown text), then "Boletas por revisar" (list rows with a crust-brown "Revisar" action). **"Anotar a mano"**: Tipo as Choice Buttons (Materia prima | Gasto general), "Qué se compró" with the ingredient recognized by name or by how a supplier writes it (shown below in 16px ash: "Ingrediente: Harina. Se compra en 25 kg a $22.900."), Cantidad + Unidad (paquetes de 25 kg, kilos, gramos…; hidden for general expenses), "Total pagado" in the Weighing Total style, a price line ("Sale a $956 el kilo; el precio guardado es $916 el kilo.") and, for owner/manager only, a 48px checkbox row "Actualizar el precio del ingrediente". Forma de pago as Choice Buttons. Categoría, proveedor, marca, fecha and nota live under "Más datos". Sticky Save Bar: "Guardar gasto".
**Receipt review ("Revisar la boleta")**: a "Volver a gastos" back button, any warning as an error message, the photo (open by default, up to 70% of the screen tall) or an "Abrir el PDF" link, then proveedor, fecha, número, total and forma de pago. Each line is its own card ("Línea 1"): detalle, tipo, ingrediente (select), cantidad que llegó + unidad, monto, price line and checkbox, categoría, and "Quitar esta línea" in oven red. Below: "Agregar otra línea" (secondary button), "Descartar esta boleta" (oven-red text; asks for a second tap), and a Sticky Save Bar with the line count and sum, plus a red note when the sum does not match the receipt total, and "Guardar gastos". Day list rows show amount, category, origin ("de una boleta", "llegó por WhatsApp") and supplier.

### Recetario (in "Más")
The bakery's recipes and what their ingredients cost today. Everyone can see it; only dueño/a and encargado/a can change recipes or prices (the database enforces this), and the others see a line saying whom to ask.
- **Lists:** two Choice Buttons switch between **Recetas** and **Precios de ingredientes**, with a search field below. Recipes are grouped into "Panes y productos" and "Masas y preparaciones base" (inactive recipes are hidden). The lists stay clean for an older reader: each row is a full-width 60px button with **only the recipe name** and a crust-brown chevron; amounts and costs appear only after tapping. In Precios de ingredientes the row adds one 16px ash line with how many recipes use it ("Se usa en 2 recetas", or "No se usa en ninguna receta"), never the price or quantities. The card subtitle is one instruction: "Toca una receta para verla." / "Toca un ingrediente para ver su precio."
- **Recipe:** kept light for an older reader. At first sight only a "‹ Todas las recetas" back link and one card with the name, two Stat Tiles (Harina, Masa que sale) and one line "Costo bruto: **$25.590**" (oven red "Sin costo: falta un precio" when it cannot be costed). Everything else sits in **collapsible sections**, each a white card whose summary (at least 72px) has a 20px bold title, a 16px ash line saying what is inside, and a 28px crust-brown chevron that turns when open. They always start closed: **Unidades que salen** ("4 productos: Baguette, Baguetton, Frances, Pañota"; "Calcular otra cantidad" for recipes without products), **Ingredientes** ("10 ingredientes"), **Costos** ("Ingredientes, merma y costo por unidad", or in oven red what price is missing) and **Notas** when the recipe has notes. Costos holds the Ingredientes and Costo bruto tiles (bruto with the 2px crust-brown border), the cost per kilo of dough and flour, and the cost per unit of each product. The "Cambiar ingredientes y cantidades" button stays outside the sections, at the end.
- **Harina base:** every ingredient whose name starts with "Harina", including the flour inside a base dough used in the recipe, in proportion. Recipes without flour (syrups, toppings) use the dough weight instead.
- **Unidades que salen:** one card with a 56px kilo field (kilos de harina, or de masa for recipes without flour) and quick buttons ("La receta", "1 saco", "2 sacos", sized from the Harina ingredient). A cream box says how much dough comes out ("Salen 31,16 kg de masa"); the cost lives in Costos, except for recipes without products, where the box also gives the costo bruto for those kilos. Below, "Productos de esta masa": one row per product made from the recipe, with its weight in ash and the number at the right in 24px bold with the word **"unidades"** (16px ash) right below it, so each number explains itself ("Frances · 105 g cada uno — 296 unidades"); products sold by the kilo say "kilos". For a base dough with flour, "Productos que llevan esta masa" adds the products of the recipes that use it inside ("Cachitos · va en Cachito · 200 g cada uno — 108"), through that recipe's yield. Each number assumes all the dough goes to that product, and the card says so. Units are rounded down to whole pieces; products sold by the kilo show kilos. Everything follows the kilo field as it is typed. Syrups and toppings without flour only get the kilo calculator.
- **Ingredients:** full-width rows with name · quantity ("Harina · 18 kg"), the price per kilo, litre or unit in ash, and the line's cost in bold on the right. Tapping an ingredient opens its price; tapping a base dough opens its recipe.
- **Changing a recipe:** "Cambiar ingredientes y cantidades" (primary button) opens an edit card. Each ingredient has a 56px quantity field with its unit inside and a 56px "Quitar" button (oven red text, white, beige border). "Agregar ingrediente" is a search field with a list that opens on tap, of ingredients and base doughs. "Masa que sale" follows the sum of the quantities when the recipe already matched it; otherwise it stays and offers "Usar la suma". "Merma" is a % field. The Sticky Save Bar shows the new costo bruto next to the old one. Nothing is written until "Guardar cambios"; "Quitar" and "Volver sin guardar" each offer an undo in the toast, and a saved recipe offers "Deshacer", which puts every row back as it was.
- **Ingredient price:** the price comes from how it is bought: "Tamaño del paquete" (kg, L or units) and "Precio del paquete" give "= $916 el kilo" in the Sticky Save Bar. The last four purchases of that ingredient are listed with "Usar", which copies total ÷ quantity into the price; nothing is taken from purchases automatically, because their quantity is sometimes sacks and sometimes kilos. Saving offers "Deshacer". It changes the cost of every recipe from now on; what was already logged keeps its cost.

### Choice Buttons
Used for payment method instead of a dropdown: a 2×2 grid of 56px buttons, which are radio inputs underneath. Unselected buttons are white with a beige border and semibold text. The selected one has a 2px crust-brown border, a cream fill, and bold crust-brown text. It is never solid brown, which stays reserved for the save button.

### More Options
Optional fields (date, total, customer) sit inside a disclosure, below a beige line. Its summary is 52px tall, with a crust-brown semibold title, an ash 16px line naming what's inside, and a drawn chevron that turns when the disclosure is open. Choosing "Fiado" opens it automatically, since a credit sale needs a name.

### Sticky Save Bar
The card's main action sits in a white bar with a beige top line. The bar is pinned just above the bottom navigation, or just above the keyboard while typing, so the save button is always within thumb reach. Above the button, the bar shows the sale's total as a plain sentence ("Total: **$7.500** · 3 unidades a $2.500"). The amount is 20px bold; the line is hidden until a product is chosen.

### Stat Tiles
A two-column grid inside a card. Each tile has a cream fill, 12px corners and 12px of padding. The value is in 24px bold brown-black; the caption is 16px ash below it. They carry the "Hoy" (today) and "Este mes" (this month) summaries.

### List Rows
Logged entries read like a ledger. The description is on the left, with 16px ash metadata below it, and the void action is on the right. Rows are 18px with 12px of vertical padding and are separated by 1px bran-beige lines. The first row has no line above it. Quantities are written the way they're said at the counter ("3 unidades", "500 g", "1 kg"), and payment methods use the form's own names ("Fiado: Don Raúl").

### Day Summary
At the top of a day's list, one plain sentence in a cream box with 10px corners: "Hoy van 4 ventas por $15.300, de eso $1.400 es fiado." It turns the list into an answer, following PRODUCT.md's "results in plain sentences".

### Messages and Toast
- **Inline messages:** a tinted box with 10px corners and 16px text. Errors are red on pale red; successes are green on pale green.
- **Toast:** a brown-black pill fixed near the bottom, above the safe area, with white text. It fades in and out over 0.25s and disappears after about 2.5 seconds. When the save bar is on screen, it sits just above it so it never covers "Guardar". It confirms actions such as "Venta guardada".
- **Toast with undo:** after "Anular", the toast carries a white, bold, underlined **Deshacer** button (52px tall) and stays for 8 seconds. The record leaves the list at once; the real deletion waits for those 8 seconds. There is no confirmation dialog.
- **Pending-send notice:** when records are saved on the phone but not yet sent, a white box with a beige border sits above the screen's content: "1 venta por enviar…", with an "Enviar ahora" button (48px, white, crust-brown text). If sending fails for a reason other than signal, or the session expired, the box turns to the error colors and its button changes to "Intentar de nuevo" or "Entrar de nuevo". Queued rows in the day's list carry a "Por enviar" line in crust brown, semibold.

## Do's and Don'ts

### Do:
- **Do** keep deep crust brown for text, links, the one main action in each card and the active tab (the Single Crust Rule).
- **Do** show `logo.png` in its own color on the white header (the Logo On Light Rule).
- **Do** keep cards white on cream, with a 1px bran-beige border, 14px corners and 14px padding.
- **Do** make main actions full-width crust-brown buttons, 12px corners, 18px bold.
- **Do** keep every neutral warm: cream, beige and brown-black.
- **Do** use 18px for anything read as content and 16px as the absolute floor, with text in brown-black or the darkened ash. These follow PRODUCT.md's large-type, high-contrast principle.
- **Do** keep the 3px crust-brown focus outline on every interactive element.
- **Do** keep the system font stack and the single 640px column.
- **Do** put frequent actions in the bottom third of the screen. Use buttons (steppers, choice buttons, quick amounts) instead of typing or dropdowns wherever the options are few.

### Don't:
- **Don't** bring back the old light ash (`#8a7d70`, 4.0:1) or any grey under 7:1 for text. The placeholder color is for hints inside empty fields only.
- **Don't** add sizes outside the 24 / 20 / 18 / 16px scale, and never go below 16px.
- **Don't** add shadows, gradients, cool greys or a second brand color.
- **Don't** use green or red for anything except status and the void action.
- **Don't** use the golden loaf color for text, ever. It is ornament only until the final wheat yellow is chosen.
- **Don't** put the logo on brown or any dark surface, and don't use its burnt orange for text or controls.
