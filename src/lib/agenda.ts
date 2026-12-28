/**
 * Cálculos puros de la Agenda (sin red ni React), en hora de Madrid:
 * rangos de vista, conversión de fechas y colocación de reuniones solapadas.
 */

const TZ = "Europe/Madrid";
const DIA_MS = 86_400_000;

export type Vista = "laboral" | "semana" | "mes";
export const VISTAS: { key: Vista; label: string }[] = [
  { key: "laboral", label: "Semana laboral" },
  { key: "semana", label: "Semana" },
  { key: "mes", label: "Mes" },
];

const FMT_PARTES = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function partes(d: Date) {
  const p = Object.fromEntries(FMT_PARTES.formatToParts(d).map((x) => [x.type, x.value]));
  return {
    y: Number(p.year),
    m: Number(p.month),
    d: Number(p.day),
    h: Number(p.hour),
    mi: Number(p.minute),
    s: Number(p.second),
  };
}

/** Fecha (YYYY-MM-DD) y minutos desde medianoche, en Madrid. */
export function enMadrid(valor: string | Date): { fecha: string; minutos: number } {
  const p = partes(typeof valor === "string" ? new Date(valor) : valor);
  const fecha = `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
  return { fecha, minutos: p.h * 60 + p.mi };
}

/** Desfase de Madrid respecto a UTC (ms) en un instante. */
function desfase(ms: number): number {
  const p = partes(new Date(ms));
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000;
}

/** Instante de una hora local de Madrid (`minutos` desde la medianoche de `fecha`). */
export function instanteMadrid(fecha: string, minutos = 0): Date {
  const [y, m, d] = fecha.split("-").map(Number) as [number, number, number];
  const local = Date.UTC(y, m - 1, d, 0, minutos);
  let ms = local - desfase(local);
  ms = local - desfase(ms); // corrige en los días de cambio de hora
  return new Date(ms);
}

export function esFecha(valor: string | undefined | null): valor is string {
  return !!valor && /^\d{4}-\d{2}-\d{2}$/.test(valor) && !Number.isNaN(Date.parse(`${valor}T12:00:00Z`));
}

export function sumarDias(fecha: string, n: number): string {
  return new Date(Date.parse(`${fecha}T12:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10);
}

/** 0 = lunes … 6 = domingo. */
export function diaSemana(fecha: string): number {
  return (new Date(`${fecha}T12:00:00Z`).getUTCDay() + 6) % 7;
}

export function lunesDe(fecha: string): string {
  return sumarDias(fecha, -diaSemana(fecha));
}

function primeroDeMes(fecha: string, desplazamiento = 0): string {
  const [y, m] = fecha.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + desplazamiento, 1, 12));
  return d.toISOString().slice(0, 10);
}

export interface RangoVista {
  vista: Vista;
  fecha: string;
  /** Días que pinta la vista (en el mes, semanas completas de lunes a domingo). */
  dias: string[];
  desde: Date;
  hasta: Date;
  anterior: string;
  siguiente: string;
  titulo: string;
}

const MES = new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric", timeZone: "UTC" });
const DIA_MES = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", timeZone: "UTC" });

function utc(fecha: string) {
  return new Date(`${fecha}T12:00:00Z`);
}

export function rangoVista(vista: Vista, fecha: string): RangoVista {
  let dias: string[];
  let anterior: string;
  let siguiente: string;
  let titulo: string;

  if (vista === "mes") {
    const primero = primeroDeMes(fecha);
    const ultimo = sumarDias(primeroDeMes(fecha, 1), -1);
    const inicio = lunesDe(primero);
    const fin = sumarDias(lunesDe(ultimo), 6);
    dias = [];
    for (let d = inicio; d <= fin; d = sumarDias(d, 1)) dias.push(d);
    anterior = primeroDeMes(fecha, -1);
    siguiente = primeroDeMes(fecha, 1);
    titulo = MES.format(utc(primero));
  } else {
    const lunes = lunesDe(fecha);
    const n = vista === "laboral" ? 5 : 7;
    dias = Array.from({ length: n }, (_, i) => sumarDias(lunes, i));
    anterior = sumarDias(lunes, -7);
    siguiente = sumarDias(lunes, 7);
    const a = dias[0]!;
    const b = dias[n - 1]!;
    titulo =
      a.slice(0, 7) === b.slice(0, 7)
        ? `${Number(a.slice(8))} – ${DIA_MES.format(utc(b))} ${b.slice(0, 4)}`
        : `${DIA_MES.format(utc(a))} – ${DIA_MES.format(utc(b))} ${b.slice(0, 4)}`;
  }

  return {
    vista,
    fecha,
    dias,
    desde: instanteMadrid(dias[0]!),
    hasta: instanteMadrid(sumarDias(dias[dias.length - 1]!, 1)),
    anterior,
    siguiente,
    titulo,
  };
}

