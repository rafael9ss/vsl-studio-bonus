# VSL Studio

> **Para quem comprou:** você não precisa entender este arquivo. Abra o Claude Code ou o Codex no seu computador, cole o link deste repositório e escreva:
>
> **"Siga o README deste repositório e instale esta ferramenta para mim, passo a passo."**
>
> A IA faz a parte técnica e vai te avisar, uma de cada vez, das poucas coisas que só você pode fazer: criar duas contas grátis e preencher 3 linhas num arquivo.

O VSL Studio é um player de vídeo de vendas com painel próprio. O vídeo fica no YouTube (grátis) e aparece na sua página com início automático, barra de progresso, ganchos e botão de compra na hora certa. O painel mostra quem assistiu, onde as pessoas saem e quem clicou.

## Quem faz o quê

| Só a pessoa faz | A IA faz |
| --- | --- |
| Criar a conta no Supabase (banco de dados, grátis) | Instalar Node.js e Git, baixar o projeto |
| Gerar a chave de acesso e colar no arquivo `.env` | Criar o projeto, as tabelas e o login |
| Escolher o e-mail e a senha do painel | Fechar o cadastro público e preencher o resto do `.env` |
| Criar a conta na Vercel (hospedagem) e confirmar o login | Publicar na internet e conferir |
| Colar o código do vídeo na própria página | Explicar cada tela e diagnosticar problemas |

Tempo total: uns 20 minutos, a maior parte esperando.

---

# Roteiro para a IA

Você está instalando isto para uma pessoa leiga. Siga na ordem e só avance quando a conferência da etapa passar.

## Regras

1. **Chaves e senhas nunca passam pelo chat.** A pessoa cola direto no `.env`. Não peça, não leia o `.env` (nem com `cat`, `type`, `grep` ou busca de arquivos) e não imprima o conteúdo. Para saber se está preenchido, rode o comando da etapa: ele diz só o que falta.
2. **Peça uma coisa por vez**, em português simples, com o link e o nome do botão. Espere a resposta antes do próximo pedido.
3. **Peça autorização** antes de instalar programas no computador, antes de publicar e antes de qualquer coisa que possa custar dinheiro.
4. **Não crie tabelas à mão** nem mude o código para "fazer funcionar". Os comandos abaixo podem ser repetidos à vontade: continuam de onde pararam.
5. Se um comando terminar com `PAROU:`, a mensagem diz o que fazer. Siga o que ela diz.
6. Fale com a pessoa sobre resultado ("seu banco está pronto"), não sobre comandos.

## Etapa 0: mostrar antes de instalar (opcional)

Depois da etapa 1, `npm run demo` abre o painel com dados de mentira em http://localhost:5180 (entre com qualquer e-mail e senha). Não precisa de conta. Encerre com `Ctrl+C`.

## Etapa 1: preparar o computador (IA)

Confira com `node --version` (precisa ser 22.18 ou mais novo) e `git --version`. Se faltar algum, peça autorização e instale:

**Windows**

```powershell
winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements
winget install --id Git.Git -e --accept-source-agreements --accept-package-agreements
```

**Mac**: Node.js LTS pelo instalador de https://nodejs.org (ou `brew install node`, se a pessoa já tem o Homebrew). Git: `xcode-select --install`; aparece uma janela e a pessoa clica em **Instalar**.

Um programa recém-instalado só aparece num terminal novo. Se o comando não for encontrado, peça para a pessoa fechar e abrir de novo o aplicativo da IA e continue desta etapa.

No Windows, se o PowerShell reclamar que "a execução de scripts foi desabilitada", use `npm.cmd` no lugar de `npm` e `npx.cmd` no lugar de `npx`. Não mude a política de segurança do computador.

Baixe o projeto numa pasta fácil de achar (por exemplo, Documentos), entre nela e instale:

```bash
git clone LINK_DESTE_REPOSITORIO vsl-studio
cd vsl-studio
npm install
```

Se o GitHub pedir login ou disser que o repositório não existe, o link é privado: a pessoa precisa entrar na conta do GitHub que foi convidada e aceitar o convite.

**Conferência:** `npm test` termina sem falhas.

## Etapa 2: conta no Supabase (pessoa)

O Supabase guarda os dados. O plano grátis serve para começar. Peça para a pessoa:

1. Abrir https://supabase.com/dashboard e criar a conta (dá para entrar com o GitHub ou com e-mail).
2. Se aparecer a criação de uma organização, escolher o plano **Free** e confirmar. **Não precisa criar projeto**: o instalador cria.
3. Abrir https://supabase.com/dashboard/account/tokens, clicar em **Generate new token**, dar o nome `vsl-studio`, deixar com acesso completo à conta, gerar e **copiar**. A chave começa com `sbp_` e só aparece uma vez.

