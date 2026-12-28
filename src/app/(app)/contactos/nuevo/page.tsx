import { PageHeader } from "@/components/ui/PageHeader";
import { AltaContactoForm } from "@/modules/crm/ui/AltaContactoForm";

export const metadata = { title: "Añadir contacto" };

export default function NuevoContactoPage() {
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader
        eyebrow="Contactos"
        title="Añadir"
        em="contacto"
        subtitle="Para alguien que conociste fuera del calendario: una comida, un evento… Si ya existe en Impar (mismo correo), se enlaza contigo."
      />
      <AltaContactoForm />
    </div>
  );
}
