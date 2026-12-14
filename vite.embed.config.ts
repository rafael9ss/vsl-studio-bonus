import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

// Build do script de embed: um único arquivo IIFE, sem dependências, sem CSS
// externo (o estilo vive em template strings dentro do Shadow DOM).
//
// Sai em public/e.js para que o build do painel o copie para dist/e.js.
// `publicDir: false` é necessário porque a saída é a própria pasta public —
// sem isso o Vite tentaria copiar public para dentro dela mesma.
export default defineConfig({
  publicDir: false,
  build: {
    outDir: "public",
    emptyOutDir: false,
    target: "es2018",
    minify: true,
    lib: {
      entry: fileURLToPath(new URL("./src/embed/index.ts", import.meta.url)),
      formats: ["iife"],
      name: "VslStudio",
      fileName: () => "e.js",
    },
  },
});
