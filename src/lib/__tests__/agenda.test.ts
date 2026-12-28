import assert from "node:assert/strict";
import { test } from "node:test";

import {
  colocar,
  diasTodoElDia,
  enMadrid,
  horaCorta,
  instanteMadrid,
  rangoVista,
  segmentosDelDia,
} from "../agenda";
import { fechaGraphUTC, payloadReunion } from "../integraciones/logica";

test("instanteMadrid: invierno (UTC+1) y verano (UTC+2)", () => {
  assert.equal(instanteMadrid("2026-12-18").toISOString(), "2026-12-17T23:00:00.000Z");
  assert.equal(instanteMadrid("2026-07-01", 9 * 60).toISOString(), "2026-07-01T07:00:00.000Z");
});

test("instanteMadrid: días de cambio de hora", () => {
  // 29-03-2026: a las 2:00 pasan a ser las 3:00. Medianoche aún es UTC+1.
  assert.equal(instanteMadrid("2026-03-29").toISOString(), "2026-03-28T23:00:00.000Z");
  assert.equal(instanteMadrid("2026-03-30").toISOString(), "2026-03-29T22:00:00.000Z");
  // 25-10-2026: a las 3:00 vuelven a ser las 2:00.
  assert.equal(instanteMadrid("2026-10-25").toISOString(), "2026-10-24T22:00:00.000Z");
  assert.equal(instanteMadrid("2026-10-26").toISOString(), "2026-10-25T23:00:00.000Z");
});

test("enMadrid y horaCorta", () => {
  assert.deepEqual(enMadrid("2026-12-18T08:30:00Z"), { fecha: "2026-12-18", minutos: 9 * 60 + 30 });
  assert.deepEqual(enMadrid("2026-12-17T23:30:00Z"), { fecha: "2026-12-18", minutos: 30 });
  assert.equal(horaCorta("2026-07-01T07:05:00Z"), "9:05");
});

test("rango semana laboral: lunes a viernes", () => {
  const r = rangoVista("laboral", "2026-12-18"); // viernes
  assert.deepEqual(r.dias, ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]);
  assert.equal(r.desde.toISOString(), "2026-12-13T23:00:00.000Z");
  assert.equal(r.hasta.toISOString(), "2026-12-18T23:00:00.000Z");
  assert.equal(r.anterior, "2026-12-07");
  assert.equal(r.siguiente, "2026-12-21");
});

test("rango semana completa: de lunes a domingo, aunque cruce de mes", () => {
  const r = rangoVista("semana", "2026-12-30");
  assert.equal(r.dias.length, 7);
  assert.equal(r.dias[0], "2026-12-28");
  assert.equal(r.dias[6], "2027-01-03");
});

test("rango mes: semanas completas y navegación por meses", () => {
  const r = rangoVista("mes", "2026-12-18");
  assert.equal(r.dias[0], "2026-11-30");
  assert.equal(r.dias[r.dias.length - 1], "2027-01-03");
  assert.equal(r.dias.length % 7, 0);
  assert.equal(r.anterior, "2026-11-01");
  assert.equal(r.siguiente, "2027-01-01");
  assert.match(r.titulo, /diciembre/);
});

test("colocar: solapes en columnas y grupos independientes", () => {
  const t = (inicio: number, fin: number) => ({ inicio, fin, columna: 0, columnas: 1 });
  const [a, b, c, d] = colocar([t(540, 600), t(570, 630), t(600, 660), t(720, 750)]);
  // a y b se solapan; c reutiliza la columna de a; d va sola.
  assert.deepEqual([a!.columna, b!.columna, c!.columna], [0, 1, 0]);
  assert.deepEqual([a!.columnas, b!.columnas, c!.columnas], [2, 2, 2]);
  assert.deepEqual([d!.columna, d!.columnas], [0, 1]);
});

test("segmentosDelDia: recorta al día y omite las de todo el día", () => {
  const reuniones = [
    { id: "1", fecha: "2026-12-18T08:00:00Z", fin: "2026-12-18T09:00:00Z", todo_el_dia: false },
    { id: "2", fecha: "2026-12-17T22:00:00Z", fin: "2026-12-18T00:00:00Z", todo_el_dia: false }, // 23:00 → 1:00
    { id: "3", fecha: "2026-12-18T00:00:00Z", fin: "2026-12-19T00:00:00Z", todo_el_dia: true },
    { id: "4", fecha: "2026-12-18T10:00:00Z", fin: null, todo_el_dia: false },
  ];
  const s = segmentosDelDia(reuniones, "2026-12-18");
  const porId = new Map(s.map((x) => [x.reunion.id, x]));
  assert.equal(porId.has("3"), false);
  assert.deepEqual([porId.get("1")!.inicio, porId.get("1")!.fin], [540, 600]);
  assert.deepEqual([porId.get("2")!.inicio, porId.get("2")!.fin], [0, 60]);
  assert.equal(porId.get("4")!.fin - porId.get("4")!.inicio, 30);
});

test("diasTodoElDia: fin exclusivo", () => {
  assert.deepEqual(
    diasTodoElDia({ id: "x", fecha: "2026-12-18T00:00:00Z", fin: "2026-12-20T00:00:00Z", todo_el_dia: true }),
    ["2026-12-18", "2026-12-19"],
  );
});

test("fechaGraphUTC: añade la Z que Graph omite", () => {
  assert.equal(fechaGraphUTC("2026-12-18T08:00:00.0000000"), "2026-12-18T08:00:00.000Z");
  assert.equal(fechaGraphUTC("2026-12-18T08:00:00Z"), "2026-12-18T08:00:00.000Z");
});

test("payloadReunion: internos, externos, organizador y campos nuevos", () => {
  const p = payloadReunion(
    {
      iCalUId: "abc",
      subject: " Comité ",
      start: { dateTime: "2026-12-18T08:00:00.0000000" },
      end: { dateTime: "2026-12-18T09:00:00.0000000" },
      location: { displayName: "Sala 1" },
      onlineMeeting: { joinUrl: "https://teams.microsoft.com/l/x" },
      organizer: { emailAddress: { address: "Ana@ImparCapital.com", name: "Ana" } },
      attendees: [
        { emailAddress: { address: "luis@imparcapital.com", name: "Luis" } },
        { emailAddress: { address: "cliente@fondo.com", name: "Cliente" } },
      ],
    },
    ["imparcapital.com"],
    "ana@imparcapital.com",
  )!;
  assert.equal(p.asunto, "Comité");
  assert.equal(p.inicio, "2026-12-18T08:00:00.000Z");
  assert.equal(p.fin, "2026-12-18T09:00:00.000Z");
  assert.equal(p.ubicacion, "Sala 1");
  assert.equal(p.url_online, "https://teams.microsoft.com/l/x");
  assert.equal(p.organizador_es_empleado, true);
  assert.deepEqual(p.internos.map((i) => i.email), ["ana@imparcapital.com", "luis@imparcapital.com"]);
  assert.deepEqual(p.externos.map((e) => e.email), ["cliente@fondo.com"]);
});

test("payloadReunion: las canceladas y las que no tienen inicio no se registran", () => {
  assert.equal(payloadReunion({ iCalUId: "a", isCancelled: true, start: { dateTime: "2026-12-18T08:00:00" } }, [], "x@y.com"), null);
  assert.equal(payloadReunion({ iCalUId: "a" }, [], "x@y.com"), null);
});
