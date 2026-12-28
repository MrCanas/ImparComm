import { getCrm } from "@/lib/db/server";
import { flags } from "@/lib/flags";
import { PageHeader } from "@/components/ui/PageHeader";
import { listEtiquetas } from "@/modules/crm/data";
import { AltaContactoForm } from "@/modules/crm/ui/AltaContactoForm";

export const metadata = { title: "Añadir contacto" };

export default async function NuevoContactoPage() {
  const { db } = await getCrm();
  const etiquetas = await listEtiquetas(db);
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader
        eyebrow="Contactos"
        title="Añadir"
        em="contacto"
        subtitle="Para alguien que conociste fuera del calendario: una comida, un evento… Si ya existe en Impar (mismo correo), se enlaza contigo."
      />
      <AltaContactoForm etiquetas={etiquetas} zoho={flags.zohoContactos} />
    </div>
  );
}
