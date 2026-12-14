import type { Dim } from "./api";

export const DIM_LABEL: Record<Dim, string> = {
  campaign: "Campanha",
  medium: "Conjunto",
  content: "Criativo",
  source: "Origem",
  device: "Dispositivo",
  country: "País",
  os: "Sistema",
  browser: "Navegador",
  variant: "Variante A/B",
  youtube: "Vídeo do YouTube",
};

/** De qual parâmetro da URL cada recorte vem. */
export const DIM_UTM: Partial<Record<Dim, string>> = {
  campaign: "utm_campaign",
  medium: "utm_medium",
  content: "utm_content",
};

const DEVICE: Record<string, string> = { mobile: "Celular", desktop: "Computador", tablet: "Tablet" };
let regions: Intl.DisplayNames | undefined;

export function dimValue(dim: Dim, value: string): string {
  if (!value) return dim === "variant" ? "Sem teste" : "Não informado";
  if (dim === "device") return DEVICE[value] ?? value;
  if (dim === "country") {
    try {
      regions ??= new Intl.DisplayNames("pt-BR", { type: "region" });
      return regions.of(value) ?? value;
    } catch {
      return value;
    }
  }
  return value;
}

/** Códigos de falha do player, traduzidos para o que fazer a respeito. */
export function errorLabel(code: string): string {
  switch (code) {
    case "yt-2":
      return "O ID do vídeo é inválido. Confira o link na aba Editar.";
    case "yt-100":
      return "O vídeo foi removido ou está privado no YouTube. Deixe como “Não listado”.";
    case "yt-101":
    case "yt-150":
      return "O YouTube não deixa tocar fora do site dele. Ative “Permitir incorporação” no vídeo.";
    case "yt-blocked":
      return "O YouTube não carregou: bloqueador de anúncio, rede da empresa ou internet muito lenta.";
    case "yt-5":
      return "O navegador do visitante não conseguiu tocar o vídeo.";
    default:
      return `Falha do YouTube (${code}).`;
  }
}

/** Cores de série, validadas para daltonismo sobre o fundo do painel. */
export const SERIES = {
  visitors: { label: "Visitantes", color: "#d55181" },
  plays: { label: "Plays", color: "#1f9fd1" },
  clicks: { label: "Cliques", color: "#c98500" },
} as const;
