"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";

import { useFx } from "@/components/fx/FxProvider";
import { Icon } from "@/components/ui/Icon";
import { btn } from "@/components/ui/styles";
import { archivarVarias, borrarNota, cambiarEstado, clasificar, crearEtiqueta, crearNota, deshacer } from "@/modules/crm/actions";
import type { Etiqueta } from "@/modules/crm/types";
import { etiquetasRapidas, TagPicker } from "@/modules/crm/ui/TagPicker";

/** Un contacto por clasificar en pantalla. */
export interface Pendiente {
  relacionId: string;
  personaId: string;
  /** La reunión desde la que se clasifica: el comentario queda ligado a ella. */
  reunionId?: string | null;
}

interface Hecho extends Pendiente {
  accion: "clasificar" | "archivar";
  añadidas: string[];
  /** El comentario guardado como nota, para poder deshacerlo. */
  nota: { id: string; texto: string } | null;
}

interface ClasificacionApi {
  catalogo: Etiqueta[];
  puntos: number;
  porBono: number;
  pending: boolean;
  error: string;
  activoId: string | null;
  puedeDeshacer: boolean;
  elegidas: (relacionId: string) => Etiqueta[];
  alternar: (relacionId: string, e: Etiqueta, on?: boolean) => void;
  comentario: (relacionId: string) => string;
  comentar: (relacionId: string, texto: string) => void;
  crear: (nombre: string, tipo: Etiqueta["tipo"]) => Promise<Etiqueta | null>;
  clasificar: (p: Pendiente) => void;
  archivar: (p: Pendiente) => void;
  archivarTodos: (relacionIds: string[]) => void;
  deshacer: () => void;
  activar: (relacionId: string) => void;
  /** La lista visible registra sus pendientes, en orden, para el teclado. */
  registrar: (lista: Pendiente[]) => void;
  marcadorRef: React.RefObject<HTMLSpanElement | null>;
  inputRef: React.RefObject<HTMLInputElement | null>;
}

const Ctx = createContext<ClasificacionApi | null>(null);

export function useClasificacion(): ClasificacionApi {
  const c = useContext(Ctx);
  if (!c) throw new Error("useClasificacion fuera de ClasificacionProvider");
  return c;
}

/**
 * Estado compartido de la clasificación en la Agenda (antes, el Ritual):
 * etiquetas elegidas por contacto, puntos, deshacer y atajos de teclado.
 * Teclado: 1–9 etiquetas · →/Enter clasificar · ← archivar · J/↓ siguiente ·
 * K/↑ anterior · Z deshacer · / otra etiqueta.
 */
