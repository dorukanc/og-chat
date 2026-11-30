/**
 * Branding. The layout, colours and copy are a tribute to the Nov 30, 2022
 * research preview, but the name and logo are kept original on purpose so a
 * public deployment is not mistaken for (or confused with) the real product.
 */
export const APP_NAME = "OG Chat";
export const REPO_URL = "https://github.com/dorukanc/og-chat";

export const SYSTEM_PROMPT = `You are ${APP_NAME}, a large language model running locally in the user's web browser. You are optimized for dialogue: answer as helpfully, accurately and concisely as possible, ask a clarifying question if the request is ambiguous, and admit when you do not know something. Format code with Markdown code blocks.`;

export const GENERATION = {
  temperature: 0.7,
  top_p: 0.95,
  max_tokens: 1024,
} as const;

/** Rough char budget for prompt history (models run with a 4k-token window). */
export const HISTORY_CHAR_BUDGET = 9000;

export interface ModelOption {
  /** Our own stable key (stored in localStorage). */
  key: string;
  name: string;
  blurb: string;
  group: "latest" | "classic";
  /** Model id for GPUs with `shader-f16` (WebLLM id, or `tjs:<repo>@<dtype>` for Transformers.js). */
  f16: string;
  /** Model id for GPUs without `shader-f16`; omit if none exists. */
  f32?: string;
  /** Template has no system role, so prepend the system prompt to the first user turn. */
  foldSystemPrompt?: boolean;
  /** Hybrid reasoning model; we switch thinking off to keep the 2022 vibe (and the speed). */
  disableThinking?: boolean;
  /** Transformers.js only: number of `.onnx_data` shards, used to detect a complete download. */
  onnxShards?: number;
}

const NEMOTRON = "tjs:onnx-community/NVIDIA-Nemotron-3-Nano-4B-BF16-ONNX";

/**
 * Curated models. "latest" = the best intelligence-per-size small models as of
 * late 2026; "classic" = the 2024-era small models, closer to the original vibe.
 * Weights are downloaded from Hugging Face.
 */
export const MODELS: ModelOption[] = [
  // ---- latest
  {
    key: "qwen-3.5-0.8b",
    name: "Qwen3.5 0.8B",
    blurb: "Alibaba · smartest model under 1B",
    group: "latest",
    f16: "Qwen3.5-0.8B-q4f16_1-MLC",
    f32: "Qwen3.5-0.8B-q4f32_1-MLC",
    disableThinking: true,
  },
  {
    key: "lfm-2.5-1.2b",
    name: "LFM2.5 1.2B",
    blurb: "Liquid AI · built for on-device, very fast",
    group: "latest",
    f16: "LFM2.5-1.2B-Instruct-q4f16_1-MLC",
    f32: "LFM2.5-1.2B-Instruct-q4f32_1-MLC",
  },
  {
    key: "qwen-3.5-2b",
    name: "Qwen3.5 2B",
    blurb: "Alibaba · best all-rounder for its size",
    group: "latest",
    f16: "Qwen3.5-2B-q4f16_1-MLC",
    f32: "Qwen3.5-2B-q4f32_1-MLC",
    disableThinking: true,
  },
  {
    key: "minicpm-5-2b",
    name: "MiniCPM5 2B",
    blurb: "OpenBMB · punches above its weight",
    group: "latest",
    f16: "MiniCPM5-2B-q4f16_1-MLC",
    f32: "MiniCPM5-2B-q4f32_1-MLC",
    disableThinking: true,
  },
  {
    key: "ministral-3-3b",
    name: "Ministral 3 3B",
    blurb: "Mistral · solid writer, multilingual",
    group: "latest",
    f16: "Ministral-3-3B-Instruct-2512-BF16-q4f16_1-MLC",
    f32: "Ministral-3-3B-Instruct-2512-BF16-q4f32_1-MLC",
  },
  {
    key: "gemma-4-e2b",
    name: "Gemma 4 E2B",
    blurb: "Google · newest Gemma",
    group: "latest",
    f16: "gemma-4-E2B-it-q4f16_1-MLC",
    f32: "gemma-4-E2B-it-q4f32_1-MLC",
    foldSystemPrompt: true,
  },
  {
    key: "nemotron-3-nano-4b",
    name: "Nemotron 3 Nano 4B",
    blurb: "NVIDIA · efficient hybrid Mamba, via ONNX",
    group: "latest",
    // q4f16 produces degenerate output (fp16 overflow in the Mamba layers), so use
    // q4 weights with fp32 activations on every GPU — same as NVIDIA/HF's own demo.
    f16: `${NEMOTRON}@q4`,
    f32: `${NEMOTRON}@q4`,
    disableThinking: true,
    onnxShards: 2,
  },
  {
    key: "qwen-3.5-4b",
    name: "Qwen3.5 4B",
    blurb: "Alibaba · smartest here, needs a good GPU",
    group: "latest",
    f16: "Qwen3.5-4B-q4f16_1-MLC",
    f32: "Qwen3.5-4B-q4f32_1-MLC",
    disableThinking: true,
  },
  {
    key: "phi-4-mini",
    name: "Phi-4 mini",
    blurb: "Microsoft · 3.8B, strong at math and code",
    group: "latest",
    f16: "Phi-4-mini-instruct-q4f16_1-MLC",
    f32: "Phi-4-mini-instruct-q4f32_1-MLC",
  },
  // ---- classic
  {
    key: "gemma-2-2b",
    name: "Gemma 2 2B",
    blurb: "Google · 2024's best small model",
    group: "classic",
    f16: "gemma-2-2b-it-q4f16_1-MLC",
    f32: "gemma-2-2b-it-q4f32_1-MLC",
    foldSystemPrompt: true,
  },
  {
    key: "gemma-3-1b",
    name: "Gemma 3 1B",
    blurb: "Google · small and quick",
    group: "classic",
    f16: "gemma3-1b-it-q4f16_1-MLC",
    foldSystemPrompt: true,
  },
  {
    key: "llama-3.2-1b",
    name: "Llama 3.2 1B",
    blurb: "Meta · light, runs on most laptops",
    group: "classic",
    f16: "Llama-3.2-1B-Instruct-q4f16_1-MLC",
    f32: "Llama-3.2-1B-Instruct-q4f32_1-MLC",
  },
  {
    key: "llama-3.2-3b",
    name: "Llama 3.2 3B",
    blurb: "Meta · noticeably smarter, slower",
    group: "classic",
    f16: "Llama-3.2-3B-Instruct-q4f16_1-MLC",
    f32: "Llama-3.2-3B-Instruct-q4f32_1-MLC",
  },
  {
    key: "smollm2-360m",
    name: "SmolLM2 360M",
    blurb: "Hugging Face · tiny, confidently wrong",
    group: "classic",
    f16: "SmolLM2-360M-Instruct-q4f16_1-MLC",
    f32: "SmolLM2-360M-Instruct-q4f32_1-MLC",
  },
];

