import { WebWorkerMLCEngineHandler } from "@mlc-ai/web-llm";

// Inference runs here so the UI thread stays smooth while tokens stream.
const handler = new WebWorkerMLCEngineHandler();
self.onmessage = (msg: MessageEvent) => handler.onmessage(msg);
