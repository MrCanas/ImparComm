import Link from "next/link";
import type { ReactNode } from "react";

export interface Opcion<K extends string> {
  key: K;
  label: ReactNode;
  /** Contador a la derecha de la etiqueta. */
  count?: number;
  /** Con `href` la opción es un enlace; sin él, un botón que llama a `onChange`. */
  href?: string;
}

/**
 * Selector de vista o filtro: una sola fila, la opción activa en azul.
 * En pantallas estrechas se desplaza en horizontal.
 */
export function Segmented<K extends string>({
  options,
  value,
  onChange,
  label,
  className = "",
}: {
  options: readonly Opcion<K>[];
  value: K;
  onChange?: (key: K) => void;
  label: string;
  className?: string;
}) {
  return (
    <div className={`-mx-3 overflow-x-auto no-scrollbar px-3 sm:mx-0 sm:px-0 ${className}`}>
      <div className="inline-flex gap-0.5 rounded-full border border-ink/12 bg-white p-[3px]" role="tablist" aria-label={label}>
        {options.map((o) => {
          const activa = o.key === value;
          const clases = `inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-bold transition ${
            activa ? "bg-icam-900 text-cream" : "text-text-muted hover:text-ink"
          }`;
          const contenido = (
            <>
              {o.label}
              {o.count !== undefined ? <span className={`tabular-nums font-normal ${activa ? "text-cream/70" : "text-text-muted/80"}`}>{o.count}</span> : null}
            </>
          );
          return o.href ? (
            <Link key={o.key} href={o.href} role="tab" aria-selected={activa} aria-current={activa ? "page" : undefined} className={clases}>
              {contenido}
            </Link>
          ) : (
            <button key={o.key} type="button" role="tab" aria-selected={activa} className={clases} onClick={() => onChange?.(o.key)}>
              {contenido}
            </button>
          );
        })}
      </div>
    </div>
  );
}
