/**
 * Diagnóstico da instalação.
 *
 *   node scripts/check.ts [id-do-video]
 *
 * Exercita exatamente as mesmas consultas que o painel faz, sem imprimir
 * nenhuma chave. Serve para separar "o painel está quebrado" de "o banco
 * está vazio" quando algo parecer errado.
 */

import { createClient } from "@supabase/supabase-js";
import { requireEnv } from "./env.ts";

const [url, key] = requireEnv("SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY");
const db = createClient(url, key, { auth: { persistSession: false } });

let failures = 0;
const ok = (label: string, detail = "") => console.log(`  ok    ${label}${detail ? ` — ${detail}` : ""}`);
const bad = (label: string, detail = "") => {
  failures++;
  console.log(`  FALHA ${label}${detail ? ` — ${detail}` : ""}`);
};

console.log(`\nProjeto: ${new URL(url).hostname}`);

// --------------------------------------------------------------- estrutura
console.log("\nEstrutura");

const { count: videoCount, error: videosError } = await db.from("videos").select("*", { count: "exact", head: true });
if (videosError) bad("tabela videos", videosError.message);
else ok("tabela videos", `${videoCount ?? 0} vídeo(s)`);

const { count: sessionCount, error: sessionsError } = await db
  .from("sessions")
  .select("*", { count: "exact", head: true });
if (sessionsError) bad("tabela sessions", sessionsError.message);
else ok("tabela sessions", `${sessionCount ?? 0} sessão(ões)`);

const { data: users, error: usersError } = await db.auth.admin.listUsers({ page: 1, perPage: 100 });
if (usersError) bad("usuários do painel", usersError.message);
else if (users.users.length === 0) bad("usuários do painel", "nenhum — rode `npm run instalar`");
else ok("usuários do painel", users.users.map((user) => user.email ?? user.id).join(", "));

// ------------------------------------------------------------------- acesso
const { data: members, error: membersError } = await db.from("vsl_members").select("user_id");
if (membersError) {
  const missing = membersError.code === "PGRST205" || membersError.code === "42P01";
  bad("acesso restrito", missing ? "tabela não encontrada — rode `npm run instalar`; se acabou de rodar, espere um minuto" : membersError.message);
} else {
  ok("acesso restrito", `${members.length} usuário(s) liberado(s)`);
  const blocked = (users?.users ?? []).filter((user) => !members.some((m) => m.user_id === user.id));
  if (members.length > 0 && blocked.length > 0) {
    console.log(`  aviso ${blocked.length} usuário(s) cadastrado(s) SEM acesso — se não foi você que criou, apague no Supabase`);
  }
}

const settings = (await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
  .then((response) => response.json())
  .catch(() => null)) as { disable_signup?: boolean } | null;
if (settings?.disable_signup) ok("cadastro público desligado");
else if (settings) {
  console.log("  aviso cadastro público LIGADO — desligue em Authentication -> Sign In / Providers -> Allow new users to sign up");
}

// --------------------------------------------------------------- consultas
const videoId = process.argv[2] ?? (await db.from("videos").select("id").limit(1).maybeSingle()).data?.id;

if (!videoId) {
  console.log("\nNenhum vídeo cadastrado — nada a consultar.\n");
  process.exit(failures > 0 ? 1 : 0);
}

console.log(`\nConsultas do painel (vídeo "${videoId}")`);

const scope = { p_video_id: videoId, p_from: null, p_to: null };

async function query<T>(fn: string, params: Record<string, unknown>, describe: (data: T) => string): Promise<T | null> {
  const { data, error } = await db.rpc(fn, params);
  if (error) {
    bad(fn, error.code === "PGRST202" ? "não existe — rode `npm run instalar`" : error.message);
    return null;
  }
  ok(fn, describe(data as T));
  return data as T;
}

type Overview = { views: number; visitors: number; plays: number; play_visitors: number; pitch_visitors: number; click_visitors: number };
const stats = await query<Overview>(
  "vsl2_overview",
  scope,
  (o) => `${o.visitors} visitantes · ${o.play_visitors} com play · ${o.click_visitors} clicaram`,
);
const curve = await query<Array<{ viewers: number; pct: number }>>("vsl2_retention", scope, (r) => `${r.length} pontos`);
await query<unknown[]>("vsl2_timeseries", scope, (r) => `${r.length} dia(s)`);
await query<unknown[]>("vsl2_hours", scope, (r) => `${r.length} célula(s)`);
await query<unknown[]>("vsl2_dimensions", scope, (r) => `${r.length} opção(ões) de filtro`);
await query<unknown[]>("vsl2_breakdown", { ...scope, p_dim: "campaign" }, (r) => `${r.length} campanha(s)`);
await query<unknown[]>("vsl2_live", { p_video_id: videoId }, (r) => `${r.length} assistindo agora`);
await query<{ measured: number; legacy: number }>("vsl2_health", scope, (h) => `${h.measured} sessões na medição nova, ${h.legacy} na antiga`);

// ------------------------------------------------------------- coerência
if (stats && curve) {
  console.log("\nCoerência");
  const expect = (label: string, passed: boolean) => (passed ? ok(label) : bad(label));
  expect("visitantes <= visualizações", stats.visitors <= stats.views);
  expect("play <= visitantes", stats.play_visitors <= stats.visitors);
  expect("pitch e cliques <= play", Math.max(stats.pitch_visitors, stats.click_visitors) <= stats.play_visitors);
  expect("retenção começa em 100% e nunca sobe",
    curve.length === 0 || (Number(curve[0]!.pct) === 100 && curve.every((p, i) => i === 0 || p.viewers <= curve[i - 1]!.viewers)));
}

console.log(failures === 0 ? "\nTudo certo.\n" : `\n${failures} problema(s) encontrado(s).\n`);
process.exit(failures > 0 ? 1 : 0);
