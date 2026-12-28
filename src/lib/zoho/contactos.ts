/**
 * Contactos en Zoho, por dos caminos:
 *
 * A. El botón «Crear en Zoho» de la ficha (ZOHO_CONTACTOS_ENABLED=1): solo el contacto.
 * B. Al marcar Contactado en un hito (ZOHO_SYNC_ENABLED=1):
 * 1. Contacto por email: si no existe se crea con propietario = el empleado que
 *    contacta; si existe solo se completan los datos vacíos.
 * 2. Campaign del hito (módulo estándar Campaigns): se crea la primera vez.
 * 3. El contacto se añade a la Campaign con el estado de miembro configurado.
 *
 * Un fallo de Zoho nunca bloquea la app: queda anotado en hito_persona
 * (zoho_estado = 'error' y el motivo) para reintentarlo desde el hito.
 */
import { crmService } from "@/lib/db/service";
import { flags } from "@/lib/flags";
import { zohoApi, zohoEscribir } from "@/lib/zoho/client";
import { compararContacto, partirNombre, type CampoZoho, type DatosContacto, type Diferencia } from "@/lib/zoho/comparar";

/**
 * Valor de Member_Status (Campaigns → Contacts) para «Contactado». Zoho solo
 * admite sus valores estándar (Planned, Invited, Sent, Received, Opened,
 * Responded, Bounced, Opted Out): contactar a alguien para un hito = «Invited».
 */
function estadoMiembro(): string {
  return process.env.ZOHO_MEMBER_STATUS_CONTACTADO?.trim() || "Invited";
}

interface ZohoUser {
  id: string;
  email: string;
}

let usuariosCache: { at: number; users: ZohoUser[] } | null = null;

/**
 * Usuario de Zoho del empleado (propietario del contacto). Necesita el scope
 * ZohoCRM.users.READ; sin él devuelve null y Zoho asigna el propietario por
 * defecto (el usuario del token) en vez de fallar.
 */
async function zohoUserId(email: string): Promise<string | null> {
  if (!usuariosCache || Date.now() - usuariosCache.at > 10 * 60_000) {
    try {
      const r = await zohoApi<{ users?: ZohoUser[] }>("/users?type=ActiveUsers&per_page=200");
      usuariosCache = { at: Date.now(), users: r.users ?? [] };
    } catch (err) {
      console.warn("[zoho] sin acceso a usuarios (falta ZohoCRM.users.READ):", err instanceof Error ? err.message : err);
      usuariosCache = { at: Date.now(), users: [] };
    }
  }
  return usuariosCache.users.find((u) => u.email.toLowerCase() === email.toLowerCase())?.id ?? null;
}

/**
 * Campos de teléfono y cargo de Contacts según el layout real de la cuenta
 * (cada organización los renombra u oculta): teléfono = Phone o, si no
 * existe, Mobile; cargo = Title si existe. Se cachea 1 hora.
 */
let camposCache: { at: number; telefono: string | null; cargo: string | null } | null = null;

async function camposContacto(): Promise<{ telefono: string | null; cargo: string | null }> {
  if (camposCache && Date.now() - camposCache.at < 60 * 60_000) return camposCache;
  const r = await zohoApi<{ fields?: { api_name: string }[] }>("/settings/fields?module=Contacts");
  const nombres = new Set((r.fields ?? []).map((f) => f.api_name));
  camposCache = {
    at: Date.now(),
    telefono: nombres.has("Phone") ? "Phone" : nombres.has("Mobile") ? "Mobile" : null,
    cargo: nombres.has("Title") ? "Title" : null,
  };
  return camposCache;
}

interface PersonaZoho extends DatosContacto {
  id: string;
  cargo: string | null;
  zoho_id: string | null;
}

async function leerPersona(personaId: string): Promise<PersonaZoho> {
  const { data, error } = await crmService()
    .from("personas")
    .select("id, nombre, email, telefono, cargo, zoho_id")
    .eq("id", personaId)
    .single();
  if (error || !data) throw new Error("Persona no encontrada");
  return data as unknown as PersonaZoho;
}

interface ContactoZoho extends DatosContacto {
  cargo: string | null;
}

/** El contacto tal y como está en Zoho; null si se ha borrado allí. */
async function leerContacto(zohoId: string): Promise<ContactoZoho | null> {
  const campo = await camposContacto();
  const fields = ["First_Name", "Last_Name", "Email", campo.telefono, campo.cargo].filter(Boolean).join(",");
  const r = await zohoApi<{ data?: Record<string, string | null>[] }>(`/Contacts/${encodeURIComponent(zohoId)}?fields=${fields}`);
  const c = r.data?.[0];
  if (!c) return null;
  return {
    nombre: [c.First_Name, c.Last_Name].filter(Boolean).join(" ") || null,
    email: c.Email ?? null,
    telefono: (campo.telefono && c[campo.telefono]) || null,
    cargo: (campo.cargo && c[campo.cargo]) || null,
  };
}

