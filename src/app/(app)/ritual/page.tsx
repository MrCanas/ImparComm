import { redirect } from "next/navigation";

/** El Ritual vive ahora dentro de la Agenda (bandeja «Por clasificar»). */
export default function RitualPage() {
  redirect("/agenda?porClasificar=1");
}
