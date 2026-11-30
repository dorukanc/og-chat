#!/usr/bin/env node
/**
 * Keeps every piece of executable code on our own origin, and pins every
 * Hugging Face repo to an exact commit, so visitors only ever talk to this
 * site and huggingface.co.
 *
 *   node scripts/runtime.mjs lock   Re-resolve pins and hashes -> runtime.lock.json
 *                                   (run after changing MODELS or upgrading WebLLM)
 *   node scripts/runtime.mjs fetch  Populate public/runtime/ from the lock, verifying
 *                                   every SHA-256 (runs before dev and build)
 */
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LOCK_PATH = join(ROOT, "src", "runtime.lock.json");
const OUT = join(ROOT, "public", "runtime");
const LIBS_REPO = "mlc-ai/binary-mlc-llm-libs";
const ORT_FILES = ["ort-wasm-simd-threaded.asyncify.mjs", "ort-wasm-simd-threaded.asyncify.wasm"];

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

async function download(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      if (attempt >= 3) throw new Error(`Failed to download ${url}: ${err.message}`);
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
}

async function getJson(url, headers = {}) {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`${url}: ${res.status} ${res.statusText}`);
  return res.json();
}

async function lock() {
  const { prebuiltAppConfig } = await import("@mlc-ai/web-llm");
  const { MODELS } = await import(join(ROOT, "src", "config.ts"));

  const commit = (await getJson(`https://api.github.com/repos/${LIBS_REPO}/commits/main`)).sha;
  const ids = MODELS.flatMap((m) => [m.f16, m.f32]).filter(Boolean);
  const webllmLibs = {};
  const hfRevisions = {};

  for (const id of [...new Set(ids)]) {
    if (id.startsWith("tjs:")) {
      const repo = id.slice(4).split("@")[0];
      hfRevisions[repo] ??= (await getJson(`https://huggingface.co/api/models/${repo}/revision/main`)).sha;
      continue;
    }
    const record = prebuiltAppConfig.model_list.find((r) => r.model_id === id);
    if (!record) throw new Error(`${id} is not in WebLLM's prebuilt model list`);
    const repo = new URL(record.model).pathname.replace(/^\/|\/$/g, "").split("/resolve/")[0];
    hfRevisions[repo] ??= (await getJson(`https://huggingface.co/api/models/${repo}/revision/main`)).sha;

    const prefix = `https://raw.githubusercontent.com/${LIBS_REPO}/main/`;
    if (!record.model_lib.startsWith(prefix)) throw new Error(`Unexpected model_lib URL: ${record.model_lib}`);
    const path = record.model_lib.slice(prefix.length);
    const url = `https://raw.githubusercontent.com/${LIBS_REPO}/${commit}/${path}`;
    process.stdout.write(`hashing ${path.split("/").pop()}… `);
    const buf = await download(url);
    webllmLibs[id] = { file: path.split("/").pop(), url, sha256: sha256(buf), bytes: buf.length };
    await mkdir(join(OUT, "webllm"), { recursive: true });
    await writeFile(join(OUT, "webllm", webllmLibs[id].file), buf);
    console.log("ok");
  }

  const ort = {};
  for (const f of ORT_FILES) {
    ort[f] = sha256(await readFile(join(ROOT, "node_modules", "onnxruntime-web", "dist", f)));
  }

  const out = { generatedAt: new Date().toISOString(), webllmLibsCommit: commit, hfRevisions, webllmLibs, ort };
  await writeFile(LOCK_PATH, JSON.stringify(out, null, 2) + "\n");
  console.log(`Wrote ${LOCK_PATH}`);
}

async function fetchAll() {
  const lockfile = JSON.parse(await readFile(LOCK_PATH, "utf8"));
  await mkdir(join(OUT, "webllm"), { recursive: true });
  await mkdir(join(OUT, "ort"), { recursive: true });

  for (const lib of Object.values(lockfile.webllmLibs)) {
    const dest = join(OUT, "webllm", lib.file);
    if (existsSync(dest) && sha256(await readFile(dest)) === lib.sha256) continue;
    process.stdout.write(`fetching ${lib.file}… `);
    const buf = await download(lib.url);
    if (sha256(buf) !== lib.sha256) throw new Error(`SHA-256 mismatch for ${lib.file}; refusing to use it.`);
    await writeFile(dest, buf);
    console.log("verified");
  }

  for (const [f, hash] of Object.entries(lockfile.ort)) {
    const src = join(ROOT, "node_modules", "onnxruntime-web", "dist", f);
    if (sha256(await readFile(src)) !== hash) {
      throw new Error(`${f} in node_modules does not match runtime.lock.json. Run \`npm run lock-runtime\`.`);
    }
    await copyFile(src, join(OUT, "ort", f));
  }
  console.log("runtime assets ready (all SHA-256 verified)");
}

const cmd = process.argv[2];
if (cmd === "lock") await lock();
else if (cmd === "fetch") await fetchAll();
else {
  console.error("usage: node scripts/runtime.mjs <lock|fetch>");
  process.exit(1);
}