/** Rellena lo que falta en cada lado con lo que tiene el otro. Nunca sobrescribe. */
async function completarHuecos(persona: PersonaZoho, zohoId: string, enZoho: ContactoZoho): Promise<void> {
  const campo = await camposContacto();
  const aZoho: Record<string, unknown> = {};
  if (!enZoho.email && persona.email) aZoho.Email = persona.email;
  if (campo.telefono && !enZoho.telefono && persona.telefono) aZoho[campo.telefono] = persona.telefono;
  if (campo.cargo && !enZoho.cargo && persona.cargo) aZoho[campo.cargo] = persona.cargo;
  if (Object.keys(aZoho).length > 0) await zohoEscribir("PUT", `/Contacts/${zohoId}`, aZoho);

  const aApp: Record<string, string> = {};
  if (!persona.telefono && enZoho.telefono) aApp.telefono = enZoho.telefono;
  if (!persona.cargo && enZoho.cargo) aApp.cargo = enZoho.cargo;
  if (Object.keys(aApp).length > 0) await crmService().from("personas").update(aApp).eq("id", persona.id);
}

async function enlazar(personaId: string, zohoId: string): Promise<void> {
  const db = crmService();
  // Zoho busca también por el correo secundario: dos personas podrían dar con el mismo contacto.
  const { data: otra } = await db.from("personas").select("nombre").eq("zoho_id", zohoId).neq("id", personaId).limit(1).maybeSingle();
  if (otra) throw new Error(`Ese contacto de Zoho ya está enlazado con ${otra.nombre as string}`);
  const { error } = await db.from("personas").update({ zoho_id: zohoId }).eq("id", personaId);
  if (error) throw new Error(`No se pudo guardar el enlace con Zoho: ${error.message}`);
}

/**
 * Deja a la persona enlazada con su contacto de Zoho: el que ya tenía, el que
 * exista con su correo o, si no hay ninguno, uno nuevo a nombre del empleado.
 */
export async function asegurarContacto(
  personaId: string,
  empleadoEmail: string,
): Promise<{ zohoId: string; resultado: "creado" | "enlazado" }> {
  const persona = await leerPersona(personaId);

  if (persona.zoho_id) {
    const actual = await leerContacto(persona.zoho_id);
    if (actual) {
      await completarHuecos(persona, persona.zoho_id, actual);
      return { zohoId: persona.zoho_id, resultado: "enlazado" };
    }
    // Lo han borrado en Zoho: se busca o se crea de nuevo.
  }
  if (!persona.email) throw new Error("Falta el correo: Zoho lo necesita para no duplicar contactos");

  const encontrados = await zohoApi<{ data?: { id: string; Email: string | null }[] }>(
    `/Contacts/search?email=${encodeURIComponent(persona.email)}&fields=Email`,
  );
  const lista = encontrados.data ?? [];
  const existente = lista.find((c) => c.Email?.toLowerCase() === persona.email) ?? lista[0];
  if (existente) {
    await enlazar(personaId, existente.id);
    const enZoho = await leerContacto(existente.id);
    if (enZoho) await completarHuecos(persona, existente.id, enZoho);
    return { zohoId: existente.id, resultado: "enlazado" };
  }

  const campo = await camposContacto();
  const owner = await zohoUserId(empleadoEmail);
  const zohoId = await zohoEscribir("POST", "/Contacts", {
    ...partirNombre(persona.nombre ?? persona.email),
    Email: persona.email,
    ...(campo.telefono && persona.telefono ? { [campo.telefono]: persona.telefono } : {}),
    ...(campo.cargo && persona.cargo ? { [campo.cargo]: persona.cargo } : {}),
    ...(owner ? { Owner: { id: owner } } : {}),
  });
  await enlazar(personaId, zohoId);
  return { zohoId, resultado: "creado" };
}

/** Diferencias de una persona ya enlazada; null si el contacto ya no existe en Zoho. */
export async function diferenciasConZoho(datos: DatosContacto, zohoId: string): Promise<Diferencia[] | null> {
  const enZoho = await leerContacto(zohoId);
  return enZoho ? compararContacto(datos, enZoho) : null;
}

