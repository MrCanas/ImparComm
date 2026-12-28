"use client";

import { AreaTrend, BarRanking, ColumnasDobles, DonutChart, Funnel, Heatmap } from "@/components/charts/Charts";
import { AnimatedNumber } from "@/components/fx/AnimatedNumber";
import { ProgressBar } from "@/components/fx/Progress";
import { Reveal } from "@/components/fx/Reveal";
import { Icon, type IconName } from "@/components/ui/Icon";
import { SectionTitle } from "@/components/ui/PageHeader";
import { Segmented } from "@/components/ui/Segmented";
import { card } from "@/components/ui/styles";
import type { StatsEmpleado, StatsEquipo } from "@/modules/crm/data";
import { RANGOS_ANALITICAS as RANGOS } from "@/modules/crm/types";
import type { Objetivo } from "@/modules/crm/gamificacion";
import { ListaObjetivos, ResumenActividad } from "@/modules/crm/ui/Actividad";

function Kpi({ titulo, valor, sub, icon, i }: { titulo: string; valor: number; sub: string; icon: IconName; i: number }) {
  return (
    <Reveal index={i} className={`${card} fx-lift p-4`}>
      <p className="rotulo flex w-full items-center justify-between">
        {titulo} <Icon name={icon} className="h-4 w-4 text-icam-gold" />
      </p>
      <p className="cifra mt-3 text-4xl">
        <AnimatedNumber value={valor} />
      </p>
      <p className="mt-2 text-[13px] text-text-muted">{sub}</p>
    </Reveal>
  );
}

export function Analiticas({
  rango,
  vista,
  esAdmin,
  stats,
  equipo,
  hoy,
  resumen,
  userId,
  puntos,
}: {
  rango: number;
  vista: "yo" | "equipo";
  esAdmin: boolean;
  stats: StatsEmpleado;
  equipo: StatsEquipo | null;
  hoy: string;
  resumen: { racha: number; mejorRacha: number; posicion: number; totalEquipo: number; objetivos: Objetivo[] };
  userId: string;
  puntos: { total: number; porBono: number; haciaSiguiente: number; importeBono: number; conseguidos: number };
}) {
  const href = (r: number, v: string = vista) => `/analiticas?rango=${r}${v === "equipo" ? "&vista=equipo" : ""}`;
  const suma = (k: "contactados" | "clasificados" | "incluidos") => stats.serie.reduce((s, d) => s + Number(d[k]), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {esAdmin ? (
          <Segmented
            label="De quién"
            value={vista}
            options={[
              { key: "yo", label: "Mi actividad", href: href(rango, "yo") },
              { key: "equipo", label: "Equipo", href: href(rango, "equipo") },
            ]}
          />
        ) : (
          <span />
        )}
        <Segmented label="Periodo" value={String(rango)} options={RANGOS.map((r) => ({ key: String(r), label: `Últimos ${r} días`, href: href(r) }))} />
      </div>

      {vista === "equipo" && equipo ? (
        <VistaEquipo equipo={equipo} rango={rango} userId={userId} />
      ) : (
        <>
          <ResumenActividad {...resumen} />

          <section className={`${card} p-5`}>
            <SectionTitle>Puntos y bonos</SectionTitle>
            <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
              <p>
                <span className="cifra text-5xl">
                  <AnimatedNumber value={puntos.total} />
                </span>
                <span className="ml-2 text-xs font-bold uppercase tracking-[0.18em] text-icam-gold-hover">puntos</span>
              </p>
              <div className="min-w-[14rem] flex-1">
                <ProgressBar value={puntos.haciaSiguiente / puntos.porBono} className="h-1.5" label="Progreso hacia el próximo bono" />
                <p className="mt-2 text-sm text-text-muted">
                  Te faltan {puntos.porBono - puntos.haciaSiguiente} para un bono de {puntos.importeBono} € · {puntos.conseguidos} conseguido
                  {puntos.conseguidos === 1 ? "" : "s"}. Ganas 1 punto por cada contacto que clasificas.
                </p>
              </div>
            </div>
          </section>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi i={0} titulo="Contactados" valor={suma("contactados")} sub={`en hitos · ${rango} días`} icon="check" />
            <Kpi i={1} titulo="Clasificados" valor={suma("clasificados")} sub={`contactos nuevos etiquetados · ${rango} días`} icon="cards" />
            <Kpi i={2} titulo="Invitados" valor={suma("incluidos")} sub={`a hitos · ${rango} días`} icon="mail" />
            <Kpi i={3} titulo="Récord diario" valor={stats.totales.max_contactos_dia} sub="contactos en un día" icon="fire" />
          </div>

          <section className={`${card} p-4`}>
            <SectionTitle>Tu actividad día a día</SectionTitle>
            <AreaTrend
              data={stats.serie}
              xKey="dia"
              series={[
                { key: "contactados", label: "Contactados en hitos" },
                { key: "clasificados", label: "Clasificados" },
              ]}
              height={240}
            />
          </section>

          <div className="grid gap-3 lg:grid-cols-2">
            <section className={`${card} p-4`}>
              <SectionTitle>Por qué canal contactas</SectionTitle>
              <DonutChart data={stats.canales.map((c) => ({ name: c.canal, value: Number(c.n) }))} centro="contactos" />
            </section>
            <section className={`${card} p-4`}>
              <SectionTitle>Tus hitos · de invitados a contactados</SectionTitle>
              <Funnel items={stats.hitos.slice(0, 6).map((h) => ({ ...h, incluidos: Number(h.incluidos), contactados: Number(h.contactados) }))} />
            </section>
          </div>

          <section className={`${card} p-4`}>
            <SectionTitle>Mapa de constancia · últimos 6 meses</SectionTitle>
            <Heatmap dias={stats.dias_activos} hoy={hoy} />
          </section>

          <section id="objetivos" className="scroll-mt-24">
            <SectionTitle>Objetivos</SectionTitle>
            <ListaObjetivos objetivos={resumen.objetivos} />
          </section>
        </>
      )}
    </div>
  );
}

