import type { ReactNode } from "react";

/**
 * Cabecera de pantalla: rótulo, titular en Baskerville (con una palabra en
 * itálica opcional), una entradilla que dice para qué sirve la pantalla y,
 * a la derecha, la acción principal.
 */
export function PageHeader({
  title,
  em,
  eyebrow,
  subtitle,
  actions,
}: {
  title: string;
  /** Palabra final en itálica azul, al estilo de Impar Team. */
  em?: string;
  eyebrow?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 space-y-2">
        {eyebrow ? <p className="rotulo rotulo-marca">{eyebrow}</p> : null}
        <h1 className="titular titular-pagina">
          {title}
          {em ? <em> {em}</em> : null}
        </h1>
        {subtitle ? <p className="max-w-[62ch] text-[15px] text-text-muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-dashed border-ink/15 bg-card/70 px-5 py-10 text-center">
      <p className="font-serif text-lg italic text-text-body">{title}</p>
      {children ? <p className="mx-auto mt-1.5 max-w-md text-sm text-text-muted">{children}</p> : null}
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}

/** Rótulo de bloque (dentro de tarjetas y paneles). */
export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <h2 className="rotulo">{children}</h2>
      {aside}
    </div>
  );
}

/** Titular de sección de página, con descripción de una línea. */
export function Seccion({
  title,
  em,
  description,
  aside,
  children,
  id,
}: {
  title: string;
  em?: string;
  description?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section aria-labelledby={id} className="mt-10 first:mt-0 sm:mt-14">
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <h2 id={id} className="titular titular-seccion">
            {title}
            {em ? <em>{em}</em> : null}
          </h2>
          {description ? <p className="mt-1 text-sm text-text-muted">{description}</p> : null}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}
