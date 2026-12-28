import { esFecha, rangoVista, type Vista } from "@/lib/agenda";
import { getCrm } from "@/lib/db/server";
import { hoyMadrid } from "@/lib/format";
import {
  bandejaPorClasificar,
  getAgenda,
  getCabecera,
  getPuntos,
  getReunionDetalle,
  companeros,
  listEquipos,
  listEtiquetas,
  misEquipos,
  umbralEvento,
} from "@/modules/crm/data";
import { AgendaUI } from "@/modules/crm/ui/AgendaUI";
import { ClasificacionProvider } from "@/modules/crm/ui/Clasificacion";

export const metadata = { title: "Agenda" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AgendaPage({
  searchParams,
}: {
  searchParams: Promise<{ vista?: string; fecha?: string; reunion?: string; porClasificar?: string; equipo?: string }>;
}) {
  const sp = await searchParams;
  const vista: Vista = sp.vista === "semana" || sp.vista === "mes" ? sp.vista : "laboral";
  const hoy = hoyMadrid();
  const fecha = esFecha(sp.fecha) ? sp.fecha : hoy;
  const reunionId = sp.reunion && UUID.test(sp.reunion) ? sp.reunion : null;
  const porClasificar = sp.porClasificar === "1" && !reunionId;
  const rango = rangoVista(vista, fecha);

  const { db, user } = await getCrm();
  const equipos = misEquipos(await listEquipos(db), user.id);
  const equipo = equipos.find((e) => e.id === sp.equipo) ?? null;
  const comparten = { calendario: companeros(equipos, user.id, "calendario"), contactos: companeros(equipos, user.id, "contactos") };
  const [reuniones, detalle, bandeja, etiquetas, puntos, cabecera, umbral] = await Promise.all([
    getAgenda(db, user.id, rango.desde, rango.hasta, equipo ? { id: equipo.id, nombres: comparten.calendario } : null),
    reunionId ? getReunionDetalle(db, user.id, reunionId, comparten) : null,
    porClasificar ? bandejaPorClasificar(db, user.id) : null,
    listEtiquetas(db),
    getPuntos(db),
    getCabecera(db),
    umbralEvento(db),
  ]);

  return (
    <ClasificacionProvider etiquetas={etiquetas} puntosIniciales={puntos.total} porBono={puntos.porBono}>
      <AgendaUI
        rango={{
          vista: rango.vista,
          fecha: rango.fecha,
          dias: rango.dias,
          titulo: rango.titulo,
          anterior: rango.anterior,
          siguiente: rango.siguiente,
        }}
        hoy={hoy}
        reuniones={reuniones}
        detalle={detalle}
        bandeja={bandeja}
        pendientesTotal={cabecera.pendientes}
        userId={user.id}
        isAdmin={user.isAdmin}
        umbral={umbral}
        equipos={equipos.map((e) => ({ id: e.id, nombre: e.nombre }))}
        equipo={equipo?.id ?? null}
      />
    </ClasificacionProvider>
  );
}