function VistaEquipo({ equipo, rango, userId }: { equipo: StatsEquipo; rango: number; userId: string }) {
  const tot = equipo.ranking.reduce(
    (a, r) => ({ c: a.c + Number(r.contactados), k: a.k + Number(r.clasificados), i: a.i + Number(r.incluidos) }),
    { c: 0, k: 0, i: 0 },
  );
  const activos = equipo.ranking.filter((r) => Number(r.xp) > 0).length;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi i={0} titulo="Contactados" valor={tot.c} sub={`equipo · ${rango} días`} icon="check" />
        <Kpi i={1} titulo="Clasificados" valor={tot.k} sub={`equipo · ${rango} días`} icon="cards" />
        <Kpi i={2} titulo="Invitados" valor={tot.i} sub={`equipo · ${rango} días`} icon="mail" />
        <Kpi i={3} titulo="Empleados activos" valor={activos} sub={`de ${equipo.ranking.length} empleados`} icon="users" />
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <section className={`${card} p-4`}>
          <SectionTitle>Actividad del periodo · contactos + clasificados</SectionTitle>
          <BarRanking
            unidad="acciones"
            destacar={userId}
            items={equipo.ranking.map((r) => ({
              id: r.id,
              nombre: r.nombre,
              valor: Number(r.xp),
              detalle: `${r.contactados} contactados · ${r.clasificados} clasificados · ${r.incluidos} invitados`,
            }))}
          />
        </section>
        <section className={`${card} p-4`}>
          <SectionTitle>Semana a semana</SectionTitle>
          <ColumnasDobles
            data={equipo.semanal.map((s) => ({ ...s, contactados: Number(s.contactados), clasificados: Number(s.clasificados) }))}
            xKey="semana"
            series={[
              { key: "contactados", label: "Contactados" },
              { key: "clasificados", label: "Clasificados" },
            ]}
            height={260}
          />
        </section>
      </div>

      <section className={`${card} p-4`}>
        <SectionTitle>Hitos generales · avance del equipo</SectionTitle>
        <Funnel items={equipo.hitos.map((h) => ({ ...h, incluidos: Number(h.incluidos), contactados: Number(h.contactados) }))} />
      </section>
    </>
  );
}
