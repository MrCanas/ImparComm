"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { NAV_ITEMS, isActive } from "@/components/layout/nav";
import { Icon } from "@/components/ui/Icon";

/**
 * Dock inferior para móvil y tablet (oculto en ≥lg), azul como el de Impar
 * Team y con un punto dorado en la sección activa. Lo que no cabe (analíticas,
 * eventos, bolsa común, administración, cerrar sesión) va en «Más».
 */
export function BottomNav({ pendientes }: { pendientes: number }) {
  const pathname = usePathname();
  const main = NAV_ITEMS.filter((i) => !i.mobileInMore);
  const moreActive =
    isActive(pathname, "/mas") ||
    NAV_ITEMS.some((i) => i.mobileInMore && isActive(pathname, i.href));

  const tabs = [...main, { href: "/mas", label: "Más", icon: "more" as const }];

  return (
    <nav
      aria-label="Navegación principal"
      className="lg:hidden fixed inset-x-0 bottom-0 z-40 bg-icam-900 pb-safe shadow-[0_-8px_24px_-12px_rgb(28_46_105/0.5)]"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {tabs.map((tab) => {
          const active = tab.href === "/mas" ? moreActive : isActive(pathname, tab.href);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`relative flex h-16 flex-col items-center justify-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.1em] transition ${
                  active ? "text-cream" : "text-cream/60"
                }`}
              >
                <span className={`absolute top-1.5 h-1 w-1 rounded-full bg-icam-gold transition-opacity ${active ? "opacity-100" : "opacity-0"}`} aria-hidden="true" />
                <span className="relative">
                  <Icon name={tab.icon} className="h-[22px] w-[22px]" strokeWidth={1.7} />
                  {tab.href === "/agenda" && pendientes > 0 ? (
                    <span className="absolute -right-2.5 -top-1.5 min-w-[18px] rounded-full bg-icam-gold px-1 text-center text-[10px] font-bold leading-[18px] tracking-normal text-white">
                      {pendientes > 99 ? "99+" : pendientes}
                    </span>
                  ) : null}
                </span>
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
