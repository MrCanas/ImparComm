import type { CrmClient } from "@/lib/db/server";
import { hoyMadrid } from "@/lib/format";
import type { TotalesActividad } from "@/modules/crm/gamificacion";
import type {
  AsistenteReunion,
  Contacto,
  Equipo,
  Etiqueta,
  EstadoRelacion,
  GrupoPendiente,
  Hito,
  HitoPersona,
  Nota,
  Persona,
  Relacion,
  ReunionAgenda,
  ReunionDePersona,
  ReunionDetalle,
} from "@/modules/crm/types";

/** Columnas de persona con empresa y etiquetas visibles (RLS filtra las personales ajenas). */
export const PERSONA_SELECT =
  "id, nombre, email, telefono, cargo, zoho_id, empresa:empresas(id, nombre), etiquetas_persona(etiqueta:etiquetas(id, nombre, tipo, plazo_dias))";

export const RELACION_SELECT = `id, estado, notas, ultima_reunion, proximo_recordatorio, origen, created_at, persona:personas!inner(${PERSONA_SELECT})`;

type Row = Record<string, unknown>;

function one<T>(value: unknown): T | null {
  if (Array.isArray(value)) return (value[0] as T) ?? null;
  return (value as T) ?? null;
}

export function mapPersona(raw: Row): Persona {
  const etiquetas = ((raw.etiquetas_persona as Row[] | null) ?? [])
    .map((ep) => one<Etiqueta>(ep.etiqueta))
    .filter((e): e is Etiqueta => e !== null)
    .sort((a, b) => (a.tipo === b.tipo ? a.nombre.localeCompare(b.nombre) : a.tipo === "general" ? -1 : 1));
  return {
    id: raw.id as string,
    nombre: raw.nombre as string,
    email: (raw.email as string | null) ?? null,
    telefono: (raw.telefono as string | null) ?? null,
    cargo: (raw.cargo as string | null) ?? null,
    zoho_id: (raw.zoho_id as string | null) ?? null,
    empresa: one<{ id: string; nombre: string }>(raw.empresa),
    etiquetas,
  };
}

export function mapRelacion(raw: Row): Relacion {
  return {
    id: raw.id as string,
    estado: raw.estado as Relacion["estado"],
    notas: (raw.notas as string | null) ?? null,
    ultima_reunion: (raw.ultima_reunion as string | null) ?? null,
    proximo_recordatorio: (raw.proximo_recordatorio as string | null) ?? null,
    origen: raw.origen as Relacion["origen"],
    created_at: raw.created_at as string,
    persona: mapPersona(one<Row>(raw.persona)!),
  };
}

function check<T>(result: { data: T | null; error: { message: string } | null }, what: string): T {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data as T;
}

/** Tope de filas por respuesta de la API de Supabase (ajuste «Max Rows», 1000 por defecto). */
const PAGINA = 1000;

/**
 * Trae todas las filas por páginas: la API corta en silencio a PAGINA filas y,
 * con la captura de calendario, un empleado supera ese número de contactos.
 */
async function todas<T>(
  pagina: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  what: string,
): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const lote = check(await pagina(desde, desde + PAGINA - 1), what) ?? [];
    filas.push(...lote);
    if (lote.length < PAGINA) return filas;
  }
}

/** Relaciones del empleado (Mis contactos). Es un filtro: el admin también ve aquí solo las suyas. */
export async function listMisRelaciones(db: CrmClient, userId: string): Promise<Relacion[]> {
  const rows = await todas<Row>(
    (desde, hasta) =>
      db
        .from("relaciones")
        .select(RELACION_SELECT)
        .eq("empleado_id", userId)
        .order("created_at", { ascending: false })
        .order("id")
        .range(desde, hasta),
    "relaciones",
  );
  return rows.map(mapRelacion).sort((a, b) => a.persona.nombre.localeCompare(b.persona.nombre));
}

export async function getMiRelacion(
  db: CrmClient,
  userId: string,
  personaId: string,
): Promise<Relacion | null> {
  const row = check(
    await db
      .from("relaciones")
      .select(RELACION_SELECT)
      .eq("empleado_id", userId)
      .eq("persona_id", personaId)
      .maybeSingle(),
    "relación",
  ) as Row | null;
  return row ? mapRelacion(row) : null;
}