/** El valor que hay ahora en Zoho para un campo (se relee: el cliente no lo manda). */
export async function valorEnZoho(personaId: string, campo: CampoZoho): Promise<string | null> {
  const { zoho_id } = await leerPersona(personaId);
  if (!zoho_id) throw new Error("El contacto no está enlazado con Zoho");
  return (await leerContacto(zoho_id))?.[campo]?.trim() || null;
}

/** Lleva a Zoho el valor de ImparComm de un campo. */
export async function llevarAZoho(personaId: string, campo: CampoZoho): Promise<void> {
  const persona = await leerPersona(personaId);
  if (!persona.zoho_id) throw new Error("El contacto no está enlazado con Zoho");
  const valor = persona[campo]?.trim();
  if (!valor) throw new Error("En ImparComm ese dato está vacío");
  let datos: Record<string, unknown>;
  if (campo === "nombre") datos = partirNombre(valor);
  else if (campo === "email") datos = { Email: valor };
  else {
    const { telefono } = await camposContacto();
    if (!telefono) throw new Error("Zoho no tiene un campo de teléfono en Contactos");
    datos = { [telefono]: valor };
  }
  await zohoEscribir("PUT", `/Contacts/${persona.zoho_id}`, datos);
}

/**
 * Enlaza las personas sin enlace cuyo correo coincide con el principal de un
 * contacto de Zoho. Solo guarda el enlace: no escribe nada en Zoho.
 */
export async function enlazarExistentes(): Promise<{ revisadas: number; enlazadas: number }> {
  const db = crmService();
  const pendientes: { id: string; email: string }[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await db
      .from("personas")
      .select("id, email")
      .is("zoho_id", null)
      .not("email", "is", null)
      .order("id")
      .range(desde, desde + 999);
    if (error) throw new Error(`personas: ${error.message}`);
    pendientes.push(...(data as { id: string; email: string }[]));
    if (data.length < 1000) break;
  }

  let enlazadas = 0;
  // Comas y paréntesis son sintaxis del criterio de Zoho.
  const buscables = pendientes.filter((p) => !/[(),\\\s]/.test(p.email));
  for (let i = 0; i < buscables.length; i += 50) {
    const lote = new Map(buscables.slice(i, i + 50).map((p) => [p.email.toLowerCase(), p.id]));
    const q = new URLSearchParams({ criteria: `(Email:in:${[...lote.keys()].join(",")})`, fields: "Email", per_page: "200" });
    const r = await zohoApi<{ data?: { id: string; Email: string | null }[] }>(`/Contacts/search?${q}`);
    for (const c of r.data ?? []) {
      const personaId = lote.get(c.Email?.toLowerCase() ?? "");
      if (!personaId) continue;
      try {
        await enlazar(personaId, c.id);
        enlazadas += 1;
        lote.delete(c.Email!.toLowerCase());
      } catch (err) {
        console.warn("[zoho] enlazarExistentes", err instanceof Error ? err.message : err);
      }
    }
  }
  return { revisadas: pendientes.length, enlazadas };
}

export async function registrarContactoEnZoho(input: {
  hitoId: string;
  personaId: string;
  empleadoEmail: string;
}): Promise<{ estado: "ok" | "error" | "desactivado"; error?: string }> {
  const db = crmService();
  const marcar = async (estado: "ok" | "error" | "desactivado", error?: string) => {
    await db
      .from("hito_persona")
      .update({ zoho_estado: estado, zoho_error: error ?? null })
      .eq("hito_id", input.hitoId)
      .eq("persona_id", input.personaId);
    return { estado, error };
  };

  if (!flags.zoho) return marcar("desactivado");

  try {
    const { data: hito } = await db.from("hitos").select("id, nombre, zoho_campaign_id").eq("id", input.hitoId).single();
    if (!hito) throw new Error("Hito no encontrado");

    // 1. Contacto
    const { zohoId: contactId } = await asegurarContacto(input.personaId, input.empleadoEmail);

    // 2. Campaign del hito
    let campaignId = hito.zoho_campaign_id as string | null;
    if (!campaignId) {
      campaignId = await zohoEscribir("POST", "/Campaigns", { Campaign_Name: hito.nombre, Status: "Active" });
      await db.from("hitos").update({ zoho_campaign_id: campaignId }).eq("id", hito.id);
    }

    // 3. Miembro de la Campaign
    await zohoEscribir("PUT", `/Campaigns/${campaignId}/Contacts/${contactId}`, { Member_Status: estadoMiembro() });

    return marcar("ok");
  } catch (err) {
    const mensaje = err instanceof Error ? err.message : String(err);
    console.error("[zoho] registrarContactoEnZoho", mensaje);
    return marcar("error", mensaje.slice(0, 500));
  }
}
