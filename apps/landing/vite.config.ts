import tailwindcss from "@tailwindcss/vite";
import { plugin as prerendered } from "effect/ui/html/HtmlServerVite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [prerendered({ entry: "/src/entry.server.ts" }), tailwindcss()],
  build: { target: "es2024" },
  ssr: { noExternal: ["effect", "@reeve/ui-next", "lucide", "cn"] },
  server: { port: 5630, strictPort: true },
});
