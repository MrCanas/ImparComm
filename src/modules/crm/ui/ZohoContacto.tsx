"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Icon } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Notice";
import { btn } from "@/components/ui/styles";
import type { CampoZoho, Diferencia } from "@/lib/zoho/comparar";
import { crearEnZoho, resolverDiferenciaZoho } from "@/modules/crm/actions";

export function BotonCrearEnZoho({ personaId, tieneEmail, texto = "Crear en Zoho" }: { personaId: string; tieneEmail: boolean; texto?: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [pending, startTransition] = useTransition();

  if (aviso) return <p role="status" className="text-sm text-ok">{aviso}</p>;
  return (
    <div className="space-y-2">
      <button
        type="button"
        className={btn.secondary}
        disabled={pending || !tieneEmail}
        onClick={() => {
          setError("");
          startTransition(async () => {
            const res = await crearEnZoho(personaId);
            if (!res.ok) {
              setError(res.error);
              return;
            }
            setAviso(res.data!.resultado === "creado" ? "Creado en Zoho." : "Ya estaba en Zoho: enlazado.");
            router.refresh();
          });
        }}
      >
        <Icon name="plus" className="h-4 w-4" /> {pending ? "Pasando a Zoho…" : texto}
      </button>
      {tieneEmail ? null : <p className="text-[13px] text-text-muted">Añade antes su correo: Zoho lo usa para no duplicar contactos.</p>}
      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
    </div>
  );
}

const NOMBRE_CAMPO: Record<CampoZoho, string> = { nombre: "Nombre", email: "Correo", telefono: "Teléfono" };

export function DiferenciasZoho({ personaId, diferencias, editable }: { personaId: string; diferencias: Diferencia[]; editable: boolean }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function usar(campo: CampoZoho, lado: "app" | "zoho") {
    setError("");
    startTransition(async () => {
      const res = await resolverDiferenciaZoho(personaId, campo, lado);
      if (!res.ok) setError(res.error);
      else router.refresh();
    });
  }

  return (
    <Notice>
      <p className="font-bold text-text-primary">Hay datos distintos en Zoho</p>
      <ul className="mt-2 space-y-3">
        {diferencias.map((d) => (
          <li key={d.campo}>
            <p className="text-xs font-bold text-text-muted">{NOMBRE_CAMPO[d.campo]}</p>
            <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
              {(["app", "zoho"] as const).map((lado) => (
                <div key={lado} className="min-w-0">
                  <dt className="text-xs text-text-muted">{lado === "app" ? "ImparComm" : "Zoho"}</dt>
                  <dd className="break-words">{d[lado] ?? "Vacío"}</dd>
                  {editable && d[lado] ? (
                    <button
                      type="button"
                      className="min-h-11 text-sm font-bold text-icam-900 underline disabled:opacity-60 lg:min-h-8"
                      disabled={pending}
                      onClick={() => usar(d.campo, lado)}
                    >
                      {lado === "app" ? "Usar el de ImparComm" : "Usar el de Zoho"}
                    </button>
                  ) : null}
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
      {error ? <p role="alert" className="mt-2 text-danger">{error}</p> : null}
    </Notice>
  );
}
