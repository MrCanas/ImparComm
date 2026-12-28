"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { isActive, visibles } from "@/components/layout/nav";
import type { ShellUser } from "@/components/layout/types";
import { Icon } from "@/components/ui/Icon";

export function initials(name: string, email: string): string {
  const parts = (name || email).trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "";
  const second = parts.length > 1 ? parts[parts.length - 1]![0] : (parts[0]?.[1] ?? "");
  return `${first}${second}`.toUpperCase();
}

function useScrolled(umbral = 8) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > umbral);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [umbral]);
  return scrolled;
}

/**
 * Cabecera con el aspecto de Impar Team: clara, sobre la textura, y velada al
 * hacer scroll. En escritorio lleva lo de uso diario (Inicio, Agenda,
 * Contactos, Hitos) y agrupa el resto en «Más». En móvil la navegación vive
 * en el dock inferior (BottomNav).
 */
export function AppHeader({ user, pendientes }: { user: ShellUser; pendientes: number }) {
  const pathname = usePathname();
  const scrolled = useScrolled();
  const items = visibles(user);
  const principales = items.filter((i) => !i.mobileInMore);
  const secundarios = items.filter((i) => i.mobileInMore);
  const masActivo = secundarios.some((i) => isActive(pathname, i.href));

  return (
    <header
      className={`sticky top-0 z-40 shrink-0 border-b pt-safe transition-colors duration-200 ${
        scrolled ? "border-ink/12 bg-page/85 backdrop-blur-md backdrop-saturate-150" : "border-transparent"
      }`}
    >
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-6 px-4 sm:px-6 lg:h-16 lg:gap-10 lg:px-8">
        <Link href="/" className="flex shrink-0 items-center gap-3" aria-label="ImparComm · Inicio">
          <Image src="/marca/logo-impar-ink.png" alt="Impar Capital" width={1792} height={619} className="h-[22px] w-auto lg:h-[26px]" priority />
          <span className="hidden h-4 w-px bg-icam-gold sm:block" aria-hidden="true" />
          <span className="hidden text-[11px] font-bold uppercase tracking-[0.18em] text-text-muted sm:block">Comm</span>
        </Link>

        <nav className="hidden items-center gap-7 lg:flex" aria-label="Navegación principal">
          {principales.map((item) => (
            <Link key={item.href} href={item.href} aria-current={isActive(pathname, item.href) ? "page" : undefined} className="nav-enlace gap-2">
              {item.label}
              {item.href === "/agenda" && pendientes > 0 ? (
                <span
                  className="rounded-full bg-icam-gold px-1.5 text-[10px] font-bold leading-4 tracking-normal text-white"
                  title={`${pendientes} por clasificar`}
                >
                  {pendientes > 99 ? "99+" : pendientes}
                </span>
              ) : null}
            </Link>
          ))}
          {secundarios.length > 0 ? (
            <Desplegable
              etiqueta="Más secciones"
              boton={(abierto) => (
                <span className="nav-enlace gap-1.5" aria-current={masActivo ? "page" : undefined}>
                  Más
                  <Icon name="chevronRight" className={`h-3.5 w-3.5 transition ${abierto ? "-rotate-90" : "rotate-90"}`} />
                </span>
              )}
              alineado="left"
            >
              {(cerrar) =>
                secundarios.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    role="menuitem"
                    onClick={cerrar}
                    aria-current={isActive(pathname, item.href) ? "page" : undefined}
                    className="flex items-start gap-3 px-4 py-3 transition hover:bg-linen aria-[current=page]:bg-linen"
                  >
                    <Icon name={item.icon} className="mt-0.5 h-5 w-5 shrink-0 text-icam-gold" />
                    <span className="min-w-0">
                      <span className="block text-sm font-bold text-ink">{item.label}</span>
                      <span className="block text-[13px] leading-snug text-text-muted">{item.desc}</span>
                    </span>
                  </Link>
                ))
              }
            </Desplegable>
          ) : null}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <Desplegable
            etiqueta="Menú de usuario"
            boton={() => (
              <span className="flex h-11 w-11 items-center justify-center">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-icam-900 text-[11px] font-bold tracking-[0.06em] text-cream ring-1 ring-icam-gold/40">
                  {initials(user.name, user.email)}
                </span>
              </span>
            )}
            alineado="right"
          >
            {() => (
              <>
                <div className="border-b border-ink/10 px-4 pb-3 pt-2">
                  <p className="truncate text-sm font-bold text-ink">{user.name}</p>
                  <p className="truncate text-[13px] text-text-muted">{user.email}</p>
                </div>
                <form action="/api/auth/logout" method="post">
                  <button type="submit" role="menuitem" className="flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left text-sm text-text-body transition hover:bg-linen">
                    <Icon name="logout" className="h-4 w-4 text-icam-gold" />
                    Cerrar sesión
                  </button>
                </form>
              </>
            )}
          </Desplegable>
        </div>
      </div>
    </header>
  );
}

/** Menú desplegable: se cierra con Escape, al pulsar fuera o al elegir. */
function Desplegable({
  etiqueta,
  boton,
  alineado,
  children,
}: {
  etiqueta: string;
  boton: (abierto: boolean) => ReactNode;
  alineado: "left" | "right";
  children: (cerrar: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative shrink-0">
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={etiqueta} className="rounded-[3px]" onClick={() => setOpen((v) => !v)}>
        {boton(open)}
      </button>
      {open ? (
        <div
          role="menu"
          className={`absolute top-full z-50 w-72 overflow-hidden rounded-lg border border-ink/10 bg-card py-1 shadow-sheet ${alineado === "right" ? "right-0 mt-1" : "left-0 -mt-3"}`}
        >
          {children(() => setOpen(false))}
        </div>
      ) : null}
    </div>
  );
}
