# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Installable PWA (`manifest.webmanifest`, `sw.js`), used mainly on phones. Mobile web, not native. The primary user works on an Android phone (Chrome), which sets the baseline for voice recognition and testing.

## Users

- **Production operator (*operadora de producción*, primary user):** she bakes and keeps the bakery's records by talking them through, not by writing them down, and she is not an administration specialist. Every design decision is measured first against her: whether she can log something by voice or with a tap, and whether she can understand what the app tells her without accounting knowledge.
- **Rest of the team:** the code defines three roles. Operador/a logs sales, production, waste and purchases. Encargado/a can also void entries, see the summary and import. Dueño/a can also manage the team.
- **Open:** which of these roles the production operator holds in the app. She needs to see costs, purchases and the summary, which today requires encargado/a or dueño/a.

## Product Purpose

Madre del Pan's own app for logging the bakery's day and understanding it. It succeeds when:

1. The production operator can log sales, production, waste and purchases by voice or on screen, as easily as she says them out loud today.
2. She can see inventory, the weekly production cost, sales and purchases, plus useful comparisons between them. Each result comes with a short, plain explanation of what it means for the bakery.
3. Paper and Excel are no longer needed.

## Positioning

This is Madre del Pan's own internal tool, built only for this bakery and its team. It fits how Madre del Pan actually runs rather than working like a generic POS: daily production, waste with this bakery's own reasons, sales on credit (*fiado*), and the payment methods its customers use. It follows the way the team already works, by talking, instead of asking them to learn bookkeeping.

## Operating Context

- The workday runs from production at dawn, through counter service, to review afterward.
- Payment methods: efectivo, Transbank, transferencia, fiado (*debe*).
- Waste reasons: Sobró del día, Se quemó, Se cayó, Mala masa, Reaprovechado, Otro.
- Purchases are either *materia prima* or *gasto general* (salaries, utilities…).
- Historical data comes in through CSV import (sales, production) and goes out through an Excel export.
- Currency is CLP, formatted with `es-CL`. Language is Spanish (Chile).

## Capabilities and Constraints

- **Stack:** a single `index.html` with inline CSS and JS, no build step. Supabase handles auth (email and password) and data, with row-level security. Hosted on GitHub Pages.
- **Data model:** team members (`miembros`) each have a role. Staff join by an invitation to their email, and the invitation is claimed automatically on first sign-in. Products (`productos`) and ingredients (`insumos`) are kept as lists.
- **Built today:** screens for Ventas, Producción, Mermas, Compras / Gastos and Resumen (encargado and dueño only) in the bottom bar; under "Más": Recetario (everyone sees it, encargado and dueño can change recipes and ingredient prices), Importar (encargado and dueño only) and Equipo (dueño only). Logging is by screen only.
- **Required, not built yet:**
  - Voice logging for sales, production, waste and purchases.
  - An inventory view.
  - The weekly production cost.
  - Comparisons between data sets, explained in plain sentences.
- **Terminology:** registrar, anular, merma, fiado, insumo, producto.

## Brand Commitments

- The name "Madre del Pan", and the existing icon (`icon.svg`).
- The voice is plain, direct Chilean Spanish, using *tú*: "Pídele al dueño que te invite…".

## Evidence on Hand

Real usage at Madre del Pan exists, but no testimonials, metrics, customer list or pricing have been supplied. Future work must not invent any of them.

## Product Principles

1. **Voice first.** Speaking is the main way to log anything, and the screen is the alternative. Every entry the screen supports can also be made by voice.
2. **Large type and high contrast.** Everything has to be readable at a glance, in a bright bakery, without glasses.
3. **Very few steps.** Each entry takes as few actions as possible, with no detours and no extra confirmations.
4. **Big buttons.** Touch targets are generous, easy to hit with floury fingers and without precision.
5. **Bakery language, not accounting language.** Use the words the team already says out loud. Avoid financial jargon.
6. **Mistakes are easy to undo.** Every entry can be reversed right away and simply, with no penalty and no fear of breaking anything.
7. **Results explained in plain sentences.** Numbers come with a short explanation of what they mean for the bakery, never as a bare figure.
8. **Made for this team.** Design for Madre del Pan's own staff, products and routines.

## Future Improvements

Ideas noted for later. They are **not** built and must **not** shape current design decisions: no placeholders, reserved space or entry points for them.

- Automatic WhatsApp assistants that read the bakery's data and guide the business. They would cover customer service, administrative support and management support.
- Sales that come in through WhatsApp and get logged automatically.
- Assistants that analyze waste and inventory.

## Accessibility & Inclusion

- The primary user is not a tech or administration specialist. The interface must work without any prior training.
- Large type, high contrast, big touch targets, and voice as the main way to enter data.
- No formal standard has been set yet. Treat WCAG 2.2 AA as the minimum, and go beyond it on type size and contrast.
