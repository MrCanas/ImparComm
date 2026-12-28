import type { ReactNode } from "react";

const TONOS = {
  info: "border-l-icam-gold text-text-body",
  ok: "border-l-ok text-text-body",
  danger: "border-l-danger text-danger",
} as const;

/** Aviso con borde lateral: qué pasa y, si hace falta, qué hacer. */
export function Notice({ tone = "info", children, className = "" }: { tone?: keyof typeof TONOS; children: ReactNode; className?: string }) {
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={`rounded-[3px] border border-l-2 border-ink/12 bg-card px-4 py-3 text-sm ${TONOS[tone]} ${className}`}>
      {children}
    </div>
  );
}
