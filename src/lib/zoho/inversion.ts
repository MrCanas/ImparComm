/**
 * Inversión de un contacto, leída en vivo de Zoho (nada se guarda en Supabase):
 *
 *   Contacts ─ Inversi_n_vs_Contactos ─ Cuentas_de_Inversi_n
 *                                         ├─ Inversi_n_vs_Promoci_n (suscripciones) ─ Promociones
 *                                         └─ Aportes_Repartos (movimientos)
 *
 * Quien llama comprueba antes el permiso (`canSeeInversion`). Los campos se piden
 * uno a uno a propósito: la cuenta tiene también DNI, dirección y cuenta bancaria.
 */
import { zohoApi } from "@/lib/zoho/client";

interface Ref {
  id: string;
  name?: string;
}

export interface VinculoZoho {
  Cuentas_de_Inversi_n: Ref | null;
  Contacto_principal?: boolean;
  Contacto_secundario?: boolean;
  Representante_legal?: boolean;
  Abogado?: boolean;
  Intermediario?: boolean;
}
export interface CuentaZoho {
  id: string;
  Name: string | null;
  Tipo_de_cuenta: string | null;
}
export interface SuscripcionZoho {
  id: string;
  Promociones_Invertidas_linking: Ref | null;
  Promociones_Invertidas_2: Ref | null;
  Capital_Invertido: number | null;
  Fecha: string | null;
  Status: string | null;
}
export interface MovimientoZoho {
  id: string;
  Cuenta_de_inversi_n: Ref | null;
  Promoci_n: Ref | null;
  Monto: number | null;
  Fecha: string | null;
  Tipo_de_movimiento: string | null;
}
export interface PromocionZoho {
  id: string;
  Name: string | null;
  C_digo_de_Promoci_n: string | null;
  Estado_Ventas: string | null;
  Avance_general: number | null;
  TIR_estimada: number | null;
}

export interface DatosInversion {
  vinculos: VinculoZoho[];
  cuentas: CuentaZoho[];
  suscripciones: SuscripcionZoho[];
  movimientos: MovimientoZoho[];
  promociones: PromocionZoho[];
}

export interface Cifras {
  suscrito: number;
  aportado: number;
  devuelto: number;
  beneficios: number;
}

export interface SuscripcionResumen extends Cifras {
  id: string;
  proyecto: string;
  codigo: string | null;
  fecha: string | null;
  /** Null si es firme; si no, la fase de Zoho («Por contactar», «LOI + Pack Inversor»…). */
  enNegociacion: string | null;
  situacion: string | null;
  avance: number | null;
  tir: number | null;
}

export interface CuentaResumen extends Cifras {
  id: string;
  nombre: string;
  tipo: string | null;
  roles: string[];
  /** false: la lleva como intermediario o abogado, y no suma en las cifras del contacto. */
  propia: boolean;
  suscripciones: SuscripcionResumen[];
}

export interface MovimientoResumen {
  id: string;
  fecha: string | null;
  tipo: string;
  monto: number;
  proyecto: string | null;
  cuenta: string;
}

export interface ResumenInversion {
  /** Suma de las cuentas propias. */
  totales: Cifras;
  propias: CuentaResumen[];
  ajenas: CuentaResumen[];
  /** Últimos movimientos de las cuentas propias, del más reciente al más antiguo. */
  movimientos: MovimientoResumen[];
}

/** Qué cifra suma cada tipo de movimiento. Lo que no está aquí se lista pero no suma. */
const TIPO_MOVIMIENTO: Record<string, "aportado" | "devuelto" | "beneficios"> = {
  "Aporte de capital": "aportado",
  "Reparto de capital": "devuelto",
  "Reducción de capital con CDI": "devuelto",
  "Reducción de capital sin CDI": "devuelto",
  "Reparto de beneficios": "beneficios",
  "Reparto de dividendo": "beneficios",
  "Pago de intereses": "beneficios",
};

/** Zoho muestra «-None-» como opción vacía de las listas. */
function opcion(v: string | null | undefined): string | null {
  const t = v?.trim();
  return t && t !== "-None-" ? t : null;
}

