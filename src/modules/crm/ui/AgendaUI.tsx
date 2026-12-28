"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import { Badge, EstadoChip } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { EmptyState, SectionTitle } from "@/components/ui/PageHeader";
import { btn, card } from "@/components/ui/styles";
import {
  diasTodoElDia,
  enMadrid,
  horaCorta,
  segmentosDelDia,
  VISTAS,
  type Vista,
} from "@/lib/agenda";
import { fmtFecha } from "@/lib/format";
import type { AsistenteReunion, GrupoPendiente, ReunionAgenda, ReunionDetalle } from "@/modules/crm/types";
import {
  AyudaTeclado,
  ClasificarControles,
  MarcadorPuntos,
  useClasificacion,
  useRegistrarPendientes,
} from "@/modules/crm/ui/Clasificacion";
import { Avatar } from "@/modules/crm/ui/ContactList";
import { hrefReunion, NotasFeed } from "@/modules/crm/ui/NotasFeed";

export interface RangoCliente {
  vista: Vista;
  fecha: string;
  dias: string[];
  titulo: string;
  anterior: string;
  siguiente: string;
}

interface Estado {
  vista: Vista;
  fecha: string;
  reunion?: string | null;
  porClasificar?: boolean;
}

function hrefAgenda({ vista, fecha, reunion, porClasificar }: Estado): string {
  const q = new URLSearchParams({ vista, fecha });
  if (reunion) q.set("reunion", reunion);
  if (porClasificar) q.set("porClasificar", "1");
  return `/agenda?${q}`;
}

const HORA_PX = 48;
const DIA_SEMANA = new Intl.DateTimeFormat("es-ES", { weekday: "short", timeZone: "UTC" });
const DIA_LARGO = new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const utc = (dia: string) => new Date(`${dia}T12:00:00Z`);

function pendientesDe(r: ReunionAgenda) {
  return r.externos.filter((e) => e.estado === "nueva").length;
}

/** ¿La reunión cae (empieza, o dura todo el día) en este día de Madrid? */
function enDia(r: ReunionAgenda, dia: string) {
  return r.todo_el_dia ? diasTodoElDia(r).includes(dia) : enMadrid(r.fecha).fecha === dia;
}

function tono(r: ReunionAgenda) {
  if (r.cancelada) return "bg-page text-text-muted line-through border border-dashed border-subtle";
  return r.externos.length > 0 ? "bg-icam-900 text-white hover:bg-icam-800" : "bg-subtle text-text-body hover:bg-subtle/70";
}

function Marcas({ r, claro = false }: { r: ReunionAgenda; claro?: boolean }) {
  const pendientes = pendientesDe(r);
  return (
    <>
      {r.n_notas > 0 ? <Icon name="note" className={`h-3 w-3 shrink-0 ${claro ? "text-white/80" : "text-text-muted"}`} /> : null}
      {pendientes > 0 ? (
        <span
          className="flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-icam-gold px-1 text-[10px] font-bold leading-none text-white"
          title={`${pendientes} por clasificar`}
        >
          {pendientes}
        </span>
      ) : null}
    </>
  );
}

