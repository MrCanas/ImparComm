/**
 * Recetas compartidas con el aspecto de Impar Team: botones sólidos en
 * mayúsculas (el principal, siempre azul), campos con línea fina y tarjetas
 * de papel con sombra suave. Alturas mínimas de 44px para pulsar con el dedo.
 */

const btnBase =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-[3px] border px-5 text-xs font-bold uppercase tracking-[0.14em] transition active:scale-[0.985] focus:outline-none focus-visible:ring-2 focus-visible:ring-icam-900/40 disabled:cursor-not-allowed disabled:opacity-60";

export const btn = {
  primary: `${btnBase} border-icam-900 bg-icam-900 text-cream hover:border-icam-800 hover:bg-icam-800`,
  gold: `${btnBase} border-icam-gold bg-icam-gold text-white hover:border-icam-gold-hover hover:bg-icam-gold-hover`,
  secondary: `${btnBase} border-icam-gold bg-cream text-ink hover:border-ink`,
  ghost: `${btnBase} border-transparent text-ink hover:bg-cream/70`,
  danger: `${btnBase} border-danger bg-cream text-danger hover:bg-danger hover:text-white`,
} as const;

export const input =
  "w-full min-h-[46px] rounded-[3px] border border-ink/15 bg-white px-3.5 text-[15px] text-ink placeholder:text-text-muted/80 transition focus:border-icam-900 focus:outline-none focus:ring-[3px] focus:ring-icam-900/25";

export const label = "mb-2 block text-[11px] font-bold uppercase tracking-[0.18em] text-text-muted";

export const card = "rounded-lg border border-ink/[0.06] bg-card shadow-card";

/** Enlace de texto con subrayado dorado. */
export const enlace = "border-b border-icam-gold/50 text-icam-900 transition hover:border-icam-900";

/** Ayuda bajo un campo o un bloque. */
export const ayuda = "text-[13px] leading-snug text-text-muted";
