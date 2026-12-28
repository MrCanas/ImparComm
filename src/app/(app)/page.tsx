import Link from "next/link";

import { NAV_ITEMS } from "@/components/layout/nav";
import { HowItWorks } from "@/components/ui/HowItWorks";
import { Icon } from "@/components/ui/Icon";
import { Seccion } from "@/components/ui/PageHeader";
import { StatusCard } from "@/components/ui/StatusCard";
import { btn, card, enlace } from "@/components/ui/styles";
import { getCrm } from "@/lib/db/server";
import { hoyMadrid } from "@/lib/format";
import { getHitosResumen, listHitos, listMisRelaciones } from "@/modules/crm/data";

const FECHA = new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

const PASOS = [
  { title: "Tus reuniones llegan solas", text: "La Agenda muestra tu calendario de Outlook. No hay que copiar nada." },
  { title: "Clasifica a quien conoces", text: "A cada persona nueva, ponle una etiqueta o archívala si no es relevante." },
  { title: "Toma notas", text: "De la reunión o de la persona. Las ve el equipo que también la conoce." },
  { title: "Invítalos a los hitos", text: "Cuando Impar tenga algo que contar, elige a quién avisar y márcalo al contactarle." },
];

const plural = (n: number, uno: string, varios: string) => `${n === 1 ? uno : varios}`;

/**
 * Inicio: qué tengo pendiente hoy, cada cosa con su botón, y qué se hace en
 * cada pantalla. La racha, los objetivos y los puntos viven en Analíticas.
 */
