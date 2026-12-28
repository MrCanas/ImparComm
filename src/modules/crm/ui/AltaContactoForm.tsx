"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { btn, card, input, label } from "@/components/ui/styles";
import { altaManual, crearEtiqueta } from "@/modules/crm/actions";
import type { Etiqueta, TipoEtiqueta } from "@/modules/crm/types";
import { TagPicker } from "@/modules/crm/ui/TagPicker";

export function AltaContactoForm({ etiquetas, zoho }: { etiquetas: Etiqueta[]; zoho: boolean }) {
  const router = useRouter();
  const [catalogo, setCatalogo] = useState(etiquetas);
  const [elegidas, setElegidas] = useState<Etiqueta[]>([]);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function onSubmit(formData: FormData) {
    setError("");
    for (const e of elegidas) formData.append("etiquetas", e.id);
    startTransition(async () => {
      const res = await altaManual(formData);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.push(`/contactos/${res.data!.personaId}${res.data!.zohoFallo ? "?zoho=error" : ""}`);
    });
  }

  async function crear(nombre: string, tipo: TipoEtiqueta): Promise<Etiqueta | null> {
    const res = await crearEtiqueta(nombre, tipo);
    if (!res.ok) {
      setError(res.error);
      return null;
    }
    const nueva = res.data as Etiqueta;
    setCatalogo((c) => (c.some((e) => e.id === nueva.id) ? c : [...c, nueva]));
    return nueva;
  }

  return (
    <form action={onSubmit} className={`${card} space-y-4 p-4 sm:p-6`}>
      <div>
        <label htmlFor="nombre" className={label}>Nombre y apellidos *</label>
        <input id="nombre" name="nombre" required autoComplete="off" className={input} autoFocus />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="email" className={label}>Correo</label>
          <input id="email" name="email" type="email" inputMode="email" autoComplete="off" className={input} />
        </div>
        <div>
          <label htmlFor="telefono" className={label}>Teléfono</label>
          <input id="telefono" name="telefono" type="tel" inputMode="tel" autoComplete="off" className={input} />
        </div>
      </div>
      <p className="-mt-2 text-[13px] text-text-muted">Pon el correo o, como mínimo, el teléfono: así no se duplica la persona.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="empresa" className={label}>Empresa</label>
          <input id="empresa" name="empresa" autoComplete="off" className={input} />
        </div>
        <div>
          <label htmlFor="cargo" className={label}>Cargo</label>
          <input id="cargo" name="cargo" autoComplete="off" className={input} />
        </div>
      </div>
      <div>
        <p className={label}>Etiquetas (opcional)</p>
        <TagPicker
          quick
          selected={elegidas}
          all={catalogo}
          disabled={pending}
          onAdd={(e) => setElegidas((s) => (s.some((x) => x.id === e.id) ? s : [...s, e]))}
          onRemove={(e) => setElegidas((s) => s.filter((x) => x.id !== e.id))}
          onCreate={crear}
        />
        <p className="mt-1.5 text-[13px] text-text-muted">
          Si eliges alguna, el contacto queda ya clasificado. Si no, lo tendrás en «Por clasificar».
        </p>
      </div>
      <div>
        <label htmlFor="notas" className={label}>Notas (opcional)</label>
        <textarea id="notas" name="notas" rows={3} className={`${input} py-2`} placeholder="Dónde os conocisteis, de qué hablasteis…" />
      </div>
      {zoho ? (
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" name="zoho" className="h-4 w-4 accent-icam-900" /> Crear también en Zoho (necesita correo)
        </label>
      ) : null}
      {error ? <p className="rounded-[3px] bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p> : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" className={btn.secondary} onClick={() => router.back()}>
          Cancelar
        </button>
        <button type="submit" className={btn.primary} disabled={pending}>
          {pending ? "Guardando…" : "Guardar contacto"}
        </button>
      </div>
    </form>
  );
}