function cifras(suscripciones: { firme: boolean; capital: number }[], movimientos: MovimientoZoho[]): Cifras {
  const total: Cifras = { suscrito: 0, aportado: 0, devuelto: 0, beneficios: 0 };
  for (const s of suscripciones) if (s.firme) total.suscrito += s.capital;
  for (const m of movimientos) {
    const cifra = TIPO_MOVIMIENTO[m.Tipo_de_movimiento ?? ""];
    if (cifra) total[cifra] += m.Monto ?? 0;
  }
  return total;
}

export function resumirInversion(d: DatosInversion): ResumenInversion {
  const promociones = new Map(d.promociones.map((p) => [p.id, p]));
  const cuentas = new Map(d.cuentas.map((c) => [c.id, c]));
  const nombreProyecto = (ref: Ref | null) => {
    if (!ref) return null;
    const p = promociones.get(ref.id);
    return p?.C_digo_de_Promoci_n || p?.Name || ref.name || null;
  };

  // El mismo contacto puede tener dos vínculos con una cuenta: se juntan sus roles.
  const roles = new Map<string, Set<string>>();
  for (const v of d.vinculos) {
    const id = v.Cuentas_de_Inversi_n?.id;
    if (!id) continue;
    const r = roles.get(id) ?? new Set<string>();
    if (v.Contacto_principal) r.add("Principal");
    if (v.Contacto_secundario) r.add("Secundario");
    if (v.Representante_legal) r.add("Representante legal");
    if (v.Intermediario) r.add("Intermediario");
    if (v.Abogado) r.add("Abogado");
    roles.set(id, r);
  }

  const resumen: CuentaResumen[] = [...roles].map(([id, r]) => {
    const movs = d.movimientos.filter((m) => m.Cuenta_de_inversi_n?.id === id);
    const subs = d.suscripciones.filter((s) => s.Promociones_Invertidas_linking?.id === id);
    const firme = (s: SuscripcionZoho) => {
      const estado = opcion(s.Status);
      return estado === null || estado === "Ganado";
    };
    const vistos = new Set<string>();
    const suscripciones = subs.map((s): SuscripcionResumen => {
      const promo = s.Promociones_Invertidas_2 ? promociones.get(s.Promociones_Invertidas_2.id) : undefined;
      // Con dos suscripciones al mismo proyecto, sus movimientos se cuentan en la primera.
      const promoId = s.Promociones_Invertidas_2?.id;
      const movsProyecto = promoId && !vistos.has(promoId) ? movs.filter((m) => m.Promoci_n?.id === promoId) : [];
      if (promoId) vistos.add(promoId);
      const capital = s.Capital_Invertido ?? 0;
      return {
        ...cifras([], movsProyecto),
        suscrito: capital,
        id: s.id,
        proyecto: nombreProyecto(s.Promociones_Invertidas_2) ?? "Sin proyecto",
        codigo: promo?.Name ?? null,
        fecha: s.Fecha,
        enNegociacion: firme(s) ? null : opcion(s.Status),
        situacion: opcion(promo?.Estado_Ventas),
        avance: promo?.Avance_general ?? null,
        tir: promo?.TIR_estimada ?? null,
      };
    });
    suscripciones.sort(
      (a, b) =>
        Number(a.situacion === "Culminado") - Number(b.situacion === "Culminado") ||
        (b.fecha ?? "").localeCompare(a.fecha ?? "") ||
        b.suscrito - a.suscrito,
    );
    const cuenta = cuentas.get(id);
    return {
      ...cifras(subs.map((s) => ({ firme: firme(s), capital: s.Capital_Invertido ?? 0 })), movs),
      id,
      nombre: cuenta?.Name || d.vinculos.find((v) => v.Cuentas_de_Inversi_n?.id === id)?.Cuentas_de_Inversi_n?.name || "Cuenta sin nombre",
      tipo: opcion(cuenta?.Tipo_de_cuenta),
      roles: [...r],
      propia: !r.has("Intermediario") && !r.has("Abogado"),
      suscripciones,
    };
  });
  resumen.sort((a, b) => b.suscrito - a.suscrito || a.nombre.localeCompare(b.nombre));

  const propias = resumen.filter((c) => c.propia);
  const nombres = new Map(propias.map((c) => [c.id, c.nombre]));
  const totales: Cifras = { suscrito: 0, aportado: 0, devuelto: 0, beneficios: 0 };
  for (const c of propias) for (const k of Object.keys(totales) as (keyof Cifras)[]) totales[k] += c[k];

  return {
    totales,
    propias,
    ajenas: resumen.filter((c) => !c.propia),
    movimientos: d.movimientos
      .filter((m) => m.Cuenta_de_inversi_n && nombres.has(m.Cuenta_de_inversi_n.id))
      .sort((a, b) => (b.Fecha ?? "").localeCompare(a.Fecha ?? ""))
      .map((m) => ({
        id: m.id,
        fecha: m.Fecha,
        tipo: opcion(m.Tipo_de_movimiento) ?? "Movimiento",
        monto: m.Monto ?? 0,
        proyecto: nombreProyecto(m.Promoci_n),
        cuenta: nombres.get(m.Cuenta_de_inversi_n!.id)!,
      })),
  };
}

