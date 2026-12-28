"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { useFx } from "@/components/fx/FxProvider";
import { btn } from "@/components/ui/styles";
import { etiquetarAsistentes, ponerEtiquetaReunion, quitarEtiquetaReunion } from "@/modules/crm/actions";
import type { Etiqueta } from "@/modules/crm/types";
import { useClasificacion } from "@/modules/crm/ui/Clasificacion";
import { TagPicker } from "@/modules/crm/ui/TagPicker";

/** Contacto del empleado que asistió a la reunión (no archivado). */
export interface ContactoReunion {
  nombre: string;
  etiquetaIds: string[];
}

/**
 * Clasifica la reunión con las mismas etiquetas que los contactos. Al poner
 * una, pregunta si ponérsela también a los contactos que asistieron.
 */
export function EtiquetasReunion({
  reunionId,
  actuales,
  contactos,
}: {
  reunionId: string;
  actuales: Etiqueta[];
  contactos: ContactoReunion[];
}) {
  const router = useRouter();
  const fx = useFx();
  const c = useClasificacion();
  const [selected, setSelected] = useState(actuales);
  const [pregunta, setPregunta] = useState<Etiqueta | null>(null);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  const sinEsta = (e: Etiqueta) => contactos.filter((p) => !p.etiquetaIds.includes(e.id));

  function add(e: Etiqueta) {
    if (selected.some((x) => x.id === e.id)) return;
    setError("");
    setSelected((s) => [...s, e]);
    startTransition(async () => {
      const res = await ponerEtiquetaReunion(reunionId, e.id);
      if (!res.ok) {
        setError(res.error);
        setSelected((s) => s.filter((x) => x.id !== e.id));
        return;
      }
      if (sinEsta(e).length > 0) setPregunta(e);
      router.refresh();
    });
  }

  function remove(e: Etiqueta) {
    setError("");
    if (pregunta?.id === e.id) setPregunta(null);
    setSelected((s) => s.filter((x) => x.id !== e.id));
    startTransition(async () => {
      const res = await quitarEtiquetaReunion(reunionId, e.id);
      if (!res.ok) {
        setError(res.error);
        setSelected((s) => [...s, e]);
        return;
      }
      router.refresh();
    });
  }

  function aContactos(e: Etiqueta) {
    setError("");
    startTransition(async () => {
      const res = await etiquetarAsistentes(reunionId, e.id);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setPregunta(null);
      const n = res.data?.etiquetados ?? 0;
      const clasificados = res.data?.clasificados ?? 0;
      fx.avisar({
        icon: "check",
        titulo: `«${e.nombre}» puesta a ${n} contacto${n === 1 ? "" : "s"}`,
        detalle: clasificados > 0 ? `${clasificados} que estaba${clasificados === 1 ? "" : "n"} por clasificar ya ${clasificados === 1 ? "está clasificado" : "están clasificados"}` : "Lo verás en la ficha de cada uno",
      });
      router.refresh();
    });
  }

  const candidatos = pregunta ? sinEsta(pregunta) : [];

  return (
    <div className="space-y-2">
      <TagPicker quick selected={selected} all={c.catalogo} onAdd={add} onRemove={remove} onCreate={c.crear} disabled={pending} />
      {pregunta && candidatos.length > 0 ? (
        <div role="alertdialog" aria-label="Poner la etiqueta también a los contactos" className="rounded-[3px] border border-icam-gold/50 bg-icam-gold/10 p-3">
          <p className="text-sm text-ink">
            ¿Poner <strong>«{pregunta.nombre}»</strong> también a {candidatos.length === 1 ? "la persona" : `las ${candidatos.length} personas`} de esta reunión?
          </p>
          <p className="mt-1 text-xs text-text-muted">
            {candidatos.slice(0, 5).map((p) => p.nombre).join(", ")}
            {candidatos.length > 5 ? ` y ${candidatos.length - 5} más` : ""}. Quien esté por clasificar quedará clasificado.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button type="button" className={`${btn.primary} flex-1`} disabled={pending} onClick={() => aContactos(pregunta)}>
              Sí, ponérsela
            </button>
            <button type="button" className={`${btn.secondary} flex-1`} disabled={pending} onClick={() => setPregunta(null)}>
              No, solo a la reunión
            </button>
          </div>
        </div>
      ) : null}
      {error ? <p className="rounded-[3px] bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p> : null}
    </div>
  );
}
