/**
 * Verificación de punta a punta del esquema crm contra el Supabase real, con
 * la identidad de dos empleados (mismo bridge de tokens que usa la app, así
 * que RLS se comprueba de verdad). Crea datos @ejemplo.test y los borra al final.
 *
 *   npm run db:verify -- <email_admin> <email_empleado>
 *
 * El empleado debería ser una cuenta de prueba no admin (p. ej. @icam.local).
 */
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

config({ path: ".env.local" });

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const DOMINIO = "ejemplo.test";

const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });
let fallos = 0;

function ok(cond: unknown, msg: string) {
  console.log(`${cond ? "✓" : "✗"} ${msg}`);
  if (!cond) fallos += 1;
}

async function clienteDe(email: string): Promise<{ db: SupabaseClient<any, "crm">; id: string }> {
  const { data: link, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw new Error(`generateLink ${email}: ${error.message}`);
  const anon = createClient(URL, ANON, { auth: { persistSession: false } });
  const { data: s, error: e2 } = await anon.auth.verifyOtp({
    token_hash: link.properties.hashed_token,
    type: "magiclink",
  });
  if (e2 || !s.session) throw new Error(`verifyOtp ${email}: ${e2?.message}`);
  const db = createClient(URL, ANON, {
    db: { schema: "crm" },
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${s.session.access_token}` } },
  });
  return { db, id: s.user!.id };
}

async function puntosDe(db: SupabaseClient<any, "crm">, id: string) {
  const { data } = await db.from("puntos").select("delta").eq("empleado_id", id);
  return (data ?? []).reduce((s, p) => s + (p.delta as number), 0);
}

async function limpiar() {
  const c = admin.schema("crm");
  const { data: ps } = await c.from("personas").select("id").like("email", `%@${DOMINIO}`);
  const { data: emps } = await c.from("empresas").select("id").like("nombre", "[verify]%");
  const { data: ps2 } = emps?.length
    ? await c.from("personas").select("id").in("empresa_id", emps.map((e) => e.id))
    : { data: [] };
  const ids = [...new Set([...(ps ?? []), ...(ps2 ?? [])].map((p) => p.id))];
  if (ids.length) {
    await c.from("puntos").delete().in("persona_id", ids);
    await c.from("personas").delete().in("id", ids);
  }
  await c.from("hitos").delete().like("nombre", "[verify]%");
  await c.from("etiquetas").delete().like("nombre", "[verify]%");
  await c.from("empresas").delete().like("nombre", "[verify]%");
  await c.from("empresas").delete().eq("dominio", DOMINIO);
  // Las notas solo de reunión impiden borrar la reunión (se borran antes).
  const { data: reus } = await c.from("reuniones").select("id").like("ical_uid", "verify-%");
  if (reus?.length) await c.from("notas").delete().in("reunion_id", reus.map((r) => r.id));
  await c.from("reuniones").delete().like("ical_uid", "verify-%");
}

async function main() {
  const [emailA, emailB] = process.argv.slice(2);
  if (!emailA || !emailB) throw new Error("Uso: npm run db:verify -- <email_admin> <email_empleado>");

  await limpiar();
  const A = await clienteDe(emailA);
  const B = await clienteDe(emailB);
  const puntosB0 = await puntosDe(B.db, B.id);

  // 1. Alta manual y aislamiento
  const { data: p1, error: e1 } = await B.db.rpc("alta_manual", {
    p_nombre: "Prueba Uno", p_email: `uno@${DOMINIO}`, p_telefono: "", p_cargo: "CFO",
    p_empresa: "[verify] Empresa", p_notas: "nota privada",
  });
  ok(!e1 && p1, `B da de alta a una persona (${e1?.message ?? "ok"})`);
  const { data: p2 } = await A.db.rpc("alta_manual", {
    p_nombre: "Prueba Dos", p_email: `dos@${DOMINIO}`, p_telefono: "", p_cargo: "",
    p_empresa: "", p_notas: "",
  });
  const { data: sinContacto } = await B.db.rpc("alta_manual", {
    p_nombre: "Sin contacto", p_email: "", p_telefono: "", p_cargo: "", p_empresa: "", p_notas: "",
  }).then((r) => ({ data: r.error }));
  ok(sinContacto, "Alta sin email ni teléfono rechazada");

  const { data: relB } = await B.db.from("relaciones").select("id, persona_id, estado, notas");
  ok(relB?.length === 1 && relB[0].persona_id === p1, "B solo ve su relación");
  const { data: vistaP2 } = await B.db.from("personas").select("id").eq("id", p2);
  ok(vistaP2?.length === 0, "B no ve a la persona de A");
  const { data: relesA } = await A.db.from("relaciones").select("id").in("persona_id", [p1, p2]);
  ok(relesA?.length === 2, "El admin ve las relaciones de todos");

  // 2. Dedupe por email: A añade a la misma persona → misma persona, nueva relación
  const { data: p1bis } = await A.db.rpc("alta_manual", {
    p_nombre: "Prueba 1 (otro nombre)", p_email: `UNO@${DOMINIO}`, p_telefono: "600000000", p_cargo: "",
    p_empresa: "", p_notas: "",
  });
  ok(p1bis === p1, "Mismo email → misma persona (deduplicada)");

  // 3. Clasificar con etiqueta → punto y recordatorio a 30 días
  const { data: inversor } = await B.db.from("etiquetas").select("id").eq("nombre", "Potencial inversor").single();
  const { data: proveedor } = await B.db.from("etiquetas").select("id").eq("nombre", "Proveedor").single();
  await B.db.from("etiquetas_persona").insert([
    { persona_id: p1, etiqueta_id: inversor!.id, puesta_por: B.id },
    { persona_id: p1, etiqueta_id: proveedor!.id, puesta_por: B.id },
  ]);
  const relId = relB![0].id;
  await B.db.from("relaciones").update({ estado: "clasificada" }).eq("id", relId);
  const { data: r1 } = await B.db.from("relaciones").select("estado, proximo_recordatorio, created_at").eq("id", relId).single();
  const esperado = new Date(new Date(r1!.created_at).getTime() + 30 * 86_400_000).toISOString().slice(0, 10);
  ok(r1!.proximo_recordatorio === esperado, `Recordatorio = plazo más corto (30 d): ${r1!.proximo_recordatorio}`);
  ok((await puntosDe(B.db, B.id)) === puntosB0 + 1, "Clasificar suma 1 punto");

  // 4. Deshacer resta; archivar no puntúa; cada contacto vale 1 punto como mucho
  await B.db.from("relaciones").update({ estado: "nueva" }).eq("id", relId);
  ok((await puntosDe(B.db, B.id)) === puntosB0, "Deshacer resta el punto");
  await B.db.from("relaciones").update({ estado: "archivada" }).eq("id", relId);
  ok((await puntosDe(B.db, B.id)) === puntosB0, "Archivar no puntúa");
  await B.db.from("relaciones").update({ estado: "clasificada" }).eq("id", relId);
  ok((await puntosDe(B.db, B.id)) === puntosB0 + 1, "Recuperar archivado → clasificada puntúa (una vez)");
  await B.db.from("relaciones").update({ estado: "archivada" }).eq("id", relId);
  await B.db.from("relaciones").update({ estado: "nueva" }).eq("id", relId);
  await B.db.from("relaciones").update({ estado: "clasificada" }).eq("id", relId);
  ok((await puntosDe(B.db, B.id)) === puntosB0 + 1, "Archivar → nueva → clasificar no acumula puntos");
  const { error: eSwap } = await B.db.from("relaciones").update({ persona_id: p2 }).eq("id", relId);
  ok(!!eSwap && /permission denied|column/i.test(eSwap.message), "B no puede cambiar la persona de una relación");
  const { error: eIns } = await B.db.from("relaciones").insert({ empleado_id: B.id, persona_id: p2 });
  ok(!!eIns, "B no puede insertar relaciones directamente (solo por RPC)");
  const { data: mp, error: emp } = await B.db.rpc("mis_puntos");
  ok(!emp && (mp as { total: number }).total === puntosB0 + 1, `mis_puntos suma en SQL (${emp?.message ?? "ok"})`);
  const { data: cab, error: ecab } = await B.db.rpc("cabecera");
  ok(!ecab && Array.isArray((cab as { dias_activos: string[] }).dias_activos), `cabecera (${ecab?.message ?? "ok"})`);

  // 5. Etiqueta personal invisible para otros (no admin)
  const { data: personal } = await B.db.from("etiquetas")
    .insert({ nombre: "[verify] mi etiqueta", tipo: "personal", creador: B.id }).select("id").single();
  ok(!!personal, "B crea una etiqueta personal");
  const { error: eSuplant } = await B.db.from("etiquetas")
    .insert({ nombre: "[verify] suplantada", tipo: "general", creador: A.id });
  ok(!!eSuplant, "No se puede crear una etiqueta en nombre de otro");

  // 6. Hito general, Pte → Contactado
  const { data: hito, error: eh } = await A.db.from("hitos")
    .insert({ nombre: "[verify] Hito", ambito: "general", abierto_por: A.id, etiquetas_filtro: [inversor!.id] })
    .select("id").single();
  ok(!eh && hito, "El admin abre un hito general");
  const { error: eIncl } = await B.db.from("hito_persona").insert({ hito_id: hito!.id, persona_id: p1, incluida_por: B.id });
  ok(!eIncl, `B incluye a su contacto en el hito (${eIncl?.message ?? "ok"})`);
  const { error: eAjena } = await B.db.from("hito_persona").insert({ hito_id: hito!.id, persona_id: p2, incluida_por: B.id });
  ok(!!eAjena, "B no puede incluir a una persona que no conoce");
  const { error: eForja } = await B.db.from("hito_persona")
    .update({ estado: "contactado", contactado_por: A.id })
    .eq("hito_id", hito!.id).eq("persona_id", p1);
  ok(!!eForja, "B no puede escribir contactado_por (lo fija la base)");
  await B.db.from("hito_persona")
    .update({ estado: "contactado", canal: "Email" })
    .eq("hito_id", hito!.id).eq("persona_id", p1);
  const { data: hpA } = await A.db.from("hito_persona").select("estado, contactado_por, fecha_contacto").eq("hito_id", hito!.id);
  ok(hpA?.[0]?.estado === "contactado" && hpA[0].contactado_por === B.id && !!hpA[0].fecha_contacto, "A ve «Contactado por B» (quién y cuándo los pone el trigger)");
  const { error: eConfig } = await A.db.from("config").upsert({ clave: "puntos_por_bono", valor: 12.5 });
  ok(!!eConfig, "Un parámetro decimal se rechaza en la base");
  const { error: eGmail } = await A.db.rpc("contar_purga_dominios", { p_dominios: ["gmail.com"] });
  ok(!!eGmail && /personal/.test(eGmail.message), "gmail.com no puede ser dominio interno");
  const { data: nPurga, error: ePurga } = await A.db.rpc("contar_purga_dominios", { p_dominios: [DOMINIO] });
  ok(!ePurga && Number(nPurga) === 0, `Previsualización de purga (${ePurga?.message ?? nPurga})`);
  const { error: ePurgaB } = await B.db.rpc("contar_purga_dominios", { p_dominios: [DOMINIO] });
  ok(!!ePurgaB, "Un no admin no puede previsualizar la purga");
  const { data: nombres } = await A.db.rpc("empleados_display", { p_ids: [B.id] });
  ok((nombres as unknown[])?.length === 1, "Nombre del empleado resoluble para «Contactado por»");

  // 6b. Historial de movimientos (006): incluir → contactar → volver a pte
  await B.db.from("hito_persona").update({ estado: "pte" })
    .eq("hito_id", hito!.id).eq("persona_id", p1);
  const { data: evs } = await B.db.from("hito_eventos").select("accion, empleado_id, canal").eq("hito_id", hito!.id).order("id");
  const acciones = (evs ?? []).map((e) => e.accion).join(",");
  ok(acciones === "incluir,contactar,volver_pte", `El trigger registra los movimientos del hito (${acciones})`);
  ok((evs ?? []).every((e) => e.empleado_id === B.id), "Cada evento lleva al empleado que lo hizo");
  const { data: evsA } = await A.db.from("hito_eventos").select("id").eq("hito_id", hito!.id);
  ok((evsA ?? []).length === 3, "El admin ve el historial del hito");
  const { data: statsB, error: esB } = await B.db.rpc("stats_empleado", { p_desde: new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10) });
  ok(!esB && (statsB as { totales: { incluidos: number } }).totales.incluidos >= 1, `stats_empleado propias (${esB?.message ?? "ok"})`);
  const { error: esAjena } = await B.db.rpc("stats_empleado", { p_desde: "2026-01-01", p_empleado: A.id });
  ok(!!esAjena, "Un no admin no puede ver las estadísticas de otro");
  const { error: eqA } = await A.db.rpc("stats_equipo", { p_desde: "2026-01-01" });
  ok(!eqA, `stats_equipo para admin (${eqA?.message ?? "ok"})`);
  const { error: eqB } = await B.db.rpc("stats_equipo", { p_desde: "2026-01-01" });
  ok(!!eqB, "Un no admin no puede ver las estadísticas del equipo");
  const { data: resB } = await B.db.rpc("hitos_resumen");
  ok((resB as { hito_id: string; total: number }[]).some((r) => r.hito_id === hito!.id && Number(r.total) === 1), "hitos_resumen cuenta los invitados visibles");
  const { data: posB, error: epB } = await B.db.rpc("mi_posicion", { p_desde: "2026-01-01" });
  ok(!epB && (posB as { posicion: number }).posicion >= 1, "mi_posicion devuelve la posición propia");
  await B.db.from("hito_persona")
    .update({ estado: "contactado", canal: "Email" })
    .eq("hito_id", hito!.id).eq("persona_id", p1);

  // 9. Agenda y notas (010)
  const svc = admin.schema("crm");
  const DIA = "2001-01-01"; // fuera de cualquier calendario real: la limpieza de ausentes no toca nada más
  const reunion = (ical: string, externos: { email: string; nombre: string }[], internos: { email: string; nombre: string }[]) => ({
    ical_uid: ical, inicio: `${DIA}T10:00:00Z`, fin: `${DIA}T11:00:00Z`, todo_el_dia: false, asunto: `[verify] ${ical}`,
    ubicacion: "Sala", url_online: null, organizador: internos[0] ?? null, organizador_es_empleado: true, internos, externos,
  });
  const { error: eRegA } = await svc.rpc("registrar_reunion", { p_empleado: A.id, p_reunion: reunion("verify-interna", [], [{ email: emailA, nombre: "A" }]) });
  ok(!eRegA, `Se registra una reunión solo interna (${eRegA?.message ?? "ok"})`);
  const { data: nuevasB, error: eRegB } = await svc.rpc("registrar_reunion", {
    p_empleado: B.id,
    p_reunion: reunion("verify-externa", [{ email: `tres@${DOMINIO}`, nombre: "Prueba Tres" }], [{ email: emailB, nombre: "B" }]),
  });
  ok(!eRegB && nuevasB === 1, `Reunión con externo crea la relación «por clasificar» (${eRegB?.message ?? nuevasB})`);
  const rango = { p_desde: `${DIA}T00:00:00Z`, p_hasta: `${DIA}T23:59:59Z` };
  const { data: agA, error: eAgA } = await A.db.rpc("agenda", rango);
  const { data: agB } = await B.db.rpc("agenda", rango);
  type Ag = { asunto: string; externos: { estado: string }[]; fin: string | null }[];
  ok(!eAgA && (agA as Ag).some((r) => r.asunto === "[verify] verify-interna") && (agA as Ag).every((r) => r.asunto !== "[verify] verify-externa"),
    `La agenda de A trae su reunión interna y no la de B (${eAgA?.message ?? "ok"})`);
  const extB = (agB as Ag).find((r) => r.asunto === "[verify] verify-externa");
  ok(!!extB && extB.externos[0]?.estado === "nueva" && !!extB.fin, "La agenda de B trae su reunión, con fin y el externo por clasificar");
  const { data: verInterna } = await B.db.from("reuniones").select("id").eq("ical_uid", "verify-interna");
  ok(verInterna?.length === 0, "B no ve las reuniones internas de A");

  const { data: tres } = await svc.from("personas").select("id").eq("email", `tres@${DOMINIO}`).single();
  const { data: reuExt } = await svc.from("reuniones").select("id").eq("ical_uid", "verify-externa").single();
  const { data: relTres } = await B.db.from("relaciones").select("id").eq("persona_id", tres!.id).single();
  const { error: eSinEtiq } = await B.db.from("relaciones").update({ estado: "clasificada" }).eq("id", relTres!.id);
  ok(!!eSinEtiq && /etiqueta/.test(eSinEtiq.message), "No se puede clasificar sin etiqueta");

  const { data: migrada } = await B.db.from("notas").select("texto, autor_id").eq("persona_id", p1);
  ok(migrada?.some((n) => n.texto === "nota privada" && n.autor_id === B.id), "Las notas del alta manual van al histórico con su autor");
  const { error: eNR } = await B.db.from("notas").insert({ reunion_id: reuExt!.id, texto: "Acuerdos de la reunión" });
  ok(!eNR, `B anota su reunión (${eNR?.message ?? "ok"})`);
  const { error: eNP } = await B.db.from("notas").insert({ persona_id: tres!.id, reunion_id: reuExt!.id, texto: "Interesado en el fondo" });
  ok(!eNP, `B anota a un asistente en la reunión (${eNP?.message ?? "ok"})`);
  const { error: eForjaAutor } = await B.db.from("notas").insert({ persona_id: p1, texto: "x", autor_id: A.id });
  ok(!!eForjaAutor, "No se puede escribir una nota en nombre de otro");
  const { error: eNotaAjena } = await B.db.from("notas").insert({ persona_id: p2, texto: "x" });
  ok(!!eNotaAjena, "B no puede anotar a una persona que no conoce");
  const { data: notaA } = await A.db.from("notas").insert({ persona_id: p1, texto: "Nota de A sobre Uno" }).select("id").single();
  await A.db.from("notas").insert({ persona_id: p2, texto: "Nota de A sobre Dos" });
  const { data: vistasB } = await B.db.from("notas").select("texto").in("persona_id", [p1, p2]);
  ok(vistasB?.some((n) => n.texto === "Nota de A sobre Uno") && !vistasB.some((n) => n.texto === "Nota de A sobre Dos"),
    "Las notas se comparten con quien conoce a la persona, y solo con ellos");
  const { data: editB } = await B.db.from("notas").update({ texto: "cambiada" }).eq("id", notaA!.id).select("id");
  const { data: borrB } = await B.db.from("notas").delete().eq("id", notaA!.id).select("id");
  ok(editB?.length === 0 && borrB?.length === 0, "Solo el autor edita o borra su nota");

  const { data: borradas, error: eAus } = await svc.rpc("borrar_reuniones_ausentes", {
    p_desde: `${DIA}T00:00:00Z`, p_hasta: `${DIA}T23:59:59Z`, p_vistas: [],
  });
  const { data: tras } = await svc.from("reuniones").select("ical_uid, cancelada").like("ical_uid", "verify-%");
  ok(!eAus && Number(borradas) === 1 && tras?.length === 1 && tras[0].ical_uid === "verify-externa" && tras[0].cancelada,
    `Ausente sin notas se borra; con notas queda cancelada (${eAus?.message ?? JSON.stringify(tras)})`);

  // 7. Resumen admin y bloqueo a no admin
  const { data: resumen, error: er } = await A.db.rpc("resumen_empleados");
  ok(!er && (resumen as { empleado_id: string }[]).some((r) => r.empleado_id === B.id), "Resumen por empleado (admin)");
  const { error: erB } = await B.db.rpc("resumen_empleados");
  ok(!!erB, "Un no admin no puede ver el resumen del equipo");

  // 8. Bolsa común (B está dado de baja en icam) → A adopta
  const { data: bolsa } = await A.db.rpc("bolsa_comun");
  const item = (bolsa as { relacion_id: string; persona_id: string }[] | null)?.find((x) => x.persona_id === p1);
  ok(!!item, "Las relaciones de un empleado de baja aparecen en la bolsa común");
  if (item) {
    const { error: ea } = await A.db.rpc("adoptar_relacion", { p_relacion: item.relacion_id });
    ok(!ea, `El admin adopta de la bolsa (${ea?.message ?? "ok"})`);
    const { data: sb, error: esb } = await A.db.rpc("stats_bolsa");
    ok(!esb && typeof (sb as { mis_rescates: number }).mis_rescates === "number", `stats_bolsa para quien ve la bolsa (${esb?.message ?? "ok"})`);
  }

  await limpiar();
  const { data: restos } = await admin.schema("crm").from("personas").select("id").like("email", `%@${DOMINIO}`);
  ok(restos?.length === 0, "Datos de prueba eliminados");

  console.log(fallos === 0 ? "\nTodo correcto." : `\n${fallos} comprobación(es) fallida(s).`);
  process.exit(fallos === 0 ? 0 : 1);
}

main().catch(async (err) => {
  console.error(err);
  await limpiar().catch(() => {});
  process.exit(1);
});