export function ClasificacionProvider({
  etiquetas,
  puntosIniciales,
  porBono,
  children,
}: {
  etiquetas: Etiqueta[];
  puntosIniciales: number;
  porBono: number;
  children: ReactNode;
}) {
  const router = useRouter();
  const fx = useFx();
  const [catalogo, setCatalogo] = useState(etiquetas);
  const [seleccion, setSeleccion] = useState<Record<string, Etiqueta[]>>({});
  const [comentarios, setComentarios] = useState<Record<string, string>>({});
  const [historial, setHistorial] = useState<Hecho[]>([]);
  const [puntos, setPuntos] = useState(puntosIniciales);
  const [error, setError] = useState("");
  const [lista, setLista] = useState<Pendiente[]>([]);
  const [activoElegido, setActivoElegido] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const marcadorRef = useRef<HTMLSpanElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Tras clasificar, el servidor quita la fila: el activo pasa al siguiente de la lista.
  const activoId = lista.some((p) => p.relacionId === activoElegido) ? activoElegido : (lista[0]?.relacionId ?? null);

  const registrar = useCallback((nueva: Pendiente[]) => {
    setLista((vieja) =>
      vieja.length === nueva.length && vieja.every((p, i) => p.relacionId === nueva[i]!.relacionId) ? vieja : nueva,
    );
  }, []);

  const elegidas = useCallback((relacionId: string) => seleccion[relacionId] ?? [], [seleccion]);

  function alternar(relacionId: string, e: Etiqueta, on?: boolean) {
    setError("");
    setSeleccion((m) => {
      const actual = m[relacionId] ?? [];
      const tiene = actual.some((x) => x.id === e.id);
      const poner = on ?? !tiene;
      if (poner === tiene) return m;
      return { ...m, [relacionId]: poner ? [...actual, e] : actual.filter((x) => x.id !== e.id) };
    });
  }

  const comentario = useCallback((relacionId: string) => comentarios[relacionId] ?? "", [comentarios]);
  const comentar = useCallback((relacionId: string, texto: string) => setComentarios((m) => ({ ...m, [relacionId]: texto })), []);

  /** Guarda el comentario como nota del contacto (ligada a la reunión, si la hay). */
  async function guardarComentario(p: Pendiente): Promise<Hecho["nota"]> {
    const texto = (comentarios[p.relacionId] ?? "").trim();
    if (!texto) return null;
    const res = await crearNota({ personaId: p.personaId, reunionId: p.reunionId ?? null }, texto);
    if (!res.ok) {
      fx.avisar({ icon: "x", titulo: "El comentario no se ha guardado", detalle: `${res.error}. Puedes escribirlo en la ficha del contacto.` });
      return null;
    }
    setComentarios((m) => ({ ...m, [p.relacionId]: "" }));
    return { id: res.data!.id, texto };
  }

  async function crear(nombre: string, tipo: Etiqueta["tipo"]) {
    const res = await crearEtiqueta(nombre, tipo);
    if (!res.ok) {
      setError(res.error);
      return null;
    }
    setCatalogo((c) => (c.some((x) => x.id === res.data!.id) ? c : [...c, res.data!]));
    return res.data!;
  }

  function siguienteDe(relacionId: string) {
    const i = lista.findIndex((p) => p.relacionId === relacionId);
    return lista[i + 1]?.relacionId ?? lista[i - 1]?.relacionId ?? null;
  }

  function onClasificar(p: Pendiente) {
    if (pending) return;
    const ids = (seleccion[p.relacionId] ?? []).map((e) => e.id);
    if (ids.length === 0) {
      setActivoElegido(p.relacionId);
      setError("Antes de clasificar, elige al menos una etiqueta. Si no te interesa esta persona, pulsa «Archivar».");
      return;
    }
    setError("");
    startTransition(async () => {
      const res = await clasificar(p.relacionId, p.personaId, ids);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const nota = await guardarComentario(p);
      setHistorial((h) => [...h, { ...p, accion: "clasificar", añadidas: res.data?.añadidas ?? [], nota }]);
      setActivoElegido(siguienteDe(p.relacionId));
      // Los puntos se siguen sumando en el servidor; aquí ya no se celebran: se ven en Analíticas.
      setPuntos((n) => n + 1);
      if (lista.length === 1) fx.avisar({ icon: "check", titulo: "Todo clasificado", detalle: "No quedan contactos pendientes aquí" });
      router.refresh();
    });
  }

  function onArchivar(p: Pendiente) {
    if (pending) return;
    setError("");
    startTransition(async () => {
      const res = await cambiarEstado(p.relacionId, "archivada");
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const nota = await guardarComentario(p);
      setHistorial((h) => [...h, { ...p, accion: "archivar", añadidas: [], nota }]);
      setActivoElegido(siguienteDe(p.relacionId));
      router.refresh();
    });
  }

  function onArchivarTodos(relacionIds: string[]) {
    if (pending || relacionIds.length === 0) return;
    setError("");
    startTransition(async () => {
      const res = await archivarVarias(relacionIds);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      fx.avisar({ icon: "archive", titulo: `${res.data?.archivadas ?? 0} archivados`, detalle: "Se pueden recuperar desde Contactos" });
      router.refresh();
    });
  }

  function onDeshacer() {
    const ultimo = historial[historial.length - 1];
    if (!ultimo || pending) return;
    setError("");
    startTransition(async () => {
      const res = await deshacer(ultimo.relacionId, ultimo.personaId, ultimo.añadidas);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      // El comentario vuelve al campo, para no perder lo escrito.
      if (ultimo.nota) {
        const borrada = await borrarNota(ultimo.nota.id);
        if (borrada.ok) setComentarios((m) => ({ ...m, [ultimo.relacionId]: ultimo.nota!.texto }));
      }
      if (ultimo.accion === "clasificar") setPuntos((n) => n - 1);
      setHistorial((h) => h.slice(0, -1));
      setActivoElegido(ultimo.relacionId);
      router.refresh();
    });
  }

  // Teclado: se registra en cada render para que los manejadores vean el estado actual.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.repeat) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable='true']")) return;
      const conModificador = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z";
      if (!conModificador && (e.ctrlKey || e.metaKey || e.altKey)) return;
      if (e.key === "Enter" && el?.closest("a, button")) return;

      const activo = lista.find((p) => p.relacionId === activoId);
      const i = lista.findIndex((p) => p.relacionId === activoId);
      let hecho = true;
      if (conModificador || e.key === "z" || e.key === "Z") onDeshacer();
      else if (!activo) hecho = false;
      else if (e.key === "ArrowRight" || e.key === "Enter") onClasificar(activo);
      else if (e.key === "ArrowLeft") onArchivar(activo);
      else if (e.key === "j" || e.key === "J" || e.key === "ArrowDown") setActivoElegido(lista[Math.min(i + 1, lista.length - 1)]!.relacionId);
      else if (e.key === "k" || e.key === "K" || e.key === "ArrowUp") setActivoElegido(lista[Math.max(i - 1, 0)]!.relacionId);
      else if (e.key === "/") inputRef.current?.focus();
      else if (/^[1-9]$/.test(e.key)) {
        const etiqueta = etiquetasRapidas(catalogo)[Number(e.key) - 1];
        if (etiqueta && !pending) alternar(activo.relacionId, etiqueta);
      } else hecho = false;
      if (hecho) e.preventDefault();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  // Al pasar de un contacto a otro, que se vea. Al abrir el panel no: se
  // empieza por arriba, donde está la reunión y su clasificación.
  const activoPrevio = useRef<string | null>(null);
  useEffect(() => {
    const previo = activoPrevio.current;
    activoPrevio.current = activoId;
    if (!activoId || !previo) return;
    document.getElementById(`pendiente-${activoId}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [activoId]);

  const api: ClasificacionApi = {
    catalogo,
    puntos,
    porBono,
    pending,
    error,
    activoId,
    puedeDeshacer: historial.length > 0,
    elegidas,
    alternar,
    comentario,
    comentar,
    crear,
    clasificar: onClasificar,
    archivar: onArchivar,
    archivarTodos: onArchivarTodos,
    deshacer: onDeshacer,
    activar: setActivoElegido,
    registrar,
    marcadorRef,
    inputRef,
  };
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

/** Registra la lista visible de pendientes (en orden) para el teclado. */
export function useRegistrarPendientes(lista: Pendiente[]) {
  const { registrar } = useClasificacion();
  const clave = lista.map((p) => p.relacionId).join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const estable = useMemo(() => lista, [clave]);
  useEffect(() => {
    registrar(estable);
    return () => registrar([]);
  }, [estable, registrar]);
}

/** Etiquetas rápidas + Clasificar / Archivar para un contacto por clasificar. */
export function ClasificarControles({ pendiente }: { pendiente: Pendiente }) {
  const c = useClasificacion();
  const activo = c.activoId === pendiente.relacionId;
  const elegidas = c.elegidas(pendiente.relacionId);
  return (
    <div className="space-y-2" onFocusCapture={() => c.activar(pendiente.relacionId)}>
      <p className="rotulo">¿Quién es? Elige sus etiquetas</p>
      <TagPicker
        quick
        atajos={activo}
        inputRef={activo ? c.inputRef : undefined}
        selected={elegidas}
        all={c.catalogo}
        onAdd={(e) => c.alternar(pendiente.relacionId, e, true)}
        onRemove={(e) => c.alternar(pendiente.relacionId, e, false)}
        onCreate={c.crear}
        disabled={c.pending}
      />
      <div>
        <label htmlFor={`comentario-${pendiente.relacionId}`} className="rotulo mb-1.5 block">
          Comentario <span className="font-normal normal-case tracking-normal">(opcional)</span>
        </label>
        <textarea
          id={`comentario-${pendiente.relacionId}`}
          rows={2}
          maxLength={10000}
          value={c.comentario(pendiente.relacionId)}
          onChange={(e) => c.comentar(pendiente.relacionId, e.target.value)}
          disabled={c.pending}
          placeholder="De qué hablasteis, qué le interesa, cuándo volver a llamar…"
          className="w-full rounded-[3px] border border-ink/15 bg-white px-3 py-2 text-[15px] text-ink placeholder:text-text-muted/80 transition focus:border-icam-900 focus:outline-none focus:ring-[3px] focus:ring-icam-900/25"
        />
        <p className="mt-1 text-xs text-text-muted">Se guarda como nota del contacto al clasificar. La ve el equipo que también le conoce.</p>
      </div>
      <div className="flex gap-2">
        <button type="button" className={`${btn.primary} flex-1`} disabled={c.pending} onClick={() => c.clasificar(pendiente)}>
          <Icon name="check" className="h-4 w-4" /> Clasificar
        </button>
        <button type="button" className={`${btn.ghost} px-3`} disabled={c.pending} onClick={() => c.archivar(pendiente)} title="No me interesa: se archiva y se puede recuperar">
          <Icon name="archive" className="h-4 w-4" /> Archivar
        </button>
      </div>
      {activo && c.error ? <p className="rounded-[3px] bg-danger-soft px-3 py-2 text-sm text-danger">{c.error}</p> : null}
    </div>
  );
}

/** Pie con deshacer y la chuleta del teclado. */
export function AyudaTeclado() {
  const c = useClasificacion();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-3">
      <button type="button" className={`${btn.ghost} min-h-9 px-2`} disabled={!c.puedeDeshacer || c.pending} onClick={c.deshacer}>
        <Icon name="undo" className="h-4 w-4" /> Deshacer lo último
      </button>
      <details className="hidden text-xs text-text-muted [@media(hover:hover)]:block">
        <summary className="cursor-pointer select-none text-right text-icam-900 hover:underline">Atajos de teclado</summary>
        <p className="mt-2 leading-6">
          <Kbd>1</Kbd>–<Kbd>9</Kbd> etiquetas · <Kbd>→</Kbd> clasificar · <Kbd>←</Kbd> archivar · <Kbd>J</Kbd>/<Kbd>K</Kbd> mover · <Kbd>Z</Kbd> deshacer
        </p>
      </details>
    </div>
  );
}

function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-ink/15 bg-card px-1 font-mono text-[11px] text-text-body">{children}</kbd>;
}
