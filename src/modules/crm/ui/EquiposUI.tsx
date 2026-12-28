"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { EmptyState } from "@/components/ui/PageHeader";
import { btn, card, input, label } from "@/components/ui/styles";
import { anadirMiembro, cambiarCompartir, crearEquipo, eliminarEquipo, quitarMiembro } from "@/modules/crm/actions";
import type { Equipo } from "@/modules/crm/types";

type Resultado = { ok: boolean; error?: string };

function useRun(): [(fn: () => Promise<Resultado>, alTerminar?: () => void) => void, boolean, string] {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const run = (fn: () => Promise<Resultado>, alTerminar?: () => void) => {
    setError("");
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) {
        setError(res.error ?? "Error");
        return;
      }
      alTerminar?.();
      router.refresh();
    });
  };
  return [run, pending, error];
}

function Comparte({ m }: { m: Equipo["miembros"][number] }) {
  const cosas = [m.comparte_calendario ? "calendario" : null, m.comparte_contactos ? "contactos" : null].filter(Boolean);
  return <span className="text-[13px] text-text-muted">{cosas.length > 0 ? `Comparte ${cosas.join(" y ")}` : "No comparte nada"}</span>;
}

// ─── Mis equipos: qué comparto yo ─────────────────────────────────────────────

export function MisEquipos({ equipos, userId }: { equipos: Equipo[]; userId: string }) {
  const [run, pending, error] = useRun();

  if (equipos.length === 0) {
    return (
      <EmptyState title="Aún no estás en ningún equipo">
        Los equipos los crea un administrador. Cuando te añadan a uno, aquí decidirás qué compartes con tus compañeros.
      </EmptyState>
    );
  }

  return (
    <div className="space-y-4">
      {error ? <p className="rounded-[3px] bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p> : null}
      {equipos.map((e) => {
        const yo = e.miembros.find((m) => m.user_id === userId)!;
        const otros = e.miembros.filter((m) => m.user_id !== userId);
        return (
          <section key={e.id} className={`${card} p-4 sm:p-5`}>
            <h2 className="titular titular-tarjeta !normal-case !tracking-normal text-xl">{e.nombre}</h2>

            <p className="rotulo mb-2 mt-4">Lo que comparto yo con este equipo</p>
            <div className="space-y-2">
              <Interruptor
                titulo="Mi calendario"
                detalle="Ven mis reuniones en su Agenda, con asistentes, notas y etiquetas."
                activo={yo.comparte_calendario}
                disabled={pending}
                onChange={(v) => run(() => cambiarCompartir(e.id, "calendario", v))}
              />
              <Interruptor
                titulo="Mis contactos"
                detalle="Ven mis contactos (no los archivados), con sus etiquetas y notas, y pueden añadirles las suyas."
                activo={yo.comparte_contactos}
                disabled={pending}
                onChange={(v) => run(() => cambiarCompartir(e.id, "contactos", v))}
              />
            </div>

            <p className="rotulo mb-2 mt-5">Mis compañeros</p>
            {otros.length === 0 ? (
              <p className="text-sm text-text-muted">Todavía no hay nadie más en este equipo.</p>
            ) : (
              <ul className="divide-y divide-ink/10">
                {otros.map((m) => (
                  <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 py-2">
                    <span className="font-bold">{m.nombre}</span>
                    <Comparte m={m} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

function Interruptor({
  titulo,
  detalle,
  activo,
  disabled,
  onChange,
}: {
  titulo: string;
  detalle: string;
  activo: boolean;
  disabled: boolean;
  onChange: (valor: boolean) => void;
}) {
  return (
    <label className="flex min-h-14 cursor-pointer items-start gap-3 rounded-[3px] border border-ink/12 px-3 py-2.5 hover:bg-linen">
      <input
        type="checkbox"
        checked={activo}
        disabled={disabled}
        onChange={(ev) => onChange(ev.target.checked)}
        className="mt-0.5 h-5 w-5 shrink-0 accent-icam-900"
      />
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-2 font-bold text-ink">
          {titulo}
          <Badge tone={activo ? "green" : "muted"}>{activo ? "Compartido" : "No compartido"}</Badge>
        </span>
        <span className="block text-[13px] text-text-muted">{detalle}</span>
      </span>
    </label>
  );
}

// ─── Administración: crear equipos y poner a sus miembros ─────────────────────

export function EquiposAdmin({ equipos }: { equipos: Equipo[] }) {
  const [run, pending, error] = useRun();
  const [nombre, setNombre] = useState("");

  return (
    <div className="space-y-4">
      {error ? <p className="rounded-[3px] bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p> : null}
      <form
        className={`${card} grid gap-3 p-4 sm:grid-cols-[1fr_auto] sm:items-end`}
        onSubmit={(ev) => {
          ev.preventDefault();
          run(() => crearEquipo(nombre), () => setNombre(""));
        }}
      >
        <div>
          <label className={label} htmlFor="equipo-nombre">Nombre del equipo nuevo</label>
          <input id="equipo-nombre" value={nombre} onChange={(ev) => setNombre(ev.target.value)} required maxLength={80} placeholder="Investment team" className={input} />
        </div>
        <button type="submit" className={btn.primary} disabled={pending}>
          <Icon name="plus" className="h-4 w-4" /> Crear equipo
        </button>
      </form>

      {equipos.length === 0 ? (
        <EmptyState title="Todavía no hay equipos">Crea el primero y añade a sus miembros por su correo.</EmptyState>
      ) : (
        equipos.map((e) => <EquipoAdmin key={e.id} equipo={e} run={run} pending={pending} />)
      )}
    </div>
  );
}

function EquipoAdmin({
  equipo: e,
  run,
  pending,
}: {
  equipo: Equipo;
  run: (fn: () => Promise<Resultado>, alTerminar?: () => void) => void;
  pending: boolean;
}) {
  const [email, setEmail] = useState("");
  const [confirmar, setConfirmar] = useState(false);

  return (
    <section className={`${card} p-4 sm:p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="titular titular-tarjeta !normal-case !tracking-normal text-xl">{e.nombre}</h2>
        {confirmar ? (
          <span className="flex flex-wrap items-center gap-2 text-sm">
            ¿Eliminar el equipo?
            <button type="button" className={`${btn.secondary} min-h-9 px-3 text-xs`} disabled={pending} onClick={() => run(() => eliminarEquipo(e.id))}>
              Sí, eliminar
            </button>
            <button type="button" className={`${btn.ghost} min-h-9 px-3 text-xs`} onClick={() => setConfirmar(false)}>
              No
            </button>
          </span>
        ) : (
          <button type="button" className={`${btn.ghost} min-h-9 px-3 text-xs`} disabled={pending} onClick={() => setConfirmar(true)}>
            Eliminar equipo
          </button>
        )}
      </div>

      {e.miembros.length === 0 ? (
        <p className="mt-3 text-sm text-text-muted">Sin miembros todavía.</p>
      ) : (
        <ul className="mt-3 divide-y divide-ink/10">
          {e.miembros.map((m) => (
            <li key={m.user_id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{m.nombre}</span>
                <Comparte m={m} />
              </span>
              <button type="button" className={`${btn.ghost} min-h-9 px-3 text-xs`} disabled={pending} onClick={() => run(() => quitarMiembro(e.id, m.user_id))}>
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}

      <form
        className="mt-3 grid gap-2 border-t border-ink/10 pt-3 sm:grid-cols-[1fr_auto] sm:items-end"
        onSubmit={(ev) => {
          ev.preventDefault();
          run(() => anadirMiembro(e.id, email), () => setEmail(""));
        }}
      >
        <div>
          <label className={label} htmlFor={`miembro-${e.id}`}>Añadir a alguien por su correo</label>
          <input id={`miembro-${e.id}`} type="email" value={email} onChange={(ev) => setEmail(ev.target.value)} required placeholder="nombre@imparcapital.com" className={input} />
        </div>
        <button type="submit" className={btn.secondary} disabled={pending}>
          Añadir
        </button>
      </form>
    </section>
  );
}
