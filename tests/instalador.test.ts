import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createDb } from "./db.ts";
import { REF, TOKEN, supabaseFalso } from "./supabase-falso.ts";
import { enderecoPublico } from "../scripts/instalador/vercel.mjs";

const PREENCHIDO = `# comentário\nSUPABASE_ACCESS_TOKEN=${TOKEN}\nPAINEL_EMAIL=ana@exemplo.com\nPAINEL_SENHA=segredo123\nSUPABASE_PROJECT_REF=\n`;

describe("npm run instalar", () => {
  test("primeira vez: cria o .env e para", async () => {
    const pg = await createDb({ migrate: false });
    const s = await supabaseFalso(pg);
    const r = await s.rodar("scripts/instalar.mjs");
    assert.equal(r.codigo, 1);
    assert.match(r.tela, /criei o arquivo \.env/);
    const vazio = await s.rodar("scripts/instalar.mjs");
    assert.match(vazio.tela, /SUPABASE_ACCESS_TOKEN[\s\S]*PAINEL_EMAIL[\s\S]*PAINEL_SENHA/);
    assert.equal(s.chamadas.length, 0);
    await s.fechar();
  });

  // projetos novos do Supabase podem vir sem as permissões automáticas
  for (const defaults of [true, false]) {
    test(`instala do zero e de novo (permissões automáticas: ${defaults})`, async () => {
      const pg = await createDb({ migrate: false, defaults });
      const s = await supabaseFalso(pg);
      s.escreverEnv(PREENCHIDO);
      s.estado.quedas = 2; // a internet oscila
      const r = await s.rodar("scripts/instalar.mjs");
      assert.equal(r.codigo, 0, r.tela);
      assert.doesNotMatch(r.tela, /sbp_|sb_secret|segredo123/);
      assert.equal(s.estado.config.disable_signup, true);
      const env = s.lerEnv();
      assert.match(env, new RegExp(`SUPABASE_PROJECT_REF=${REF}`));
      assert.match(env, /^PAINEL_SENHA=$/m);
      assert.match(env, /# comentário/);
      const dono = await pg.query<{ email: string }>("select u.email from vsl_members m join auth.users u on u.id = m.user_id");
      assert.deepEqual(dono.rows, [{ email: "ana@exemplo.com" }]);

      await pg.query("insert into videos (id, name) values ('meu', 'Meu vídeo')");
      const outra = await s.rodar("scripts/instalar.mjs");
      assert.equal(outra.codigo, 0, outra.tela);
      assert.equal((await pg.query("select * from videos")).rows.length, 1, "atualizar preserva os dados");
      assert.equal(s.chamadas.filter((c) => c === "POST /v1/projects").length, 1, "não cria outro projeto");

      // a API do player usa a service_role; o painel, o usuário logado
      await pg.exec("set role service_role");
      await pg.query("select * from videos");
      await pg.query("select vsl_ingest2($1)", [JSON.stringify({ session_id: crypto.randomUUID(), video_id: "meu", clicks: [] })]);
      await pg.exec("reset role");
      await s.fechar();
    });
  }

  test("não mexe em projeto de outra ferramenta, nem cria projeto pago sem avisar", async () => {
    const pg = await createDb({ migrate: false });
    await pg.exec("create table public.clientes (id int)");
    const s = await supabaseFalso(pg, { projetos: [{ ref: REF, name: "vsl-studio" }], plano: "pro" });
    s.escreverEnv(PREENCHIDO);
    assert.match((await s.rodar("scripts/instalar.mjs")).tela, /já existe um projeto/);
    assert.match((await s.rodar("scripts/instalar.mjs", "--projeto", REF)).tela, /tabelas de outra ferramenta/);
    assert.doesNotMatch(s.lerEnv(), new RegExp(REF));
    await s.fechar();
    const pago = await supabaseFalso(pg, { plano: "pro" });
    pago.escreverEnv(PREENCHIDO);
    assert.match((await pago.rodar("scripts/instalar.mjs")).tela, /pode ser cobrado/);
    assert.ok(!pago.chamadas.includes("POST /v1/projects"));
    await pago.fechar();
  });

  test("token recusado diz o que fazer", async () => {
    const s = await supabaseFalso(await createDb({ migrate: false }));
    s.escreverEnv(PREENCHIDO.replace(TOKEN, "sbp_errado"));
    const r = await s.rodar("scripts/instalar.mjs");
    assert.match(r.tela, /recusou o SUPABASE_ACCESS_TOKEN/);
    assert.doesNotMatch(r.tela, /sbp_errado/);
    await s.fechar();
  });
});

test("endereço público do site na Vercel", () => {
  const envio = "https://vsl-studio-ab12-time.vercel.app";
  assert.equal(enderecoPublico(JSON.stringify({ aliases: ["vsl-studio-time.vercel.app", "vsl-studio-x.vercel.app"] }), envio), "https://vsl-studio-x.vercel.app");
  assert.equal(enderecoPublico(`{"aliases":["a.vercel.app","painel.loja.com.br"]}\n${envio}`, envio), "https://painel.loja.com.br");
  assert.equal(enderecoPublico("✅ Aliased: https://painel-exemplo.vercel.app [2s]", envio), "https://painel-exemplo.vercel.app");
  assert.equal(enderecoPublico("nada", envio), envio);
});
