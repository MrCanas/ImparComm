import { Suspense } from "react";

import Link from "next/link";
import { notFound } from "next/navigation";

import { Reveal } from "@/components/fx/Reveal";
import { Badge, EstadoChip } from "@/components/ui/Badge";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Notice";
import { SectionTitle } from "@/components/ui/PageHeader";
import { card } from "@/components/ui/styles";
import { horaCorta } from "@/lib/agenda";
import { getCrm } from "@/lib/db/server";
import { flags } from "@/lib/flags";
import { fmtFecha } from "@/lib/format";
import {
  companeros,
  getMiRelacion,
  getRelacionCompartida,
  listEquipos,
  listEtiquetas,
  listEventosDePersona,
  listHitosDePersona,
  listNotasDePersona,
  listReunionesDePersona,
} from "@/modules/crm/data";
import type { ReunionDePersona } from "@/modules/crm/types";
import { Avatar } from "@/modules/crm/ui/ContactList";
import { ContactoAcciones, EditarPersona, TagsEditor } from "@/modules/crm/ui/ContactoDetalle";
import { hrefReunion } from "@/modules/crm/enlaces";
import { EstadoZoho, InversionCargando, InversionZoho } from "@/modules/crm/ui/InversionZoho";
import { NotasFeed } from "@/modules/crm/ui/NotasFeed";
import { BotonCrearEnZoho } from "@/modules/crm/ui/ZohoContacto";

const ACCION_HITO = { incluir: "Invitado a", contactar: "Contactado en", volver_pte: "Vuelve a pendiente en", quitar: "Quitado de" } as const;

type ItemHistorial =
  | { tipo: "reunion"; fecha: string; reunion: ReunionDePersona }
  | { tipo: "hito"; fecha: string; id: number; texto: string; hito: { id: string; nombre: string }; canal: string | null; accion: keyof typeof ACCION_HITO };

