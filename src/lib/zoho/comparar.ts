/** Comparación de los datos de una persona en ImparComm y en Zoho. Sin red: se prueba sola. */

export const CAMPOS_ZOHO = ["nombre", "email", "telefono"] as const;
export type CampoZoho = (typeof CAMPOS_ZOHO)[number];

export type DatosContacto = Record<CampoZoho, string | null>;

export interface Diferencia {
  campo: CampoZoho;
  app: string | null;
  zoho: string | null;
}

/** Quita lo que no es una diferencia de verdad: tildes, mayúsculas, espacios y el +34. */
function normalizar(campo: CampoZoho, valor: string | null): string {
  const v = (valor ?? "").trim();
  if (campo === "telefono") {
    const digitos = v.replace(/\D/g, "").replace(/^00/, "");
    return digitos.length === 11 && digitos.startsWith("34") ? digitos.slice(2) : digitos;
  }
  const minusculas = v.toLowerCase().replace(/\s+/g, " ");
  return campo === "nombre" ? minusculas.normalize("NFD").replace(/\p{M}/gu, "") : minusculas;
}

export function compararContacto(app: DatosContacto, zoho: DatosContacto): Diferencia[] {
  return CAMPOS_ZOHO.filter((c) => normalizar(c, app[c]) !== normalizar(c, zoho[c])).map((campo) => ({
    campo,
    app: app[campo]?.trim() || null,
    zoho: zoho[campo]?.trim() || null,
  }));
}

/** Zoho exige apellido: con una sola palabra, va como apellido. */
export function partirNombre(nombre: string): { First_Name: string | null; Last_Name: string } {
  const partes = nombre.trim().split(/\s+/);
  if (partes.length === 1) return { First_Name: null, Last_Name: partes[0]! };
  return { First_Name: partes[0]!, Last_Name: partes.slice(1).join(" ") };
}
