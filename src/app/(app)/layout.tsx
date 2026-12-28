import { redirect } from "next/navigation";

import { FxProvider } from "@/components/fx/FxProvider";
import { AppHeader } from "@/components/layout/AppHeader";
import { BottomNav } from "@/components/layout/BottomNav";
import { getCurrentUser, haySesionFirmada } from "@/lib/auth/currentUser";
import { getCrm } from "@/lib/db/server";
import { getCabecera } from "@/modules/crm/data";

/** Contactos por clasificar, para el contador de la Agenda en el menú. */
async function pendientesPorClasificar(): Promise<number> {
  try {
    const { db } = await getCrm();
    return (await getCabecera(db)).pendientes;
  } catch {
    return 0;
  }
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  // Cookie válida pero cuenta de baja o borrada: hay que invalidar la cookie, o el
  // proxy devolvería /login → / y la app / → /login sin fin.
  if (!user) redirect((await haySesionFirmada()) ? "/login?motivo=sesion" : "/login");

  const pendientes = await pendientesPorClasificar();
  const shellUser = {
    name: user.name,
    email: user.email,
    isAdmin: user.isAdmin,
    canSeeBolsa: user.canSeeBolsa,
  };

  return (
    <FxProvider>
      <div className="con-textura flex min-h-dvh flex-col">
        <AppHeader user={shellUser} pendientes={pendientes} />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:pt-10 lg:pb-16">
          {children}
        </main>
        <footer className="mx-auto hidden w-full max-w-6xl px-8 pb-10 lg:block">
          <div className="mb-3 h-px w-8 bg-icam-gold" />
          <p className="rotulo">Impar Capital · ImparComm · Uso interno y confidencial</p>
        </footer>
        <BottomNav pendientes={pendientes} />
      </div>
    </FxProvider>
  );
}
