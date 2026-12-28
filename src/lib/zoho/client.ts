/**
 * Cliente mínimo de Zoho CRM v8 (centro de datos UE), portado de icam:
 * access token renovado con el refresh token y cacheado en memoria.
 *
 * Variables: ZOHO_ACCOUNTS_URL (https://accounts.zoho.eu), ZOHO_API_DOMAIN
 * (https://www.zohoapis.eu), ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET, ZOHO_REFRESH_TOKEN.
 * El refresh token debe incluir los scopes ZohoCRM.modules.ALL (contactos,
 * campañas y los módulos de inversión), ZohoCRM.settings.READ y
 * ZohoCRM.users.READ (para asignar propietario). Solo servidor.
 */
const VARIABLES = [
  "ZOHO_ACCOUNTS_URL",
  "ZOHO_API_DOMAIN",
  "ZOHO_CLIENT_ID",
  "ZOHO_CLIENT_SECRET",
  "ZOHO_REFRESH_TOKEN",
] as const;

function config() {
  const faltan = VARIABLES.filter((v) => !process.env[v]?.trim());
  if (faltan.length > 0) throw new Error(`Zoho no configurado: faltan ${faltan.join(", ")}`);
  const limpia = (s: string) => s.trim().replace(/\/+$/, "");
  return {
    accountsUrl: limpia(process.env.ZOHO_ACCOUNTS_URL!),
    apiDomain: limpia(process.env.ZOHO_API_DOMAIN!),
    clientId: process.env.ZOHO_CLIENT_ID!.trim(),
    clientSecret: process.env.ZOHO_CLIENT_SECRET!.trim(),
    refreshToken: process.env.ZOHO_REFRESH_TOKEN!.trim(),
  };
}

let cache: { token: string; expiraEn: number } | null = null;
let enCurso: Promise<string> | null = null;

/** Zoho limita los tokens por minuto: las llamadas simultáneas esperan a la misma petición. */
function accessToken(): Promise<string> {
  if (cache && Date.now() < cache.expiraEn) return Promise.resolve(cache.token);
  enCurso ??= pedirToken().finally(() => {
    enCurso = null;
  });
  return enCurso;
}

async function pedirToken(): Promise<string> {
  const cfg = config();
  const url = new URL(`${cfg.accountsUrl}/oauth/v2/token`);
  url.searchParams.set("refresh_token", cfg.refreshToken);
  url.searchParams.set("client_id", cfg.clientId);
  url.searchParams.set("client_secret", cfg.clientSecret);
  url.searchParams.set("grant_type", "refresh_token");
  const res = await fetch(url, { method: "POST", cache: "no-store", signal: AbortSignal.timeout(15_000) });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !body.access_token) {
    throw new Error(`Zoho no devolvió token (${res.status}): ${body.error ?? "sin detalle"}`);
  }
  cache = { token: body.access_token, expiraEn: Date.now() + Math.max(0, (body.expires_in ?? 3600) - 60) * 1000 };
  return cache.token;
}

export async function zohoApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  const cfg = config();
  const res = await fetch(`${cfg.apiDomain}/crm/v8${path}`, {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
    headers: {
      Authorization: `Zoho-oauthtoken ${await accessToken()}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  if (res.status === 204) return {} as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Al escribir, el motivo viene por registro (data[0]) y no arriba.
    const b = ((body as { data?: unknown[] }).data?.[0] ?? body) as { code?: string; message?: string };
    throw new Error(`Zoho ${res.status} en ${path.split("?")[0]}: ${b.code ?? ""} ${b.message ?? "sin detalle"}`);
  }
  return body as T;
}

/**
 * Crea o modifica un registro y devuelve su id. Zoho puede responder 2xx con el
 * registro rechazado (`status: "error"`), así que hay que mirarlo aparte.
 */
export async function zohoEscribir(method: "POST" | "PUT", path: string, registro: Record<string, unknown>): Promise<string> {
  const r = await zohoApi<{ data?: { status?: string; code?: string; message?: string; details?: { id?: string } }[] }>(path, {
    method,
    body: JSON.stringify({ data: [registro] }),
  });
  const fila = r.data?.[0];
  if (!fila || fila.status === "error") {
    throw new Error(`Zoho rechazó el registro: ${fila?.code ?? ""} ${fila?.message ?? "sin detalle"}`);
  }
  if (method === "POST" && !fila.details?.id) throw new Error("Zoho no devolvió el identificador del registro");
  return fila.details?.id ?? "";
}

/** Ficha del contacto en la web de Zoho. */
export function urlContactoZoho(zohoId: string): string {
  return `https://crm.zoho.eu/crm/tab/Contacts/${encodeURIComponent(zohoId)}`;
}
