/**
 * Enlaces internos. Viven fuera de los componentes de cliente para poder
 * usarse también desde páginas de servidor (la ficha del contacto).
 */

/** Enlace a una reunión dentro de la Agenda (semana de esa fecha, panel abierto). */
export function hrefReunion(reunion: { id: string; fecha: string }): string {
  const fecha = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date(reunion.fecha));
  return `/agenda?vista=semana&fecha=${fecha}&reunion=${reunion.id}`;
}