// ─── Colocación de reuniones ────────────────────────────────────────────────

export interface ReunionTiempo {
  id: string;
  fecha: string;
  fin: string | null;
  todo_el_dia: boolean;
}

/** Días (YYYY-MM-DD) que ocupa una reunión de todo el día: la fecha va en UTC a medianoche. */
export function diasTodoElDia(r: ReunionTiempo): string[] {
  const inicio = r.fecha.slice(0, 10);
  const finExcl = r.fin ? r.fin.slice(0, 10) : sumarDias(inicio, 1);
  const dias: string[] = [];
  for (let d = inicio; d < finExcl || d === inicio; d = sumarDias(d, 1)) dias.push(d);
  return dias;
}

export interface Segmento<T extends ReunionTiempo = ReunionTiempo> {
  reunion: T;
  /** Minutos desde la medianoche de Madrid, recortados al día. */
  inicio: number;
  fin: number;
  columna: number;
  columnas: number;
}

/** Duración mínima pintada: una reunión sin fin o de 5 minutos sigue siendo pulsable. */
const MIN_MINUTOS = 30;

/** Tramos con hora de las reuniones en un día, colocadas en columnas si se solapan. */
export function segmentosDelDia<T extends ReunionTiempo>(reuniones: T[], dia: string): Segmento<T>[] {
  const inicioDia = instanteMadrid(dia).getTime();
  const finDia = instanteMadrid(sumarDias(dia, 1)).getTime();
  const tramos: Segmento<T>[] = [];
  for (const r of reuniones) {
    if (r.todo_el_dia) continue;
    const a = new Date(r.fecha).getTime();
    const b = r.fin ? new Date(r.fin).getTime() : a + MIN_MINUTOS * 60_000;
    if (a >= finDia || Math.max(b, a + 1) <= inicioDia) continue;
    const inicio = Math.max(0, Math.round((a - inicioDia) / 60_000));
    const fin = Math.min(Math.round((finDia - inicioDia) / 60_000), Math.round((b - inicioDia) / 60_000));
    tramos.push({ reunion: r, inicio, fin: Math.max(fin, inicio + MIN_MINUTOS), columna: 0, columnas: 1 });
  }
  return colocar(tramos);
}

/**
 * Reparte en columnas los tramos solapados (como Outlook): dentro de cada grupo
 * de solapes, cada tramo va a la primera columna libre y todos comparten ancho.
 */
export function colocar<S extends { inicio: number; fin: number; columna: number; columnas: number }>(tramos: S[]): S[] {
  const orden = [...tramos].sort((x, y) => x.inicio - y.inicio || y.fin - x.fin);
  let grupo: S[] = [];
  let finGrupo = -1;
  let finesColumna: number[] = [];

  const cerrar = () => {
    for (const t of grupo) t.columnas = finesColumna.length;
    grupo = [];
    finesColumna = [];
  };

  for (const t of orden) {
    if (grupo.length > 0 && t.inicio >= finGrupo) cerrar();
    let col = finesColumna.findIndex((f) => f <= t.inicio);
    if (col === -1) {
      col = finesColumna.length;
      finesColumna.push(t.fin);
    } else {
      finesColumna[col] = t.fin;
    }
    t.columna = col;
    grupo.push(t);
    finGrupo = grupo.length === 1 ? t.fin : Math.max(finGrupo, t.fin);
  }
  if (grupo.length > 0) cerrar();
  return orden;
}

/** Hora «9:30» en Madrid. */
export function horaCorta(valor: string): string {
  const { minutos } = enMadrid(valor);
  return `${Math.floor(minutos / 60)}:${String(minutos % 60).padStart(2, "0")}`;
}
