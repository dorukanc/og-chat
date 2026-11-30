import type { AppConfig, ChatCompletionMessageParam, InitProgressReport, WebWorkerMLCEngine } from "@mlc-ai/web-llm";
import { GENERATION, HISTORY_CHAR_BUDGET, MODELS, SYSTEM_PROMPT, SIZE_MB, type ModelOption } from "./config";
import LOCK from "./runtime.lock.json";
import type { TjsRequest, TjsResponse } from "./tjs-worker";

// WebLLM is ~6 MB of JS, so load it lazily and let the UI paint first.
let webllmPromise: Promise<typeof import("@mlc-ai/web-llm")> | null = null;
const webllm = () => (webllmPromise ??= import("@mlc-ai/web-llm"));

/**
 * Supply-chain policy: executable code (WebLLM kernels, ONNX Runtime) is served
 * from this site, verified against runtime.lock.json at build time; weights come
 * only from Hugging Face, pinned to exact commits. See scripts/runtime.mjs.
 */
const HF_REVISIONS: Record<string, string> = LOCK.hfRevisions;
const WEBLLM_LIBS: Record<string, { file: string }> = LOCK.webllmLibs;
const runtimeUrl = (path: string) => new URL(`runtime/${path}`, document.baseURI).href;

let appConfigPromise: Promise<AppConfig> | null = null;
function webllmAppConfig(): Promise<AppConfig> {
  appConfigPromise ??= webllm().then(({ prebuiltAppConfig }) => ({
    ...prebuiltAppConfig,
    model_list: prebuiltAppConfig.model_list
      .filter((r) => WEBLLM_LIBS[r.model_id])
      .map((r) => {
        const repo = new URL(r.model).pathname.replace(/^\/|\/$/g, "").split("/resolve/")[0];
        const rev = HF_REVISIONS[repo];
        if (!rev) throw new Error(`No pinned revision for ${repo}; run \`npm run lock-runtime\`.`);
        return {
          ...r,
          model: `https://huggingface.co/${repo}/resolve/${rev}/`,
          model_lib: runtimeUrl(`webllm/${WEBLLM_LIBS[r.model_id].file}`),
        };
      }),
  }));
  return appConfigPromise;
}

/**
 * Model ids: WebLLM ids are used as-is (e.g. `gemma-2-2b-it-q4f16_1-MLC`).
 * Transformers.js ids look like `tjs:<hf repo>@<dtype>`.
 */
const TJS_PREFIX = "tjs:";
const TJS_CACHE = "transformers-cache";

function parseTjsId(id: string): { repo: string; dtype: string } | null {
  if (!id.startsWith(TJS_PREFIX)) return null;
  const [repo, dtype] = id.slice(TJS_PREFIX.length).split("@");
  return { repo, dtype };
}

export interface GpuInfo {
  supported: boolean;
  f16: boolean;
  reason?: string;
}

interface NavigatorGpu {
  gpu?: {
    requestAdapter(): Promise<{ features: Set<string> } | null>;
  };
}

let gpuInfoPromise: Promise<GpuInfo> | null = null;

export function detectGpu(): Promise<GpuInfo> {
  gpuInfoPromise ??= (async () => {
    const gpu = (navigator as Navigator & NavigatorGpu).gpu;
    if (!gpu) {
      return {
        supported: false,
        f16: false,
        reason:
          "Your browser does not support WebGPU. Try a recent Chrome, Edge or Safari (macOS 26 / iOS 26), or Firefox 141+ on Windows.",
      };
    }
    try {
      const adapter = await gpu.requestAdapter();
      if (!adapter) {
        return { supported: false, f16: false, reason: "WebGPU is available but no compatible GPU adapter was found." };
      }
      return { supported: true, f16: adapter.features.has("shader-f16") };
    } catch (err) {
      return { supported: false, f16: false, reason: `Could not initialise WebGPU: ${String(err)}` };
    }
  })();
  return gpuInfoPromise;
}

