import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { localApi } from "./scripts/local-api.ts";

// Painel: SPA pura, com rotas por hash (#/v/meu-video). Nenhum roteador
// externo — o painel é interno e pequeno, e o codegen de rotas seria uma peça
// a mais para quebrar no build.
//
// O embed NÃO é construído aqui: sai de vite.embed.config.ts para public/e.js
// e é copiado por este build para dist/e.js.
export default defineConfig({
  plugins: [react(), tailwindcss(), localApi()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: { port: 5173 },
});