// ─── Equipos (migración 012) ───────────────────────────────────────────────

/** Equipos que ve el empleado (los suyos; el admin, todos), con sus miembros. */
export async function listEquipos(db: CrmClient): Promise<Equipo[]> {
  const rows = check(
    await db
      .from("equipos")
      .select("id, nombre, equipo_miembros(user_id, comparte_calendario, comparte_contactos)")
      .order("nombre"),
    "equipos",
  ) as Row[];
  const nombres = await nombresEmpleados(
    db,
    rows.flatMap((e) => ((e.equipo_miembros as Row[] | null) ?? []).map((m) => m.user_id as string)),
  );
  return rows.map((e) => ({
    id: e.id as string,
    nombre: e.nombre as string,
    miembros: ((e.equipo_miembros as Row[] | null) ?? [])
      .map((m) => ({
        user_id: m.user_id as string,
        nombre: nombres.get(m.user_id as string) ?? "Sin nombre",
        comparte_calendario: Boolean(m.comparte_calendario),
        comparte_contactos: Boolean(m.comparte_contactos),
      }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre)),
  }));
}

/** Solo los equipos de los que el empleado es miembro. */
export function misEquipos(equipos: Equipo[], userId: string): Equipo[] {
  return equipos.filter((e) => e.miembros.some((m) => m.user_id === userId));
}

/** Compañeros de equipo que comparten algo conmigo: id → nombre. */
export function companeros(equipos: Equipo[], userId: string, que: "calendario" | "contactos"): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const e of misEquipos(equipos, userId)) {
    for (const m of e.miembros) {
      if (m.user_id !== userId && (que === "calendario" ? m.comparte_calendario : m.comparte_contactos)) mapa.set(m.user_id, m.nombre);
    }
  }
  return mapa;
}

/**
 * Contactos que comparten los compañeros de equipo y que el empleado no tiene
 * ya entre los suyos. Una fila por persona, con de quién es.
 */
export async function listContactosDeEquipo(db: CrmClient, duenos: Map<string, string>, yaTengo: Set<string>): Promise<Relacion[]> {
  if (duenos.size === 0) return [];
  const rows = await todas<Row>(
    (desde, hasta) =>
      db
        .from("relaciones")
        .select(`empleado_id, ${RELACION_SELECT}`)
        .in("empleado_id", [...duenos.keys()])
        .neq("estado", "archivada")
        .order("created_at", { ascending: false })
        .order("id")
        .range(desde, hasta),
    "contactos del equipo",
  );
  const porPersona = new Map<string, Relacion & { duenos: string[] }>();
  for (const row of rows) {
    const r = mapRelacion(row);
    if (yaTengo.has(r.persona.id)) continue;
    const nombre = duenos.get(row.empleado_id as string) ?? "Tu equipo";
    const previa = porPersona.get(r.persona.id);
    if (previa) {
      if (!previa.duenos.includes(nombre)) previa.duenos.push(nombre);
    } else {
      porPersona.set(r.persona.id, { ...r, duenos: [nombre] });
    }
  }
  return [...porPersona.values()]
    .map(({ duenos: d, ...r }) => ({ ...r, de: d.sort().join(", ") }))
    .sort((a, b) => a.persona.nombre.localeCompare(b.persona.nombre));
}

/** La relación de un compañero con una persona que comparte conmigo (para abrir su ficha). */
export async function getRelacionCompartida(db: CrmClient, duenos: Map<string, string>, personaId: string): Promise<Relacion | null> {
  if (duenos.size === 0) return null;
  const rows = check(
    await db
      .from("relaciones")
      .select(`empleado_id, ${RELACION_SELECT}`)
      .eq("persona_id", personaId)
      .in("empleado_id", [...duenos.keys()])
      .neq("estado", "archivada")
      .order("created_at"),
    "relación compartida",
  ) as Row[];
  if (rows.length === 0) return null;
  const de = [...new Set(rows.map((r) => duenos.get(r.empleado_id as string) ?? "Tu equipo"))].sort().join(", ");
  return { ...mapRelacion(rows[0]!), de };
}

