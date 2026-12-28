"use client";

import { AnimatePresence, motion } from "motion/react";
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";

import type { Celebracion } from "@/components/fx/confetti";
import { Icon, type IconName } from "@/components/ui/Icon";

interface Aviso {
  id: number;
  icon: IconName;
  titulo: string;
  detalle?: string;
}

interface FxApi {
  /** «+1» que sube y se desvanece desde el elemento (o el centro). */
  flotar: (texto: string, desde?: Element | null) => void;
  /** Confeti; con `desde`, sale del elemento. */
  celebrar: (tipo: Celebracion, desde?: Element | null) => void;
  /** Aviso breve en la parte superior (objetivo cumplido, hito completado…). */
  avisar: (aviso: Omit<Aviso, "id">) => void;
}

const FxContext = createContext<FxApi | null>(null);

/** Sin provider (tests, páginas sueltas) las llamadas no hacen nada. */
const NOOP: FxApi = { flotar: () => {}, celebrar: () => {}, avisar: () => {} };

export function useFx(): FxApi {
  return useContext(FxContext) ?? NOOP;
}

export function FxProvider({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const seq = useRef(0);

  // Movimiento calmado, como en Impar Team: el «+1» flotante y el confeti ya no
  // se pintan. Las llamadas se conservan para no tocar la lógica de cada pantalla.
  const flotar = useCallback((_texto: string, _desde?: Element | null) => {}, []);

  const avisar = useCallback((a: Omit<Aviso, "id">) => {
    const id = ++seq.current;
    setAvisos((l) => [...l.slice(-2), { ...a, id }]);
    window.setTimeout(() => setAvisos((l) => l.filter((x) => x.id !== id)), 3800);
  }, []);

  const api = useMemo<FxApi>(
    () => ({ flotar, avisar, celebrar: (_tipo: Celebracion, _desde?: Element | null) => {} }),
    [flotar, avisar],
  );

  return (
    <FxContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-16 z-[75] flex flex-col items-center gap-2 px-4" aria-live="polite">
        <AnimatePresence>
          {avisos.map((a) => (
            <motion.div
              key={a.id}
              layout
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="flex max-w-sm items-center gap-3 rounded-[3px] border-l-2 border-icam-gold bg-ink px-4 py-3 text-cream shadow-lift"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-cream/10 text-icam-gold">
                <Icon name={a.icon} className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-bold">{a.titulo}</span>
                {a.detalle ? <span className="block text-[13px] text-cream/70">{a.detalle}</span> : null}
              </span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </FxContext.Provider>
  );
}
