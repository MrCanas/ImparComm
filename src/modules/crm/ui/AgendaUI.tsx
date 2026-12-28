"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import { Badge, EstadoChip } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { EmptyState, SectionTitle } from "@/components/ui/PageHeader";
import { Segmented } from "@/components/ui/Segmented";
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
  useClasificacion,
  useRegistrarPendientes,
} from "@/modules/crm/ui/Clasificacion";
import { Avatar } from "@/modules/crm/ui/ContactList";
import { hrefReunion } from "@/modules/crm/enlaces";
import { EtiquetasReunion } from "@/modules/crm/ui/EtiquetasReunion";
import { NotasFeed } from "@/modules/crm/ui/NotasFeed";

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
  /** Equipo cuya agenda se está viendo (vacío: la mía). */
  equipo?: string | null;
}

function hrefAgenda({ vista, fecha, reunion, porClasificar, equipo }: Estado): string {
  const q = new URLSearchParams({ vista, fecha });
  if (equipo) q.set("equipo", equipo);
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

function iniciales(nombre: string) {
  const partes = nombre.trim().split(/\s+/);
  return `${partes[0]?.[0] ?? ""}${partes.length > 1 ? partes[partes.length - 1]![0] : ""}`.toUpperCase();
}

/** En la agenda de un equipo, las reuniones de los compañeros llevan sus iniciales delante. */
function titulo(r: ReunionAgenda) {
  const asunto = r.asunto ?? "(sin asunto)";
  return r.mia || r.calendarios.length === 0 ? asunto : `${r.calendarios.map(iniciales).join("+")} · ${asunto}`;
}

function tono(r: ReunionAgenda) {
  if (r.cancelada) return "bg-page text-text-muted line-through border border-dashed border-ink/15";
  return r.externos.length > 0 ? "bg-icam-900 text-white hover:bg-icam-800" : "bg-linen text-text-body hover:bg-linen";
}

function Marcas({ r, claro = false }: { r: ReunionAgenda; claro?: boolean }) {
  const pendientes = pendientesDe(r);
  return (
    <>
      {r.etiquetas.length > 0 ? (
        <span title={`Clasificada: ${r.etiquetas.map((e) => e.nombre).join(", ")}`} className="flex shrink-0">
          <Icon name="tag" className={`h-3 w-3 ${claro ? "text-white/80" : "text-text-muted"}`} />
        </span>
      ) : null}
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
  equipos,
  equipo,
}: {
  /** Equipos del empleado y cuál se está viendo (null: su propia agenda). */
  equipos: { id: string; nombre: string }[];
  equipo: string | null;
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
  const base: Estado = { vista: rango.vista, fecha: rango.fecha, equipo };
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
      {/* Barra: periodo a la izquierda; vista y bandeja a la derecha */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 space-y-2">
          <p className="rotulo rotulo-marca">Agenda</p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="titular titular-pagina first-letter:uppercase">{rango.titulo}</h1>
            <div className="flex items-center gap-1">
              <Link href={hrefAgenda({ ...base, fecha: rango.anterior })} className={`${btn.ghost} min-h-10 px-2`} aria-label="Periodo anterior" title="Anterior">
                <Icon name="chevronLeft" className="h-5 w-5" />
              </Link>
              <Link href={hrefAgenda({ ...base, fecha: hoy })} className={`${btn.secondary} min-h-10 px-3`}>
                Hoy
              </Link>
              <Link href={hrefAgenda({ ...base, fecha: rango.siguiente })} className={`${btn.ghost} min-h-10 px-2`} aria-label="Periodo siguiente" title="Siguiente">
                <Icon name="chevronRight" className="h-5 w-5" />
              </Link>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            label="Vista"
            value={rango.vista}
            options={VISTAS.map((v) => ({ key: v.key, label: v.label, href: hrefAgenda({ ...base, vista: v.key, porClasificar }) }))}
          />
          <Link
            href={porClasificar ? cerrar : hrefAgenda({ ...base, porClasificar: true })}
            className={`${pendientesTotal > 0 ? btn.gold : btn.secondary} min-h-10`}
            aria-pressed={porClasificar}
          >
            <Icon name="tag" className="h-4 w-4" />
            Por clasificar
            <span className={`rounded-full px-1.5 text-xs tracking-normal ${pendientesTotal > 0 ? "bg-white/25" : "bg-ink/10"}`}>{pendientesTotal}</span>
          </Link>
        </div>
      </div>

      {equipos.length > 0 ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Segmented
            label="De quién es la agenda"
            value={equipo ?? ""}
            options={[
              { key: "", label: "Mi agenda", href: hrefAgenda({ ...base, equipo: null }) },
              ...equipos.map((e) => ({ key: e.id, label: e.nombre, href: hrefAgenda({ ...base, equipo: e.id }) })),
            ]}
          />
          {equipo ? (
            <p className="text-[13px] text-text-muted">
              Tus reuniones y las de quien comparte su calendario con el equipo (con sus iniciales delante).{" "}
              <Link href="/equipos" className="border-b border-icam-gold/50 text-icam-900 hover:border-icam-900">
                Qué comparto yo
              </Link>
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Leyenda: qué significa cada color */}
      <ul className="hidden flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-text-muted md:flex" aria-label="Leyenda">
        <li className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-[2px] bg-icam-900" aria-hidden="true" /> Con personas de fuera
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-[2px] bg-linen ring-1 ring-ink/15" aria-hidden="true" /> Interna
        </li>
        <li className="flex items-center gap-1.5">
          <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-icam-gold px-1 text-[10px] font-bold leading-none text-white" aria-hidden="true">2</span>
          Contactos por clasificar
        </li>
        <li className="flex items-center gap-1.5">
          <Icon name="tag" className="h-3.5 w-3.5" /> Reunión clasificada
        </li>
        <li className="flex items-center gap-1.5">
          <Icon name="note" className="h-3.5 w-3.5" /> Tiene notas
        </li>
        <li className="ml-auto">Pulsa una reunión para ver sus notas y asistentes.</li>
      </ul>

      <div className={panel ? "lg:grid lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-start lg:gap-4" : ""}>
        <div className="min-w-0">
          {reuniones.length === 0 ? (
            <p className="mb-3 rounded-[3px] border border-l-2 border-ink/12 border-l-icam-gold bg-card px-4 py-3 text-sm text-text-muted">
              {equipo
                ? "No hay reuniones del equipo en este periodo."
                : "No hay reuniones en este periodo. Llegan solas desde tu calendario de Outlook: no hay que añadirlas aquí."}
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
      <div className="grid border-b border-ink/10" style={{ gridTemplateColumns: columnas }}>
        <div />
        {rango.dias.map((dia) => (
          <div key={dia} className="border-l border-ink/10 px-2 py-2 text-center">
            <p className="rotulo">{DIA_SEMANA.format(utc(dia))}</p>
            <p
              className={`mx-auto mt-0.5 flex h-8 w-8 items-center justify-center rounded-full text-base font-bold ${
                dia === hoy ? "bg-icam-gold text-white" : "text-text-primary"
              }`}
            >
              {Number(dia.slice(8))}
            </p>
          </div>
        ))}
      </div>

      {hayTodoElDia ? (
        <div className="grid border-b border-ink/10 bg-linen/60" style={{ gridTemplateColumns: columnas }}>
          <div className="px-1 py-1 text-right text-[10px] text-text-muted">Todo el día</div>
          {todoElDia.map((lista, i) => (
            <div key={rango.dias[i]} className="space-y-1 border-l border-ink/10 p-1">
              {lista.map((r) => (
                <Link
                  key={r.id}
                  href={abrir(r.id)}
                  scroll={false}
                  className={`flex items-center gap-1 truncate rounded px-1.5 py-0.5 text-xs font-bold ${tono(r)} ${seleccion === r.id ? "ring-2 ring-icam-gold" : ""}`}
                >
                  <span className="truncate">{titulo(r)}</span>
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
            <div key={dia} className={`relative border-l border-ink/10 ${dia === hoy ? "bg-icam-gold/[0.04]" : ""}`}>
              {horas.map((h) => (
                <div key={h} className="border-t border-ink/10" style={{ height: HORA_PX }} />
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
                    className={`absolute overflow-hidden rounded-[3px] px-1.5 py-0.5 text-xs shadow-card transition ${tono(r)} ${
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
                      <span className="truncate font-bold">{titulo(r)}</span>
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
                  className="pointer-events-none absolute inset-x-0 z-20 border-t-2 border-danger"
                  style={{ top: ((ahora.minutos - minH * 60) / 60) * HORA_PX }}
                  aria-hidden="true"
                >
                  <span className="absolute -left-1 -top-[5px] h-2 w-2 rounded-full bg-danger-soft0" />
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
      <div className="grid grid-cols-7 border-b border-ink/10">
        {rango.dias.slice(0, 7).map((d) => (
          <p key={d} className="px-2 py-2 text-center rotulo">
            {DIA_SEMANA.format(utc(d))}
          </p>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {rango.dias.map((dia) => {
          const delDia = reuniones.filter((r) => enDia(r, dia));
          const otroMes = dia.slice(0, 7) !== mes;
          return (
            <div key={dia} className={`min-h-[7.5rem] border-b border-l border-ink/10 p-1 first:border-l-0 ${otroMes ? "bg-linen/60" : ""}`}>
              <Link
                href={hrefAgenda({ vista: "semana", fecha: dia })}
                className={`mb-1 flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold hover:bg-linen ${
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
                    <span className="truncate font-bold">{titulo(r)}</span>
                    <Marcas r={r} claro={r.externos.length > 0 && !r.cancelada} />
                  </Link>
                ))}
                {delDia.length > MAX_CHIPS_MES ? (
                  <Link href={hrefAgenda({ vista: "semana", fecha: dia })} className="block px-1 text-[11px] font-bold text-icam-900 hover:underline">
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
          <h2 className={`rotulo mb-2 ${dia === hoy ? "!text-icam-gold-hover" : ""}`}>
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
                    <span className={`h-9 w-1 shrink-0 rounded-full ${r.cancelada ? "bg-linen" : r.externos.length > 0 ? "bg-icam-900" : "bg-linen"}`} />
                    <span className="w-12 shrink-0 text-xs text-text-muted">
                      {r.todo_el_dia ? "Todo el día" : (
                        <>
                          {horaCorta(r.fecha)}
                          {r.fin ? <span className="block">{horaCorta(r.fin)}</span> : null}
                        </>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-sm font-bold ${r.cancelada ? "line-through text-text-muted" : ""}`}>
                        {r.asunto ?? "(sin asunto)"}
                      </span>
                      <span className="block truncate text-xs text-text-muted">
                        {r.externos.length > 0 ? r.externos.map((e) => e.nombre).join(", ") : "Interna"}
                      </span>
                      {r.calendarios.length > 0 ? (
                        <span className="block truncate text-xs font-bold text-icam-gold-hover">
                          {r.mia ? "También de " : "De "}
                          {r.calendarios.join(", ")}
                        </span>
                      ) : null}
                      {r.etiquetas.length > 0 ? (
                        <span className="mt-1 flex flex-wrap gap-1">
                          {r.etiquetas.map((e) => (
                            <Badge key={e.id} tone={e.tipo === "general" ? "navy" : "outline"}>
                              {e.nombre}
                            </Badge>
                          ))}
                        </span>
                      ) : null}
                    </span>
                    <Marcas r={{ ...r, etiquetas: [] }} />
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
      className="fixed inset-0 z-[70] overflow-y-auto overscroll-contain bg-page lg:sticky lg:top-20 lg:z-auto lg:max-h-[calc(100dvh-6rem)] lg:bg-transparent"
      aria-label={titulo}
    >
      {/* En móvil el panel ocupa la pantalla: barra fija para volver. */}
      <div className="sticky top-0 z-10 flex items-center border-b border-ink/10 bg-page/95 px-2 pt-safe backdrop-blur lg:hidden">
        <Link href={cerrar} scroll={false} className="inline-flex min-h-12 items-center gap-1 px-2 text-sm font-bold text-icam-900">
          <Icon name="chevronLeft" className="h-5 w-5" /> Volver a la agenda
        </Link>
      </div>
      <div className={`${card} m-3 p-4 pb-6 sm:p-5 lg:m-0`}>
        <div className="mb-4 flex items-start justify-between gap-2">
          <div className="min-w-0">{cabecera}</div>
          <Link href={cerrar} scroll={false} className={`${btn.ghost} hidden min-h-9 shrink-0 px-2 lg:inline-flex`} aria-label="Cerrar">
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
    .map((a) => ({ relacionId: a.relacion!.id, personaId: a.persona.id, reunionId: d.id }));
  useRegistrarPendientes(pendientes);
  const grande = d.n_externos > umbral;
  const enlace = d.url_online?.startsWith("https://") ? d.url_online : null;

  return (
    <Panel
      titulo="Reunión"
      cerrar={cerrar}
      cabecera={
        <>
          <p className="rotulo mb-1.5">Reunión</p>
          <h2 className="titular titular-tarjeta !normal-case !tracking-normal text-xl">{d.asunto ?? "(sin asunto)"}</h2>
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
        {d.calendarios.length > 0 ? (
          <div className="flex items-start gap-2">
            <Icon name="calendar" className="mt-0.5 h-4 w-4 shrink-0 text-icam-gold" />
            <dd>
              {d.mia ? "También en el calendario de " : "Del calendario de "}
              <span className="font-bold">{d.calendarios.join(", ")}</span>
              <span className="text-text-muted"> · compartido con tu equipo</span>
            </dd>
          </div>
        ) : null}
        {d.organizador || d.internos.length > 0 ? (
          <div className="flex items-start gap-2">
            <Icon name="users" className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" />
            <dd className="text-text-body">
              {d.organizador ? (
                <>
                  Organiza <span className="font-bold">{d.organizador.nombre}</span>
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

      <section className="mt-5 border-t border-ink/10 pt-4">
        <SectionTitle>Clasifica la reunión</SectionTitle>
        <p className="mb-2 text-xs text-text-muted">¿De qué iba? Ponle una o varias etiquetas. Son las mismas que usas con los contactos.</p>
        <EtiquetasReunion
          key={d.id}
          reunionId={d.id}
          actuales={d.etiquetas}
          contactos={d.asistentes
            .filter((a) => a.relacion && a.relacion.estado !== "archivada")
            .map((a) => ({ nombre: a.persona.nombre, etiquetaIds: a.persona.etiquetas.map((e) => e.id) }))}
        />
      </section>

      <section className="mt-5 border-t border-ink/10 pt-4">
        <SectionTitle>Personas de fuera ({d.asistentes.length})</SectionTitle>
        {d.asistentes.length === 0 ? (
          <p className="text-sm text-text-muted">Reunión interna: no hay nadie a quien clasificar.</p>
        ) : (
          <>
            {grande && pendientes.length >= 2 ? (
              <div className="mb-3 rounded-[3px] border border-icam-gold/40 bg-icam-gold/10 p-3 text-sm">
                <p>
                  En esta reunión había {d.n_externos} personas de fuera. Si no te interesa ninguna, archívalas todas de una vez; siempre se pueden recuperar.
                </p>
                <button
                  type="button"
                  className={`${btn.secondary} mt-2 w-full`}
                  disabled={c.pending}
                  onClick={() => c.archivarTodos(pendientes.map((p) => p.relacionId))}
                >
                  <Icon name="archive" className="h-4 w-4" /> Archivar los {pendientes.length} por clasificar
                </button>
              </div>
            ) : null}
            <ul className="space-y-2">
              {d.asistentes.map((a) => (
                <AsistenteItem key={a.persona.id} a={a} reunionId={d.id} userId={userId} isAdmin={isAdmin} abiertoInicial={d.asistentes.length <= 3 || a.notas.length > 0} />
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
      <section className="mt-5 border-t border-ink/10 pt-4">
        <SectionTitle>Comentarios de la reunión</SectionTitle>
        <NotasFeed
          notas={d.notas}
          destino={{ reunionId: d.id }}
          userId={userId}
          isAdmin={isAdmin}
          placeholder="Qué se habló, acuerdos, próximos pasos…"
          vacio="Nadie ha tomado notas de esta reunión."
        />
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
  const pendiente = a.relacion?.estado === "nueva" ? { relacionId: a.relacion.id, personaId: p.id, reunionId } : null;
  const activo = pendiente && c.activoId === pendiente.relacionId;
  // Sin relación propia ni compartida solo se ve quién es: ni notas ni ficha.
  const conocida = Boolean(a.relacion || a.de);

  return (
    <li
      id={pendiente ? `pendiente-${pendiente.relacionId}` : undefined}
      className={`rounded-[3px] border p-3 ${activo ? "border-icam-gold ring-1 ring-icam-gold/50" : "border-ink/10"}`}
    >
      <div className="flex items-start gap-3">
        <Avatar nombre={p.nombre} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {a.relacion || a.de ? (
              <Link href={`/contactos/${p.id}`} className="inline-flex min-h-9 items-center font-bold text-text-primary underline decoration-ink/20 underline-offset-4 hover:decoration-icam-900">
                {p.nombre}
              </Link>
            ) : (
              <span className="inline-flex min-h-9 items-center font-bold text-text-primary">{p.nombre}</span>
            )}
            <EstadoChip estado={a.relacion?.estado} />
            {!a.relacion ? <Badge tone="outline">{a.de ? `Contacto de ${a.de}` : "No es contacto tuyo"}</Badge> : null}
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

      {conocida ? <button
        type="button"
        className="mt-2 flex min-h-9 w-full items-center justify-between rounded px-1 text-left text-xs font-bold text-text-muted hover:text-text-primary"
        aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)}
      >
        <span className="inline-flex items-center gap-1">
          <Icon name="note" className="h-3.5 w-3.5" />
          Notas sobre {p.nombre.split(" ")[0]} ({a.notas.length})
        </span>
        <Icon name={abierto ? "chevronLeft" : "chevronRight"} className={`h-4 w-4 transition ${abierto ? "-rotate-90" : ""}`} />
      </button> : null}
      {conocida && abierto ? (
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
  const pendientes = bandeja.grupos.flatMap((g) => g.relaciones.map((r) => ({ relacionId: r.id, personaId: r.persona.id, reunionId: g.reunion?.id ?? null })));
  useRegistrarPendientes(pendientes);
  const mostrados = pendientes.length;

  return (
    <Panel
      titulo="Por clasificar"
      cerrar={cerrar}
      cabecera={
        <>
          <p className="rotulo mb-1.5">Bandeja</p>
          <h2 className="titular titular-seccion">Por <em>clasificar</em></h2>
          <p className="mt-2 text-sm text-text-muted">
            Personas nuevas de tus reuniones. A cada una: <strong className="text-ink">1.</strong> elige una o varias etiquetas y{" "}
            <strong className="text-ink">2.</strong> pulsa «Clasificar». Si no te interesa, «Archivar».
          </p>
        </>
      }
    >
      {mostrados === 0 ? (
        <EmptyState title="Todo clasificado">Cuando tengas reuniones con contactos nuevos aparecerán aquí.</EmptyState>
      ) : (
        <>
          <p className="mb-3 text-sm text-text-muted">
            {bandeja.total} pendiente{bandeja.total === 1 ? "" : "s"}
            {bandeja.total > mostrados ? ` · mostrando los ${mostrados} más recientes` : ""}
          </p>
          <div className="space-y-4">
            {bandeja.grupos.map((g) => (
              <section key={g.reunion?.id ?? "sin-reunion"}>
                <div className="mb-1.5 flex items-start justify-between gap-2">
                  {g.reunion ? (
                    <Link href={hrefReunion(g.reunion)} scroll={false} className="min-w-0 text-sm hover:underline">
                      <span className="block truncate font-bold text-text-primary">{g.reunion.asunto ?? "(sin asunto)"}</span>
                      <span className="text-xs text-text-muted">
                        {fmtFecha(g.reunion.fecha)} · {horaCorta(g.reunion.fecha)}
                        {g.grande ? ` · ${g.reunion.n_externos} personas de fuera` : ""}
                      </span>
                    </Link>
                  ) : (
                    <p className="text-sm font-bold text-text-primary">Altas manuales y bolsa común</p>
                  )}
                  {g.grande && g.relaciones.length >= 2 ? (
                    <button
                      type="button"
                      className={`${btn.secondary} min-h-9 shrink-0 px-2 text-[11px]`}
                      disabled={c.pending}
                      onClick={() => c.archivarTodos(g.relaciones.map((r) => r.id))}
                    >
                      Archivar los {g.relaciones.length}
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
                        className={`rounded-[3px] border p-3 ${activo ? "border-icam-gold ring-1 ring-icam-gold/50" : "border-ink/10"}`}
                      >
                        <div className="mb-2 flex items-start gap-3">
                          <Avatar nombre={r.persona.nombre} size="sm" />
                          <div className="min-w-0">
                            <Link href={`/contactos/${r.persona.id}`} className="font-bold text-text-primary hover:underline">
                              {r.persona.nombre}
                            </Link>
                            <p className="truncate text-xs text-text-muted">
                              {[r.persona.cargo, r.persona.empresa?.nombre].filter(Boolean).join(" · ") || r.persona.email || r.persona.telefono}
                            </p>
                          </div>
                        </div>
                        <ClasificarControles pendiente={{ relacionId: r.id, personaId: r.persona.id, reunionId: g.reunion?.id ?? null }} />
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
