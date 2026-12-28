import type { IconName } from "@/components/ui/Icon";

export interface NavItem {
  href: string;
  label: string;
  /** Una línea que explica qué se hace ahí (menú «Más» e Inicio). */
  desc: string;
  icon: IconName;
  /** Solo visible para administradores / usuarios con permiso de bolsa común. */
  requires?: "admin" | "bolsa";
  /** Secundario: no va en el menú principal ni en el dock, sino en «Más». */
  mobileInMore?: boolean;
}

/** Lo de uso diario va primero y a la vista; el resto, agrupado en «Más». */
export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Inicio", desc: "Lo que tienes pendiente hoy", icon: "home" },
  { href: "/agenda", label: "Agenda", desc: "Tus reuniones, sus notas y los contactos por clasificar", icon: "calendar" },
  { href: "/contactos", label: "Contactos", desc: "Las personas que conoces, con sus etiquetas y notas", icon: "users" },
  { href: "/hitos", label: "Hitos", desc: "Momentos de Impar a los que invitar a tus contactos", icon: "flag" },
  { href: "/analiticas", label: "Analíticas", desc: "Tu actividad, racha, objetivos y puntos", icon: "chart", mobileInMore: true },
  { href: "/equipos", label: "Mis equipos", desc: "Con quién compartes calendario y contactos, y qué compartes", icon: "users", mobileInMore: true },
  { href: "/eventos", label: "Eventos", desc: "Invitaciones, envíos y lista de asistentes", icon: "mail", requires: "admin", mobileInMore: true },
  { href: "/bolsa", label: "Bolsa común", desc: "Contactos de antiguos empleados", icon: "inbox", requires: "bolsa", mobileInMore: true },
  { href: "/admin", label: "Administración", desc: "Equipo, equipos, etiquetas, bonos y permisos", icon: "shield", requires: "admin", mobileInMore: true },
];

export function visibles(user: { isAdmin: boolean; canSeeBolsa: boolean }): NavItem[] {
  return NAV_ITEMS.filter((i) => !i.requires || (i.requires === "admin" ? user.isAdmin : user.canSeeBolsa));
}

export function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
