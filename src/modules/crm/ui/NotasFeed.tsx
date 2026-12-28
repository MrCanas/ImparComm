"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Icon } from "@/components/ui/Icon";
import { btn, input } from "@/components/ui/styles";
import { horaCorta } from "@/lib/agenda";
import { fmtFecha, fmtFechaHora } from "@/lib/format";
import { borrarNota, crearNota, editarNota } from "@/modules/crm/actions";
import type { Nota } from "@/modules/crm/types";

/** Enlace a una reunión dentro de la Agenda (semana de esa fecha, panel abierto). */
export function hrefReunion(reunion: { id: string; fecha: string }): string {
  const fecha = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date(reunion.fecha));
  return `/agenda?vista=semana&fecha=${fecha}&reunion=${reunion.id}`;
}

/**
 * Histórico de notas con campo para añadir. Las notas son del equipo: las ve
 * quien conoce a la persona (o ve la reunión); solo su autor las edita o borra.
 */
export function NotasFeed({
  notas,
  destino,
  userId,
  isAdmin = false,
  mostrarReunion = false,
  reunionActual,
  placeholder = "Añade una nota…",
  vacio = "Sin notas todavía.",
}: {
  notas: Nota[];
  destino: { personaId?: string | null; reunionId?: string | null };
  userId: string;
  isAdmin?: boolean;
  /** Muestra en cada nota la reunión en la que se tomó (histórico de una persona). */
  mostrarReunion?: boolean;
  /** Reunión abierta: sus notas se resaltan y no se enlazan. */
  reunionActual?: string;
  placeholder?: string;
  vacio?: string;
}) {
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function guardar() {
    if (!texto.trim() || pending) return;
    setError("");
    startTransition(async () => {
      const res = await crearNota(destino, texto);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setTexto("");
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              guardar();
            }
          }}
          rows={2}
          className={`${input} py-2`}
          placeholder={placeholder}
          aria-label="Nueva nota"
          disabled={pending}
        />
        {texto.trim() ? (
          <div className="flex items-center justify-end gap-2">
            <span className="hidden text-xs text-text-muted [@media(hover:hover)]:inline">Ctrl+Enter</span>
            <button type="button" className={btn.primary} disabled={pending} onClick={guardar}>
              {pending ? "Guardando…" : "Guardar nota"}
            </button>
          </div>
        ) : null}
        {error ? <p className="text-sm text-danger">{error}</p> : null}
      </div>

      {notas.length === 0 ? (
        <p className="text-sm text-text-muted">{vacio}</p>
      ) : (
        <ol className="space-y-2">
          {notas.map((n) => (
            <NotaItem
              key={n.id}
              nota={n}
              editable={n.autor_id === userId || isAdmin}
              mostrarReunion={mostrarReunion}
              resaltada={!!reunionActual && n.reunion_id === reunionActual}
              reunionActual={reunionActual}
            />
          ))}
        </ol>
      )}
    </div>
  );
}

function NotaItem({
  nota,
  editable,
  mostrarReunion,
  resaltada,
  reunionActual,
}: {
  nota: Nota;
  editable: boolean;
  mostrarReunion: boolean;
  resaltada: boolean;
  reunionActual?: string;
}) {
  const router = useRouter();
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(nota.texto);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, despues?: () => void) {
    setError("");
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) {
        setError(res.error ?? "Error");
        return;
      }
      despues?.();
      router.refresh();
    });
  }

  const editada = nota.updated_at.slice(0, 16) !== nota.created_at.slice(0, 16);

  return (
    <li className={`rounded-[3px] border px-3 py-2 ${resaltada ? "border-icam-gold/50 bg-icam-gold/5" : "border-ink/10 bg-linen/60"}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs text-text-muted">
          <span className="font-bold text-text-body">{nota.autor_nombre}</span> · {fmtFechaHora(nota.created_at)}
          {editada ? " · editada" : ""}
        </p>
        {editable && !editando ? (
          <div className="-mr-1 -mt-1 flex shrink-0">
            <button
              type="button"
              className="flex h-8 w-8 items-center justify-center rounded text-text-muted hover:bg-linen hover:text-text-primary"
              aria-label="Editar nota"
              title="Editar"
              onClick={() => setEditando(true)}
            >
              <Icon name="pencil" className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              className="flex h-8 w-8 items-center justify-center rounded text-text-muted hover:bg-danger-soft hover:text-danger"
              aria-label="Borrar nota"
              title="Borrar"
              disabled={pending}
              onClick={() => run(() => borrarNota(nota.id))}
            >
              <Icon name="trash" className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}
      </div>

      {editando ? (
        <div className="mt-1 space-y-2">
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} className={`${input} py-2`} aria-label="Editar nota" />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className={btn.ghost}
              disabled={pending}
              onClick={() => {
                setTexto(nota.texto);
                setEditando(false);
              }}
            >
              Cancelar
            </button>
            <button type="button" className={btn.primary} disabled={pending || !texto.trim()} onClick={() => run(() => editarNota(nota.id, texto), () => setEditando(false))}>
              Guardar
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-1 whitespace-pre-wrap text-sm text-text-body">{nota.texto}</p>
      )}

      {mostrarReunion && nota.reunion ? (
        nota.reunion.id === reunionActual ? (
          <p className="mt-1 text-xs text-icam-gold-hover">En esta reunión</p>
        ) : (
          <Link href={hrefReunion(nota.reunion)} className="mt-1 inline-flex items-center gap-1 text-xs text-icam-900 hover:underline">
            <Icon name="calendar" className="h-3 w-3" />
            {nota.reunion.asunto ?? "(sin asunto)"} · {fmtFecha(nota.reunion.fecha)} {horaCorta(nota.reunion.fecha)}
          </Link>
        )
      ) : null}
      {error ? <p className="mt-1 text-sm text-danger">{error}</p> : null}
    </li>
  );
}
