import type { ReactNode } from "react";

export type BadgeTone = "navy" | "gold" | "muted" | "green" | "red" | "outline";

const TONES: Record<BadgeTone, string> = {
  navy: "bg-icam-900/10 text-icam-900",
  gold: "bg-icam-gold/15 text-icam-gold-hover",
  muted: "bg-linen text-text-muted",
  green: "bg-ok-soft text-ok",
  red: "bg-danger-soft text-danger",
  outline: "border border-dashed border-icam-gold/60 text-icam-gold-hover",
};

export function Badge({ tone = "navy", children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1 truncate rounded-full px-2.5 py-0.5 text-[11px] font-bold tracking-[0.04em] ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}

/** Las tres categorías de un contacto, con el mismo nombre en toda la app. */
export const ESTADO_RELACION: Record<string, { label: string; tone: BadgeTone }> = {
  nueva: { label: "Por clasificar", tone: "gold" },
  clasificada: { label: "Clasificado", tone: "navy" },
  archivada: { label: "Archivado", tone: "muted" },
};

export function EstadoChip({ estado }: { estado: string | null | undefined }) {
  if (!estado) return null;
  const e = ESTADO_RELACION[estado];
  return e ? <Badge tone={e.tone}>{e.label}</Badge> : null;
}