export function AgendaUI({
  rango,
  hoy,
  reuniones,
  detalle,
  bandeja,
  pendientesTotal,
  userId,
  isAdmin,
  umbral,
}: {
  rango: RangoCliente;
  hoy: string;
  reuniones: ReunionAgenda[];
  detalle: ReunionDetalle | null;
  bandeja: { grupos: GrupoPendiente[]; total: number } | null;
  pendientesTotal: number;
  userId: string;
  isAdmin: boolean;
  umbral: number;
}) {
  const base: Estado = { vista: rango.vista, fecha: rango.fecha };
  const porClasificar = bandeja !== null;
  const abrir = (id: string) => hrefAgenda({ ...base, reunion: id });
  const cerrar = hrefAgenda(base);
  const panel = detalle ? (
    <ReunionPanel key={detalle.id} detalle={detalle} cerrar={cerrar} userId={userId} isAdmin={isAdmin} umbral={umbral} />
  ) : bandeja ? (
    <BandejaPanel bandeja={bandeja} cerrar={cerrar} />
  ) : null;

  return (
    <div className="space-y-3">
      {/* Barra */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2">
          <Link href={hrefAgenda({ ...base, fecha: hoy })} className={`${btn.secondary} min-h-10 px-3`}>
            Hoy
          </Link>
          <Link href={hrefAgenda({ ...base, fecha: rango.anterior })} className={`${btn.ghost} min-h-10 px-2`} aria-label="Anterior">
            <Icon name="chevronLeft" className="h-5 w-5" />
          </Link>
          <Link href={hrefAgenda({ ...base, fecha: rango.siguiente })} className={`${btn.ghost} min-h-10 px-2`} aria-label="Siguiente">
            <Icon name="chevronRight" className="h-5 w-5" />
          </Link>
          <h1 className="ml-1 text-lg font-semibold first-letter:uppercase text-text-primary sm:text-xl">{rango.titulo}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-subtle bg-card p-1" role="tablist" aria-label="Vista">
            {VISTAS.map((v) => (
              <Link
                key={v.key}
                href={hrefAgenda({ ...base, vista: v.key, porClasificar })}
                role="tab"
                aria-selected={rango.vista === v.key}
                className={`flex min-h-9 items-center rounded-md px-3 text-sm font-medium transition ${
                  rango.vista === v.key ? "bg-icam-900 text-white" : "text-text-muted hover:text-text-primary"
                }`}
              >
                {v.label}
              </Link>
            ))}
          </div>
          <Link
            href={porClasificar ? cerrar : hrefAgenda({ ...base, porClasificar: true })}
            className={`${pendientesTotal > 0 ? btn.gold : btn.secondary} min-h-10`}
            aria-pressed={porClasificar}
          >
            <Icon name="tag" className="h-4 w-4" />
            Por clasificar
            <span className="rounded-full bg-white/25 px-1.5 text-xs font-bold">{pendientesTotal}</span>
          </Link>
        </div>
      </div>

      <div className={panel ? "lg:grid lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-start lg:gap-4" : ""}>
        <div className="min-w-0">
          {reuniones.length === 0 ? (
            <p className="mb-2 rounded-md bg-card px-3 py-2 text-sm text-text-muted">
              No hay reuniones en este periodo. Las reuniones llegan del calendario de Outlook cada noche y al momento cuando cambian.
            </p>
          ) : null}
          {rango.vista === "mes" ? (
            <VistaMes rango={rango} hoy={hoy} reuniones={reuniones} abrir={abrir} seleccion={detalle?.id} />
          ) : (
            <VistaSemana rango={rango} hoy={hoy} reuniones={reuniones} abrir={abrir} seleccion={detalle?.id} />
          )}
          <VistaLista rango={rango} hoy={hoy} reuniones={reuniones} abrir={abrir} seleccion={detalle?.id} />
        </div>
        {panel}
      </div>
    </div>
  );
}

// ─── Vistas ─────────────────────────────────────────────────────────────────

interface VistaProps {
  rango: RangoCliente;
  hoy: string;
  reuniones: ReunionAgenda[];
  abrir: (id: string) => string;
  seleccion?: string;
}

function useAhora() {
  const [ahora, setAhora] = useState<{ fecha: string; minutos: number } | null>(null);
  useEffect(() => {
    const tick = () => setAhora(enMadrid(new Date()));
    tick();
    const t = window.setInterval(tick, 60_000);
    return () => window.clearInterval(t);
  }, []);
  return ahora;
}

function VistaSemana({ rango, hoy, reuniones, abrir, seleccion }: VistaProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const ahora = useAhora();
  const porDia = useMemo(() => rango.dias.map((dia) => ({ dia, segmentos: segmentosDelDia(reuniones, dia) })), [rango.dias, reuniones]);
  const todoElDia = useMemo(
    () => rango.dias.map((dia) => reuniones.filter((r) => r.todo_el_dia && diasTodoElDia(r).includes(dia))),
    [rango.dias, reuniones],
  );
  const hayTodoElDia = todoElDia.some((l) => l.length > 0);

  // Horas visibles: 7–21 como mínimo, ampliadas si hay reuniones fuera.
  const tramos = porDia.flatMap((d) => d.segmentos);
  const minH = Math.min(7, ...tramos.map((s) => Math.floor(s.inicio / 60)));
  const maxH = Math.max(21, ...tramos.map((s) => Math.ceil(s.fin / 60)));
  const horas = Array.from({ length: maxH - minH }, (_, i) => minH + i);
  const columnas = `3.25rem repeat(${rango.dias.length}, minmax(0, 1fr))`;

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = Math.max(0, (8 - minH) * HORA_PX);
  }, [minH, rango.fecha]);

  return (
    <div className={`${card} hidden overflow-hidden md:block`}>
      <div className="grid border-b border-subtle/70" style={{ gridTemplateColumns: columnas }}>
        <div />
        {rango.dias.map((dia) => (
          <div key={dia} className="border-l border-subtle/50 px-2 py-2 text-center">
            <p className="text-xs uppercase tracking-wide text-text-muted">{DIA_SEMANA.format(utc(dia))}</p>
            <p
              className={`mx-auto mt-0.5 flex h-8 w-8 items-center justify-center rounded-full text-base font-semibold ${
                dia === hoy ? "bg-icam-gold text-white" : "text-text-primary"
              }`}
            >
              {Number(dia.slice(8))}
            </p>
          </div>
        ))}
      </div>

      {hayTodoElDia ? (
        <div className="grid border-b border-subtle/70 bg-page/50" style={{ gridTemplateColumns: columnas }}>
          <div className="px-1 py-1 text-right text-[10px] text-text-muted">Todo el día</div>
          {todoElDia.map((lista, i) => (
            <div key={rango.dias[i]} className="space-y-1 border-l border-subtle/50 p-1">
              {lista.map((r) => (
                <Link
                  key={r.id}
                  href={abrir(r.id)}
                  scroll={false}
                  className={`flex items-center gap-1 truncate rounded px-1.5 py-0.5 text-xs font-medium ${tono(r)} ${seleccion === r.id ? "ring-2 ring-icam-gold" : ""}`}
                >
                  <span className="truncate">{r.asunto ?? "(sin asunto)"}</span>
                  <Marcas r={r} claro={r.externos.length > 0 && !r.cancelada} />
                </Link>
              ))}
            </div>
          ))}
        </div>
      ) : null}

      <div ref={scrollRef} className="max-h-[calc(100dvh-16rem)] min-h-[24rem] overflow-y-auto">
        <div className="grid" style={{ gridTemplateColumns: columnas }}>
          <div>
            {horas.map((h) => (
              <div key={h} className="relative text-right" style={{ height: HORA_PX }}>
                <span className="absolute -top-2 right-1.5 text-[11px] text-text-muted">{h > minH ? `${h}:00` : ""}</span>
              </div>
            ))}
          </div>
          {porDia.map(({ dia, segmentos }) => (
            <div key={dia} className={`relative border-l border-subtle/50 ${dia === hoy ? "bg-icam-gold/[0.04]" : ""}`}>
              {horas.map((h) => (
                <div key={h} className="border-t border-subtle/40" style={{ height: HORA_PX }} />
              ))}
              {segmentos.map((s) => {
                const r = s.reunion;
                const alto = ((s.fin - s.inicio) / 60) * HORA_PX;
                return (
                  <Link
                    key={r.id}
                    href={abrir(r.id)}
                    scroll={false}
                    title={`${horaCorta(r.fecha)} ${r.asunto ?? "(sin asunto)"}`}
                    className={`absolute overflow-hidden rounded-md px-1.5 py-0.5 text-xs shadow-sm transition ${tono(r)} ${
                      seleccion === r.id ? "z-10 ring-2 ring-icam-gold" : ""
                    }`}
                    style={{
                      top: ((s.inicio - minH * 60) / 60) * HORA_PX + 1,
                      height: Math.max(alto - 2, 18),
                      left: `calc(${(s.columna / s.columnas) * 100}% + 2px)`,
                      width: `calc(${100 / s.columnas}% - 4px)`,
                    }}
                  >
                    <span className="flex items-center gap-1">
                      <span className="truncate font-medium">{r.asunto ?? "(sin asunto)"}</span>
                      <Marcas r={r} claro={r.externos.length > 0 && !r.cancelada} />
                    </span>
                    {alto >= 34 ? (
                      <span className="block truncate opacity-80">
                        {horaCorta(r.fecha)}
                        {r.fin ? `–${horaCorta(r.fin)}` : ""}
                        {r.ubicacion ? ` · ${r.ubicacion}` : ""}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
              {ahora && ahora.fecha === dia && ahora.minutos >= minH * 60 && ahora.minutos <= maxH * 60 ? (
                <div
                  className="pointer-events-none absolute inset-x-0 z-20 border-t-2 border-red-500"
                  style={{ top: ((ahora.minutos - minH * 60) / 60) * HORA_PX }}
                  aria-hidden="true"
                >
                  <span className="absolute -left-1 -top-[5px] h-2 w-2 rounded-full bg-red-500" />
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const MAX_CHIPS_MES = 3;

function VistaMes({ rango, hoy, reuniones, abrir, seleccion }: VistaProps) {
  const mes = rango.fecha.slice(0, 7);
  return (
    <div className={`${card} hidden overflow-hidden md:block`}>
      <div className="grid grid-cols-7 border-b border-subtle/70">
        {rango.dias.slice(0, 7).map((d) => (
          <p key={d} className="px-2 py-2 text-center text-xs uppercase tracking-wide text-text-muted">
            {DIA_SEMANA.format(utc(d))}
          </p>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {rango.dias.map((dia) => {
          const delDia = reuniones.filter((r) => enDia(r, dia));
          const otroMes = dia.slice(0, 7) !== mes;
          return (
            <div key={dia} className={`min-h-[7.5rem] border-b border-l border-subtle/50 p-1 first:border-l-0 ${otroMes ? "bg-page/70" : ""}`}>
              <Link
                href={hrefAgenda({ vista: "semana", fecha: dia })}
                className={`mb-1 flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold hover:bg-subtle ${
                  dia === hoy ? "bg-icam-gold text-white hover:bg-icam-gold" : otroMes ? "text-text-muted" : "text-text-primary"
                }`}
                title="Ver la semana"
              >
                {Number(dia.slice(8))}
              </Link>
              <div className="space-y-0.5">
                {delDia.slice(0, MAX_CHIPS_MES).map((r) => (
                  <Link
                    key={r.id}
                    href={abrir(r.id)}
                    scroll={false}
                    className={`flex items-center gap-1 rounded px-1 py-0.5 text-[11px] ${tono(r)} ${seleccion === r.id ? "ring-2 ring-icam-gold" : ""}`}
                  >
                    {!r.todo_el_dia ? <span className="shrink-0 opacity-80">{horaCorta(r.fecha)}</span> : null}
                    <span className="truncate font-medium">{r.asunto ?? "(sin asunto)"}</span>
                    <Marcas r={r} claro={r.externos.length > 0 && !r.cancelada} />
                  </Link>
                ))}
                {delDia.length > MAX_CHIPS_MES ? (
                  <Link href={hrefAgenda({ vista: "semana", fecha: dia })} className="block px-1 text-[11px] font-medium text-icam-900 hover:underline">
                    +{delDia.length - MAX_CHIPS_MES} más
                  </Link>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** En móvil todas las vistas se leen como lista por días. */
function VistaLista({ rango, hoy, reuniones, abrir, seleccion }: VistaProps) {
  const mes = rango.fecha.slice(0, 7);
  const dias = rango.vista === "mes" ? rango.dias.filter((d) => d.slice(0, 7) === mes) : rango.dias;
  const lista = dias
    .map((dia) => ({
      dia,
      delDia: reuniones.filter((r) => enDia(r, dia)).sort((a, b) => Number(b.todo_el_dia) - Number(a.todo_el_dia) || a.fecha.localeCompare(b.fecha)),
    }))
    .filter((d) => rango.vista !== "mes" || d.delDia.length > 0);

  return (
    <div className="space-y-3 md:hidden">
      {lista.map(({ dia, delDia }) => (
        <section key={dia}>
          <h2 className={`mb-1 text-sm font-semibold first-letter:uppercase ${dia === hoy ? "text-[#7d6235]" : "text-text-primary"}`}>
            {DIA_LARGO.format(utc(dia))}
            {dia === hoy ? " · hoy" : ""}
          </h2>
          {delDia.length === 0 ? (
            <p className="text-sm text-text-muted">Sin reuniones</p>
          ) : (
            <ul className="space-y-1.5">
              {delDia.map((r) => (
                <li key={r.id}>
                  <Link
                    href={abrir(r.id)}
                    scroll={false}
                    className={`${card} flex min-h-12 items-center gap-3 px-3 py-2 ${seleccion === r.id ? "ring-2 ring-icam-gold" : ""}`}
                  >
                    <span className={`h-9 w-1 shrink-0 rounded-full ${r.cancelada ? "bg-subtle" : r.externos.length > 0 ? "bg-icam-900" : "bg-subtle"}`} />
                    <span className="w-12 shrink-0 text-xs text-text-muted">
                      {r.todo_el_dia ? "Todo el día" : (
                        <>
                          {horaCorta(r.fecha)}
                          {r.fin ? <span className="block">{horaCorta(r.fin)}</span> : null}
                        </>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-sm font-medium ${r.cancelada ? "line-through text-text-muted" : ""}`}>
                        {r.asunto ?? "(sin asunto)"}
                      </span>
                      <span className="block truncate text-xs text-text-muted">
                        {r.externos.length > 0 ? r.externos.map((e) => e.nombre).join(", ") : "Interna"}
                      </span>
                    </span>
                    <Marcas r={r} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

// ─── Paneles ────────────────────────────────────────────────────────────────

function Panel({ titulo, cerrar, children, cabecera }: { titulo: string; cerrar: string; children: React.ReactNode; cabecera?: React.ReactNode }) {
  return (
    <aside
      className="fixed inset-0 z-[70] overflow-y-auto bg-page p-3 lg:sticky lg:top-[6.5rem] lg:z-auto lg:max-h-[calc(100dvh-8rem)] lg:p-0"
      aria-label={titulo}
    >
      <div className={`${card} p-4`}>
        <div className="mb-3 flex items-start justify-between gap-2">
          <div className="min-w-0">{cabecera}</div>
          <Link href={cerrar} scroll={false} className={`${btn.ghost} min-h-9 shrink-0 px-2`} aria-label="Cerrar">
            <Icon name="x" className="h-5 w-5" />
          </Link>
        </div>
        {children}
      </div>
    </aside>
  );
}

function ReunionPanel({
  detalle: d,
  cerrar,
  userId,
  isAdmin,
  umbral,
}: {
  detalle: ReunionDetalle;
  cerrar: string;
  userId: string;
  isAdmin: boolean;
  umbral: number;
}) {
  const c = useClasificacion();
  const pendientes = d.asistentes
    .filter((a) => a.relacion?.estado === "nueva")
    .map((a) => ({ relacionId: a.relacion!.id, personaId: a.persona.id }));
  useRegistrarPendientes(pendientes);
  const grande = d.n_externos > umbral;
  const enlace = d.url_online?.startsWith("https://") ? d.url_online : null;

  return (
    <Panel
      titulo="Reunión"
      cerrar={cerrar}
      cabecera={
        <>
          <h2 className="text-lg font-semibold text-text-primary">{d.asunto ?? "(sin asunto)"}</h2>
          {d.cancelada ? <Badge tone="red">Ya no está en el calendario</Badge> : null}
        </>
      }
    >
      <dl className="space-y-1.5 text-sm">
        <div className="flex items-start gap-2">
          <Icon name="clock" className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" />
          <dd>
            {fmtFecha(d.todo_el_dia ? d.fecha.slice(0, 10) : d.fecha)}
            {d.todo_el_dia ? " · todo el día" : ` · ${horaCorta(d.fecha)}${d.fin ? `–${horaCorta(d.fin)}` : ""}`}
          </dd>
        </div>
        {d.ubicacion ? (
          <div className="flex items-start gap-2">
            <Icon name="pin" className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" />
            <dd>{d.ubicacion}</dd>
          </div>
        ) : null}
        {enlace ? (
          <div className="flex items-start gap-2">
            <Icon name="video" className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" />
            <dd>
              <a href={enlace} target="_blank" rel="noopener noreferrer" className="text-icam-900 underline">
                Unirse a la reunión en línea
              </a>
            </dd>
          </div>
        ) : null}
        {d.organizador || d.internos.length > 0 ? (
          <div className="flex items-start gap-2">
            <Icon name="users" className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" />
            <dd className="text-text-body">
              {d.organizador ? (
                <>
                  Organiza <span className="font-medium">{d.organizador.nombre}</span>
                  {d.internos.filter((i) => i.email !== d.organizador!.email).length > 0 ? " · " : ""}
                </>
              ) : null}
              {d.internos
                .filter((i) => i.email !== d.organizador?.email)
                .map((i) => i.nombre)
                .join(", ")}
            </dd>
          </div>
        ) : null}
      </dl>

      <section className="mt-4">
        <SectionTitle>Notas de la reunión</SectionTitle>
        <NotasFeed
          notas={d.notas}
          destino={{ reunionId: d.id }}
          userId={userId}
          isAdmin={isAdmin}
          placeholder="Qué se habló, acuerdos, próximos pasos…"
          vacio="Nadie ha tomado notas de esta reunión."
        />
      </section>

      <section className="mt-5">
        <SectionTitle aside={pendientes.length > 0 ? <MarcadorPuntos /> : null}>
          Asistentes externos ({d.asistentes.length})
        </SectionTitle>
        {d.asistentes.length === 0 ? (
          <p className="text-sm text-text-muted">Reunión interna: no hay contactos que clasificar.</p>
        ) : (
          <>
            {grande && pendientes.length >= 2 ? (
              <div className="mb-3 rounded-md border border-icam-gold/40 bg-icam-gold/10 p-3 text-sm">
                <p>
                  Evento con {d.n_externos} externos. Si no te interesa ninguno, archívalos de una vez (sin puntos); siempre se pueden recuperar.
                </p>
                <button
                  type="button"
                  className={`${btn.danger} mt-2 w-full`}
                  disabled={c.pending}
                  onClick={() => c.archivarTodos(pendientes.map((p) => p.relacionId))}
                >
                  <Icon name="archive" className="h-4 w-4" /> Archivar los {pendientes.length} por clasificar
                </button>
              </div>
            ) : null}
            <ul className="space-y-2">
              {d.asistentes.map((a) => (
                <AsistenteItem key={a.persona.id} a={a} reunionId={d.id} userId={userId} isAdmin={isAdmin} abiertoInicial={d.asistentes.length <= 3} />
              ))}
            </ul>
            {pendientes.length > 0 ? (
              <div className="mt-3">
                <AyudaTeclado />
              </div>
            ) : null}
          </>
        )}
      </section>
    </Panel>
  );
}

function AsistenteItem({
  a,
  reunionId,
  userId,
  isAdmin,
  abiertoInicial,
}: {
  a: AsistenteReunion;
  reunionId: string;
  userId: string;
  isAdmin: boolean;
  abiertoInicial: boolean;
}) {
  const c = useClasificacion();
  const [abierto, setAbierto] = useState(abiertoInicial);
  const p = a.persona;
  const pendiente = a.relacion?.estado === "nueva" ? { relacionId: a.relacion.id, personaId: p.id } : null;
  const activo = pendiente && c.activoId === pendiente.relacionId;

  return (
    <li
      id={pendiente ? `pendiente-${pendiente.relacionId}` : undefined}
      className={`rounded-md border p-3 ${activo ? "border-icam-gold ring-1 ring-icam-gold/50" : "border-subtle/70"}`}
    >
      <div className="flex items-start gap-3">
        <Avatar nombre={p.nombre} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Link href={`/contactos/${p.id}`} className="font-medium text-text-primary hover:underline">
              {p.nombre}
            </Link>
            <EstadoChip estado={a.relacion?.estado} />
          </div>
          <p className="truncate text-xs text-text-muted">{[p.cargo, p.empresa?.nombre].filter(Boolean).join(" · ") || p.email}</p>
          {!pendiente && p.etiquetas.length > 0 ? (
            <div className="mt-1 flex flex-wrap gap-1">
              {p.etiquetas.map((e) => (
                <Badge key={e.id} tone={e.tipo === "general" ? "navy" : "outline"}>
                  {e.nombre}
                </Badge>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {pendiente ? (
        <div className="mt-3">
          <ClasificarControles pendiente={pendiente} />
        </div>
      ) : null}

      <button
        type="button"
        className="mt-2 flex min-h-9 w-full items-center justify-between rounded px-1 text-left text-xs font-medium text-text-muted hover:text-text-primary"
        aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)}
      >
        <span className="inline-flex items-center gap-1">
          <Icon name="note" className="h-3.5 w-3.5" />
          Notas sobre {p.nombre.split(" ")[0]} ({a.notas.length})
        </span>
        <Icon name={abierto ? "chevronLeft" : "chevronRight"} className={`h-4 w-4 transition ${abierto ? "-rotate-90" : ""}`} />
      </button>
      {abierto ? (
        <div className="mt-1">
          <NotasFeed
            notas={a.notas}
            destino={{ personaId: p.id, reunionId }}
            userId={userId}
            isAdmin={isAdmin}
            mostrarReunion
            reunionActual={reunionId}
            placeholder={`Nota sobre ${p.nombre.split(" ")[0]} en esta reunión…`}
            vacio="Sin notas sobre esta persona."
          />
        </div>
      ) : null}
    </li>
  );
}

function BandejaPanel({ bandeja, cerrar }: { bandeja: { grupos: GrupoPendiente[]; total: number }; cerrar: string }) {
  const c = useClasificacion();
  const pendientes = bandeja.grupos.flatMap((g) => g.relaciones.map((r) => ({ relacionId: r.id, personaId: r.persona.id })));
  useRegistrarPendientes(pendientes);
  const mostrados = pendientes.length;

  return (
    <Panel
      titulo="Por clasificar"
      cerrar={cerrar}
      cabecera={
        <>
          <h2 className="text-lg font-semibold text-text-primary">Por clasificar</h2>
          <p className="text-sm text-text-muted">
            Ponle al menos una etiqueta a cada contacto o archívalo. 1 punto por contacto clasificado.
          </p>
        </>
      }
    >
      {mostrados === 0 ? (
        <EmptyState title="Todo clasificado">Cuando tengas reuniones con contactos nuevos aparecerán aquí.</EmptyState>
      ) : (
        <>
          <div className="mb-3 flex items-center justify-between text-sm text-text-muted">
            <span>
              {bandeja.total} pendiente{bandeja.total === 1 ? "" : "s"}
              {bandeja.total > mostrados ? ` · mostrando los ${mostrados} más recientes` : ""}
            </span>
            <MarcadorPuntos />
          </div>
          <div className="space-y-4">
            {bandeja.grupos.map((g) => (
              <section key={g.reunion?.id ?? "sin-reunion"}>
                <div className="mb-1.5 flex items-start justify-between gap-2">
                  {g.reunion ? (
                    <Link href={hrefReunion(g.reunion)} scroll={false} className="min-w-0 text-sm hover:underline">
                      <span className="block truncate font-medium text-text-primary">{g.reunion.asunto ?? "(sin asunto)"}</span>
                      <span className="text-xs text-text-muted">
                        {fmtFecha(g.reunion.fecha)} · {horaCorta(g.reunion.fecha)}
                        {g.grande ? ` · evento con ${g.reunion.n_externos} externos` : ""}
                      </span>
                    </Link>
                  ) : (
                    <p className="text-sm font-medium text-text-primary">Altas manuales y bolsa común</p>
                  )}
                  {g.grande && g.relaciones.length >= 2 ? (
                    <button
                      type="button"
                      className={`${btn.danger} min-h-9 shrink-0 px-2 text-xs`}
                      disabled={c.pending}
                      onClick={() => c.archivarTodos(g.relaciones.map((r) => r.id))}
                    >
                      Archivar {g.relaciones.length}
                    </button>
                  ) : null}
                </div>
                <ul className="space-y-2">
                  {g.relaciones.map((r) => {
                    const activo = c.activoId === r.id;
                    return (
                      <li
                        key={r.id}
                        id={`pendiente-${r.id}`}
                        className={`rounded-md border p-3 ${activo ? "border-icam-gold ring-1 ring-icam-gold/50" : "border-subtle/70"}`}
                      >
                        <div className="mb-2 flex items-start gap-3">
                          <Avatar nombre={r.persona.nombre} size="sm" />
                          <div className="min-w-0">
                            <Link href={`/contactos/${r.persona.id}`} className="font-medium text-text-primary hover:underline">
                              {r.persona.nombre}
                            </Link>
                            <p className="truncate text-xs text-text-muted">
                              {[r.persona.cargo, r.persona.empresa?.nombre].filter(Boolean).join(" · ") || r.persona.email || r.persona.telefono}
                            </p>
                          </div>
                        </div>
                        <ClasificarControles pendiente={{ relacionId: r.id, personaId: r.persona.id }} />
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
          <div className="mt-4">
            <AyudaTeclado />
          </div>
        </>
      )}
    </Panel>
  );
}
