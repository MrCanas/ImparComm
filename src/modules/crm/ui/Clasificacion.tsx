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

import { AnimatedNumber } from "@/components/fx/AnimatedNumber";
import { useFx } from "@/components/fx/FxProvider";
import { Icon } from "@/components/ui/Icon";
import { btn } from "@/components/ui/styles";
import { archivarVarias, cambiarEstado, clasificar, crearEtiqueta, deshacer } from "@/modules/crm/actions";
import type { Etiqueta } from "@/modules/crm/types";
import { etiquetasRapidas, TagPicker } from "@/modules/crm/ui/TagPicker";

/** Un contacto por clasificar en pantalla. */
export interface Pendiente {
  relacionId: string;
  personaId: string;
}

interface Hecho extends Pendiente {
  accion: "clasificar" | "archivar";
  añadidas: string[];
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
      setError("Elige al menos una etiqueta o archiva.");
      return;
    }
    setError("");
    startTransition(async () => {
      const res = await clasificar(p.relacionId, p.personaId, ids);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setHistorial((h) => [...h, { ...p, accion: "clasificar", añadidas: res.data?.añadidas ?? [] }]);
      setActivoElegido(siguienteDe(p.relacionId));
      fx.flotar("+1", marcadorRef.current);
      if (Math.floor((puntos + 1) / porBono) > Math.floor(puntos / porBono)) {
        fx.celebrar("bono");
        fx.avisar({ icon: "star", titulo: "Bono conseguido", detalle: `Has llegado a ${puntos + 1} puntos` });
      }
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
      setHistorial((h) => [...h, { ...p, accion: "archivar", añadidas: [] }]);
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

  // Al cambiar de contacto activo, que se vea.
  useEffect(() => {
    if (!activoId) return;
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

/** Marcador de puntos (sale el «+1» desde aquí). */
export function MarcadorPuntos() {
  const { puntos, porBono, marcadorRef } = useClasificacion();
  return (
    <span ref={marcadorRef} className="inline-flex items-center gap-1 rounded-full bg-icam-gold/15 px-2.5 py-1 text-xs font-semibold text-[#7d6235]">
      <AnimatedNumber value={puntos} /> pts · {((puntos % porBono) + porBono) % porBono}/{porBono}
    </span>
  );
}

/** Etiquetas rápidas + Clasificar / Archivar para un contacto por clasificar. */
export function ClasificarControles({ pendiente }: { pendiente: Pendiente }) {
  const c = useClasificacion();
  const activo = c.activoId === pendiente.relacionId;
  const elegidas = c.elegidas(pendiente.relacionId);
  return (
    <div className="space-y-2" onFocusCapture={() => c.activar(pendiente.relacionId)}>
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
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={btn.danger} disabled={c.pending} onClick={() => c.archivar(pendiente)}>
          <Icon name="archive" className="h-4 w-4" /> Archivar
        </button>
        <button type="button" className={btn.primary} disabled={c.pending} onClick={() => c.clasificar(pendiente)}>
          <Icon name="check" className="h-4 w-4" /> Clasificar
        </button>
      </div>
      {activo && c.error ? <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{c.error}</p> : null}
    </div>
  );
}

/** Pie con deshacer y la chuleta del teclado. */
export function AyudaTeclado() {
  const c = useClasificacion();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-subtle/60 pt-3">
      <button type="button" className={`${btn.ghost} min-h-9 px-2`} disabled={!c.puedeDeshacer || c.pending} onClick={c.deshacer}>
        <Icon name="undo" className="h-4 w-4" /> Deshacer
      </button>
      <p className="hidden text-xs text-text-muted [@media(hover:hover)]:block">
        <Kbd>1</Kbd>–<Kbd>9</Kbd> etiquetas · <Kbd>→</Kbd> clasificar · <Kbd>←</Kbd> archivar · <Kbd>J</Kbd>/<Kbd>K</Kbd> mover · <Kbd>Z</Kbd> deshacer
      </p>
    </div>
  );
}

function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-subtle bg-card px-1 font-mono text-[11px] text-text-body">{children}</kbd>;
}
