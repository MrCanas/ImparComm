"use client";

import { useMemo, useState } from "react";

import { Icon } from "@/components/ui/Icon";
import { input } from "@/components/ui/styles";
import type { Etiqueta, TipoEtiqueta } from "@/modules/crm/types";

function norm(s: string) {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
}

/** Orden de los botones rápidos (generales y luego personales): las teclas 1–9 del ritual lo siguen. */
export function etiquetasRapidas(all: Etiqueta[]): Etiqueta[] {
  return [...all.filter((e) => e.tipo === "general"), ...all.filter((e) => e.tipo === "personal")];
}

/**
 * Selector de etiquetas controlado. Muestra las elegidas como chips, sugiere las
 * existentes al escribir (para no duplicar «Inversor» / «Inversores») y permite
 * crear una nueva, general o personal.
 */
export function TagPicker({
  selected,
  all,
  onAdd,
  onRemove,
  onCreate,
  disabled = false,
  quick = false,
  atajos = false,
  inputRef,
}: {
  selected: Etiqueta[];
  all: Etiqueta[];
  onAdd: (e: Etiqueta) => void;
  onRemove: (e: Etiqueta) => void;
  onCreate: (nombre: string, tipo: TipoEtiqueta) => Promise<Etiqueta | null>;
  disabled?: boolean;
  /** Muestra las generales como botones de un toque (ritual). */
  quick?: boolean;
  /** Muestra el número de tecla (1–9) en los botones rápidos. */
  atajos?: boolean;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  const [q, setQ] = useState("");
  const [tipoNueva, setTipoNueva] = useState<TipoEtiqueta>("general");
  const [creando, setCreando] = useState(false);
  const selectedIds = new Set(selected.map((e) => e.id));

  const sugerencias = useMemo(() => {
    const t = norm(q);
    if (!t) return [];
    return all.filter((e) => !selectedIds.has(e.id) && norm(e.nombre).includes(t)).slice(0, 6);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, all, selected]);

  const existeExacta = all.some((e) => norm(e.nombre) === norm(q));

  async function crear() {
    const nombre = q.trim();
    if (!nombre) return;
    setCreando(true);
    const nueva = await onCreate(nombre, tipoNueva);
    setCreando(false);
    if (nueva) {
      onAdd(nueva);
      setQ("");
    }
  }

  return (
    <div className="space-y-2">
      {quick ? (
        <div className="flex flex-wrap gap-1.5">
          {etiquetasRapidas(all).map((e, i) => {
            const on = selectedIds.has(e.id);
            return (
              <button
                key={e.id}
                type="button"
                disabled={disabled}
                aria-pressed={on}
                onClick={() => (on ? onRemove(e) : onAdd(e))}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-bold transition ${
                  on
                    ? "border border-icam-900 bg-icam-900 text-cream"
                    : e.tipo === "general"
                      ? "border border-ink/15 bg-white text-text-body hover:border-icam-900"
                      : "border border-dashed border-icam-gold/70 bg-card text-icam-gold-hover"
                }`}
              >
                {atajos && i < 9 ? (
                  <kbd
                    className={`hidden rounded px-1 font-mono text-[11px] leading-4 [@media(hover:hover)]:inline ${
                      on ? "bg-white/20 text-white" : "bg-linen text-text-muted"
                    }`}
                  >
                    {i + 1}
                  </kbd>
                ) : null}
                {e.nombre}
              </button>
            );
          })}
        </div>
      ) : selected.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((e) => (
            <span
              key={e.id}
              className={`inline-flex min-h-9 items-center gap-0.5 rounded-full pl-3 pr-0 text-sm font-bold ${
                e.tipo === "general" ? "bg-icam-900/10 text-icam-900" : "border border-dashed border-icam-gold/70 text-icam-gold-hover"
              }`}
            >
              {e.nombre}
              <button
                type="button"
                disabled={disabled}
                onClick={() => onRemove(e)}
                aria-label={`Quitar ${e.nombre}`}
                className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-black/5"
              >
                <Icon name="x" className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
        </div>
      ) : null}

      <div className="relative">
        <input
          ref={inputRef}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setQ("");
              e.currentTarget.blur();
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (sugerencias[0]) {
                onAdd(sugerencias[0]);
                setQ("");
              } else if (!existeExacta) {
                void crear();
              }
            }
          }}
          disabled={disabled}
          placeholder={quick ? (atajos ? "Otra etiqueta… (/)" : "Otra etiqueta…") : "Añadir etiqueta…"}
          className={input}
          aria-label="Buscar o crear etiqueta"
        />
        {q.trim() ? (
          <div className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-[3px] border border-ink/15 bg-card shadow-sheet">
            {sugerencias.map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() => {
                  onAdd(e);
                  setQ("");
                }}
                className="flex min-h-11 w-full items-center justify-between px-3 text-left text-sm hover:bg-linen"
              >
                <span>{e.nombre}</span>
                <span className="text-xs text-text-muted">{e.tipo === "general" ? "General" : "Personal"}</span>
              </button>
            ))}
            {!existeExacta ? (
              <div className="flex flex-wrap items-center gap-2 border-t border-ink/10 px-3 py-2">
                <button
                  type="button"
                  onClick={() => void crear()}
                  disabled={creando}
                  className="min-h-9 rounded-[3px] bg-icam-900 px-3 text-[13px] font-bold text-cream disabled:opacity-60"
                >
                  {creando ? "Creando…" : `Crear «${q.trim()}»`}
                </button>
                <div className="flex rounded-[3px] border border-ink/15 text-xs" role="radiogroup" aria-label="Tipo de etiqueta">
                  {(["general", "personal"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      role="radio"
                      aria-checked={tipoNueva === t}
                      onClick={() => setTipoNueva(t)}
                      className={`min-h-9 px-3 font-bold ${tipoNueva === t ? "bg-icam-900/10 text-icam-900" : "text-text-muted"}`}
                    >
                      {t === "general" ? "General" : "Personal"}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