export default async function ContactoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ zoho?: string }>;
}) {
  const [{ id }, { zoho: avisoZoho }] = await Promise.all([params, searchParams]);
  const { db, user } = await getCrm();
  // Mío, o de un compañero de equipo que comparte sus contactos conmigo.
  const relacion =
    (await getMiRelacion(db, user.id, id)) ??
    (await getRelacionCompartida(db, companeros(await listEquipos(db), user.id, "contactos"), id));
  if (!relacion) notFound();
  const compartido = relacion.de ?? null;

  const [etiquetas, hitos, reuniones, eventos, notas] = await Promise.all([
    listEtiquetas(db),
    listHitosDePersona(db, id),
    listReunionesDePersona(db, id),
    listEventosDePersona(db, id),
    listNotasDePersona(db, id),
  ]);
  const p = relacion.persona;

  // Historial: reuniones y movimientos en hitos, del más reciente al más antiguo.
  const historial: ItemHistorial[] = [
    ...reuniones.map((r) => ({ tipo: "reunion" as const, fecha: r.fecha, reunion: r })),
    ...eventos.map((e) => ({
      tipo: "hito" as const,
      fecha: e.created_at,
      id: e.id,
      texto: ACCION_HITO[e.accion],
      hito: e.hito,
      canal: e.canal,
      accion: e.accion,
    })),
  ].sort((a, b) => b.fecha.localeCompare(a.fecha));

  return (
    <div className="space-y-4">
      <Link href="/contactos" className="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-icam-900 lg:min-h-0">
        <Icon name="chevronLeft" className="h-4 w-4" /> Volver a mis contactos
      </Link>

      <section className={`${card} p-4 sm:p-6`}>
        <div className="flex items-start gap-4">
          <Avatar nombre={p.nombre} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="titular titular-pagina !normal-case !tracking-normal">{p.nombre}</h1>
              {compartido ? <Badge tone="outline">Contacto de {compartido}</Badge> : <EstadoChip estado={relacion.estado} />}
              {p.zoho_id ? <Badge tone="green">En Zoho</Badge> : null}
            </div>
            <p className="text-sm text-text-muted">
              {[p.cargo, p.empresa?.nombre].filter(Boolean).join(" · ") || "Sin cargo ni empresa"}
            </p>
          </div>
          <EditarPersona persona={p} />
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {p.email ? (
            <a href={`mailto:${p.email}`} className="flex min-h-11 items-center gap-2 rounded-[3px] border border-ink/15 px-3 text-sm hover:bg-linen">
              <Icon name="mail" className="h-4 w-4 text-text-muted" />
              <span className="truncate">{p.email}</span>
            </a>
          ) : null}
          {p.telefono ? (
            <a href={`tel:${p.telefono}`} className="flex min-h-11 items-center gap-2 rounded-[3px] border border-ink/15 px-3 text-sm hover:bg-linen">
              <Icon name="phone" className="h-4 w-4 text-text-muted" />
              {p.telefono}
            </a>
          ) : null}
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs text-text-muted">Última reunión</dt>
            <dd className="font-bold">{fmtFecha(relacion.ultima_reunion)}</dd>
          </div>
          <div>
            <dt className="text-xs text-text-muted">Volver a verse</dt>
            <dd className="font-bold">{fmtFecha(relacion.proximo_recordatorio)}</dd>
          </div>
          <div>
            <dt className="text-xs text-text-muted">Reuniones</dt>
            <dd className="font-bold">{reuniones.length}</dd>
          </div>
          <div>
            <dt className="text-xs text-text-muted">Desde</dt>
            <dd className="font-bold">{fmtFecha(relacion.created_at)}</dd>
          </div>
        </dl>

        <div className="mt-4 border-t border-ink/10 pt-4">
          <SectionTitle>Etiquetas</SectionTitle>
          <TagsEditor personaId={p.id} relacionId={compartido ? null : relacion.id} estado={relacion.estado} actuales={p.etiquetas} todas={etiquetas} />
          <p className="mt-2 text-xs text-text-muted">
            {compartido
              ? `Es un contacto de ${compartido}, que lo comparte con tu equipo. Puedes ponerle etiquetas y notas; clasificarlo o archivarlo sigue siendo cosa suya.`
              : relacion.estado === "nueva"
              ? "Aún está por clasificar: ponle una etiqueta para clasificarlo, o archívalo si no es relevante."
              : "Las etiquetas generales las ve todo el equipo; las personales (borde discontinuo) solo tú."}
          </p>
        </div>

        {flags.zohoContactos ? (
          <div className="mt-4 border-t border-ink/10 pt-4">
            <SectionTitle>Zoho CRM</SectionTitle>
            {p.zoho_id ? (
              <Suspense fallback={<p className="text-sm text-text-muted">Comparando con Zoho…</p>}>
                <EstadoZoho persona={p} editable={!compartido || user.isAdmin} />
              </Suspense>
            ) : (
              <div className="space-y-3">
                {avisoZoho === "error" ? (
                  <Notice tone="danger">El contacto se ha guardado, pero no se pudo pasar a Zoho. Vuelve a intentarlo con el botón.</Notice>
                ) : null}
                <BotonCrearEnZoho personaId={p.id} tieneEmail={!!p.email} />
              </div>
            )}
          </div>
        ) : null}

        {compartido ? null : (
          <div className="mt-4 border-t border-ink/10 pt-4">
            <ContactoAcciones relacionId={relacion.id} estado={relacion.estado} tieneEtiquetas={p.etiquetas.length > 0} />
          </div>
        )}
      </section>

      {flags.zohoContactos && user.canSeeInversion && p.zoho_id ? (
        <Suspense fallback={<InversionCargando />}>
          <InversionZoho zohoId={p.zoho_id} />
        </Suspense>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className={`${card} p-4`}>
          <SectionTitle>Notas del equipo ({notas.length})</SectionTitle>
          <NotasFeed
            notas={notas}
            destino={{ personaId: p.id }}
            userId={user.id}
            isAdmin={user.isAdmin}
            mostrarReunion
            placeholder={`Algo que el equipo deba saber de ${p.nombre.split(" ")[0]}…`}
            vacio="Nadie ha tomado notas sobre esta persona. Las notas las ve todo el equipo que la conoce."
          />
        </section>

        <div className="space-y-4">
          {hitos.length > 0 ? (
            <section className={`${card} p-4`}>
              <SectionTitle>Hitos a los que le has invitado</SectionTitle>
              <ul className="flex flex-wrap gap-2">
                {hitos.map((h, i) => {
                  const hecho = h.estado === "contactado";
                  return (
                    <Reveal as="li" key={h.hito.id} index={i}>
                      <Link
                        href={`/hitos/${h.hito.id}`}
                        className={`fx-lift flex min-h-11 items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-bold ${
                          hecho ? "border-ok/30 bg-ok-soft text-ok" : "border-icam-gold/40 bg-icam-gold/10 text-icam-gold-hover"
                        }`}
                        title={hecho ? `Contactado ${fmtFecha(h.fecha_contacto)}` : "Pendiente de contactar"}
                      >
                        {hecho ? <Icon name="check" className="h-4 w-4" strokeWidth={2.4} /> : <span className="h-2 w-2 rounded-full bg-icam-gold" aria-hidden="true" />}
                        <span className="max-w-[12rem] truncate">{h.hito.nombre}</span>
                      </Link>
                    </Reveal>
                  );
                })}
              </ul>
            </section>
          ) : null}

          <section className={`${card} p-4`}>
            <SectionTitle>Reuniones con {p.nombre.split(" ")[0]} ({reuniones.length}) e hitos</SectionTitle>
            <p className="-mt-1 mb-3 text-xs text-text-muted">Cada reunión con sus etiquetas y sus notas. Pulsa una para abrirla en la Agenda.</p>
            {historial.length === 0 ? (
              <p className="text-sm text-text-muted">Sin reuniones ni hitos todavía. Las reuniones llegan del calendario de Outlook.</p>
            ) : (
              <ol className="space-y-0 border-l-2 border-ink/15 pl-4">
                {historial.map((item) =>
                  item.tipo === "reunion" ? (
                    <ReunionItem key={`r-${item.reunion.id}`} r={item.reunion} />
                  ) : (
                    <li key={`h-${item.id}`} className="relative pb-4 last:pb-0">
                      <Punto icon="flag" tono={item.accion === "contactar" ? "bg-ok" : item.accion === "incluir" ? "bg-icam-gold" : "bg-linen"} />
                      <p className="text-sm text-text-body">
                        {item.texto}{" "}
                        <Link href={`/hitos/${item.hito.id}`} className="font-bold hover:underline">
                          {item.hito.nombre}
                        </Link>
                        {item.canal ? <span className="text-text-muted"> · {item.canal}</span> : null}
                      </p>
                      <p className="text-xs text-text-muted">{fmtFecha(item.fecha)}</p>
                    </li>
                  ),
                )}
              </ol>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function Punto({ icon, tono }: { icon: IconName; tono: string }) {
  return (
    <span className={`absolute -left-[27px] top-0 flex h-5 w-5 items-center justify-center rounded-full ring-4 ring-card ${tono}`} aria-hidden="true">
      <Icon name={icon} className="h-3 w-3 text-white" />
    </span>
  );
}

function ReunionItem({ r }: { r: ReunionDePersona }) {
  const enlace = r.url_online?.startsWith("https://") ? r.url_online : null;
  return (
    <li className="relative pb-4 last:pb-0">
      <Punto icon="calendar" tono={r.cancelada ? "bg-linen" : "bg-icam-900"} />
      <Link href={hrefReunion(r)} className={`text-sm font-bold hover:underline ${r.cancelada ? "text-text-muted line-through" : "text-text-primary"}`}>
        {r.asunto ?? "(sin asunto)"}
      </Link>
      <p className="text-xs text-text-muted">
        {fmtFecha(r.todo_el_dia ? r.fecha.slice(0, 10) : r.fecha)}
        {r.todo_el_dia ? " · todo el día" : ` · ${horaCorta(r.fecha)}${r.fin ? `–${horaCorta(r.fin)}` : ""}`}
        {r.ubicacion ? ` · ${r.ubicacion}` : ""}
        {enlace ? " · en línea" : ""}
      </p>
      {r.internos.length > 0 ? (
        <p className="text-xs text-text-muted">
          Impar: {r.internos.map((i) => i.nombre).join(", ")}
        </p>
      ) : null}
      {r.otros.length > 0 ? (
        <p className="text-xs text-text-muted">
          También:{" "}
          {r.otros.slice(0, 6).map((o, i) => (
            <span key={o.id}>
              {i > 0 ? ", " : ""}
              <Link href={`/contactos/${o.id}`} className="hover:underline">
                {o.nombre}
              </Link>
            </span>
          ))}
          {r.otros.length > 6 ? ` y ${r.otros.length - 6} más` : ""}
        </p>
      ) : null}
      {r.etiquetas.length > 0 ? (
        <div className="mt-1 flex flex-wrap gap-1">
          {r.etiquetas.map((e) => (
            <Badge key={e.id} tone={e.tipo === "general" ? "navy" : "outline"}>
              {e.nombre}
            </Badge>
          ))}
        </div>
      ) : null}
      {r.notas.length > 0 ? (
        <ul className="mt-1.5 space-y-1">
          {r.notas.map((n) => (
            <li key={n.id} className="rounded-[3px] bg-page px-2.5 py-1.5 text-sm">
              <span className="whitespace-pre-wrap">{n.texto}</span>
              <span className="mt-0.5 block text-xs text-text-muted">
                {n.autor_nombre} · {fmtFecha(n.created_at)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}
