import assert from "node:assert/strict";
import { test } from "node:test";

import { compararContacto, partirNombre } from "../comparar";
import { resumirInversion, type DatosInversion } from "../inversion";

const base = { nombre: "José Pérez", email: "jose@ejemplo.test", telefono: "600 11 22 33" };

test("comparar: tildes, mayúsculas, espacios y +34 no son diferencias", () => {
  assert.deepEqual(compararContacto(base, { nombre: "JOSE  PEREZ", email: "Jose@Ejemplo.test ", telefono: "+34600112233" }), []);
  assert.deepEqual(compararContacto(base, { ...base, telefono: "0034 600112233" }), []);
});

test("comparar: valores distintos y vacíos", () => {
  assert.deepEqual(compararContacto(base, { ...base, email: "otro@ejemplo.test", telefono: null }), [
    { campo: "email", app: "jose@ejemplo.test", zoho: "otro@ejemplo.test" },
    { campo: "telefono", app: "600 11 22 33", zoho: null },
  ]);
});

test("nombre de una palabra: va como apellido, que Zoho exige", () => {
  assert.deepEqual(partirNombre("Cher"), { First_Name: null, Last_Name: "Cher" });
  assert.deepEqual(partirNombre(" Ana  García López "), { First_Name: "Ana", Last_Name: "García López" });
});

const susc = (id: string, cuenta: string, promo: string, capital: number, Status: string | null = null) => ({
  id, Promociones_Invertidas_linking: { id: cuenta }, Promociones_Invertidas_2: { id: promo }, Capital_Invertido: capital, Fecha: null, Status,
});
const mov = (id: string, cuenta: string, promo: string | null, Monto: number, tipo: string, Fecha: string | null = null) => ({
  id, Cuenta_de_inversi_n: { id: cuenta }, Promoci_n: promo ? { id: promo } : null, Monto, Fecha, Tipo_de_movimiento: tipo,
});
const datos: DatosInversion = {
  vinculos: [
    { Cuentas_de_Inversi_n: { id: "A" }, Contacto_principal: true },
    { Cuentas_de_Inversi_n: { id: "B" }, Contacto_principal: true, Intermediario: true },
    { Cuentas_de_Inversi_n: { id: "C" }, Abogado: true },
  ],
  cuentas: [
    { id: "A", Name: "Cuenta A", Tipo_de_cuenta: "Particular" },
    { id: "B", Name: "Cuenta B", Tipo_de_cuenta: "-None-" },
  ],
  suscripciones: [susc("1", "A", "P1", 100), susc("2", "A", "P2", 50, "Ganado"), susc("3", "A", "P3", 999, "Por contactar"), susc("4", "B", "P1", 7000)],
  movimientos: [
    mov("m1", "A", "P1", 100, "Aporte de capital", "2024-01-01"),
    mov("m2", "A", "P1", 40, "Reparto de capital", "2025-01-01"),
    mov("m3", "A", "P1", 10, "Reducción de capital con CDI"),
    mov("m4", "A", "P1", 5, "Reparto de beneficios"),
    mov("m5", "A", null, 3, "Reparto de dividendo"),
    mov("m6", "A", "P1", 1, "Pago de intereses"),
    mov("m7", "A", "P1", 500, "Llamada de capital"),
    mov("m8", "A", "P1", 500, "Tipo nuevo de Zoho", "2026-01-01"),
    mov("m9", "B", "P1", 7000, "Aporte de capital", "2026-05-01"),
  ],
  promociones: [{ id: "P1", Name: "GV61", C_digo_de_Promoci_n: "Gran Vía 61", Estado_Ventas: "En Marcha", Avance_general: 0, TIR_estimada: 12 }],
};

test("inversión: solo suman las cuentas propias, lo firme y los tipos conocidos", () => {
  const r = resumirInversion(datos);
  assert.deepEqual(r.totales, { suscrito: 150, aportado: 100, devuelto: 50, beneficios: 9 });
  assert.deepEqual(r.propias.map((c) => c.id), ["A"]);
});

test("inversión: intermediario manda sobre principal; abogado tampoco suma", () => {
  const r = resumirInversion(datos);
  assert.deepEqual(r.ajenas.map((c) => c.id), ["B", "C"]);
  assert.deepEqual(r.ajenas[0]!.roles, ["Principal", "Intermediario"]);
  assert.equal(r.ajenas[0]!.tipo, null);
});

test("inversión: suscripción en negociación se marca con su fase", () => {
  const s = resumirInversion(datos).propias[0]!.suscripciones;
  assert.deepEqual(s.map((x) => [x.id, x.enNegociacion]).sort(), [["1", null], ["2", null], ["3", "Por contactar"]]);
  const gv = s.find((x) => x.id === "1")!;
  assert.deepEqual([gv.proyecto, gv.avance, gv.aportado, gv.devuelto, gv.beneficios], ["Gran Vía 61", 0, 100, 50, 6]);
});

test("inversión: los movimientos ajenos no aparecen y los desconocidos sí", () => {
  const m = resumirInversion(datos).movimientos;
  assert.equal(m[0]!.tipo, "Tipo nuevo de Zoho");
  assert.ok(m.every((x) => x.cuenta === "Cuenta A"));
});

test("inversión: dos suscripciones al mismo proyecto no duplican movimientos", () => {
  const r = resumirInversion({ ...datos, suscripciones: [susc("1", "A", "P1", 100), susc("5", "A", "P1", 20)] });
  assert.equal(r.propias[0]!.suscripciones.reduce((t, s) => t + s.aportado, 0), 100);
  assert.equal(r.totales.suscrito, 120);
});