export default async function InicioPage() {
  const { db, user } = await getCrm();
  const [relaciones, hitos, resumen] = await Promise.all([listMisRelaciones(db, user.id), listHitos(db), getHitosResumen(db)]);

  const hoy = hoyMadrid();
  const pendientes = relaciones.filter((r) => r.estado === "nueva");
  const vencidas = relaciones
    .filter((r) => r.estado === "clasificada" && r.proximo_recordatorio && r.proximo_recordatorio <= hoy)
    .sort((a, b) => a.proximo_recordatorio!.localeCompare(b.proximo_recordatorio!));
  const abiertos = hitos.filter((h) => h.ambito === "general" || h.abierto_por === user.id);
  const totales = abiertos.reduce(
    (t, h) => {
      const r = resumen.get(h.id);
      return { total: t.total + (r?.total ?? 0), contactados: t.contactados + (r?.contactados ?? 0) };
    },
    { total: 0, contactados: 0 },
  );
  const porContactar = totales.total - totales.contactados;
  const nombre = user.name.split(" ")[0];
  const minutos = Math.max(1, Math.round(pendientes.length / 4));
  const accesos = [
    ...NAV_ITEMS.filter((i) => ["/agenda", "/contactos", "/hitos"].includes(i.href)),
    { href: "/contactos/nuevo", label: "Añadir contacto", desc: "Alguien que conociste fuera del calendario: una comida, un evento…", icon: "plus" as const },
    ...NAV_ITEMS.filter((i) => i.href === "/analiticas"),
  ];

  return (
    <div>
      <header className="fx-rise flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-3">
          <p className="rotulo rotulo-marca first-letter:uppercase">{FECHA.format(new Date(`${hoy}T12:00:00Z`))}</p>
          <h1 className="titular titular-hero">
            Hola, <em>{nombre}</em>
          </h1>
        </div>
        <Link href="/agenda" className={btn.primary}>
          <Icon name="calendar" className="h-4 w-4" /> Abrir mi agenda
        </Link>
      </header>

      <div className="mt-8">
        <HowItWorks id="inicio" title="Así funciona ImparComm" steps={PASOS} />
      </div>

      <Seccion id="hoy" title="Hoy" description="Lo que tienes pendiente y cómo resolverlo con un clic.">
        <div className="grid gap-4 md:grid-cols-3 lg:gap-6">
          <div className="fx-rise" style={{ "--i": 1 } as React.CSSProperties}>
            <StatusCard
              tone={pendientes.length > 0 ? "night" : "paper"}
              icon="tag"
              title="Contactos por clasificar"
              status={
                pendientes.length > 0 ? (
                  <>
                    <b>{pendientes.length}</b> {plural(pendientes.length, "persona nueva", "personas nuevas")}
                  </>
                ) : (
                  "Todo clasificado"
                )
              }
              detail={
                pendientes.length > 0
                  ? `Ponles una etiqueta o archívalas. Unos ${minutos} ${plural(minutos, "minuto", "minutos")}.`
                  : "Cuando te reúnas con alguien nuevo, aparecerá aquí."
              }
              actions={
                pendientes.length > 0 ? (
                  <Link href="/agenda?porClasificar=1" className={`${btn.gold} w-full`}>
                    Clasificar ahora
                  </Link>
                ) : (
                  <Link href="/agenda" className={`${btn.secondary} w-full`}>
                    Ver la agenda
                  </Link>
                )
              }
            />
          </div>

          <div className="fx-rise" style={{ "--i": 2 } as React.CSSProperties}>
            <StatusCard
              tone="linen"
              icon="clock"
              title="Toca volver a verse"
              status={
                vencidas.length > 0 ? (
                  <>
                    <b>{vencidas.length}</b> {plural(vencidas.length, "persona", "personas")}
                  </>
                ) : (
                  "Todo al día"
                )
              }
              detail={
                vencidas.length > 0
                  ? "Hace tiempo que no os reunís, según el plazo de sus etiquetas."
                  : "Aquí verás a quién hace tiempo que no ves."
              }
              actions={
                <Link href="/contactos" className={`${vencidas.length > 0 ? btn.primary : btn.secondary} w-full`}>
                  Ver mis contactos
                </Link>
              }
            >
              {vencidas.length > 0 ? (
                <ul className="divide-y divide-ink/10 border-y border-ink/10 text-sm">
                  {vencidas.slice(0, 3).map((r) => (
                    <li key={r.id}>
                      <Link href={`/contactos/${r.persona.id}`} className="flex min-h-11 items-center justify-between gap-2 py-1.5 hover:text-icam-900">
                        <span className="min-w-0">
                          <span className="block truncate font-bold text-ink">{r.persona.nombre}</span>
                          <span className="block truncate text-[13px] text-text-muted">{r.persona.empresa?.nombre ?? "Sin empresa"}</span>
                        </span>
                        <Icon name="chevronRight" className="h-4 w-4 shrink-0 text-icam-gold" />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
            </StatusCard>
          </div>

          <div className="fx-rise" style={{ "--i": 3 } as React.CSSProperties}>
            <StatusCard
              icon="flag"
              title="Hitos abiertos"
              status={
                abiertos.length > 0 ? (
                  <>
                    <b>{abiertos.length}</b> {plural(abiertos.length, "hito", "hitos")}
                  </>
                ) : (
                  "Ningún hito abierto"
                )
              }
              detail={
                abiertos.length === 0
                  ? "Un hito es un momento de Impar al que invitar a tus contactos."
                  : totales.total === 0
                    ? "Aún no has invitado a nadie."
                    : porContactar > 0
                      ? `${porContactar} ${plural(porContactar, "invitado", "invitados")} por contactar de ${totales.total}.`
                      : `Los ${totales.total} invitados están contactados.`
              }
              actions={
                <Link href="/hitos" className={`${btn.secondary} w-full`}>
                  Ver los hitos
                </Link>
              }
            />
          </div>
        </div>
      </Seccion>

      <Seccion id="accesos" title="¿Qué quieres " em="hacer?">
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {accesos.map((a) => (
            <li key={a.href}>
              <Link href={a.href} className={`${card} fx-lift group flex h-full items-start gap-3.5 p-4 sm:p-5`}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-linen text-icam-900" aria-hidden="true">
                  <Icon name={a.icon} className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-serif text-lg leading-tight text-ink">{a.label}</span>
                  <span className="mt-1 block text-[13px] leading-snug text-text-muted">{a.desc}</span>
                </span>
                <Icon name="chevronRight" className="mt-1 h-4 w-4 shrink-0 text-icam-gold transition group-hover:translate-x-1" />
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-5 text-[13px] text-text-muted">
          ¿Buscas tu racha, tus objetivos o tus puntos?{" "}
          <Link href="/analiticas" className={enlace}>
            Están en Analíticas
          </Link>
          .
        </p>
      </Seccion>
    </div>
  );
}
