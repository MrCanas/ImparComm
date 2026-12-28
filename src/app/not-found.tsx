import Link from "next/link";

import { btn } from "@/components/ui/styles";

export default function NotFound() {
  return (
    <div className="con-textura flex min-h-dvh flex-col items-center justify-center gap-4 px-4 text-center">
      <p className="cifra text-7xl">404</p>
      <h1 className="titular titular-seccion">
        Esta página no <em>existe</em>
      </h1>
      <p className="text-text-muted">O no tienes acceso a ella.</p>
      <Link href="/" className={btn.primary}>
        Volver al inicio
      </Link>
    </div>
  );
}
