/**
 * CSS do player, injetado dentro do Shadow DOM.
 *
 * Viver no shadow root é o que faz o embed funcionar em qualquer página: o
 * CSS do site hospedeiro não entra aqui e o daqui não vaza para lá. Nenhum
 * `!important`, nenhum reset agressivo no `body` do cliente.
 */
export const STYLES = `
:host { display: block; }
*, *::before, *::after { box-sizing: border-box; }

.wrap {
  width: 100%;
  max-width: var(--vsl-max-width);
  margin: 0 auto;
  font-family: var(--vsl-font);
}

.frame {
  position: relative;
  overflow: hidden;
  border-radius: var(--vsl-radius);
  background: var(--vsl-frame-color);
  padding: var(--vsl-frame-pad);
  box-shadow: 0 22px 45px -20px rgba(0,0,0,.55);
}

.stage {
  position: relative;
  width: 100%;
  aspect-ratio: var(--vsl-aspect);
  overflow: hidden;
  border-radius: calc(var(--vsl-radius) - 4px);
  background: var(--vsl-bg);
}

.stage iframe, .stage .mount { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }

/* Overlay transparente: engole clique, toque e menu de contexto que levariam
   ao YouTube (pausar, abrir no app, título clicável). */
.guard { position: absolute; inset: 0; z-index: 20; cursor: default; }

.layer { position: absolute; inset: 0; z-index: 30; pointer-events: none; }
.layer > * { pointer-events: auto; }

.overlay {
  position: absolute; inset: 0; z-index: 40;
  display: flex; align-items: center; justify-content: center;
  padding: 16px; text-align: center;
  background: rgba(0,0,0,var(--vsl-scrim));
  backdrop-filter: blur(2px);
  background-size: cover; background-position: center;
}
.overlay[hidden] { display: none; }

.cover {
  position: absolute; inset: 0; z-index: 35;
  background-size: cover; background-position: center; background-color: var(--vsl-bg);
}
.cover[hidden] { display: none; }

.unmute {
  display: flex; flex-direction: column; align-items: center; gap: 8px;
  border: 2px solid rgba(255,255,255,.2); border-radius: 15px;
  background: var(--vsl-accent); color: var(--vsl-accent-text);
  padding: 22px 26px; cursor: pointer;
  font: inherit; font-weight: 800; letter-spacing: .04em; text-transform: uppercase;
  transition: transform .15s ease;
}
.unmute:hover { transform: scale(1.03); }
.unmute:disabled { cursor: wait; opacity: .9; }
.unmute:focus-visible { outline: 4px solid rgba(255,255,255,.7); outline-offset: 2px; }
.unmute .big { font-size: 13px; }
.unmute .small { font-size: 11px; opacity: .9; }
.unmute .icon { background: rgba(255,255,255,.2); border-radius: 999px; padding: 12px; display: flex; }
.unmute .icon img { width: 32px; height: 32px; object-fit: contain; border-radius: 999px; display: block; }

/* Ícone padrão: alto-falante animado, sem o círculo em volta. */
.unmute .icon.icon--speaker { background: transparent; padding: 2px 0; }
.unmute .speaker .wave { opacity: .15; animation: vsl-wave 1.2s ease-in-out infinite; }
.unmute .speaker .w2 { animation-delay: .2s; }
.unmute .speaker .w3 { animation-delay: .4s; }
@keyframes vsl-wave { 0%, 100% { opacity: .15; } 35% { opacity: 1; } }

/* O botão padrão inteiro pulsa, como o do YouTube. */
.unmute:not(.unmute--custom) { animation: yt-pulse 1.6s ease-in-out infinite; }
/* Com "Reduzir movimento" ligado no celular, nada muda de tamanho ou de
   lugar: o pulso vira só um brilho, e as ondas (que já são só opacidade)
   continuam acendendo. Assim sempre há algum sinal de vida no botão. */
@keyframes vsl-glow { 0%, 100% { filter: brightness(1); } 50% { filter: brightness(1.3); } }
@media (prefers-reduced-motion: reduce) { .unmute:not(.unmute--custom) { animation: vsl-glow 1.6s ease-in-out infinite; } }

/* Modo "imagem própria": a imagem enviada já traz fundo/texto/ícone prontos,
   então o botão só emoldura o clique — sem cor, borda nem padding extra. */
/* A arte enviada já traz o próprio design pronto (cantos, sombra, o que for)
   — aqui só centralizamos e dimensionamos, sem impor nenhum estilo nosso
   por cima que pudesse cortar ou distorcer o que foi desenhado. */
.unmute.unmute--custom { border: 0; padding: 0; background: transparent; border-radius: 0; max-width: 78%; }
.unmute.unmute--custom img { display: block; width: 100%; height: auto; }

/* Botão no estilo do YouTube: só o play vermelho, com um pulso em volta. */
.unmute.unmute--youtube {
  border: 0; padding: 0; background: transparent; border-radius: 14px;
  width: 92px; height: 65px; position: relative;
  animation: yt-pulse 1.6s ease-in-out infinite;
}
.unmute.unmute--youtube svg { display: block; width: 100%; height: 100%; filter: drop-shadow(0 6px 14px rgba(0,0,0,.45)); }
/* Duas ondas saindo do botão, alternadas, tipo radar: deixa claro onde tocar. */
.unmute.unmute--youtube::before,
.unmute.unmute--youtube::after {
  content: ""; position: absolute; inset: 0; border-radius: 16px; pointer-events: none;
  border: 3px solid rgba(255,0,51,.85);
  box-shadow: 0 0 12px rgba(255,0,51,.55);
  opacity: 0;
  animation: yt-wave 1.8s ease-out infinite;
}
.unmute.unmute--youtube::after { animation-delay: .9s; }
.unmute.unmute--youtube:hover { transform: none; }
@keyframes yt-pulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.08); } }
@keyframes yt-wave { 0% { transform: scale(1); opacity: .9; } 100% { transform: scale(1.9); opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .unmute.unmute--youtube { animation: vsl-glow 1.6s ease-in-out infinite; }
}

.resume-box {
  background: rgba(12,12,12,.92); color: #fff; border-radius: 14px;
  padding: 20px 18px; display: flex; flex-direction: column; gap: 10px;
  max-width: 92%;
}
.resume-box p { margin: 0 0 4px; font-size: 14px; font-weight: 700; }
.resume-box button {
  font: inherit; font-size: 13px; font-weight: 700; cursor: pointer;
  border: 0; border-radius: 10px; padding: 11px 14px;
}
.resume-box .primary { background: var(--vsl-accent); color: var(--vsl-accent-text); }
.resume-box .ghost { background: rgba(255,255,255,.14); color: #fff; }

.fail {
  position: absolute; inset: 0; z-index: 50; display: flex;
  align-items: center; justify-content: center; padding: 24px; text-align: center;
  background: #000; color: #fff; font-size: 13px; font-weight: 700; line-height: 1.5;
}
.fail[hidden] { display: none; }

/* Progresso inteligente */
.progress {
  position: absolute; left: 0; right: 0; bottom: 0; z-index: 32;
  height: var(--vsl-progress-h); background: rgba(255,255,255,.18);
}
.progress[hidden] { display: none; }
.progress i { display: block; height: 100%; width: 0%; background: var(--vsl-progress-c); transition: width .25s linear; }
.progress .clock {
  position: absolute; right: 8px; bottom: calc(var(--vsl-progress-h) + 6px);
  font-size: 11px; font-weight: 700; color: #fff; text-shadow: 0 1px 3px rgba(0,0,0,.8);
}

/* Mini-ganchos */
.hook {
  position: absolute; z-index: 33; max-width: var(--hook-max, 80%);
  padding: 10px 14px; border-radius: var(--hook-radius, 10px);
  font-size: var(--hook-size, 14px); font-weight: 700; line-height: 1.35;
  background: var(--hook-bg, rgba(0,0,0,.8)); color: var(--hook-fg, #fff);
  box-shadow: 0 8px 20px -10px rgba(0,0,0,.7);
  animation: hook-in .28s ease both;
}
.hook img { display: block; max-width: 100%; height: auto; border-radius: inherit; }
@keyframes hook-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }

.pos-top-left      { top: 10px; left: 10px; }
.pos-top-center    { top: 10px; left: 50%; transform: translateX(-50%); }
.pos-top-right     { top: 10px; right: 10px; }
.pos-center        { top: 50%; left: 50%; transform: translate(-50%,-50%); }
.pos-bottom-left   { bottom: 18px; left: 10px; }
.pos-bottom-center { bottom: 18px; left: 50%; transform: translateX(-50%); }
.pos-bottom-right  { bottom: 18px; right: 10px; }

/* Legendas */
.captions {
  position: absolute; left: 8px; right: 8px; bottom: 22px; z-index: 31;
  display: flex; justify-content: center; pointer-events: none;
}
.captions span {
  display: inline-block; padding: 6px 10px; border-radius: 8px;
  background: var(--cap-bg); color: var(--cap-fg);
  font-size: var(--cap-size); font-weight: 600; line-height: 1.35;
  white-space: pre-line; text-align: center;
}
.captions[hidden] { display: none; }

/* Botão de ação */
.cta {
  display: block; width: 100%; border: 0; cursor: pointer;
  font: inherit; font-weight: 800; font-size: 16px; line-height: 1.25;
  text-transform: uppercase; letter-spacing: .01em; text-decoration: none;
  padding: 16px 18px; border-radius: 12px; text-align: center;
  background: var(--cta-bg); color: var(--cta-fg);
  box-shadow: 0 10px 24px -12px var(--cta-bg);
  animation: cta-in .3s ease both;
}
.cta:hover { filter: brightness(1.05); }
.below { margin-top: 12px; }
.inside { position: absolute; left: 12px; right: 12px; bottom: 14px; z-index: 34; width: auto; }
[hidden] { display: none; }
@keyframes cta-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }

/* Tela cheia — única função nativa liberada apesar do guard anti-interação */
.fullscreen-btn {
  /* precisa ficar ACIMA do overlay de autoplay (z-index 40) — senão fica
     visível mas inclicável enquanto a pessoa ainda não ativou o som, que é
     o estado inicial mais comum. */
  position: absolute; top: 10px; right: 10px; z-index: 45;
  width: 32px; height: 32px; display: flex; align-items: center; justify-content: center;
  border: 0; border-radius: 999px; cursor: pointer; padding: 0;
  background: rgba(0,0,0,.45); color: #fff;
  transition: background .15s ease;
}
.fullscreen-btn:hover { background: rgba(0,0,0,.65); }
.fullscreen-btn[hidden] { display: none; }

/* Reserva de tela cheia via CSS puro, pra quando a Fullscreen API do
   navegador não existe ou é recusada (comum no Safari do iPhone). */
.wrap.pseudo-fs {
  position: fixed; inset: 0; z-index: 2147483000; margin: 0;
  width: 100vw; max-width: 100vw; height: 100vh;
  display: flex; align-items: center; justify-content: center;
  background: #000;
}
.wrap.pseudo-fs .frame { height: 100%; width: auto; max-width: 100vw; }
.wrap.pseudo-fs .stage { height: 100%; width: auto; max-width: 100vw; }

.rotate-hint { display: none; }
@media (orientation: portrait) {
  /* Só aparece na vertical, dentro do modo tela cheia -- some sozinho
     assim que a pessoa gira o celular, sem nenhum JS de orientação. */
  .wrap.pseudo-fs .rotate-hint {
    display: block; position: absolute; left: 50%; bottom: 18px; z-index: 46;
    transform: translateX(-50%);
    background: rgba(0,0,0,.65); color: #fff;
    padding: 8px 16px; border-radius: 999px;
    font-size: 12px; font-weight: 700; letter-spacing: .02em;
    pointer-events: none;
  }
}

/* Picture-in-picture ao rolar a página */
.wrap.pip {
  position: fixed; z-index: 2147483000; margin: 0;
  width: var(--pip-w); max-width: 44vw;
  bottom: 16px;
}
.wrap.pip.right { right: 16px; }
.wrap.pip.left  { left: 16px; }
.wrap.pip .frame { box-shadow: 0 18px 40px -12px rgba(0,0,0,.7); }
.pip-close {
  position: absolute; top: -10px; right: -10px; z-index: 2;
  width: 26px; height: 26px; border-radius: 999px; border: 0; cursor: pointer;
  background: #111; color: #fff; font-size: 15px; line-height: 26px; padding: 0;
}
.pip-close[hidden] { display: none; }
`;
