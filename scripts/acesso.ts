/**
 * Quem pode entrar no painel.
 *
 *   npm run acesso                        lista os usuários
 *   npm run acesso -- maria@loja.com      libera
 *   npm run acesso -- maria@loja.com remover
 *
 * O usuário precisa existir antes, em Authentication -> Users no Supabase. O
 * mais antigo do projeto é liberado sozinho; os demais, só por aqui.
 */

import { createClient, type User } from "@supabase/supabase-js";
import { requireEnv } from "./env.ts";

const [url, key] = requireEnv("SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY");
const db = createClient(url, key, { auth: { persistSession: false } });
const email = process.argv[2]?.trim().toLowerCase();
const remove = process.argv[3] === "remover";

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

const users: User[] = [];
for (let page = 1; ; page++) {
  const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
  if (error) stop(error.message);
  users.push(...data.users);
  if (data.users.length < 1000) break;
}

const { data: members, error } = await db.from("vsl_members").select("user_id");
if (error) {
  const missing = error.code === "PGRST205" || error.code === "42P01";
  stop(missing ? "O banco está desatualizado. Rode `npm run instalar` antes." : error.message);
}
const allowed = new Set(members.map((member) => member.user_id as string));

if (!email) {
  for (const user of users) console.log(`${allowed.has(user.id) ? "liberado  " : "SEM acesso"}  ${user.email ?? user.id}`);
  if (users.length === 0) console.log("Nenhum usuário ainda. Crie em Authentication -> Users no Supabase.");
  process.exit(0);
}

const user = users.find((candidate) => candidate.email?.toLowerCase() === email);
if (!user) stop(`${email} não existe. Crie em Authentication -> Users no Supabase e rode de novo.`);
if (remove && allowed.has(user.id) && allowed.size === 1) stop("Este é o único usuário liberado. Libere outro antes de remover.");

const result = remove
  ? await db.from("vsl_members").delete().eq("user_id", user.id)
  : await db.from("vsl_members").upsert({ user_id: user.id });
if (result.error) stop(result.error.message);
console.log(`${email} ${remove ? "não tem mais acesso" : "liberado"}.`);
