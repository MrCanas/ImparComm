"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { Badge, ESTADO_RELACION } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { EmptyState } from "@/components/ui/PageHeader";
import { Segmented } from "@/components/ui/Segmented";
import { btn, card, input } from "@/components/ui/styles";
import { fmtFechaCorta, hoyMadrid } from "@/lib/format";
import type { Etiqueta, Relacion } from "@/modules/crm/types";

type Filtro = "activos" | "nueva" | "clasificada" | "archivada" | "vencidos" | "equipo";

const FILTROS: { key: Filtro; label: string }[] = [
  { key: "activos", label: "Todos" },
  { key: "nueva", label: "Por clasificar" },
  { key: "clasificada", label: "Clasificados" },
  { key: "vencidos", label: "Toca volver a verse" },
  { key: "archivada", label: "Archivados" },
];

function normalizar(s: string): string {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

export function ContactList({
  relaciones,
  etiquetas,
  compartidos = [],
}: {
  relaciones: Relacion[];
  etiquetas: Etiqueta[];
  /** Contactos que comparten los compañeros de equipo (no están entre los propios). */
  compartidos?: Relacion[];
}) {
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("activos");
  const [etiqueta, setEtiqueta] = useState("");
  const hoy = hoyMadrid();

  const conteo = useMemo(() => {
    const c: Record<Filtro, number> = { activos: 0, nueva: 0, clasificada: 0, archivada: 0, vencidos: 0, equipo: compartidos.length };
    for (const r of relaciones) {
      c[r.estado] += 1;
      if (r.estado !== "archivada") c.activos += 1;
      if (r.estado === "clasificada" && r.proximo_recordatorio && r.proximo_recordatorio <= hoy) c.vencidos += 1;
    }
    return c;
  }, [relaciones, compartidos, hoy]);

  const visibles = useMemo(() => {
    const term = normalizar(q.trim());
    return (filtro === "equipo" ? compartidos : relaciones).filter((r) => {
      if (filtro === "activos" && r.estado === "archivada") return false;
      if (filtro === "vencidos" && !(r.estado === "clasificada" && r.proximo_recordatorio && r.proximo_recordatorio <= hoy)) return false;
      if ((filtro === "nueva" || filtro === "clasificada" || filtro === "archivada") && r.estado !== filtro) return false;
      if (etiqueta && !r.persona.etiquetas.some((e) => e.id === etiqueta)) return false;
      if (!term) return true;
      const p = r.persona;
      return normalizar([p.nombre, p.email, p.empresa?.nombre, p.cargo, p.telefono].filter(Boolean).join(" ")).includes(term);
    });
  }, [relaciones, compartidos, q, filtro, etiqueta, hoy]);

  if (relaciones.length === 0 && compartidos.length === 0) {
    return (
      <EmptyState
        title="Aún no tienes contactos"
        action={<Link href="/contactos/nuevo" className={btn.primary}>Añadir el primero</Link>}
      >
        Cuando se conecte tu calendario aparecerán aquí las personas externas de tus reuniones. Mientras tanto
        puedes añadirlas a mano, por ejemplo tras una comida.
      </EmptyState>
    );
  }

  return (
    <div className="space-y-4">
      <label className="relative block">
        <span className="sr-only">Buscar</span>
        <Icon name="search" className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-icam-gold" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Busca a alguien por nombre, empresa o correo…"
          className={`${input} min-h-[52px] pl-12 text-base shadow-card`}
        />
      </label>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Segmented label="Qué contactos ver" value={filtro} onChange={setFiltro} options={[...FILTROS, ...(compartidos.length > 0 ? [{ key: "equipo" as const, label: "De mi equipo" }] : [])].map((f) => ({ ...f, count: conteo[f.key] }))} />
        <select value={etiqueta} onChange={(e) => setEtiqueta(e.target.value)} className={`${input} min-h-10 lg:w-60`} aria-label="Filtrar por etiqueta">
          <option value="">Todas las etiquetas</option>
          {etiquetas.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nombre}
              {e.tipo === "personal" ? " (personal)" : ""}
            </option>
          ))}
        </select>
      </div>

      {filtro === "equipo" ? (
        <p className="text-[13px] text-text-muted">
          Contactos que tus compañeros de equipo comparten contigo. Puedes abrirlos, ver sus reuniones y notas, y ponerles etiquetas y notas.
        </p>
      ) : null}

      {visibles.length === 0 ? (
        <EmptyState title="No hay nadie con ese filtro">Prueba a buscar otro nombre o a elegir «Todos».</EmptyState>
      ) : (
        <>
          {/* Móvil y tablet: tarjetas */}
          <ul className="space-y-2 lg:hidden">
            {visibles.map((r) => (
              <li key={r.id}>
                <Link href={`/contactos/${r.persona.id}`} className={`${card} flex items-center gap-3 p-3 active:bg-page`}>
                  <Avatar nombre={r.persona.nombre} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-bold text-text-primary">{r.persona.nombre}</span>
                      {r.de ? (
                        <Badge tone="outline">De {r.de}</Badge>
                      ) : r.estado !== "clasificada" ? (
                        <Badge tone={ESTADO_RELACION[r.estado].tone}>{ESTADO_RELACION[r.estado].label}</Badge>
                      ) : null}
                    </span>
                    <span className="block truncate text-xs text-text-muted">
                      {[r.persona.cargo, r.persona.empresa?.nombre].filter(Boolean).join(" · ") || r.persona.email || r.persona.telefono}
                    </span>
                    {r.persona.etiquetas.length > 0 ? (
                      <span className="mt-1 flex flex-wrap gap-1">
                        {r.persona.etiquetas.slice(0, 3).map((e) => (
                          <Badge key={e.id} tone={e.tipo === "general" ? "navy" : "outline"}>{e.nombre}</Badge>
                        ))}
                        {r.persona.etiquetas.length > 3 ? <Badge tone="muted">+{r.persona.etiquetas.length - 3}</Badge> : null}
                      </span>
                    ) : null}
                  </span>
                  <Icon name="chevronRight" className="h-4 w-4 shrink-0 text-text-muted" />
                </Link>
              </li>
            ))}
          </ul>

          {/* Escritorio: tabla */}
          <div className={`${card} hidden overflow-hidden lg:block`}>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-ink/15 text-[11px] font-bold uppercase tracking-[0.18em] text-text-muted">
                <tr>
                  <th className="px-4 py-3 font-bold">Persona</th>
                  <th className="px-4 py-3 font-bold">Empresa</th>
                  <th className="px-4 py-3 font-bold">Etiquetas</th>
                  <th className="px-4 py-3 font-bold">{filtro === "equipo" ? "De quién es" : "Estado"}</th>
                  <th className="px-4 py-3 font-bold">Volver a verse</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/10">
                {visibles.map((r) => {
                  const vencido = r.estado === "clasificada" && r.proximo_recordatorio && r.proximo_recordatorio <= hoy;
                  return (
                    <tr key={r.id} className="group hover:bg-linen">
                      <td className="px-4 py-3">
                        <Link href={`/contactos/${r.persona.id}`} className="block">
                          <span className="block font-bold text-text-primary group-hover:underline">{r.persona.nombre}</span>
                          <span className="block text-xs text-text-muted">{r.persona.email ?? r.persona.telefono}</span>
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <span className="block">{r.persona.empresa?.nombre ?? "—"}</span>
                        <span className="block text-xs text-text-muted">{r.persona.cargo}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="flex flex-wrap gap-1">
                          {r.persona.etiquetas.map((e) => (
                            <Badge key={e.id} tone={e.tipo === "general" ? "navy" : "outline"}>{e.nombre}</Badge>
                          ))}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {r.de ? <Badge tone="outline">{r.de}</Badge> : <Badge tone={ESTADO_RELACION[r.estado].tone}>{ESTADO_RELACION[r.estado].label}</Badge>}
                      </td>
                      <td className={`px-4 py-3 ${vencido ? "font-bold text-danger" : "text-text-muted"}`}>
                        {r.proximo_recordatorio ? fmtFechaCorta(r.proximo_recordatorio) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

export function Avatar({ nombre, size = "md" }: { nombre: string; size?: "sm" | "md" | "lg" }) {
  const partes = nombre.trim().split(/\s+/);
  const ini = `${partes[0]?.[0] ?? ""}${partes.length > 1 ? partes[partes.length - 1]![0] : ""}`.toUpperCase();
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full bg-icam-900 font-bold tracking-[0.06em] text-cream ring-1 ring-icam-gold/40 ${
        size === "lg" ? "h-14 w-14 text-lg" : size === "sm" ? "h-8 w-8 text-xs" : "h-10 w-10 text-sm"
      }`}
      aria-hidden="true"
    >
      {ini}
    </span>
  );
}
