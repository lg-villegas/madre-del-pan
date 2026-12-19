// Función de Supabase "whatsapp-webhook": recibe los avisos de WhatsApp del
// número de Madre del Pan y contesta con el agente. La lógica está en manejar.ts.
import { manejar } from "./manejar.ts";

Deno.serve((req) => manejar(req));
