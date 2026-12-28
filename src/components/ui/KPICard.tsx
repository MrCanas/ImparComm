import { AnimatedNumber } from "@/components/fx/AnimatedNumber";

interface KPICardProps {
  title: string;
  /** Un número se anima contando hasta su valor. */
  value: string | number;
  subtitle: string;
  highlight?: boolean;
  /**
   * Convierte la tarjeta en un botón que abre el detalle de la cifra.
   *
   * Opcional a propósito: la mayoría de los KPI del portal no llevan a ninguna
   * parte y un `<button>` que no hace nada es peor que un `<article>`. Cuando sí
   * llevan —Inversores— importa que sea un botón de verdad y no un `div` con
   * `onClick`: las marcas SVG de Recharts no son alcanzables con teclado, así
   * que esta tarjeta acaba siendo el camino corto para quien no usa ratón.
   */
  onClick?: () => void;
  /** Qué se abre al pulsar. Va al `aria-label`, porque «12» no dice nada solo. */
  actionLabel?: string;
}

export function KPICard({
  title,
  value,
  subtitle,
  highlight = false,
  onClick,
  actionLabel,
}: KPICardProps) {
  const contenido = (
    <>
      <div className="p-4 sm:p-5 min-w-0">
        <p className={`rotulo ${highlight ? "!text-icam-gold-hover" : ""}`}>{title}</p>
        <p className="cifra mt-3 text-3xl sm:text-4xl break-words hyphens-auto">
          {typeof value === "number" ? <AnimatedNumber value={value} /> : value}
        </p>
        <p className="mt-2 text-[13px] text-text-muted leading-snug">{subtitle}</p>
      </div>
    </>
  );

  const clases = "fx-lift bg-card rounded-lg border border-ink/[0.06] shadow-card overflow-hidden min-w-0";

  if (!onClick) return <article className={clases}>{contenido}</article>;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={actionLabel ?? `${title}: ${value}`}
      className={`${clases} w-full text-left transition hover:border-icam-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-icam-900`}
    >
      {contenido}
    </button>
  );
}
