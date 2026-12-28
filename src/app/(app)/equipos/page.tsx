import Link from "next/link";

import { PageHeader } from "@/components/ui/PageHeader";
import { getCrm } from "@/lib/db/server";
import { listEquipos, misEquipos } from "@/modules/crm/data";
import { MisEquipos } from "@/modules/crm/ui/EquiposUI";

export const metadata = { title: "Mis equipos" };

export default async function EquiposPage() {
  const { db, user } = await getCrm();
  const equipos = misEquipos(await listEquipos(db), user.id);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        eyebrow="Equipos"
        title="Mis"
        em="equipos"
        subtitle="Con tu equipo compartes calendario y contactos. Tú decides qué compartes; puedes cambiarlo cuando quieras."
      />
      <MisEquipos equipos={equipos} userId={user.id} />
      {equipos.length > 0 ? (
        <p className="mt-4 text-[13px] text-text-muted">
          Las reuniones del equipo están en la{" "}
          <Link href="/agenda" className="border-b border-icam-gold/50 text-icam-900 hover:border-icam-900">Agenda</Link>, eligiendo el equipo arriba; sus contactos, en{" "}
          <Link href="/contactos" className="border-b border-icam-gold/50 text-icam-900 hover:border-icam-900">Contactos</Link>, en «De mi equipo».
          {user.isAdmin ? " Los equipos se crean en Administración › Equipos." : ""}
        </p>
      ) : null}
    </div>
  );
}
