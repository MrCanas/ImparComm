"use client";

import { useSyncExternalStore, type ReactNode } from "react";

import { btn } from "@/components/ui/styles";

const oyentes = new Set<() => void>();

function suscribir(cb: () => void) {
  oyentes.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    oyentes.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

function leer(clave: string) {
  try {
    return window.localStorage.getItem(clave) === "1";
  } catch {
    return false;
  }
}

function guardar(clave: string, oculta: boolean) {
  try {
    if (oculta) window.localStorage.setItem(clave, "1");
    else window.localStorage.removeItem(clave);
  } catch {
    /* sin almacenamiento: la guía vuelve en la próxima visita */
  }
  oyentes.forEach((f) => f());
}

export interface Paso {
  title: string;
  text: ReactNode;
}

/**
 * «Cómo funciona»: los pasos de la pantalla en lenguaje llano. Se puede
 * ocultar (se recuerda en el navegador) y volver a abrir con un enlace.
 * En servidor se da por oculta para no pintarla y quitarla al hidratar.
 */
export function HowItWorks({ id, title = "Cómo funciona", steps }: { id: string; title?: string; steps: Paso[] }) {
  const clave = `impar.guia.${id}`;
  const oculta = useSyncExternalStore(suscribir, () => leer(clave), () => true);

  if (oculta) {
    return (
      <p className="mb-4 text-right">
        <button type="button" className="border-b border-icam-gold/50 text-[13px] text-icam-900 hover:border-icam-900" onClick={() => guardar(clave, false)}>
          ¿Cómo funciona?
        </button>
      </p>
    );
  }

  return (
    <aside aria-label={title} className="fx-rise mb-6 rounded-lg border border-icam-gold/30 bg-linen/80 p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="rotulo">{title}</p>
        <button type="button" className={`${btn.secondary} min-h-9 px-3 text-[11px]`} onClick={() => guardar(clave, true)}>
          Entendido, ocultar
        </button>
      </div>
      <ol className="grid gap-4 sm:grid-cols-2 lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-none">
        {steps.map((s, i) => (
          <li key={s.title} className="flex items-start gap-3">
            <span className="cifra flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-icam-gold/50 bg-white/70 text-base" aria-hidden="true">
              {i + 1}
            </span>
            <div className="min-w-0 text-sm leading-snug text-text-muted">
              <strong className="block text-[15px] text-ink">{s.title}</strong>
              {s.text}
            </div>
          </li>
        ))}
      </ol>
    </aside>
  );
}
