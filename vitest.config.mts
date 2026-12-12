import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
// tsconfig keeps jsx "preserve" for Next.js; tests compile JSX themselves.
export default defineConfig({ oxc: { jsx: { runtime: "automatic" } }, test: { environment: "node" }, resolve: { alias: { "@": root } } });