/** The concrete model id to use for an option on this GPU, or null if unsupported. */
export function resolveModelId(option: ModelOption, gpu: GpuInfo): string | null {
  if (!gpu.supported) return null;
  if (gpu.f16) return option.f16;
  return option.f32 ?? null;
}

export function modelSizeMB(modelId: string): number | undefined {
  return SIZE_MB[modelId];
}

export function formatSize(mb: number | undefined): string {
  if (!mb) return "";
  return mb >= 1000 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

export async function isCached(modelId: string): Promise<boolean> {
  try {
    const tjs = parseTjsId(modelId);
    if (tjs) {
      // Transformers.js caches each file under its resolve URL once fully downloaded.
      const option = MODELS.find((m) => m.f16 === modelId || m.f32 === modelId);
      const shards = option?.onnxShards ?? 1;
      const cache = await caches.open(TJS_CACHE);
      const base = `https://huggingface.co/${tjs.repo}/resolve/${HF_REVISIONS[tjs.repo]}/onnx/model_${tjs.dtype}.onnx`;
      const urls = [base, `${base}_data`, ...Array.from({ length: shards - 1 }, (_, i) => `${base}_data_${i + 1}`)];
      const hits = await Promise.all(urls.map((u) => cache.match(u)));
      return hits.every(Boolean);
    }
    const { hasModelInCache } = await webllm();
    return await hasModelInCache(modelId, await webllmAppConfig());
  } catch {
    return false;
  }
}

export async function clearAllCachedModels(): Promise<void> {
  await localEngine.unloadAll();
  try {
    await caches.delete(TJS_CACHE);
  } catch {
    /* no cache */
  }
  const { deleteModelAllInfoInCache } = await webllm();
  const appConfig = await webllmAppConfig();
  const ids = new Set(MODELS.flatMap((m) => [m.f16, m.f32].filter((id): id is string => !!id && !parseTjsId(id))));
  for (const id of ids) {
    try {
      await deleteModelAllInfoInCache(id, appConfig);
    } catch {
      /* not cached */
    }
  }
}

export interface LoadProgress {
  progress: number;
  phase: "download" | "load" | "compile";
  text: string;
}

function toProgress(report: InitProgressReport): LoadProgress {
  const t = report.text.toLowerCase();
  const phase: LoadProgress["phase"] =
    t.includes("fetch") || t.includes("download")
      ? "download"
      : t.includes("shader") || t.includes("compil")
        ? "compile"
        : "load";
  return { progress: report.progress, phase, text: report.text };
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

type Signal = { stopped: boolean };
type ProgressFn = (p: LoadProgress) => void;

interface Backend {
  load(modelId: string, onProgress: ProgressFn): Promise<void>;
  stream(option: ModelOption, messages: ChatTurnWithSystem[], signal: Signal): AsyncGenerator<string>;
  interrupt(): void;
  unload(): Promise<void>;
}

type ChatTurnWithSystem = { role: "system" | "user" | "assistant"; content: string };

// --------------------------------------------------------------- WebLLM

class WebLLMBackend implements Backend {
  private engine: WebWorkerMLCEngine | null = null;
  private onProgress: ProgressFn | null = null;

  private async getEngine(): Promise<WebWorkerMLCEngine> {
    if (!this.engine) {
      const { WebWorkerMLCEngine } = await webllm();
      const appConfig = await webllmAppConfig();
      if (this.engine) return this.engine;
      const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
      this.engine = new WebWorkerMLCEngine(worker, {
        appConfig,
        initProgressCallback: (r) => this.onProgress?.(toProgress(r)),
      });
    }
    return this.engine;
  }

  async load(modelId: string, onProgress: ProgressFn) {
    this.onProgress = onProgress;
    const engine = await this.getEngine();
    engine.interruptGenerate();
    await engine.reload(modelId);
  }

  async *stream(option: ModelOption, messages: ChatTurnWithSystem[], signal: Signal) {
    if (!this.engine) throw new Error("Model is not loaded yet.");
    const chunks = await this.engine.chat.completions.create({
      messages: messages as ChatCompletionMessageParam[],
      stream: true,
      ...GENERATION,
      ...(option.disableThinking ? { extra_body: { enable_thinking: false } } : {}),
    });
    for await (const chunk of chunks) {
      if (signal.stopped) {
        this.engine.interruptGenerate();
        break;
      }
      const delta = chunk.choices[0]?.delta?.content;
      if (delta) yield delta;
    }
  }

  interrupt() {
    this.engine?.interruptGenerate();
  }

  async unload() {
    if (this.engine) await this.engine.unload().catch(() => {});
  }
}

// ------------------------------------------------------- Transformers.js

class TransformersBackend implements Backend {
  private worker: Worker | null = null;
  private listeners = new Set<(msg: TjsResponse) => void>();
  private nextId = 1;

  private getWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL("./tjs-worker.ts", import.meta.url), { type: "module" });
      this.worker.onmessage = (e: MessageEvent<TjsResponse>) => this.listeners.forEach((l) => l(e.data));
    }
    return this.worker;
  }

  private send(msg: TjsRequest) {
    this.getWorker().postMessage(msg);
  }

  load(modelId: string, onProgress: ProgressFn): Promise<void> {
    const parsed = parseTjsId(modelId)!;
    const key = `${parsed.repo}@${parsed.dtype}`;
    const totalBytes = (SIZE_MB[modelId] ?? 1) * 1024 * 1024;
    const files = new Map<string, number>();
    let compiling = false;
    return new Promise<void>((resolve, reject) => {
      const listener = (msg: TjsResponse) => {
        if (msg.type === "progress") {
          files.set(msg.file, msg.loaded);
          const loaded = [...files.values()].reduce((a, b) => a + b, 0);
          const ratio = Math.min(loaded / totalBytes, 0.99);
          onProgress({
            progress: ratio,
            phase: "download",
            text: `Fetching ${msg.file.split("/").pop()}: ${Math.round(loaded / 1048576)} MB of ~${Math.round(totalBytes / 1048576)} MB`,
          });
        } else if (msg.type === "phase" && !compiling) {
          compiling = true;
          onProgress({ progress: 1, phase: "compile", text: "Compiling WebGPU shaders (first run only takes a while)…" });
        } else if (msg.type === "loaded" && msg.key === key) {
          this.listeners.delete(listener);
          resolve();
        } else if (msg.type === "load-error" && msg.key === key) {
          this.listeners.delete(listener);
          reject(new Error(msg.message));
        } else if (msg.type === "terminated") {
          reject(new Error("Model load was cancelled."));
        }
      };
      this.listeners.add(listener);
      onProgress({ progress: 0, phase: "load", text: "Starting ONNX Runtime (WebGPU)…" });
      this.send({
        type: "load",
        repo: parsed.repo,
        revision: HF_REVISIONS[parsed.repo],
        dtype: parsed.dtype,
        ortWasm: runtimeUrl("ort/ort-wasm-simd-threaded.asyncify.wasm"),
        ortMjs: runtimeUrl("ort/ort-wasm-simd-threaded.asyncify.mjs"),
      });
    });
  }

  async *stream(option: ModelOption, messages: ChatTurnWithSystem[], signal: Signal) {
    const id = this.nextId++;
    const queue: string[] = [];
    let done = false;
    let error: Error | null = null;
    let wake: (() => void) | null = null;
    const listener = (msg: TjsResponse) => {
      if (msg.type === "terminated") {
        done = true;
        wake?.();
        return;
      }
      if (!("id" in msg) || msg.id !== id) return;
      if (msg.type === "token") queue.push(msg.text);
      else if (msg.type === "done") done = true;
      else if (msg.type === "gen-error") {
        error = new Error(msg.message);
        done = true;
      }
      wake?.();
    };
    this.listeners.add(listener);
    this.send({
      type: "generate",
      id,
      messages,
      templateKwargs: option.disableThinking ? { enable_thinking: false } : {},
      max_new_tokens: GENERATION.max_tokens,
      temperature: GENERATION.temperature,
      top_p: GENERATION.top_p,
    });
    try {
      while (true) {
        if (signal.stopped) this.interrupt();
        if (queue.length) {
          yield queue.splice(0).join("");
          continue;
        }
        if (done) break;
        await new Promise<void>((r) => (wake = r));
        wake = null;
      }
      if (error) throw error;
    } finally {
      this.listeners.delete(listener);
    }
  }

  interrupt() {
    this.worker?.postMessage({ type: "interrupt" } satisfies TjsRequest);
  }

  async unload() {
    // Terminating the worker is the most reliable way to release its GPU memory.
    this.worker?.terminate();
    this.worker = null;
    const listeners = [...this.listeners];
    this.listeners.clear();
    listeners.forEach((l) => l({ type: "terminated" }));
  }
}

