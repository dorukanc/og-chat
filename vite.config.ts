import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Production Content-Security-Policy. The browser may only:
 *  - run code from this site (plus WebAssembly compiled from it, and the blob:
 *    URL ONNX Runtime makes from our own self-hosted .mjs),
 *  - connect to this site and Hugging Face (huggingface.co redirects weight
 *    downloads to its CDN on *.hf.co).
 * Anything else — including the CDNs the libraries default to — is blocked.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval' blob:",
  "worker-src 'self' blob:",
  "connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join("; ");

function contentSecurityPolicy(): Plugin {
  return {
    name: "content-security-policy",
    apply: "build",
    transformIndexHtml: () => [
      { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: CSP }, injectTo: "head-prepend" },
    ],
  };
}

/**
 * We self-host ONNX Runtime's wasm under public/runtime/ort (SHA-256 verified by
 * scripts/runtime.mjs), so drop the duplicate copy Vite would emit from the
 * onnxruntime-web package.
 */
function dropDuplicateOrtWasm(): Plugin {
  return {
    name: "drop-duplicate-ort-wasm",
    apply: "build",
    generateBundle(_, bundle) {
      for (const file of Object.keys(bundle)) {
        if (/ort-wasm.*\.wasm$/.test(file)) delete bundle[file];
      }
    },
  };
}

// `base: "./"` keeps every asset path relative, so the build works on a
// GitHub Pages project site (dorukanc.github.io/og-chat/) and at a domain root.
export default defineConfig({
  base: "./",
  plugins: [react(), contentSecurityPolicy(), dropDuplicateOrtWasm()],
  worker: { format: "es", plugins: () => [dropDuplicateOrtWasm()] },
  build: { target: "es2022" },
});
