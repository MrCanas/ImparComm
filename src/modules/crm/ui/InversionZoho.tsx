import { Badge } from "@/components/ui/Badge";
import { Notice } from "@/components/ui/Notice";
import { SectionTitle } from "@/components/ui/PageHeader";
import { card, enlace } from "@/components/ui/styles";
import { fmtEuros, fmtFecha } from "@/lib/format";
import { urlContactoZoho } from "@/lib/zoho/client";
import { diferenciasConZoho } from "@/lib/zoho/contactos";
import { leerInversion, type Cifras, type CuentaResumen, type SuscripcionResumen } from "@/lib/zoho/inversion";
import type { Persona } from "@/modules/crm/types";
import { BotonCrearEnZoho, DiferenciasZoho } from "@/modules/crm/ui/ZohoContacto";

/** Un fallo de Zoho se queda en su bloque: el resto de la ficha funciona igual. */
async function intentar<T>(que: string, fn: () => Promise<T>): Promise<{ ok: true; valor: T } | { ok: false }> {
  try {
    return { ok: true, valor: await fn() };
  } catch (err) {
    console.error(`[zoho] ${que}`, err instanceof Error ? err.message : err);
    return { ok: false };
  }
}

/** Contacto ya enlazado: enlace al CRM y datos que no coinciden. */
export async function EstadoZoho({ persona, editable }: { persona: Persona; editable: boolean }) {
  const zohoId = persona.zoho_id!;
  const r = await intentar("diferencias", () => diferenciasConZoho(persona, zohoId));
  if (r.ok && r.valor === null) {
    return (
      <Notice>
        <p className="mb-3">Este contacto ya no existe en Zoho: lo han borrado o fusionado allí.</p>
        <BotonCrearEnZoho personaId={persona.id} tieneEmail={!!persona.email} texto="Volver a crearlo en Zoho" />
      </Notice>
    );
  }
  return (
    <div className="space-y-3">
      <a href={urlContactoZoho(zohoId)} target="_blank" rel="noreferrer" className={`${enlace} text-sm`}>
        Abrir en Zoho CRM
      </a>
      {!r.ok ? <p className="text-sm text-text-muted">Zoho no responde ahora mismo. Vuelve a probar en unos minutos.</p> : null}
      {r.ok && r.valor && r.valor.length > 0 ? <DiferenciasZoho personaId={persona.id} diferencias={r.valor} editable={editable} /> : null}
    </div>
  );
}

const CIFRAS: { clave: keyof Cifras; titulo: string }[] = [
  { clave: "suscrito", titulo: "Capital suscrito" },
  { clave: "aportado", titulo: "Aportado" },
  { clave: "devuelto", titulo: "Capital devuelto" },
  { clave: "beneficios", titulo: "Beneficios repartidos" },
];

