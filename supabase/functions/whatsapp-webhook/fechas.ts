// Fechas en hora de Chile (America/Santiago), con horario de verano.

const TZ = "America/Santiago";

function partes(d: Date) {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    weekday: "short",
  }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return { y: +g("year"), m: +g("month"), d: +g("day"), h: +g("hour"), mi: +g("minute"), s: +g("second"), wd: g("weekday") };
}

const DIAS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const NOMBRE_DIA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** Día, hora y día de la semana (0 domingo) en Chile. */
export function enChile(d: Date) {
  const p = partes(d);
  const fecha = `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
  const hora = `${String(p.h).padStart(2, "0")}:${String(p.mi).padStart(2, "0")}`;
  return { fecha, hora, dia: DIAS.indexOf(p.wd) };
}

function offsetMs(d: Date): number {
  const p = partes(d);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(d.getTime() / 1000) * 1000;
}

/** Convierte 'AAAA-MM-DD' y 'HH:MM' de Chile a un instante. Devuelve null si el formato no sirve. */
export function chileAInstante(fecha: string, hora: string): Date | null {
  const f = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha.trim());
  const h = /^(\d{1,2}):(\d{2})$/.exec(hora.trim());
  if (!f || !h) return null;
  const guess = Date.UTC(+f[1], +f[2] - 1, +f[3], +h[1], +h[2]);
  let t = guess - offsetMs(new Date(guess));
  t = guess - offsetMs(new Date(t));
  const r = new Date(t);
  return Number.isNaN(r.getTime()) ? null : r;
}

export function textoFechaHora(d: Date): string {
  const c = enChile(d);
  const [y, m, dd] = c.fecha.split("-");
  return `${NOMBRE_DIA[c.dia]} ${+dd}/${+m}/${y} a las ${c.hora}`;
}