export async function listEtiquetas(db: CrmClient): Promise<Etiqueta[]> {
  const rows = check(
    await db.from("etiquetas").select("id, nombre, tipo, plazo_dias").order("nombre"),
    "etiquetas",
  ) as Etiqueta[];
  return rows;
}

/** Puntos del empleado, sumados en SQL (la API corta las listas a 1000 filas). */
export async function getPuntos(db: CrmClient) {
  const { data, error } = await db.rpc("mis_puntos");
  if (error) throw new Error(`mis_puntos: ${error.message}`);
  const r = data as { total: number; por_bono: number; importe_bono: number; bonos: { id: string; fecha: string; importe: number; estado: string }[] };
  const porBono = r.por_bono || 50;
  return {
    total: r.total,
    porBono,
    importeBono: r.importe_bono || 100,
    haciaSiguiente: ((r.total % porBono) + porBono) % porBono,
    bonos: r.bonos ?? [],
  };
}

/** Lo que pinta la cabecera en cada carga: pendientes del ritual y días con actividad (Madrid). */
export async function getCabecera(db: CrmClient): Promise<{ pendientes: number; dias_activos: string[] }> {
  const { data, error } = await db.rpc("cabecera");
  if (error) throw new Error(`cabecera: ${error.message}`);
  return data as { pendientes: number; dias_activos: string[] };
}

export interface BolsaItem {
  relacion_id: string;
  persona_id: string;
  persona_nombre: string;
  persona_email: string | null;
  empresa: string | null;
  estado: string;
  ultima_reunion: string | null;
  empleado_nombre: string;
}

export function listBolsa(db: CrmClient): Promise<BolsaItem[]> {
  return todas<BolsaItem>((desde, hasta) => db.rpc("bolsa_comun").range(desde, hasta), "bolsa_comun");
}

export async function listHitos(db: CrmClient): Promise<Hito[]> {
  return check(
    await db.from("hitos").select("*").order("fecha", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }),
    "hitos",
  ) as Hito[];
}

export async function getHito(db: CrmClient, id: string): Promise<Hito | null> {
  return check(await db.from("hitos").select("*").eq("id", id).maybeSingle(), "hito") as Hito | null;
}

export async function listHitoPersonas(db: CrmClient, hitoId: string): Promise<HitoPersona[]> {
  const rows = check(
    await db
      .from("hito_persona")
      .select(`hito_id, persona_id, estado, canal, incluida_por, contactado_por, fecha_contacto, zoho_estado, zoho_error, persona:personas!inner(${PERSONA_SELECT})`)
      .eq("hito_id", hitoId),
    "hito_persona",
  ) as Row[];
  return rows
    .map((r) => ({
      hito_id: r.hito_id as string,
      persona_id: r.persona_id as string,
      estado: r.estado as HitoPersona["estado"],
      canal: (r.canal as string | null) ?? null,
      incluida_por: (r.incluida_por as string | null) ?? null,
      contactado_por: (r.contactado_por as string | null) ?? null,
      fecha_contacto: (r.fecha_contacto as string | null) ?? null,
      zoho_estado: (r.zoho_estado as HitoPersona["zoho_estado"]) ?? null,
      zoho_error: (r.zoho_error as string | null) ?? null,
      persona: mapPersona(one<Row>(r.persona)!),
    }))
    .sort((a, b) => a.persona.nombre.localeCompare(b.persona.nombre));
}

/** Hitos en los que está una persona (visibles para el empleado). */
export async function listHitosDePersona(db: CrmClient, personaId: string) {
  const rows = check(
    await db
      .from("hito_persona")
      .select("estado, fecha_contacto, hito:hitos!inner(id, nombre, ambito, fecha)")
      .eq("persona_id", personaId),
    "hitos de persona",
  ) as Row[];
  return rows.map((r) => ({
    estado: r.estado as HitoPersona["estado"],
    fecha_contacto: (r.fecha_contacto as string | null) ?? null,
    hito: one<{ id: string; nombre: string; ambito: string; fecha: string | null }>(r.hito)!,
  }));
}

