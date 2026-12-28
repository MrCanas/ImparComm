import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/ui/PageHeader";
import { Segmented } from "@/components/ui/Segmented";
import { getCrm } from "@/lib/db/server";
import { flags } from "@/lib/flags";
import { getGraphRoles } from "@/lib/graph/client";
import { listEquipos, listEtiquetas, nombresEmpleados } from "@/modules/crm/data";
import { EquiposAdmin } from "@/modules/crm/ui/EquiposUI";
import {
  BonosAdmin,
  ConfigAdmin,
  EtiquetasAdmin,
  IntegracionesAdmin,
  PermisosAdmin,
  ResumenEquipo,
  type ResumenEmpleado,
} from "@/modules/crm/ui/AdminUI";

export const metadata = { title: "Administración" };

const TABS = [
  { key: "equipo", label: "Equipo", ayuda: "Cuántos contactos lleva cada persona y cómo los tiene." },
  { key: "equipos", label: "Equipos", ayuda: "Grupos de personas que comparten calendario y contactos entre sí. Cada miembro decide después qué comparte, en «Mis equipos»." },
  { key: "etiquetas", label: "Etiquetas", ayuda: "Las etiquetas que usa todo el equipo, cada cuánto toca volver a verse y los parámetros generales." },
  { key: "bonos", label: "Bonos", ayuda: "Los bonos conseguidos por puntos y si ya están pagados." },
  { key: "permisos", label: "Permisos", ayuda: "Quién administra ImparComm, quién ve la bolsa común y quién ve la inversión de cada contacto." },
  { key: "integraciones", label: "Integraciones", ayuda: "El estado de las conexiones con Outlook, el correo y Zoho. Parte técnica." },
] as const;

type Tab = (typeof TABS)[number]["key"];

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { db, user } = await getCrm();
  if (!user.isAdmin) notFound();
  const { tab: raw } = await searchParams;
  const tab: Tab = TABS.some((t) => t.key === raw) ? (raw as Tab) : "equipo";

  let contenido: React.ReactNode = null;

  if (tab === "equipo") {
    const { data, error } = await db.rpc("resumen_empleados");
    if (error) throw new Error(`resumen_empleados: ${error.message}`);
    contenido = (
      <>
        <Link href="/analiticas?vista=equipo" className="mb-4 inline-flex min-h-11 items-center gap-1 border-b border-icam-gold/50 text-sm text-icam-900 hover:border-icam-900 lg:min-h-0">
          Ver clasificación y gráficas del equipo en Analíticas →
        </Link>
        <ResumenEquipo filas={(data ?? []) as ResumenEmpleado[]} />
      </>
    );
  }

  if (tab === "equipos") {
    contenido = <EquiposAdmin equipos={await listEquipos(db)} />;
  }

  if (tab === "etiquetas") {
    const [etiquetas, usos, config] = await Promise.all([
      listEtiquetas(db),
      db.from("etiquetas_persona").select("etiqueta_id"),
      db.from("config").select("clave, valor"),
    ]);
    const conteo = new Map<string, number>();
    for (const u of (usos.data ?? []) as { etiqueta_id: string }[]) {
      conteo.set(u.etiqueta_id, (conteo.get(u.etiqueta_id) ?? 0) + 1);
    }
    const cfg = Object.fromEntries(((config.data ?? []) as { clave: string; valor: unknown }[]).map((c) => [c.clave, Number(c.valor)]));
    contenido = (
      <div className="space-y-6">
        <EtiquetasAdmin etiquetas={etiquetas.map((e) => ({ ...e, usos: conteo.get(e.id) ?? 0 }))} />
        <Config cfg={cfg} />
      </div>
    );
  }

  if (tab === "bonos") {
    const { data, error } = await db.from("bonos").select("id, empleado_id, fecha, importe, estado").order("fecha", { ascending: false });
    if (error) throw new Error(`bonos: ${error.message}`);
    const bonos = (data ?? []) as { id: string; empleado_id: string; fecha: string; importe: number; estado: string }[];
    const nombres = await nombresEmpleados(db, bonos.map((b) => b.empleado_id));
    contenido = <BonosAdmin bonos={bonos.map((b) => ({ ...b, empleado: nombres.get(b.empleado_id) ?? "—" }))} />;
  }

  if (tab === "permisos") {
    const { data, error } = await db.from("permisos").select("user_id, es_admin, ve_bolsa, ve_inversion");
    if (error) throw new Error(`permisos: ${error.message}`);
    const filas = (data ?? []) as { user_id: string; es_admin: boolean; ve_bolsa: boolean; ve_inversion: boolean }[];
    const nombres = await nombresEmpleados(db, filas.map((p) => p.user_id));
    contenido = <PermisosAdmin filas={filas.map((p) => ({ ...p, nombre: nombres.get(p.user_id) ?? p.user_id }))} />;
  }

  if (tab === "integraciones") {
    const [roles, subs, envios, cfg] = await Promise.all([
      getGraphRoles().catch((e: unknown) => (e instanceof Error ? e.message : "Error")),
      db.from("graph_suscripciones").select("buzon, expira"),
      db.from("envios_resumen").select("semana, enviado_en").order("enviado_en", { ascending: false }).limit(1),
      db.from("config").select("valor").eq("clave", "dominios_internos").maybeSingle(),
    ]);
    const zohoVars = ["ZOHO_ACCOUNTS_URL", "ZOHO_API_DOMAIN", "ZOHO_CLIENT_ID", "ZOHO_CLIENT_SECRET", "ZOHO_REFRESH_TOKEN"];
    contenido = (
      <IntegracionesAdmin
        flags={{ calendario: flags.calendario, firmas: flags.firmas, zoho: flags.zoho, zohoContactos: flags.zohoContactos, resumen: flags.resumenSemanal }}
        graphRoles={Array.isArray(roles) ? roles : null}
        graphError={Array.isArray(roles) ? null : roles}
        zohoFaltan={zohoVars.filter((v) => !process.env[v]?.trim())}
        emailFrom={Boolean(process.env.EMAIL_FROM?.trim())}
        suscripciones={(subs.data ?? []) as { buzon: string; expira: string }[]}
        ultimoEnvio={(envios.data?.[0]?.enviado_en as string | undefined) ?? null}
        dominios={((cfg.data?.valor as string[] | undefined) ?? ["imparcapital.com"]).join(", ")}
      />
    );
  }

  return (
    <>
      <PageHeader eyebrow="Administración" title="El equipo y la" em="configuración" subtitle="Solo para administradores." />
      <Segmented label="Secciones" value={tab} options={TABS.map((t) => ({ key: t.key, label: t.label, href: `/admin?tab=${t.key}` }))} />
      <p className="mb-5 mt-3 text-sm text-text-muted">{TABS.find((t) => t.key === tab)!.ayuda}</p>
      {contenido}
    </>
  );
}

function Config({ cfg }: { cfg: Record<string, number> }) {
  return (
    <ConfigAdmin
      valores={{
        plazo_defecto_dias: cfg.plazo_defecto_dias ?? 90,
        puntos_por_bono: cfg.puntos_por_bono ?? 50,
        importe_bono: cfg.importe_bono ?? 100,
        evento_umbral_externos: cfg.evento_umbral_externos ?? 15,
      }}
    />
  );
}