## Etapa 3: preencher o arquivo `.env` (pessoa)

Rode:

```bash
npm run instalar
```

Na primeira vez ele cria o arquivo `.env`, abre no editor de texto e para. Peça para a pessoa preencher só as 3 primeiras linhas, sem espaços nem aspas, salvar e fechar:

| Linha | O que colocar |
| --- | --- |
| `SUPABASE_ACCESS_TOKEN=` | a chave `sbp_` copiada na etapa 2 |
| `PAINEL_EMAIL=` | o e-mail que ela vai usar para entrar no painel |
| `PAINEL_SENHA=` | uma senha nova, com 8 caracteres ou mais |

Avise: "não cole nada disso aqui no chat; me diga só *salvei*".

Essa chave dá acesso à conta toda do Supabase. Ela fica só neste computador e é usada para instalar e atualizar. Quem preferir pode apagá-la do Supabase depois e gerar outra quando for atualizar.

## Etapa 4: instalar (IA)

```bash
npm run instalar
```

Leva de 2 a 5 minutos. Use um limite de tempo de 10 minutos. O comando cria o projeto `vsl-studio` no Supabase (região São Paulo), fecha o cadastro público, cria o login, cria as tabelas, completa o `.env` e apaga a senha do arquivo.

Se ele parar pedindo uma escolha:

| Mensagem | O que fazer |
| --- | --- |
| mais de uma organização | pergunte à pessoa qual usar e rode o comando sugerido |
| "pode ser cobrado" | a conta é paga. Só use `--aceito-custo` se a pessoa aceitar |
| "já existe um projeto" | pergunte se é uma instalação anterior desta ferramenta |
| limite de 2 projetos | o plano grátis permite 2 ativos. A pessoa pausa um que não usa |

**Conferência:** `npm run diagnostico` não mostra nenhuma linha `FALHA`.

## Etapa 5: abrir no computador (IA e pessoa)

```bash
npm run dev
```

Deixe rodando em segundo plano e peça para a pessoa abrir http://localhost:5173 e entrar com o e-mail e a senha da etapa 3.

O painel já funciona assim, e os dados ficam no banco dela, não no computador. Para abrir de novo outro dia, é o mesmo comando.

## Etapa 6: publicar na internet

**É obrigatório para usar o player numa página de vendas.** `localhost` só existe no computador da pessoa: um visitante na internet não alcança. Sem publicar, dá apenas para configurar vídeos e ver a prévia.

1. **Pessoa:** criar a conta em https://vercel.com/signup. Não precisa de GitHub nem de cartão. Aviso honesto para dar a ela: o plano grátis da Vercel (Hobby) é para uso pessoal, não comercial. Para uso comercial, a regra da Vercel é o plano Pro, que é pago. Se ela preferir um grátis com uso comercial, o projeto também funciona na Netlify (veja o fim deste arquivo).
2. **IA:** com a autorização da pessoa, rode `npm run publicar` (limite de 10 minutos).
3. **Pessoa:** na primeira vez aparece um link da Vercel. Ela abre, entra na conta e confirma. Se o seu terminal não mostrar o link ou travar, peça para ela rodar `npx vercel@latest login` num terminal próprio, dentro da pasta, e depois repita o passo 2.

Se o nome já existir na conta dela, o comando explica como escolher outro (`npm run publicar -- --nome outro-nome`).

**Conferência:** `npm run diagnostico` mostra o site como `ok`. Entregue o endereço `https://….vercel.app` e peça para ela salvar nos favoritos. O login é o mesmo.

## Etapa 7: primeiro vídeo (pessoa, com a sua ajuda)

1. No YouTube, o vídeo precisa estar como **Público** ou **Não listado**, com a incorporação permitida (opção **Permitir incorporação** nos detalhes do vídeo). Vídeo **Privado** não toca na página.
2. No painel **publicado** (não no `localhost`): **Novo vídeo** → colar o link do YouTube → **Criar e configurar**.
3. Na aba **Editar**, passar por **Vídeo** (momento do pitch), **Início** e **Botão de ação** (link do checkout e o minuto em que aparece) e clicar em **Salvar**.
4. Na aba **Instalar**, copiar o código e colar na página, **no ponto onde o vídeo deve aparecer**. Em construtores de página, use o bloco chamado "HTML", "Código personalizado" ou "Incorporar".

O código tem esta forma:

```html
<div data-vsl="minha-vsl"></div>
<script src="https://SEU-PAINEL.vercel.app/e.js" async></script>
```

**Conferência:** abrir a página publicada, dar play e ver a visita na aba **Dados** em até um minuto. A aba **Instalar** tem um link para testar sem contar nos dados.