// ---------------------------------------------------------------- facade

/** Routes each model to its runtime and keeps only one model in GPU memory. */
class LocalEngine {
  private backends = { webllm: new WebLLMBackend(), tjs: new TransformersBackend() };
  private active: Backend | null = null;
  private loadedId: string | null = null;
  private loading: { id: string; promise: Promise<void> } | null = null;
  private progressListener: ProgressFn | null = null;

  get loadedModelId() {
    return this.loadedId;
  }

  private backendFor(modelId: string): Backend {
    return parseTjsId(modelId) ? this.backends.tjs : this.backends.webllm;
  }

  /** Download (if needed) and load a model onto the GPU. Concurrent calls are de-duplicated. */
  load(modelId: string, onProgress?: ProgressFn): Promise<void> {
    if (onProgress) this.progressListener = onProgress;
    if (this.loadedId === modelId) return Promise.resolve();
    if (this.loading?.id === modelId) return this.loading.promise;

    const backend = this.backendFor(modelId);
    const previous = this.active;
    this.loadedId = null;
    this.active = backend;
    const promise: Promise<void> = (async () => {
      previous?.interrupt();
      if (previous && previous !== backend) await previous.unload();
      await backend.load(modelId, (p) => this.progressListener?.(p));
    })()
      .then(() => {
        // Ignore a load that was superseded by a newer model choice.
        if (this.loading?.promise === promise) this.loadedId = modelId;
      })
      .finally(() => {
        if (this.loading?.promise === promise) this.loading = null;
      });
    this.loading = { id: modelId, promise };
    return promise;
  }

