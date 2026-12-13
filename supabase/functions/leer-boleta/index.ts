// Función de Supabase "leer-boleta": la app sube la foto o el PDF de una boleta,
// crea la boleta como pendiente y llama a esta función para leerla con Claude.
// La lógica está en manejar.ts; aquí solo se conectan las piezas reales.
import { manejar } from "./manejar.ts";
import { depsReales } from "./db.ts";

Deno.serve((req) => manejar(req, depsReales()));
