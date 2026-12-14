/**
 * Visitas sintéticas, com abandono de formato conhecido: queda forte nos
 * primeiros segundos, decaimento suave e um degrau no pitch. Se o painel
 * desenhar outra coisa, o erro está na consulta, não nos dados.
 */

export type SampleOptions = { videoId: string; youtubeId: string; duration: number; pitch: number; total: number; days: number };

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;

const ADS = [
  { source: "facebook", campaign: "VSL | Teste CBO 01", medium: "Aberto 25-55", content: "AD03 - caixinha", play: 0.5, hold: 520 },
  { source: "facebook", campaign: "VSL | Teste CBO 01", medium: "Aberto 25-55", content: "AD07 - notícia", play: 0.38, hold: 380 },
  { source: "facebook", campaign: "VSL | Escala", medium: "Lookalike 1%", content: "AD03 - caixinha", play: 0.55, hold: 640 },
  { source: "instagram", campaign: "Remarketing", medium: "Visitou 7d", content: "AD11 - depoimento", play: 0.66, hold: 820 },
  { source: "direto", campaign: "", medium: "", content: "", play: 0.45, hold: 480 },
] as const;

export function sampleSessions({ videoId, youtubeId, duration, pitch, total, days }: SampleOptions) {
  return Array.from({ length: total }, () => {
    const ad = pick(ADS);
    // mais gente à noite
    const hour = Math.random() < 0.55 ? 18 + Math.random() * 6 : Math.random() * 24;
    const midnight = Math.floor(Date.now() / 86_400_000) * 86_400_000 + 3 * 3_600_000;
    let startedAt = midnight - Math.floor(Math.random() * days) * 86_400_000 + hour * 3_600_000;
    if (startedAt > Date.now()) startedAt -= 86_400_000;

    const failed = Math.random() < 0.01;
    const unmuted = !failed && Math.random() < ad.play;
    let reached = 0;
    if (unmuted) {
      reached = Math.random() < 0.2 ? Math.floor(Math.random() * 15) : Math.floor(-Math.log(1 - Math.random()) * ad.hold);
      if (reached >= pitch && Math.random() < 0.4) reached = pitch + Math.floor(Math.random() * 20);
    }
    const completed = reached >= duration;
    reached = Math.min(reached, duration);
    const clicked = unmuted && reached >= pitch && Math.random() < 0.22;
    const device = pick(["mobile", "mobile", "mobile", "mobile", "desktop", "tablet"]);

    return {
      id: crypto.randomUUID(),
      video_id: videoId,
      visitor_id: Math.random() < 0.03 ? "" : `amostra-${Math.floor(Math.random() * total * 0.85)}`,
      variant: pick(["A", "B"]),
      started_at: new Date(startedAt).toISOString(),
      last_seen_at: new Date(Math.min(startedAt + reached * 1000, Date.now())).toISOString(),
      country: pick(["BR", "BR", "BR", "BR", "BR", "BR", "BR", "PT", "US"]),
      region: "",
      device,
      os: device === "desktop" ? pick(["Windows", "macOS"]) : pick(["Android", "Android", "iOS"]),
      browser: device === "desktop" ? "Chrome" : pick(["In-app (Meta)", "In-app (Meta)", "Chrome", "Safari"]),
      source: ad.source,
      utm_source: ad.source === "direto" ? "" : ad.source,
      utm_medium: ad.medium,
      utm_campaign: ad.campaign,
      utm_content: ad.content,
      played: !failed && (unmuted || Math.random() < 0.93),
      unmuted,
      completed,
      max_second: reached,
      watched_seconds: Math.floor(reached * (0.9 + Math.random() * 0.1)),
      preview_seconds: failed ? 0 : Math.floor(Math.random() * 25),
      cta_clicks: clicked ? pick([1, 1, 1, 2]) : 0,
      first_cta_second: clicked ? reached : null,
      youtube_id: youtubeId,
      duration_s: failed ? 0 : duration,
      error: failed ? pick(["yt-blocked", "yt-blocked", "yt-5"]) : "",
      page: "sualoja.com.br/vsl",
      model_v: 2,
      is_test: false,
    };
  });
}
