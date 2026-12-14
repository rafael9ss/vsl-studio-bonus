import { useEffect, useState } from "react";

/**
 * Roteador por hash.
 *
 * O painel tem quatro telas. Um roteador de verdade traria codegen, plugin de
 * build e um manifesto de rotas para manter — peças demais para isto.
 */
export type VideoTab = "analytics" | "editor" | "install";
export type Route = { name: "list" } | { name: VideoTab; videoId: string };

const SUFFIX: Record<VideoTab, string> = { analytics: "", editor: "/editar", install: "/instalar" };

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#\/?/, "").split("?")[0] ?? "";
  const parts = path.split("/").filter(Boolean);
  if (parts[0] !== "v" || !parts[1]) return { name: "list" };

  const videoId = decodeURIComponent(parts[1]);
  if (parts[2] === "editar") return { name: "editor", videoId };
  if (parts[2] === "instalar") return { name: "install", videoId };
  return { name: "analytics", videoId };
}

export function videoPath(videoId: string, tab: VideoTab = "analytics"): string {
  return `/v/${encodeURIComponent(videoId)}${SUFFIX[tab]}`;
}

/** Enquanto houver edição não salva, sair da tela pede confirmação. */
let unsaved = false;
export function setUnsaved(value: boolean) {
  unsaved = value;
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));

  useEffect(() => {
    let current = window.location.hash;
    const onChange = () => {
      if (window.location.hash === current) return;
      if (unsaved && !window.confirm("Há alterações não salvas neste vídeo. Sair sem salvar?")) {
        window.history.pushState(null, "", current || "#/");
        return;
      }
      unsaved = false;
      current = window.location.hash;
      setRoute(parseHash(current));
      window.scrollTo(0, 0);
    };
    const onUnload = (event: BeforeUnloadEvent) => {
      if (unsaved) event.preventDefault();
    };
    window.addEventListener("hashchange", onChange);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.removeEventListener("hashchange", onChange);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, []);

  return route;
}

export function navigate(to: string) {
  window.location.hash = to;
}
