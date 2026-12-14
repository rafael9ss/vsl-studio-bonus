import { useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { isConfigured, supabase } from "./lib/supabase";
import { navigate, useRoute, videoPath, type Route, type VideoTab } from "./lib/router";
import { checkAccess, getVideo, OutdatedDatabase } from "./lib/api";
import { useAsync } from "./lib/useAsync";
import { Login } from "./components/Login";
import { VideoList } from "./components/VideoList";
import { Analytics } from "./components/Analytics";
import { Editor } from "./components/Editor";
import { Install } from "./components/Install";
import { Button, cx, ErrorNote } from "./components/ui";

const TABS: Array<{ key: VideoTab; label: string }> = [
  { key: "analytics", label: "Dados" },
  { key: "editor", label: "Editar" },
  { key: "install", label: "Instalar" },
];

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setChecking(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!isConfigured) {
    return (
      <Message title="Falta configurar o Supabase">
        A instalação ainda não foi feita. Rode <code className="text-brand-400">npm run instalar</code> na pasta da ferramenta e reinicie o painel.
      </Message>
    );
  }
  if (checking) return <div className="p-6 text-sm text-ink-400">Carregando…</div>;
  if (!session) return <Login />;
  return <Panel key={session.user.id} email={session.user.email ?? ""} />;
}

/** Estar logado não basta: o banco diz se este usuário pode usar o painel. */
function Panel({ email }: { email: string }) {
  const route = useRoute();
  const access = useAsync(checkAccess, []);
  const signOut = () => void supabase.auth.signOut();

  if (access.error instanceof OutdatedDatabase) {
    return (
      <Message title="O banco precisa ser atualizado" action={<Button onClick={access.reload}>Já rodei, tentar de novo</Button>}>
        Esta versão do painel usa tabelas novas. Rode <code className="text-brand-400">npm run migrate</code> na pasta do projeto. Seus
        vídeos e dados são mantidos.
      </Message>
    );
  }
  if (access.error) {
    return (
      <Message title="Não consegui falar com o banco" action={<Button onClick={access.reload}>Tentar de novo</Button>}>
        {access.error instanceof Error ? access.error.message : String(access.error)}
      </Message>
    );
  }
  if (access.data === null) return <div className="p-6 text-sm text-ink-400">Carregando…</div>;
  if (!access.data) {
    return (
      <Message title="Este usuário não tem acesso" action={<Button onClick={signOut}>Sair</Button>}>
        {email} entrou, mas não foi liberado neste painel. Quem instalou a ferramenta libera com{" "}
        <code className="text-brand-400">npm run acesso -- {email || "email"}</code>.
      </Message>
    );
  }

  return (
    <div className="mx-auto max-w-[1400px] p-4 md:p-6">
      <Header route={route} onSignOut={signOut} />
      <main>
        {route.name === "list" ? <VideoList /> : null}
        {route.name === "analytics" ? <Analytics key={route.videoId} videoId={route.videoId} /> : null}
        {route.name === "editor" ? <Editor key={route.videoId} videoId={route.videoId} /> : null}
        {route.name === "install" ? <Install key={route.videoId} videoId={route.videoId} /> : null}
      </main>
    </div>
  );
}

function Header({ route, onSignOut }: { route: Route; onSignOut: () => void }) {
  const videoId = route.name === "list" ? null : route.videoId;
  // a rota entra nas dependências para o nome se atualizar depois de salvo
  const video = useAsync(() => getVideo(videoId!), [videoId, route.name], videoId !== null);

  return (
    <header className="mb-5 border-b border-ink-700">
      <div className="flex items-center justify-between gap-3 pb-4">
        <nav aria-label="Você está em" className="flex min-w-0 items-center gap-2 text-sm">
          <button
            type="button"
            onClick={() => navigate("/")}
            className={cx("shrink-0 font-semibold", videoId ? "text-ink-300 hover:text-ink-100" : "text-ink-100")}
          >
            {videoId ? "← Vídeos" : "VSL Studio"}
          </button>
          {videoId ? (
            <>
              <span className="text-ink-600">/</span>
              <h1 className="truncate font-semibold text-ink-100">{video.data?.name ?? videoId}</h1>
            </>
          ) : null}
        </nav>
        <button type="button" onClick={onSignOut} className="shrink-0 text-xs text-ink-400 hover:text-ink-100">
          Sair
        </button>
      </div>

      {videoId ? (
        <nav aria-label="Seções do vídeo" className="-mb-px flex gap-1">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              aria-current={route.name === tab.key ? "page" : undefined}
              onClick={() => navigate(videoPath(videoId, tab.key))}
              className={cx(
                "border-b-2 px-3 py-2 text-sm font-medium",
                route.name === tab.key
                  ? "border-brand-500 text-ink-100"
                  : "border-transparent text-ink-300 hover:border-ink-600 hover:text-ink-100",
              )}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      ) : null}

      {video.error ? <ErrorNote error={video.error} /> : null}
    </header>
  );
}

function Message({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex min-h-full items-center justify-center p-6 text-center">
      <div className="max-w-md space-y-3">
        <h1 className="text-lg font-semibold">{title}</h1>
        <p className="text-sm leading-relaxed text-ink-300">{children}</p>
        {action}
      </div>
    </div>
  );
}