// ─── Lectura ─────────────────────────────────────────────────────────────────

/** Zoho limita los valores de un `in`; 50 deja margen. */
const LOTE = 50;

function lotes<T>(items: T[]): T[][] {
  return Array.from({ length: Math.ceil(items.length / LOTE) }, (_, i) => items.slice(i * LOTE, (i + 1) * LOTE));
}

async function buscar<T>(modulo: string, criterio: string, campos: string): Promise<T[]> {
  const filas: T[] = [];
  for (let page = 1; ; page += 1) {
    const q = new URLSearchParams({ criteria: criterio, fields: campos, per_page: "200", page: String(page) });
    const r = await zohoApi<{ data?: T[]; info?: { more_records?: boolean } }>(`/${modulo}/search?${q}`);
    filas.push(...(r.data ?? []));
    if (!r.info?.more_records) return filas;
  }
}

async function porIds<T>(modulo: string, ids: string[], campos: string): Promise<T[]> {
  const r = await Promise.all(
    lotes(ids).map((l) => zohoApi<{ data?: T[] }>(`/${modulo}?${new URLSearchParams({ ids: l.join(","), fields: campos })}`)),
  );
  return r.flatMap((x) => x.data ?? []);
}

/** Null si el contacto no está en ninguna cuenta de inversión. */
export async function leerInversion(zohoId: string): Promise<ResumenInversion | null> {
  if (!/^\d+$/.test(zohoId)) throw new Error("Identificador de Zoho no válido");
  const vinculos = await buscar<VinculoZoho>(
    "Inversi_n_vs_Contactos",
    `(Contactos_asociados:equals:${zohoId})`,
    "Cuentas_de_Inversi_n,Contacto_principal,Contacto_secundario,Representante_legal,Abogado,Intermediario",
  );
  const cuentaIds = [...new Set(vinculos.flatMap((v) => (v.Cuentas_de_Inversi_n ? [v.Cuentas_de_Inversi_n.id] : [])))];
  if (cuentaIds.length === 0) return null;

  const [cuentas, suscripciones, movimientos] = await Promise.all([
    porIds<CuentaZoho>("Cuentas_de_Inversi_n", cuentaIds, "Name,Tipo_de_cuenta"),
    Promise.all(
      lotes(cuentaIds).map((l) =>
        buscar<SuscripcionZoho>(
          "Inversi_n_vs_Promoci_n",
          `(Promociones_Invertidas_linking:in:${l.join(",")})`,
          "Promociones_Invertidas_linking,Promociones_Invertidas_2,Capital_Invertido,Fecha,Status",
        ),
      ),
    ).then((r) => r.flat()),
    Promise.all(
      lotes(cuentaIds).map((l) =>
        buscar<MovimientoZoho>(
          "Aportes_Repartos",
          `(Cuenta_de_inversi_n:in:${l.join(",")})`,
          "Cuenta_de_inversi_n,Promoci_n,Monto,Fecha,Tipo_de_movimiento",
        ),
      ),
    ).then((r) => r.flat()),
  ]);

  const promoIds = new Set<string>();
  for (const s of suscripciones) if (s.Promociones_Invertidas_2) promoIds.add(s.Promociones_Invertidas_2.id);
  for (const m of movimientos) if (m.Promoci_n) promoIds.add(m.Promoci_n.id);
  const promociones = await porIds<PromocionZoho>(
    "Promociones",
    [...promoIds],
    "Name,C_digo_de_Promoci_n,Estado_Ventas,Avance_general,TIR_estimada",
  );
  return resumirInversion({ vinculos, cuentas, suscripciones, movimientos, promociones });
}