/** id → nombre de empleados (para «Contactado por X»). */
export async function nombresEmpleados(db: CrmClient, ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return new Map();
  const { data, error } = await db.rpc("empleados_display", { p_ids: unique });
  if (error) throw new Error(`empleados_display: ${error.message}`);
  return new Map(((data ?? []) as { id: string; nombre: string }[]).map((e) => [e.id, e.nombre]));
}

// ─── Gamificación y analíticas (migración 006) ──────────────────────────────

export interface StatsEmpleado {
  serie: { dia: string; contactados: number; clasificados: number; incluidos: number }[];
  dias_activos: { dia: string; n: number }[];
  canales: { canal: string; n: number }[];
  hitos: { id: string; nombre: string; incluidos: number; contactados: number }[];
  totales: TotalesActividad;
}

export interface StatsEquipo {
  ranking: { id: string; nombre: string; contactados: number; clasificados: number; incluidos: number; xp: number }[];
  semanal: { semana: string; contactados: number; clasificados: number }[];
  hitos: { id: string; nombre: string; incluidos: number; contactados: number }[];
}

export interface StatsBolsa {
  adopciones: { semana: string; n: number }[];
  adoptados_mes: number;
  mis_rescates: number;
}

/** Primer día (Madrid) de un rango de `dias` días que termina hoy. */
export function desdeDias(dias: number): string {
  const d = new Date(`${hoyMadrid()}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (dias - 1));
  return d.toISOString().slice(0, 10);
}

async function rpc<T>(db: CrmClient, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data as T;
}

export function getStatsEmpleado(db: CrmClient, desde: string, empleadoId?: string) {
  return rpc<StatsEmpleado>(db, "stats_empleado", { p_desde: desde, ...(empleadoId ? { p_empleado: empleadoId } : {}) });
}

export function getStatsEquipo(db: CrmClient, desde: string) {
  return rpc<StatsEquipo>(db, "stats_equipo", { p_desde: desde });
}

export function getMiPosicion(db: CrmClient, desde: string) {
  return rpc<{ posicion: number; total: number; xp: number }>(db, "mi_posicion", { p_desde: desde });
}

export function getStatsBolsa(db: CrmClient) {
  return rpc<StatsBolsa>(db, "stats_bolsa");
}

/** hito_id → totales y primeros nombres de los invitados visibles. */
export async function getHitosResumen(db: CrmClient) {
  const rows = await rpc<{ hito_id: string; total: number; contactados: number; nombres: string[] | null }[]>(db, "hitos_resumen");
  return new Map(
    (rows ?? []).map((r) => [r.hito_id, { total: Number(r.total), contactados: Number(r.contactados), nombres: r.nombres ?? [] }]),
  );
}

export interface HitoEvento {
  id: number;
  hito_id: string;
  persona_id: string;
  empleado_id: string | null;
  accion: "incluir" | "contactar" | "volver_pte" | "quitar";
  canal: string | null;
  created_at: string;
}

export async function listEventosHito(db: CrmClient, hitoId: string): Promise<HitoEvento[]> {
  return check(
    await db.from("hito_eventos").select("*").eq("hito_id", hitoId).order("created_at"),
    "hito_eventos",
  ) as HitoEvento[];
}

export async function listEventosDePersona(db: CrmClient, personaId: string) {
  const rows = check(
    await db
      .from("hito_eventos")
      .select("id, accion, canal, created_at, empleado_id, hito:hitos!inner(id, nombre)")
      .eq("persona_id", personaId)
      .order("created_at", { ascending: false })
      .limit(30),
    "eventos de persona",
  ) as Row[];
  return rows.map((r) => ({
    id: r.id as number,
    accion: r.accion as HitoEvento["accion"],
    canal: (r.canal as string | null) ?? null,
    created_at: r.created_at as string,
    empleado_id: (r.empleado_id as string | null) ?? null,
    hito: one<{ id: string; nombre: string }>(r.hito)!,
  }));
}

// ─── Agenda y notas (migración 010) ─────────────────────────────────────────

const REUNION_COLS = "id, fecha, fin, todo_el_dia, asunto, ubicacion, url_online, organizador, internos, cancelada, n_externos";
const NOTA_SELECT = "id, persona_id, reunion_id, autor_id, texto, created_at, updated_at, reunion:reuniones(id, asunto, fecha)";

function ordenEtiquetas(a: Etiqueta, b: Etiqueta) {
  return a.tipo === b.tipo ? a.nombre.localeCompare(b.nombre) : a.tipo === "general" ? -1 : 1;
}

/** Etiquetas de cada reunión (migración 011). La RLS oculta las personales ajenas. */
export async function etiquetasDeReuniones(db: CrmClient, reunionIds: string[]): Promise<Map<string, Etiqueta[]>> {
  const mapa = new Map<string, Etiqueta[]>();
  for (let i = 0; i < reunionIds.length; i += 150) {
    const rows = check(
      await db
        .from("etiquetas_reunion")
        .select("reunion_id, etiqueta:etiquetas(id, nombre, tipo, plazo_dias)")
        .in("reunion_id", reunionIds.slice(i, i + 150)),
      "etiquetas de reunión",
    ) as Row[];
    for (const r of rows) {
      const e = one<Etiqueta>(r.etiqueta);
      if (!e) continue;
      const id = r.reunion_id as string;
      mapa.set(id, [...(mapa.get(id) ?? []), e]);
    }
  }
  for (const lista of mapa.values()) lista.sort(ordenEtiquetas);
  return mapa;
}

/**
 * Las reuniones de un rango (RPC con RLS): las del calendario del empleado o,
 * con `equipo`, también las de los compañeros que comparten el suyo.
 */
export async function getAgenda(
  db: CrmClient,
  userId: string,
  desde: Date,
  hasta: Date,
  equipo?: { id: string; nombres: Map<string, string> } | null,
): Promise<ReunionAgenda[]> {
  const data =
    (await rpc<(ReunionAgenda & { de: string[] | null })[]>(db, "agenda", {
      p_desde: desde.toISOString(),
      p_hasta: hasta.toISOString(),
      p_equipo: equipo?.id ?? null,
    })) ?? [];
  const etiquetas = await etiquetasDeReuniones(db, data.map((r) => r.id));
  return data.map(({ de, ...r }) => ({
    ...r,
    mia: (de ?? []).includes(userId),
    calendarios: (de ?? [])
      .filter((id) => id !== userId)
      .map((id) => equipo?.nombres.get(id) ?? "Tu equipo")
      .sort(),
    n_notas: Number(r.n_notas),
    internos: r.internos ?? [],
    externos: r.externos ?? [],
    etiquetas: etiquetas.get(r.id) ?? [],
  }));
}

async function mapNotas(db: CrmClient, rows: Row[]): Promise<Nota[]> {
  const nombres = await nombresEmpleados(db, rows.map((r) => r.autor_id as string));
  return rows.map((r) => ({
    id: r.id as string,
    persona_id: (r.persona_id as string | null) ?? null,
    reunion_id: (r.reunion_id as string | null) ?? null,
    autor_id: (r.autor_id as string | null) ?? null,
    autor_nombre: nombres.get(r.autor_id as string) ?? "Alguien del equipo",
    texto: r.texto as string,
    created_at: r.created_at as string,
    updated_at: r.updated_at as string,
    reunion: one<{ id: string; asunto: string | null; fecha: string }>(r.reunion),
  }));
}

/** Histórico de notas de una persona (todas las que ve el empleado, de cualquier autor). */
export async function listNotasDePersona(db: CrmClient, personaId: string): Promise<Nota[]> {
  const rows = check(
    await db.from("notas").select(NOTA_SELECT).eq("persona_id", personaId).order("created_at", { ascending: false }),
    "notas",
  ) as Row[];
  return mapNotas(db, rows);
}

/** Una reunión con sus notas, sus asistentes externos y el histórico de notas de cada uno. */
export async function getReunionDetalle(
  db: CrmClient,
  userId: string,
  reunionId: string,
  /** Compañeros que comparten conmigo su calendario y sus contactos (id → nombre). */
  equipo: { calendario: Map<string, string>; contactos: Map<string, string> } = { calendario: new Map(), contactos: new Map() },
): Promise<ReunionDetalle | null> {
  const reunion = check(
    await db.from("reuniones").select(REUNION_COLS).eq("id", reunionId).maybeSingle(),
    "reunión",
  ) as Row | null;
  if (!reunion) return null;

  const asistentes = check(
    await db.from("asistentes").select(`persona:personas!inner(${PERSONA_SELECT})`).eq("reunion_id", reunionId),
    "asistentes",
  ) as Row[];
  const personas = asistentes.map((a) => mapPersona(one<Row>(a.persona)!)).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const ids = personas.map((p) => p.id);

  const [etiquetas, relacionesTodas, enCalendarios, notasRows] = await Promise.all([
    etiquetasDeReuniones(db, [reunionId]),
    ids.length
      ? (check(
          await db
            .from("relaciones")
            .select("id, persona_id, estado, empleado_id")
            .in("empleado_id", [userId, ...equipo.contactos.keys()])
            .in("persona_id", ids),
          "relaciones",
        ) as Row[])
      : [],
    check(await db.from("reunion_empleados").select("empleado_id").eq("reunion_id", reunionId), "calendarios") as Row[],
    check(
      await db
        .from("notas")
        .select(NOTA_SELECT)
        .or(ids.length ? `reunion_id.eq.${reunionId},persona_id.in.(${ids.join(",")})` : `reunion_id.eq.${reunionId}`)
        .order("created_at", { ascending: false }),
      "notas",
    ) as Row[],
  ]);
  const notas = await mapNotas(db, notasRows);
  const relaciones = relacionesTodas.filter((r) => r.empleado_id === userId);
  const relPorPersona = new Map(relaciones.map((r) => [r.persona_id as string, { id: r.id as string, estado: r.estado as EstadoRelacion }]));
  const dePorPersona = new Map<string, string[]>();
  for (const r of relacionesTodas) {
    if (r.empleado_id === userId || r.estado === "archivada") continue;
    const id = r.persona_id as string;
    dePorPersona.set(id, [...(dePorPersona.get(id) ?? []), equipo.contactos.get(r.empleado_id as string) ?? "Tu equipo"]);
  }
  const calendarioDe = enCalendarios.map((c) => c.empleado_id as string);

  const lista: AsistenteReunion[] = personas.map((p) => ({
    persona: p,
    relacion: relPorPersona.get(p.id) ?? null,
    de: relPorPersona.has(p.id) ? null : (dePorPersona.get(p.id)?.sort().join(", ") ?? null),
    notas: notas.filter((n) => n.persona_id === p.id),
  }));

  return {
    id: reunion.id as string,
    fecha: reunion.fecha as string,
    fin: (reunion.fin as string | null) ?? null,
    todo_el_dia: Boolean(reunion.todo_el_dia),
    asunto: (reunion.asunto as string | null) ?? null,
    ubicacion: (reunion.ubicacion as string | null) ?? null,
    url_online: (reunion.url_online as string | null) ?? null,
    organizador: (reunion.organizador as Contacto | null) ?? null,
    internos: (reunion.internos as Contacto[] | null) ?? [],
    cancelada: Boolean(reunion.cancelada),
    n_externos: Number(reunion.n_externos ?? 0),
    etiquetas: etiquetas.get(reunionId) ?? [],
    mia: calendarioDe.includes(userId),
    calendarios: calendarioDe
      .filter((id) => equipo.calendario.has(id))
      .map((id) => equipo.calendario.get(id)!)
      .sort(),
    notas: notas.filter((n) => n.persona_id === null && n.reunion_id === reunionId),
    asistentes: lista,
  };
}

/** Reuniones con una persona, con los demás asistentes y las notas de cada reunión. */
export async function listReunionesDePersona(db: CrmClient, personaId: string): Promise<ReunionDePersona[]> {
  const rows = check(
    await db
      .from("asistentes")
      .select(`reunion:reuniones!inner(${REUNION_COLS}, asistentes(persona:personas(id, nombre)))`)
      .eq("persona_id", personaId),
    "reuniones",
  ) as Row[];
  const reuniones = rows.map((r) => one<Row>(r.reunion)!).filter(Boolean);
  const ids = reuniones.map((r) => r.id as string);
  // Las notas de cada reunión y las que se tomaron sobre esta persona en ella.
  const [notas, etiquetas] = await Promise.all([
    ids.length
      ? mapNotas(
          db,
          check(
            await db
              .from("notas")
              .select(NOTA_SELECT)
              .in("reunion_id", ids)
              .or(`persona_id.is.null,persona_id.eq.${personaId}`)
              .order("created_at"),
            "notas de reunión",
          ) as Row[],
        )
      : ([] as Nota[]),
    etiquetasDeReuniones(db, ids),
  ]);

  return reuniones
    .map((r) => ({
      id: r.id as string,
      fecha: r.fecha as string,
      fin: (r.fin as string | null) ?? null,
      todo_el_dia: Boolean(r.todo_el_dia),
      asunto: (r.asunto as string | null) ?? null,
      ubicacion: (r.ubicacion as string | null) ?? null,
      url_online: (r.url_online as string | null) ?? null,
      organizador: (r.organizador as Contacto | null) ?? null,
      internos: (r.internos as Contacto[] | null) ?? [],
      cancelada: Boolean(r.cancelada),
      otros: ((r.asistentes as Row[] | null) ?? [])
        .map((a) => one<{ id: string; nombre: string }>(a.persona))
        .filter((p): p is { id: string; nombre: string } => p !== null && p.id !== personaId)
        .sort((a, b) => a.nombre.localeCompare(b.nombre)),
      notas: notas.filter((n) => n.reunion_id === r.id),
      etiquetas: etiquetas.get(r.id as string) ?? [],
    }))
    .sort((a, b) => b.fecha.localeCompare(a.fecha));
}

/** Umbral de externos a partir del cual una reunión es un evento multitudinario. */
export async function umbralEvento(db: CrmClient): Promise<number> {
  const { data } = await db.from("config").select("valor").eq("clave", "evento_umbral_externos").maybeSingle();
  return Number(data?.valor ?? 15) || 15;
}

/** Cuántos pendientes muestra la bandeja de una vez (los más recientes). */
const BANDEJA_MAX = 300;

/**
 * Bandeja «Por clasificar»: las relaciones nuevas del empleado agrupadas por su
 * reunión más reciente (las altas manuales y de la bolsa, sin reunión, al final).
 */
export async function bandejaPorClasificar(db: CrmClient, userId: string): Promise<{ grupos: GrupoPendiente[]; total: number }> {
  const rows = await todas<Row>(
    (desde, hasta) =>
      db
        .from("relaciones")
        .select(RELACION_SELECT)
        .eq("empleado_id", userId)
        .eq("estado", "nueva")
        .order("ultima_reunion", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(desde, hasta),
    "pendientes",
  );
  const total = rows.length;
  const nuevas = rows.slice(0, BANDEJA_MAX).map(mapRelacion);
  if (nuevas.length === 0) return { grupos: [], total };

  type R = { id: string; asunto: string | null; fecha: string; n_externos: number };
  const ultima = new Map<string, R>();
  const ids = nuevas.map((r) => r.persona.id);
  for (let i = 0; i < ids.length; i += 150) {
    const lote = check(
      await db
        .from("asistentes")
        .select("persona_id, reunion:reuniones!inner(id, asunto, fecha, n_externos)")
        .in("persona_id", ids.slice(i, i + 150)),
      "reuniones de pendientes",
    ) as Row[];
    for (const r of lote) {
      const reunion = one<R>(r.reunion);
      if (!reunion) continue;
      const actual = ultima.get(r.persona_id as string);
      if (!actual || reunion.fecha > actual.fecha) ultima.set(r.persona_id as string, reunion);
    }
  }

  const umbral = await umbralEvento(db);
  const grupos = new Map<string, GrupoPendiente>();
  for (const rel of nuevas) {
    const reunion = ultima.get(rel.persona.id) ?? null;
    const clave = reunion?.id ?? "sin-reunion";
    const g = grupos.get(clave) ?? { reunion, relaciones: [], grande: (reunion?.n_externos ?? 0) > umbral };
    g.relaciones.push(rel);
    grupos.set(clave, g);
  }
  const lista = [...grupos.values()].sort((a, b) => {
    if (!a.reunion) return 1;
    if (!b.reunion) return -1;
    return b.reunion.fecha.localeCompare(a.reunion.fecha);
  });
  return { grupos: lista, total };
}
