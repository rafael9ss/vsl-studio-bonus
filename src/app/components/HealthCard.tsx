import type { Health } from "../lib/api";
import { n, pct } from "../lib/format";
import { errorLabel } from "../lib/labels";
import { ago } from "../lib/period";
import { Card, cx, Help } from "./ui";

/** Acima disto, a falha deixa de ser azar do visitante e vira problema seu. */
const TOO_MANY_FAILURES = 0.03;

/** Responde "posso confiar nesses números?" sem precisar abrir o banco. */
export function HealthCard({ health }: { health: Health }) {
  const failed = health.errors.reduce((sum, item) => sum + item.count, 0);
  const failing = health.measured > 0 && failed / health.measured > TOO_MANY_FAILURES;

  return (
    <Card>
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink-100">
          Saúde dos dados
          <Help>
            Nenhuma ferramenta mede 100% das visitas: bloqueadores e celulares sem sinal sempre escondem algumas. Aqui você vê o que deu
            errado entre as que chegaram.
          </Help>
        </h2>
        {health.sessions > 0 ? (
          <span className={cx("text-xs font-medium", failing ? "text-warn" : "text-good")}>
            {failing ? "⚠ Muitas falhas ao carregar o vídeo" : "✓ Recebendo normalmente"}
          </span>
        ) : null}
      </header>

      <dl className="space-y-2 text-sm">
        <Row label="Última atividade" value={ago(health.last_event_at)} />
        <Row label="O vídeo não carregou" value={`${n(failed)} (${pct(failed, health.measured)})`} />
        <Row
          label="Saíram antes de o vídeo começar"
          value={`${n(health.not_started)} (${pct(health.not_started, health.measured)})`}
        />
        <Row
          label="Navegador não deixa reconhecer quem volta"
          value={`${n(health.no_storage)} (${pct(health.no_storage, health.sessions)})`}
        />
      </dl>

      {health.errors.length > 0 ? (
        <ul className="mt-3 space-y-1.5 border-t border-ink-700 pt-3 text-xs text-ink-300">
          {health.errors.map((item) => (
            <li key={item.code} className="flex justify-between gap-4">
              <span>{errorLabel(item.code)}</span>
              <span className="num shrink-0 text-ink-100">{n(item.count)}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {health.pages.length > 0 ? (
        <div className="mt-3 border-t border-ink-700 pt-3">
          <p className="mb-1.5 text-xs text-ink-400">Páginas onde o vídeo apareceu</p>
          <ul className="space-y-1 text-xs">
            {health.pages.map((item) => (
              <li key={item.page} className="flex justify-between gap-4">
                <span className="truncate text-ink-300">{item.page}</span>
                <span className="num shrink-0 text-ink-100">{n(item.sessions)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-ink-300">{label}</dt>
      <dd className="num shrink-0 text-ink-100">{value}</dd>
    </div>
  );
}