  interrupt() {
    this.active?.interrupt();
  }

  async unloadAll() {
    this.interrupt();
    await Promise.all([this.backends.webllm.unload(), this.backends.tjs.unload()]);
    this.loadedId = null;
    this.active = null;
  }

  stream(option: ModelOption, history: ChatTurn[], signal: Signal): AsyncGenerator<string> {
    if (!this.active || !this.loadedId) throw new Error("Model is not loaded yet.");
    return this.active.stream(option, buildMessages(option, history), signal);
  }
}

function buildMessages(option: ModelOption, history: ChatTurn[]): ChatTurnWithSystem[] {
  // Keep the most recent turns that fit the budget; always keep the last user turn.
  const kept: ChatTurn[] = [];
  let used = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    const turn = history[i];
    used += turn.content.length;
    if (kept.length > 0 && used > HISTORY_CHAR_BUDGET) break;
    kept.unshift(turn);
  }
  while (kept.length > 0 && kept[0].role !== "user") kept.shift();

  if (option.foldSystemPrompt) {
    return kept.map((t, i) => (i === 0 ? { role: "user", content: `${SYSTEM_PROMPT}\n\n${t.content}` } : t));
  }
  return [{ role: "system", content: SYSTEM_PROMPT }, ...kept];
}

export const localEngine = new LocalEngine();
