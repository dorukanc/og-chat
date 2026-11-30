/// <reference lib="webworker" />
// Transformers.js (ONNX Runtime Web + WebGPU) runtime, used for models that
// WebLLM doesn't ship, e.g. NVIDIA Nemotron.
import {
  AutoModelForCausalLM,
  AutoTokenizer,
  InterruptableStoppingCriteria,
  TextStreamer,
  env,
  type PreTrainedModel,
  type PreTrainedTokenizer,
} from "@huggingface/transformers";

export type TjsRequest =
  | { type: "load"; repo: string; revision: string; dtype: string; ortWasm: string; ortMjs: string }
  | {
      type: "generate";
      id: number;
      messages: { role: string; content: string }[];
      templateKwargs: Record<string, unknown>;
      max_new_tokens: number;
      temperature: number;
      top_p: number;
    }
  | { type: "interrupt" };

export type TjsResponse =
  | { type: "progress"; file: string; loaded: number; total: number }
  | { type: "phase"; phase: "compile" }
  | { type: "loaded"; key: string }
  | { type: "load-error"; key: string; message: string }
  | { type: "token"; id: number; text: string }
  | { type: "done"; id: number }
  | { type: "gen-error"; id: number; message: string }
  /** Synthesised on the main thread when the worker is terminated. */
  | { type: "terminated" };

const post = (msg: TjsResponse) => (self as DedicatedWorkerGlobalScope).postMessage(msg);

let tokenizer: PreTrainedTokenizer | null = null;
let model: PreTrainedModel | null = null;
let loadedKey: string | null = null;
const stopping = new InterruptableStoppingCriteria();

// Only ever fetch model files from huggingface.co; never probe our own origin for "local" models.
env.allowLocalModels = false;
env.allowRemoteModels = true;

self.onmessage = async ({ data }: MessageEvent<TjsRequest>) => {
  if (data.type === "interrupt") {
    stopping.interrupt();
    return;
  }

  if (data.type === "load") {
    const key = `${data.repo}@${data.dtype}`;
    if (loadedKey === key) return post({ type: "loaded", key });
    try {
      // Use the ONNX Runtime binaries we self-host instead of the default jsDelivr CDN.
      env.backends.onnx.wasm!.wasmPaths = { wasm: data.ortWasm, mjs: data.ortMjs };
      await model?.dispose();
      model = null;
      loadedKey = null;
      const progress_callback = (info: { status: string; file?: string; loaded?: number; total?: number }) => {
        if (info.status === "progress" && info.file) {
          post({ type: "progress", file: info.file, loaded: info.loaded ?? 0, total: info.total ?? 0 });
        }
      };
      tokenizer = await AutoTokenizer.from_pretrained(data.repo, { revision: data.revision, progress_callback });
      model = await AutoModelForCausalLM.from_pretrained(data.repo, {
        revision: data.revision,
        dtype: data.dtype as "q4f16",
        device: "webgpu",
        progress_callback,
      });
      // Warm-up pass compiles the WebGPU shaders so the first reply starts fast.
      post({ type: "phase", phase: "compile" });
      const warm = tokenizer("Hello");
      await model.generate({ ...warm, max_new_tokens: 1 });
      loadedKey = key;
      post({ type: "loaded", key });
    } catch (err) {
      post({ type: "load-error", key, message: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  if (data.type === "generate") {
    if (!model || !tokenizer) return post({ type: "gen-error", id: data.id, message: "Model is not loaded yet." });
    try {
      stopping.reset();
      const inputs = tokenizer.apply_chat_template(data.messages, {
        add_generation_prompt: true,
        return_dict: true,
        ...data.templateKwargs,
      });
      const streamer = new TextStreamer(tokenizer, {
        skip_prompt: true,
        skip_special_tokens: true,
        callback_function: (text: string) => post({ type: "token", id: data.id, text }),
      });
      await model.generate({
        ...(inputs as object),
        max_new_tokens: data.max_new_tokens,
        do_sample: true,
        temperature: data.temperature,
        top_p: data.top_p,
        streamer,
        stopping_criteria: stopping,
      });
      post({ type: "done", id: data.id });
    } catch (err) {
      post({ type: "gen-error", id: data.id, message: err instanceof Error ? err.message : String(err) });
    }
  }
};
