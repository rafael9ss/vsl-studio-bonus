/**
 * Postgres em memória com o esquema do projeto aplicado.
 *
 * O Supabase traz prontos os papéis e os esquemas `auth` e `storage`; aqui só
 * existe o mínimo deles para as migrations rodarem sem alteração.
 */
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const DIR = new URL("../supabase/migrations/", import.meta.url);

const SUPABASE_STUB = `
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create schema storage;
  grant usage on schema public, auth, storage to anon, authenticated, service_role;
  create table auth.users (id uuid primary key, email text, is_anonymous boolean default false, created_at timestamptz default now());
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.sub', true), '')::uuid $$;
  grant execute on function auth.uid() to public;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant all on storage.objects to anon, authenticated;
`;

// o Supabase concede tudo por padrão a esses papéis; reproduzir isso é o que
// faz os testes de acesso valerem
const DEFAULTS = `
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`;

export function migrations(): string[] {
  return readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort().map((f) => readFileSync(new URL(f, DIR), "utf8"));
}

export async function applyMigrations(pg: PGlite, list = migrations()) {
  for (const sql of list) await pg.exec(sql);
}

export async function createDb({ migrate = true, defaults = true } = {}): Promise<PGlite> {
  const pg = await PGlite.create({ extensions: { pgcrypto } });
  await pg.exec(SUPABASE_STUB);
  if (defaults) await pg.exec(DEFAULTS);
  if (migrate) await applyMigrations(pg);
  return pg;
}

/** Executa como um papel do Supabase, com `sub` no lugar do JWT. */
export async function as<T>(pg: PGlite, role: "anon" | "authenticated" | "service_role", sub: string, run: () => Promise<T>): Promise<T> {
  await pg.query("select set_config('request.jwt.sub', $1, false)", [sub]);
  await pg.exec(`set role ${role}`);
  try {
    return await run();
  } finally {
    await pg.exec("reset role");
    await pg.query("select set_config('request.jwt.sub', '', false)");
  }
}

/** Chama uma função que devolve um único valor. */
export async function call<T = any>(pg: PGlite, sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await pg.query<Record<string, T>>(`select ${sql} as r`, params);
  return rows[0]!.r as T;
}
