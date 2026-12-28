import { PageHeader } from "@/components/ui/PageHeader";
import { getCrm } from "@/lib/db/server";
import { listEtiquetas } from "@/modules/crm/data";
import { NuevoHitoForm } from "@/modules/crm/ui/HitoUI";

export const metadata = { title: "Nuevo hito" };

export default async function NuevoHitoPage() {
  const { db } = await getCrm();
  const etiquetas = await listEtiquetas(db);
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader
        eyebrow="Hitos"
        title="Nuevo"
        em="hito"
        subtitle="Dale un nombre y, si quieres, elige etiquetas: solo se propondrán los contactos que las tengan."
      />
      <NuevoHitoForm etiquetas={etiquetas} />
    </div>
  );
}
