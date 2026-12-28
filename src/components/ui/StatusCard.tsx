import type { ReactNode } from "react";

import { Icon, type IconName } from "@/components/ui/Icon";

const TONOS = {
  paper: { caja: "bg-card border-ink/[0.06]", icono: "bg-linen text-icam-900", titulo: "text-text-muted", estado: "text-ink", detalle: "text-text-muted" },
  linen: { caja: "bg-linen border-transparent", icono: "bg-white/70 text-icam-900", titulo: "text-text-muted", estado: "text-ink", detalle: "text-text-muted" },
  night: { caja: "bg-icam-900 border-transparent", icono: "bg-cream/10 text-icam-gold", titulo: "text-icam-gold", estado: "text-cream", detalle: "text-cream/75" },
} as const;

/**
 * El estado en una frase y la acción al lado (como en el inicio de Impar Team).
 * `status` es la frase; una cifra dentro de `<b>` se pinta grande.
 */
export function StatusCard({
  icon,
  title,
  status,
  detail,
  children,
  actions,
  tone = "paper",
}: {
  icon: IconName;
  title: string;
  status: ReactNode;
  detail?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  tone?: keyof typeof TONOS;
}) {
  const t = TONOS[tone];
  return (
    <article className={`flex h-full flex-col gap-3 rounded-lg border p-5 shadow-card sm:p-6 ${t.caja}`}>
      <header className="flex items-center gap-2.5">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${t.icono}`} aria-hidden="true">
          <Icon name={icon} className="h-[18px] w-[18px]" />
        </span>
        <h3 className={`text-xs font-bold uppercase tracking-[0.1em] ${t.titulo}`}>{title}</h3>
      </header>
      <p className={`font-serif text-2xl leading-tight [&_b]:mr-1 [&_b]:text-4xl [&_b]:font-normal [&_b]:tabular-nums ${t.estado} ${tone === "night" ? "" : "[&_b]:text-icam-900"}`}>
        {status}
      </p>
      {detail ? <p className={`text-sm leading-snug ${t.detalle}`}>{detail}</p> : null}
      {children}
      {actions ? <div className="mt-auto flex flex-col gap-2 pt-2">{actions}</div> : null}
    </article>
  );
}