/**
 * Approx. size in MB per model id. WebLLM values are its `vram_required_MB`
 * (v0.2.89); Transformers.js values are the ONNX download size.
 */
export const SIZE_MB: Record<string, number> = {
  "Qwen3.5-0.8B-q4f16_1-MLC": 1629,
  "Qwen3.5-0.8B-q4f32_1-MLC": 1894,
  "LFM2.5-1.2B-Instruct-q4f16_1-MLC": 1001,
  "LFM2.5-1.2B-Instruct-q4f32_1-MLC": 1172,
  "Qwen3.5-2B-q4f16_1-MLC": 2245,
  "Qwen3.5-2B-q4f32_1-MLC": 2592,
  "MiniCPM5-2B-q4f16_1-MLC": 1586,
  "MiniCPM5-2B-q4f32_1-MLC": 1941,
  "Ministral-3-3B-Instruct-2512-BF16-q4f16_1-MLC": 2864,
  "Ministral-3-3B-Instruct-2512-BF16-q4f32_1-MLC": 3532,
  "gemma-4-E2B-it-q4f16_1-MLC": 3387,
  "gemma-4-E2B-it-q4f32_1-MLC": 3863,
  [`${NEMOTRON}@q4`]: 2436,
  "Qwen3.5-4B-q4f16_1-MLC": 3868,
  "Qwen3.5-4B-q4f32_1-MLC": 4680,
  "Phi-4-mini-instruct-q4f16_1-MLC": 3438,
  "Phi-4-mini-instruct-q4f32_1-MLC": 4221,
  "gemma-2-2b-it-q4f16_1-MLC": 1895,
  "gemma-2-2b-it-q4f32_1-MLC": 2509,
  "gemma3-1b-it-q4f16_1-MLC": 711,
  "Llama-3.2-1B-Instruct-q4f16_1-MLC": 879,
  "Llama-3.2-1B-Instruct-q4f32_1-MLC": 1129,
  "Llama-3.2-3B-Instruct-q4f16_1-MLC": 2264,
  "Llama-3.2-3B-Instruct-q4f32_1-MLC": 2952,
  "SmolLM2-360M-Instruct-q4f16_1-MLC": 376,
  "SmolLM2-360M-Instruct-q4f32_1-MLC": 580,
};

export const DEFAULT_MODEL_KEY = "gemma-2-2b";

export const EXAMPLES = [
  "Explain quantum computing in simple terms",
  "Got any creative ideas for a 10 year old’s birthday?",
  "How do I make an HTTP request in Javascript?",
];

export const CAPABILITIES = [
  "Remembers what user said earlier in the conversation",
  "Allows user to provide follow-up corrections",
  "Runs entirely in your browser — nothing leaves your device",
];

export const LIMITATIONS = [
  "May occasionally generate incorrect information",
  "May occasionally produce harmful instructions or biased content",
  "Small local model with limited knowledge of world and events",
];
