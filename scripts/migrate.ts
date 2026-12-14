/**
 * Aplica as migrations no Postgres do Supabase.
 *
 *   node scripts/migrate.ts
 *
 * Lê `DATABASE_URL` do .env. Use a connection string de **Session pooler** ou
 * **Direct connection** (Project Settings → Database) — a de Transaction
 * pooler não aceita os blocos DDL deste arquivo.
 *
 * As migrations são idempotentes (`create table if not exists`,
 * `create or replace function`), então rodar duas vezes não quebra nada.
 */

import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import { requireEnv } from "./env.ts";

const [connectionString] = requireEnv("DATABASE_URL");

const migrationsDir = fileURLToPath(new URL("../supabase/migrations", import.meta.url));
const files = readdirSync(migrationsDir)
  .filter((name) => name.endsWith(".sql"))
  .sort();

if (files.length === 0) {
  console.error("Nenhuma migration encontrada em supabase/migrations.");
  process.exit(1);
}

const client = new Client({ connectionString, ssl: { rejectUnauthorized: false } });

try {
  await client.connect();

  // Tudo ou nada. Os arquivos antigos recriam regras de acesso que o último
  // substitui: fora de uma transação o painel ficaria aberto nesse intervalo, e
  // para sempre se a conexão caísse no meio.
  await client.query("begin");
  for (const file of files) {
    const sql = readFileSync(`${migrationsDir}/${file}`, "utf8");
    process.stdout.write(`aplicando ${file}… `);
    await client.query(sql);
    console.log("ok");
  }

  await client.query("commit");
  // a API do Supabase guarda a lista de tabelas e funções; pede para reler
  await client.query("notify pgrst, 'reload schema'");

  const { rows } = await client.query<{ count: string }>(
    `select count(*)::text as count
       from information_schema.routines
      where routine_schema = 'public' and routine_name like 'vsl%'`,
  );
  console.log(`\npronto — ${rows[0]?.count ?? 0} funções vsl* disponíveis.`);
} catch (error) {
  console.error("\nfalhou:", error instanceof Error ? error.message : error);
  console.error("nada foi alterado no banco.");
  process.exitCode = 1;
} finally {
  await client.end();
}
