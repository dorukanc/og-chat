<img src="assets/icon.svg" width="64" height="64" alt="">

# og-chat

The chat UI from the **November 30, 2022 research preview**, recreated down to the pixel: grey and white
rows, the green avatar, the blinking `▋` cursor, *Regenerate response*. The difference is that the model runs
**entirely in your browser**.

**→ [Try it](https://dorukanc.github.io/og-chat/)**

No server, no API key, no sign-up. You pick a small open-weight model (Qwen, Gemma, Llama, Phi and others),
your browser downloads it once, and it runs on your own GPU with WebGPU.

Built with React, [WebLLM](https://github.com/mlc-ai/web-llm) and
[Transformers.js](https://github.com/huggingface/transformers.js).

## Run it locally

```sh
npm install
npm run dev
```

You'll need a WebGPU browser: recent Chrome or Edge, Safari on macOS 26 or iOS 26, or Firefox 141+ on Windows.
The first run downloads the pinned WebLLM GPU kernels (~180 MB) into `public/runtime/`.

## What your browser talks to

Only this site and Hugging Face. All code, including the GPU kernels and ONNX Runtime, is served from this
site and checked against SHA-256 hashes in [`src/runtime.lock.json`](src/runtime.lock.json) at build time.
Model weights come from Hugging Face, pinned to exact commits. A Content-Security-Policy makes the browser
refuse anything else. After changing the model list or upgrading WebLLM or Transformers.js, run
`npm run lock-runtime` and commit the updated lock file.

---

If you enjoyed the trip back to 2022, consider giving the repo a ⭐

Not affiliated with OpenAI.