Depois disso, cor, textos, botão e minuto do pitch mudam pelo painel, sem mexer na página.

### Recursos extras na página

Cliques em links de checkout são contados sozinhos. Para um botão fora do padrão (pop-up, WhatsApp), dê um nome a ele; para ignorar, use `off`:

```html
<a href="https://seu-checkout" data-vsl-cta="topo">Quero comprar</a>
<a href="https://outro-site" data-vsl-cta="off">Não contar</a>
```

Para mostrar uma parte da página só na hora da oferta (tempo em segundos):

```html
<div data-vsl-reveal="120" hidden>Aparece aos 120 segundos</div>
```

## O que cada número significa

- **Visitante**: abriu a página. Quem volta no mesmo navegador conta uma vez.
- **Play**: ativou o som. O vídeo rodando mudo é prévia e não conta.
- **Chegou no pitch** e **Taxa de clique**: sempre sobre quem deu play.
- **Horários**: fuso de Brasília.

Bloqueadores de anúncio podem impedir parte da medição. Isso vale para qualquer ferramenta que roda na página.

## Atualizar

Quando sair uma versão nova, a IA roda, nesta ordem:

```bash
git pull
npm install
npm run instalar
npm run publicar
npm run diagnostico
```

Os dados são preservados. Se a chave `sbp_` tiver vencido ou sido apagada, a pessoa gera outra (etapa 2) e troca no `.env`.

## Problemas comuns

| O que acontece | O que fazer |
| --- | --- |
| Não sei por onde começar | `npm run diagnostico`: diz o que está bom, o que falhou e o comando que resolve |
| Esqueci a senha do painel | preencher `PAINEL_SENHA` no `.env` com a nova e rodar `npm run instalar` |
| O painel parou de abrir depois de um tempo sem uso | o Supabase grátis pausa projetos parados por cerca de 7 dias. Abrir https://supabase.com/dashboard, entrar no projeto e clicar em **Resume project**. Dá para reativar por até 90 dias |
| "recusou o SUPABASE_ACCESS_TOKEN" | gerar outra chave (etapa 2) e trocar no `.env` |
| "sem resposta de…" | a internet caiu. Rodar o mesmo comando de novo |
| Porta 5173 ou 5180 em uso | já há um painel aberto em outro terminal. Use esse ou feche-o |
| `npm` não encontrado logo após instalar o Node | fechar e abrir de novo o aplicativo da IA |
| O vídeo não aparece na página | o código precisa estar no corpo da página e apontar para o endereço publicado, não para `localhost`. Alguns construtores só mostram o código na página publicada, não na prévia |
| "Vídeo indisponível" no player | no YouTube, trocar de Privado para Não listado e permitir a incorporação |
| Números zerados | aba **Dados** → saúde dos dados; e `npm run diagnostico` |
| Troquei de computador | baixar o projeto, preencher as 3 linhas do `.env` com o mesmo e-mail e rodar `npm run instalar -- --projeto CODIGO`. O código são as 20 letras do endereço do projeto no Supabase |

## Segurança

- O `.env` nunca vai para o GitHub nem para a Vercel. Não envie esse arquivo a ninguém, nem por print.
- O cadastro público fica fechado: só entra quem tem o login criado aqui.
- A chave secreta do banco fica só no `.env` e nas configurações do site na Vercel. Ela não vai para o navegador.
- Para liberar outra pessoa: criar o usuário em **Authentication → Users → Add user** no Supabase e rodar `npm run acesso -- pessoa@email.com`. Para remover, o mesmo comando com `remover` no fim. Sem nada, ele lista quem tem acesso.

## Para quem for mexer no código

- `src/embed/` gera o `e.js` (player); `src/app/` é o painel; `server/core.ts` é a API, ligada à Vercel em `api/` e à Netlify em `netlify/functions/`; `supabase/migrations/` é o banco.
- `npm test` usa um Postgres em memória: não precisa de conta e não toca no banco real. `npm run build` confere os tipos e compila.
- **Netlify no lugar da Vercel:** depois da etapa 4, a pessoa cria a conta em https://app.netlify.com. Rode `npx netlify-cli login`, `npx netlify-cli init` e `npx netlify-cli deploy --build --prod`. A pessoa cadastra em **Project configuration → Environment variables** as variáveis `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY`, copiando do `.env`, antes do deploy. Por fim, grave o endereço em `VITE_PAINEL_URL` no `.env`. Este caminho não tem comando pronto.

## Licença

Uso liberado para quem comprou, nos próprios negócios. Proibido revender ou redistribuir. Veja [LICENSE.md](LICENSE.md).
