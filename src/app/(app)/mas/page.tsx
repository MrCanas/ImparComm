import Link from "next/link";

import { visibles } from "@/components/layout/nav";
import { Icon } from "@/components/ui/Icon";
import { PageHeader } from "@/components/ui/PageHeader";
import { card } from "@/components/ui/styles";
import { getCrm } from "@/lib/db/server";

export const metadata = { title: "Más" };

export default async function MasPage() {
  const { user } = await getCrm();
  const enlaces = [
    { href: "/contactos/nuevo", label: "Añadir contacto", desc: "Comidas y encuentros fuera del calendario", icon: "plus" as const },
    ...visibles(user).filter((i) => i.mobileInMore),
  ];

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Más" subtitle={`${user.name} · ${user.email}`} />
      <ul className={`${card} divide-y divide-ink/10 overflow-hidden`}>
        {enlaces.map((e) => (
          <li key={e.href}>
            <Link href={e.href} className="flex min-h-16 items-center gap-3.5 px-4 py-3 transition hover:bg-linen">
              <Icon name={e.icon} className="h-5 w-5 shrink-0 text-icam-gold" />
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-ink">{e.label}</span>
                <span className="block text-[13px] text-text-muted">{e.desc}</span>
              </span>
              <Icon name="chevronRight" className="h-4 w-4 shrink-0 text-text-muted" />
            </Link>
          </li>
        ))}
        <li>
          <form action="/api/auth/logout" method="post">
            <button type="submit" className="flex min-h-16 w-full items-center gap-3.5 px-4 py-3 text-left transition hover:bg-linen">
              <Icon name="logout" className="h-5 w-5 text-icam-gold" />
              <span className="font-bold text-ink">Cerrar sesión</span>
            </button>
          </form>
        </li>
      </ul>
    </div>
  );
}
