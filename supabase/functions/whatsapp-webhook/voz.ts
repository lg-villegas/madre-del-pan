// Notas de voz: se transcriben con Gemini Transcribe 1 (Google) y el agente las contesta como texto.
// La llave va en el secreto GEMINI_API_KEY. En el plan gratis de Google, el audio se usa para mejorar
// sus productos; en el pagado no.
//
// La respuesta REST trae el texto en steps[0].content[0].text (docs de Gemini, dic 2026); output_text es
// solo un atajo de los SDK. Se leen también output_text y outputs[] por si cambia.

/** vocabulario: nombres de productos, para que entienda "hallulla" o "marraqueta". */
export type Transcriptor = (bytes: Uint8Array, mime: string, vocabulario?: string[]) => Promise<string | null>;

const URL_GEMINI = "https://generativelanguage.googleapis.com/v1beta/interactions";

function base64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

// deno-lint-ignore no-explicit-any
export function textoDeRespuesta(j: any): string | null {
  if (typeof j?.output_text === "string") return j.output_text.trim() || null;
  const partes: string[] = [];
  // deno-lint-ignore no-explicit-any
  for (const o of [...(Array.isArray(j?.steps) ? j.steps : []), ...(Array.isArray(j?.outputs) ? j.outputs : [])] as any[]) {
    if (typeof o?.text === "string") partes.push(o.text);
    // deno-lint-ignore no-explicit-any
    for (const c of (Array.isArray(o?.content) ? o.content : []) as any[]) if (typeof c?.text === "string") partes.push(c.text);
  }
  const t = partes.join(" ").trim();
  return t || null;
}

export function transcriptorGemini(llave: string, opts: { modelo?: string; vocabulario?: string[] } = {}, f: typeof fetch = fetch): Transcriptor {
  return async (bytes, mime, extra) => {
    const vocab = [...(opts.vocabulario ?? []), ...(extra ?? [])];
    if (bytes.length > 15 * 1024 * 1024) return null; // una nota de voz normal pesa mucho menos
    const r = await f(URL_GEMINI, {
      method: "POST",
      headers: { "x-goog-api-key": llave, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: opts.modelo ?? "gemini-transcribe-1",
        input: [{ type: "audio", data: base64(bytes), mime_type: (mime || "audio/ogg").split(";")[0].trim() }],
        generation_config: {
          transcription_config: {
            language_codes: ["es-419"],
            ...(vocab.length ? { custom_vocabulary: vocab.slice(0, 1000) } : {}),
          },
        },
      }),
    });
    if (!r.ok) throw new Error(`Transcripción falló (${r.status}): ${(await r.text().catch(() => "")).slice(0, 300)}`);
    const j = await r.json();
    const t = textoDeRespuesta(j);
    if (!t) console.warn("Gemini respondió sin texto; claves:", Object.keys(j ?? {}).join(","));
    return t;
  };
}
