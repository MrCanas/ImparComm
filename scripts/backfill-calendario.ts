/**
 * Recarga histórica del calendario de un empleado (mismo camino que el cron,
 * pero con la ventana que se pida y sin borrar reuniones ausentes).
 *
 *   npx tsx scripts/backfill-calendario.ts <email> [dias=365] [--dry]   (más los próximos 60 días)
 *
 * --dry es la prueba de calidad: solo lee Graph y da un informe verde/ámbar/rojo
 * de lo que se guardaría; no escribe en la base de datos.
 */
import { config } from "dotenv";

config({ path: ".env.local" });

const DIA_MS = 86_400_000;

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes("--dry");
  const [email, diasArg] = args.filter((a) => a !== "--dry");
  if (!email) throw new Error("Uso: tsx scripts/backfill-calendario.ts <email> [dias] [--dry]");
  const dias = Number(diasArg ?? 365);

  const { empleadosActivos } = await import("@/lib/db/service");
  const { sincronizarEmpleado, VENTANA_ADELANTE_DIAS } = await import("@/lib/graph/calendario");

  const empleado = (await empleadosActivos()).find((e) => e.email.toLowerCase() === email.toLowerCase());
  if (!empleado) throw new Error(`${email} no es un empleado activo`);

  // Hacia atrás `dias`; hacia delante la misma ventana que la captura, para que la Agenda tenga las próximas semanas.
  const ahora = Date.now();
  const hasta = new Date(ahora + VENTANA_ADELANTE_DIAS * DIA_MS);
  const desde = new Date(ahora - dias * DIA_MS);
  console.log(`${empleado.email} (${empleado.id}) · ${desde.toISOString()} → ${hasta.toISOString()}${dry ? " · DRY" : ""}`);

  if (dry) {
    // Prueba de calidad en SOLO LECTURA: lee Graph con los mismos campos que la
    // captura y muestra qué se guardaría. No escribe nada en la base de datos.
    const { leerEventos } = await import("@/lib/graph/calendario");
    const { payloadReunion } = await import("@/lib/integraciones/logica");
    const { crmService } = await import("@/lib/db/service");
    const { data: dom } = await crmService().rpc("dominios_internos");
    const internos = (dom as string[] | null) ?? ["imparcapital.com"];

    const eventos = await leerEventos(empleado.email, desde, hasta);
    const payloads = eventos.map((ev) => payloadReunion(ev, internos, empleado.email));
    const validos = payloads.filter((p): p is NonNullable<typeof p> => p !== null);
    const externos = new Set(validos.flatMap((p) => p.externos.map((e) => e.email)));
    const pct = (n: number) => (validos.length ? `${Math.round((100 * n) / validos.length)} %` : "—");
    const cuenta = (f: (p: (typeof validos)[number]) => boolean) => validos.filter(f).length;

    const informe = {
      eventosLeidos: eventos.length,
      descartados: eventos.length - validos.length,
      registrables: validos.length,
      soloInternas: cuenta((p) => p.externos.length === 0),
      conExternos: cuenta((p) => p.externos.length > 0),
      personasExternasDistintas: externos.size,
      conFin: pct(cuenta((p) => p.fin !== null)),
      conUbicacion: pct(cuenta((p) => p.ubicacion !== null)),
      conEnlaceOnline: pct(cuenta((p) => p.url_online !== null)),
      todoElDia: cuenta((p) => p.todo_el_dia),
      organizadasPorEl: cuenta((p) => p.organizador_es_empleado),
      sinAsunto: cuenta((p) => p.asunto === null),
    };
    console.table(informe);
    const rojo = eventos.length > 0 && validos.length === 0;
    const ambar = validos.length > 0 && cuenta((p) => p.fin !== null) < validos.length;
    console.log(rojo ? "ROJO: ningún evento registrable" : ambar ? "ÁMBAR: hay eventos sin hora de fin" : "VERDE");
    for (const p of validos.slice(0, 5)) {
      console.log(`· ${p.inicio} → ${p.fin} · ${p.asunto ?? "(sin asunto)"} · ${p.internos.length} internos · ${p.externos.length} externos`);
    }
    return;
  }

  // Por meses: si un tramo falla, lo ya registrado se queda (registrar_reunion es idempotente).
  const totales = { eventos: 0, conExternos: 0, relacionesNuevas: 0 };
  for (let ini = desde.getTime(); ini < hasta.getTime(); ini += 30 * DIA_MS) {
    const fin = new Date(Math.min(ini + 30 * DIA_MS, hasta.getTime()));
    const r = await sincronizarEmpleado(empleado, new Date(ini), fin);
    totales.eventos += r.eventos;
    totales.conExternos += r.conExternos;
    totales.relacionesNuevas += r.relacionesNuevas;
    console.log(`${new Date(ini).toISOString().slice(0, 10)} → ${fin.toISOString().slice(0, 10)}: ${r.eventos} eventos, ${r.conExternos} con externos, ${r.relacionesNuevas} relaciones nuevas`);
  }
  console.log("Total:", totales);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
