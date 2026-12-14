import { useState } from "react";
import { supabase } from "../lib/supabase";
import { Button, Card, Field, Input } from "./ui";

/** O Supabase responde em inglês; traduz o que a pessoa consegue resolver. */
function explain(message: string): string {
  if (/invalid login credentials/i.test(message)) return "E-mail ou senha incorretos.";
  if (/email not confirmed/i.test(message)) return "Confirme o e-mail deste usuário no Supabase antes de entrar.";
  if (/rate limit|too many/i.test(message)) return "Muitas tentativas. Espere um minuto e tente de novo.";
  if (/fetch/i.test(message)) return "Sem conexão com o Supabase. Confira a internet e a URL no .env.";
  return message;
}

export function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
    if (authError) setError(explain(authError.message));
    setBusy(false);
  }

  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <h1 className="mb-1 text-lg font-semibold">VSL Studio</h1>
        <p className="mb-4 text-xs text-ink-400">
          Painel privado. O usuário é criado no Supabase, em Authentication → Users.
        </p>

        <form onSubmit={submit} className="space-y-3">
          <Field label="E-mail">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" />
          </Field>
          <Field label="Senha">
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          </Field>

          {error ? <p className="text-xs text-bad">{error}</p> : null}

          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Entrando…" : "Entrar"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
