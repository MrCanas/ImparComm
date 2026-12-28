export type EstadoRelacion = "nueva" | "clasificada" | "archivada";
export type TipoEtiqueta = "general" | "personal";
export type Ambito = "general" | "personal";
export type EstadoHito = "pte" | "contactado";

export interface Etiqueta {
  id: string;
  nombre: string;
  tipo: TipoEtiqueta;
  plazo_dias: number;
}

export interface Persona {
  id: string;
  nombre: string;
  email: string | null;
  telefono: string | null;
  cargo: string | null;
  zoho_id: string | null;
  empresa: { id: string; nombre: string } | null;
  etiquetas: Etiqueta[];
}

export interface Relacion {
  id: string;
  estado: EstadoRelacion;
  notas: string | null;
  ultima_reunion: string | null;
  proximo_recordatorio: string | null;
  origen: "calendario" | "manual" | "bolsa";
  created_at: string;
  persona: Persona;
  /** Solo en contactos compartidos por el equipo: de quién es (nombres). */
  de?: string;
}

/** Equipo: sus miembros y lo que cada uno comparte con los demás. */
export interface Equipo {
  id: string;
  nombre: string;
  miembros: { user_id: string; nombre: string; comparte_calendario: boolean; comparte_contactos: boolean }[];
}

export interface Hito {
  id: string;
  nombre: string;
  tipo: string | null;
  ambito: Ambito;
  abierto_por: string;
  etiquetas_filtro: string[];
  fecha: string | null;
  zoho_campaign_id: string | null;
  created_at: string;
}

export interface HitoPersona {
  hito_id: string;
  persona_id: string;
  estado: EstadoHito;
  canal: string | null;
  incluida_por: string | null;
  contactado_por: string | null;
  fecha_contacto: string | null;
  zoho_estado: "ok" | "error" | "desactivado" | null;
  zoho_error: string | null;
  persona: Persona;
}

/** Rangos de días del selector de Analíticas. Vive aquí (módulo compartido) porque
 *  una constante exportada desde un archivo «use client» llega al servidor como
 *  referencia de cliente, no como array. */
export const RANGOS_ANALITICAS = [7, 30, 90] as const;

export const CANALES = ["Email", "Teléfono", "WhatsApp", "En persona", "LinkedIn", "Otro"] as const;

export const TIPOS_HITO = [
  "Levantamiento de capital",
  "Evento",
  "Comercialización",
  "Newsletter / informe",
  "Relación",
  "Otro",
] as const;

// ─── Agenda y notas (migración 010) ─────────────────────────────────────────

export interface Contacto {
  nombre: string;
  email: string;
}

/** Reunión tal y como la pinta la Agenda. */
export interface ReunionAgenda {
  id: string;
  fecha: string;
  fin: string | null;
  todo_el_dia: boolean;
  asunto: string | null;
  ubicacion: string | null;
  url_online: string | null;
  organizador: Contacto | null;
  internos: Contacto[];
  cancelada: boolean;
  n_externos: number;
  soy_organizador: boolean;
  n_notas: number;
  /** Etiquetas con las que se ha clasificado la reunión. */
  etiquetas: Etiqueta[];
  /** ¿Está en mi calendario? */
  mia: boolean;
  /** Compañeros de equipo en cuyo calendario está (nombres). */
  calendarios: string[];
  /** Externos que el empleado ve, con el estado de SU relación (null si no la tiene). */
  externos: { persona_id: string; nombre: string; estado: EstadoRelacion | null }[];
}

export interface Nota {
  id: string;
  persona_id: string | null;
  reunion_id: string | null;
  autor_id: string | null;
  autor_nombre: string;
  texto: string;
  created_at: string;
  updated_at: string;
  reunion: { id: string; asunto: string | null; fecha: string } | null;
}

export interface AsistenteReunion {
  persona: Persona;
  relacion: { id: string; estado: EstadoRelacion } | null;
  /** Sin relación propia: compañero que comparte este contacto (se puede abrir su ficha). */
  de: string | null;
  notas: Nota[];
}

export interface ReunionDetalle extends Omit<ReunionAgenda, "externos" | "soy_organizador" | "n_notas"> {
  notas: Nota[];
  asistentes: AsistenteReunion[];
}

/** Reunión en la ficha de una persona. */
export interface ReunionDePersona {
  id: string;
  fecha: string;
  fin: string | null;
  todo_el_dia: boolean;
  asunto: string | null;
  ubicacion: string | null;
  url_online: string | null;
  organizador: Contacto | null;
  internos: Contacto[];
  cancelada: boolean;
  otros: { id: string; nombre: string }[];
  /** Notas de la reunión y las tomadas sobre esta persona en ella. */
  notas: Nota[];
  etiquetas: Etiqueta[];
}

/** Bandeja «Por clasificar»: los pendientes agrupados por su reunión más reciente. */
export interface GrupoPendiente {
  reunion: { id: string; asunto: string | null; fecha: string; n_externos: number } | null;
  relaciones: Relacion[];
  /** Reunión multitudinaria (más externos que `evento_umbral_externos`). */
  grande: boolean;
}
