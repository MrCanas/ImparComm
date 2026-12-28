"use client";

import Image from "next/image";
import { useState } from "react";
import { useRouter } from "next/navigation";

import { btn, card, input, label } from "@/components/ui/styles";

export function LoginForm({ aviso }: { aviso?: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    const response = await fetch("/api/auth/login", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });

    setLoading(false);

    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      setError(response.status === 429 && body.error ? body.error : "El correo o la contraseña no son correctos.");
      return;
    }

    router.replace("/");
    router.refresh();
  }

  return (
    <section className="con-textura flex min-h-dvh min-w-0 items-center justify-center px-4 py-10">
      <div className={`${card} w-full max-w-[440px] space-y-7 p-7 shadow-lift sm:p-10`}>
        <Image src="/marca/logo-impar-ink.png" alt="Impar Capital" width={1792} height={619} className="h-8 w-auto" priority />
        <div className="space-y-3">
          <p className="rotulo rotulo-marca">ImparComm</p>
          <h1 className="titular titular-pagina">
            Tus <em>contactos</em>
          </h1>
          <p className="text-[15px] text-text-muted">Entra con el mismo correo y contraseña que usas en icam web dashboard.</p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-email" className={label}>Correo</label>
            <input
              id="login-email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              type="email"
              inputMode="email"
              placeholder="nombre@imparcapital.com"
              className={input}
              autoComplete="username"
              required
            />
          </div>
          <div>
            <label htmlFor="login-password" className={label}>Contraseña</label>
            <input
              id="login-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              type="password"
              className={input}
              autoComplete="current-password"
              required
            />
          </div>
          <button type="submit" className={`${btn.primary} w-full`} disabled={loading}>
            {loading ? "Entrando…" : "Entrar"}
          </button>
          {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
          {!error && aviso ? <p className="text-sm text-text-muted">{aviso}</p> : null}
        </form>
      </div>
    </section>
  );
}
