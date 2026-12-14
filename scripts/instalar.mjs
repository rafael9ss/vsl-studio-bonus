/**
 * Instala ou atualiza tudo no Supabase da pessoa:
 *
 *   npm run instalar
 *
 * Cria o projeto, o login do painel e as tabelas, fecha o cadastro público e
 * preenche o .env. Pode rodar quantas vezes quiser: continua de onde parou.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  RAIZ, apiSupabase, conferirNode, conferirProjetoEscolhido, credenciais, esperarProjeto, etapa, executar, fecharCadastro, feito,
  garantirUsuario, gravarEnv, lerEnv, obterChaves, obterProjeto, parar, prepararEnv, sqlEm, urlDoProjeto,
} from "./instalador/comum.mjs";

await executar(async () => {
  conferirNode();
  if (prepararEnv()) {
    parar("criei o arquivo .env e abri no editor de texto. A pessoa preenche as 3 primeiras linhas, salva, e aí é só rodar `npm run instalar` de novo.");
  }
  const env = lerEnv();
  const pedir = apiSupabase(credenciais(env));

  etapa("1. Projeto no Supabase");
  const { ref, novo, conhecido } = await obterProjeto(pedir, env, "vsl-studio");
  const sql = sqlEm(pedir, ref);
  if (!conhecido) {
    await esperarProjeto(pedir, ref);
    await conferirProjetoEscolhido(sql, "videos");
  }
  gravarEnv({ SUPABASE_PROJECT_REF: ref });
  await esperarProjeto(pedir, ref);
  feito(novo ? "criado" : "encontrado");

  etapa("2. Acesso");
  const { publica, secreta } = await obterChaves(pedir, ref);
  await fecharCadastro(pedir, ref);
  feito("cadastro público fechado");
  // antes das tabelas: elas registram como dono o usuário mais antigo
  feito(`login ${env.PAINEL_EMAIL}: ${await garantirUsuario(urlDoProjeto(ref), secreta, env.PAINEL_EMAIL, env.PAINEL_SENHA)}`);

  etapa("3. Tabelas");
  const pasta = join(RAIZ, "supabase", "migrations");
  const arquivos = readdirSync(pasta).filter((a) => a.endsWith(".sql")).sort();
  // tudo ou nada: numa queda no meio, o banco fica como estava
  await sql(`begin;\n${arquivos.map((a) => readFileSync(join(pasta, a), "utf8")).join("\n")}\ncommit;`);
  await sql("notify pgrst, 'reload schema'");
  const [{ donos }] = await sql("select count(*)::int as donos from public.vsl_members");
  if (!donos) parar("as tabelas foram criadas, mas ninguém ficou com acesso. Rode `npm run instalar` de novo.");
  feito("criadas e atualizadas");

  gravarEnv({
    VITE_SUPABASE_URL: urlDoProjeto(ref),
    VITE_SUPABASE_ANON_KEY: publica,
    SUPABASE_SERVICE_ROLE_KEY: secreta,
    PAINEL_SENHA: "",
  });
  console.log(`
PRONTO. O painel já funciona neste computador:

  npm run dev        abre em http://localhost:5173  (entre com ${env.PAINEL_EMAIL})
  npm run publicar   coloca na internet, para o vídeo funcionar na página de vendas
`);
});
