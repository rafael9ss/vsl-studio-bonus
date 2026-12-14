/**
 * Playground local do player (dev-only, não entra no build do painel).
 *
 * Configuração inline + dryRun: nenhuma sessão falsa chega ao banco. Com
 * `?vsl=id-do-video` (use junto com `npm run demo`) roda o embed de verdade,
 * buscando a configuração e gravando a visita.
 */

import { createPlayer } from "../embed/player";
import { withDefaults } from "../shared/config";

const DURATION = 94; // duração real do vídeo de exemplo

const config = withDefaults({
  youtubeId: new URLSearchParams(window.location.search).get("id") || "aqz-KE-bpKQ",
  durationSeconds: DURATION,
  pitchSecond: 55,
  layout: { aspectRatio: "9/16", maxWidth: 360, frame: true },
  autoplay: {
    enabled: true,
    headline: "Clique aqui",
    subline: "para ativar o som",
    restartOnUnmute: true,
  },
  progress: {
    enabled: true,
    color: "#ef4444",
    height: 6,
    showTimeLabel: true,
    // corre rápido nos primeiros 10s, arrasta entre 10s e o pitch:
    // aos 10s reais a barra já mostra 32s "gastos" de 94.
    points: [
      [0, 0],
      [10, 32],
      [55, 62],
      [DURATION, DURATION],
    ],
  },
  cta: {
    enabled: true,
    showAtSecond: 12,
    label: "Quero garantir o meu agora",
    url: "",
    placement: "below",
    buttonId: "principal",
  },
  hooks: [
    {
      id: "h1",
      from: 5,
      to: 15,
      kind: "text",
      text: "Fica até o fim: o melhor vem em {mm:ss}",
      imageUrl: "",
      position: "bottom-center",
      bgColor: "#111111",
      textColor: "#ffffff",
      fontSize: 13,
      radius: 10,
      maxWidth: 86,
    },
  ],
  pip: { enabled: true, position: "bottom-right", width: 200 },
  guard: { blockClicks: true, blockKeys: true },
});

const host = document.getElementById("player");
const log = document.getElementById("log");

function write(message: string) {
  if (!log) return;
  const time = new Date().toLocaleTimeString("pt-BR");
  log.textContent = `${time}  ${message}\n${log.textContent === "eventos aparecem aqui…" ? "" : log.textContent}`;
}

for (const event of ["vsl:unmute", "vsl:pitch", "vsl:cta-shown", "vsl:cta-click"]) {
  document.addEventListener(event, (e) => {
    const detail = (e as CustomEvent).detail as { second?: number };
    write(`${event} — segundo ${Math.round(detail?.second ?? 0)}`);
  });
}

const realVideo = new URLSearchParams(window.location.search).get("vsl");
if (host && realVideo) {
  host.setAttribute("data-vsl", realVideo);
  void import("../embed/index");
} else if (host) {
  createPlayer({
    host,
    config,
    variant: "",
    endpoint: "/api",
    videoId: "demo",
    seekParam: null,
    dryRun: true,
    onDuration: (seconds) => write(`duração detectada: ${seconds}s`),
  });
}