/** Quien lo pinta ya ha comprobado `user.canSeeInversion`. */
export async function InversionZoho({ zohoId }: { zohoId: string }) {
  const r = await intentar("inversión", () => leerInversion(zohoId));
  return (
    <section className={`${card} p-4 sm:p-6`}>
      <SectionTitle aside={<Badge tone="muted">Zoho CRM</Badge>}>Inversión</SectionTitle>
      {!r.ok ? (
        <Notice tone="danger">No se ha podido leer la inversión de Zoho. Recarga la página en unos minutos.</Notice>
      ) : r.valor === null ? (
        <p className="text-sm text-text-muted">No está en ninguna cuenta de inversión.</p>
      ) : (
        <div className="space-y-6">
          {r.valor.propias.length > 0 ? (
            <>
              <div>
                <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                  {CIFRAS.map(({ clave, titulo }) => (
                    <div key={clave} className="min-w-0">
                      <dt className="text-xs text-text-muted">{titulo}</dt>
                      <dd className="cifra mt-1 break-words text-xl sm:text-2xl">{fmtEuros(r.valor!.totales[clave])}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 text-xs text-text-muted">
                  Importes completos de {r.valor.propias.length === 1 ? "su cuenta" : `sus ${r.valor.propias.length} cuentas`}. Si una cuenta tiene
                  varios titulares, Zoho no indica qué parte es de cada uno.
                </p>
              </div>
              <ul className="space-y-4">
                {r.valor.propias.map((c) => (
                  <Cuenta key={c.id} cuenta={c} />
                ))}
              </ul>
              {r.valor.movimientos.length > 0 ? (
                <div>
                  <h3 className="mb-2 text-sm font-bold">Últimos movimientos</h3>
                  <ul className="divide-y divide-ink/10">
                    {r.valor.movimientos.slice(0, 5).map((m) => (
                      <li key={m.id} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                        <span className="min-w-0">
                          <span className="block text-text-primary">{m.tipo}</span>
                          <span className="block text-xs text-text-muted">
                            {[fmtFecha(m.fecha), m.proyecto, r.valor!.propias.length > 1 ? m.cuenta : null].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                        <span className="shrink-0 font-bold tabular-nums">{fmtEuros(m.monto)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          ) : null}
          {r.valor.ajenas.length > 0 ? (
            <div>
              <h3 className="text-sm font-bold">Cuentas que lleva como intermediario o abogado ({r.valor.ajenas.length})</h3>
              <p className="mb-3 mt-0.5 text-xs text-text-muted">Es dinero de otras personas: no suma en las cifras de este contacto.</p>
              <ul className="space-y-4">
                {r.valor.ajenas.map((c) => (
                  <Cuenta key={c.id} cuenta={c} plegada />
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}

function Cuenta({ cuenta, plegada = false }: { cuenta: CuentaResumen; plegada?: boolean }) {
  const n = cuenta.suscripciones.length;
  return (
    <li className="rounded-[3px] border border-ink/10">
      <details open={!plegada}>
        <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
          <span className="min-w-0 flex-1 basis-40 break-words font-bold text-text-primary">{cuenta.nombre}</span>
          {cuenta.tipo ? <Badge tone="muted">{cuenta.tipo}</Badge> : null}
          {cuenta.roles.map((r) => (
            <Badge key={r} tone="navy">{r}</Badge>
          ))}
          <span className="text-sm tabular-nums text-text-muted">{fmtEuros(cuenta.suscrito)}</span>
        </summary>
        <div className="border-t border-ink/10 px-3">
          {n === 0 ? (
            <p className="py-3 text-sm text-text-muted">Sin suscripciones a proyectos.</p>
          ) : (
            <ul className="divide-y divide-ink/10">
              {cuenta.suscripciones.map((s) => (
                <Suscripcion key={s.id} s={s} />
              ))}
            </ul>
          )}
        </div>
      </details>
    </li>
  );
}

function Suscripcion({ s }: { s: SuscripcionResumen }) {
  const proyecto = [
    s.situacion,
    s.avance !== null && s.situacion !== "Culminado" ? `Obra al ${fmtPorcentaje(s.avance)}` : null,
    s.tir !== null ? `TIR estimada ${fmtPorcentaje(s.tir)}` : null,
    s.fecha ? fmtFecha(s.fecha) : null,
  ].filter(Boolean);
  const dinero = [
    s.aportado ? `Aportado ${fmtEuros(s.aportado)}` : null,
    s.devuelto ? `Devuelto ${fmtEuros(s.devuelto)}` : null,
    s.beneficios ? `Beneficios ${fmtEuros(s.beneficios)}` : null,
  ].filter(Boolean);
  return (
    <li className="py-2.5 text-sm">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 break-words font-bold text-text-primary">{s.proyecto}</span>
        <span className="shrink-0 tabular-nums">{fmtEuros(s.suscrito)}</span>
      </div>
      {s.enNegociacion ? (
        <p className="mt-1">
          <Badge tone="gold">En negociación: {s.enNegociacion}</Badge> <span className="text-xs text-text-muted">No suma en lo suscrito</span>
        </p>
      ) : null}
      {proyecto.length > 0 ? <p className="mt-0.5 text-xs text-text-muted">{proyecto.join(" · ")}</p> : null}
      {dinero.length > 0 ? <p className="mt-0.5 text-xs text-text-muted">{dinero.join(" · ")}</p> : null}
    </li>
  );
}

function fmtPorcentaje(n: number): string {
  return `${n.toLocaleString("es-ES", { maximumFractionDigits: 1 })} %`;
}

export function InversionCargando() {
  return (
    <section className={`${card} p-4 sm:p-6`} role="status">
      <SectionTitle>Inversión</SectionTitle>
      <p className="text-sm text-text-muted">Leyendo Zoho…</p>
    </section>
  );
}
