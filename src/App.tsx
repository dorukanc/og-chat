import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { APP_NAME, DEFAULT_MODEL_KEY, MODELS } from "./config";
import {
  clearAllCachedModels,
  detectGpu,
  isCached,
  localEngine,
  resolveModelId,
  type GpuInfo,
  type LoadProgress,
} from "./engine";
import { Composer } from "./components/Composer";
import { ArrowDownIcon, CloseIcon, MenuIcon, PlusIcon, RefreshIcon, StopIcon } from "./components/Icons";
import { Landing } from "./components/Landing";
import { Message, type ChatMessage } from "./components/Message";
import { ModelList } from "./components/ModelSelect";
import { SidebarNav } from "./components/Sidebar";

type Theme = "light" | "dark";
type LoadState =
  | { status: "idle" }
  | { status: "loading"; modelName: string; progress: LoadProgress | null }
  | { status: "ready" }
  | { status: "error"; error: string };

const STORAGE = {
  theme: "og-chat:theme",
  model: "og-chat:model",
  thread: "og-chat:thread",
};

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}

function loadThread(): ChatMessage[] {
  try {
    const raw = readStorage(STORAGE.thread);
    const parsed = raw ? (JSON.parse(raw) as ChatMessage[]) : [];
    return Array.isArray(parsed) ? parsed.filter((m) => m.content || m.error) : [];
  } catch {
    return [];
  }
}

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

/** Strip any reasoning block a hybrid model may emit despite thinking being off. */
const cleanOutput = (text: string) => text.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").replace(/^\s+/, "");

function describeError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/quota|storage/i.test(msg)) {
    return `Not enough browser storage to cache this model. Free up disk space or clear downloaded models, then try again. (${msg})`;
  }
  if (/device.*lost|out of memory|OOM/i.test(msg)) {
    return `The GPU ran out of memory or was reset. Try a smaller model, close other GPU-heavy tabs, and reload the page. (${msg})`;
  }
  return msg;
}

export default function App() {
  const [theme, setTheme] = useState<Theme>(() => (readStorage(STORAGE.theme) === "dark" ? "dark" : "light"));
  const [modelKey, setModelKey] = useState(() => {
    const saved = readStorage(STORAGE.model);
    return MODELS.some((m) => m.key === saved) ? saved! : DEFAULT_MODEL_KEY;
  });
  const [messages, setMessages] = useState<ChatMessage[]>(loadThread);
  const [input, setInput] = useState("");
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [gpu, setGpu] = useState<GpuInfo | null>(null);
  const [cached, setCached] = useState<Record<string, boolean>>({});
  const [load, setLoad] = useState<LoadState>({ status: "idle" });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [modelModalOpen, setModelModalOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [showScrollDown, setShowScrollDown] = useState(false);

  const modelKeyRef = useRef(modelKey);
  modelKeyRef.current = modelKey;
  const stopRef = useRef<{ stopped: boolean } | null>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  const option = MODELS.find((m) => m.key === modelKey) ?? MODELS[0];
  const busy = streamingId !== null;

  // ---------------------------------------------------------------- effects

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    writeStorage(STORAGE.theme, theme);
  }, [theme]);

  useEffect(() => {
    document.title = APP_NAME;
  }, []);

  useEffect(() => {
    if (!busy) writeStorage(STORAGE.thread, messages.length ? JSON.stringify(messages) : null);
  }, [messages, busy]);

  const refreshCached = useCallback(async (info: GpuInfo) => {
    const entries = await Promise.all(
      MODELS.map(async (m) => {
        const id = resolveModelId(m, info);
        return [m.key, id ? await isCached(id) : false] as const;
      }),
    );
    setCached(Object.fromEntries(entries));
    return Object.fromEntries(entries) as Record<string, boolean>;
  }, []);

  // ------------------------------------------------------------ model loading

  const ensureLoaded = useCallback(async (): Promise<void> => {
    const info = await detectGpu();
    if (!info.supported) throw new Error(info.reason);
    const opt = MODELS.find((m) => m.key === modelKeyRef.current) ?? MODELS[0];
    const id = resolveModelId(opt, info);
    if (!id) throw new Error(`${opt.name} needs a GPU with shader-f16 support. Please pick another model.`);
    if (localEngine.loadedModelId === id) return;

    setLoad({ status: "loading", modelName: opt.name, progress: null });
    try {
      await localEngine.load(id, (p) =>
        setLoad((prev) => (prev.status === "loading" ? { ...prev, progress: p } : prev)),
      );
    } catch (err) {
      // A newer model choice superseded this load — not an error for the user.
      if (modelKeyRef.current !== opt.key) return ensureLoaded();
      setLoad({ status: "error", error: describeError(err) });
      throw err;
    }
    if (modelKeyRef.current !== opt.key) return ensureLoaded();
    setLoad({ status: "ready" });
    setCached((c) => ({ ...c, [opt.key]: true }));
  }, []);

  // Detect WebGPU, then warm up the selected model if its weights are already cached.
  useEffect(() => {
    let cancelled = false;
    detectGpu().then(async (info) => {
      if (cancelled) return;
      setGpu(info);
      if (!info.supported) return;
      const map = await refreshCached(info);
      if (!cancelled && map[modelKeyRef.current]) ensureLoaded().catch(() => {});
    });
    return () => {
      cancelled = true;
    };
  }, [ensureLoaded, refreshCached]);

  // ------------------------------------------------------------- generation

  const run = useCallback(
    async (history: ChatMessage[]) => {
      const assistantId = uid();
      const signal = { stopped: false };
      stopRef.current = signal;
      stickToBottom.current = true;
      setMessages([...history, { id: assistantId, role: "assistant", content: "" }]);
      setStreamingId(assistantId);

      const patch = (fn: (m: ChatMessage) => ChatMessage) =>
        setMessages((ms) => ms.map((m) => (m.id === assistantId ? fn(m) : m)));

      let acc = "";
      try {
        await ensureLoaded();
        if (!signal.stopped) {
          const opt = MODELS.find((m) => m.key === modelKeyRef.current) ?? MODELS[0];
          const turns = history.filter((m) => !m.error || m.content).map((m) => ({ role: m.role, content: m.content }));
          for await (const delta of localEngine.stream(opt, turns, signal)) {
            acc += delta;
            const text = cleanOutput(acc);
            patch((m) => ({ ...m, content: text }));
          }
        }
        if (!cleanOutput(acc).trim()) {
          if (signal.stopped) setMessages((ms) => ms.filter((m) => m.id !== assistantId));
          else patch((m) => ({ ...m, error: "The model returned an empty response. Try regenerating." }));
        }
      } catch (err) {
        patch((m) => ({ ...m, error: describeError(err) }));
      } finally {
        if (stopRef.current === signal) stopRef.current = null;
        setStreamingId((id) => (id === assistantId ? null : id));
      }
    },
    [ensureLoaded],
  );

  const send = useCallback(
    (text: string) => {
      const content = text.trim();
      if (!content || busy) return;
      setInput("");
      run([...messages, { id: uid(), role: "user", content }]);
    },
    [busy, messages, run],
  );

  const stop = useCallback(() => {
    if (stopRef.current) stopRef.current.stopped = true;
    localEngine.interrupt();
  }, []);

  const regenerate = useCallback(() => {
    if (busy) return;
    let end = messages.length;
    while (end > 0 && messages[end - 1].role === "assistant") end--;
    if (end === 0) return;
    run(messages.slice(0, end));
  }, [busy, messages, run]);

  const editMessage = useCallback(
    (id: string, content: string) => {
      if (busy) return;
      const idx = messages.findIndex((m) => m.id === id);
      if (idx < 0) return;
      run([...messages.slice(0, idx), { ...messages[idx], content }]);
    },
    [busy, messages, run],
  );

  const setFeedback = useCallback((id: string, value: "up" | "down") => {
    setMessages((ms) => ms.map((m) => (m.id === id ? { ...m, feedback: m.feedback === value ? undefined : value } : m)));
  }, []);

  const reset = useCallback(() => {
    stop();
    setMessages([]);
    setInput("");
    setDrawerOpen(false);
  }, [stop]);

  const changeModel = useCallback(
    (key: string) => {
      setModelKey(key);
      modelKeyRef.current = key;
      writeStorage(STORAGE.model, key);
      setModelModalOpen(false);
      if (stopRef.current) stop();
      // Warm up immediately if weights are already on disk; otherwise wait for the first message.
      if (cached[key]) ensureLoaded().catch(() => {});
      else setLoad({ status: "idle" });
    },
    [cached, ensureLoaded, stop],
  );

  const clearModels = useCallback(async () => {
    setConfirmClear(false);
    stop();
    await clearAllCachedModels();
    if (gpu) await refreshCached(gpu);
  }, [gpu, refreshCached, stop]);

  // ---------------------------------------------------------------- scroll

  useEffect(() => {
    const el = threadRef.current;
    if (el && messages.length > 0 && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const onScroll = () => {
    const el = threadRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottom.current = distance < 80;
    setShowScrollDown(distance > 240);
  };

  const scrollToBottom = () => {
    const el = threadRef.current;
    if (!el) return;
    stickToBottom.current = true;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  };

  // ---------------------------------------------------------------- render

  const lastIsAssistant = messages.length > 0 && messages[messages.length - 1].role === "assistant";

  let status: ReactNode = null;
  if (load.status === "loading") {
    const p = load.progress;
    const pct = Math.round((p?.progress ?? 0) * 100);
    const label =
      p?.phase === "download"
        ? `Downloading ${load.modelName}`
        : p?.phase === "compile"
          ? `Preparing ${load.modelName} for your GPU`
          : `Loading ${load.modelName}`;
    status = (
      <div className="progress-card" role="status">
        <div className="top">
          <span>{label}…</span>
          <span>{pct}%</span>
        </div>
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${pct}%` }} />
        </div>
        <div className="sub">{p?.text || "Starting WebGPU…"}</div>
      </div>
    );
  } else if (busy) {
    status = (
      <button type="button" className="btn btn-neutral" onClick={stop}>
        <StopIcon className="icon-3" style={{ width: 12, height: 12 }} />
        Stop generating
      </button>
    );
  } else if (load.status === "error" && !lastIsAssistant) {
    status = <div className="error-box">{load.error}</div>;
  } else if (lastIsAssistant) {
    status = (
      <button type="button" className="btn btn-neutral" onClick={regenerate}>
        <RefreshIcon className="icon-3" style={{ width: 12, height: 12 }} />
        Try again
      </button>
    );
  }

  // Same rhythm as the Dec 2022 footer, adapted to what this project actually is.
  const footer = (
    <>
      Free Research Preview: {APP_NAME} is optimized for dialogue. Our goal is to make AI systems free and private to
      use, so {option.name} runs entirely in your browser and nothing you type ever leaves your device.
    </>
  );

  const sidebar = (
    <SidebarNav
      theme={theme}
      modelName={option.name}
      onReset={reset}
      onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
      onPickModel={() => {
        setDrawerOpen(false);
        setModelModalOpen(true);
      }}
      onClearModels={() => {
        setDrawerOpen(false);
        setConfirmClear(true);
      }}
    />
  );

  return (
    <div className="app">
      <aside className="sidebar">{sidebar}</aside>

      {drawerOpen && (
        <div className="drawer" role="dialog" aria-modal="true">
          <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)} />
          <div className="drawer-panel">
            <div className="drawer-close">
              <button type="button" aria-label="Close sidebar" onClick={() => setDrawerOpen(false)}>
                <CloseIcon className="icon-6" />
              </button>
            </div>
            {sidebar}
          </div>
        </div>
      )}

      <main className="main">
        <div className="mobile-header">
          <button type="button" aria-label="Open sidebar" onClick={() => setDrawerOpen(true)}>
            <MenuIcon className="icon-6" />
          </button>
          <h1>New Thread</h1>
          <button type="button" aria-label="New thread" onClick={reset}>
            <PlusIcon className="icon-6" />
          </button>
        </div>

        <div className="thread" ref={threadRef} onScroll={onScroll}>
          {messages.length === 0 ? (
            <Landing
              gpu={gpu}
              modelKey={modelKey}
              cached={cached}
              onModelChange={changeModel}
              onExample={(t) => setInput(t)}
            />
          ) : (
            messages.map((m) => (
              <Message
                key={m.id}
                message={m}
                streaming={m.id === streamingId}
                busy={busy}
                onEdit={editMessage}
                onFeedback={setFeedback}
              />
            ))
          )}
          <div className="thread-spacer" />
        </div>

        {showScrollDown && messages.length > 0 && (
          <button type="button" className="scroll-down" aria-label="Scroll to bottom" onClick={scrollToBottom}>
            <ArrowDownIcon className="icon-4" />
          </button>
        )}

        <Composer
          value={input}
          onChange={setInput}
          onSubmit={() => send(input)}
          busy={busy}
          status={status}
          footer={footer}
        />
      </main>

      {modelModalOpen && (
        <div className="modal-backdrop" onClick={() => setModelModalOpen(false)}>
          <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>Choose a model</h3>
            <p>
              Models run locally on your GPU. The first use downloads the weights (sizes shown are approximate GPU
              memory); after that they load from your browser cache.
            </p>
            <ModelList value={modelKey} gpu={gpu} cached={cached} onChange={changeModel} inline />
          </div>
        </div>
      )}

      {confirmClear && (
        <div className="modal-backdrop" onClick={() => setConfirmClear(false)}>
          <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>Clear downloaded models?</h3>
            <p>This deletes every cached model from this browser. You can download them again at any time.</p>
            <div className="modal-actions">
              <button type="button" className="btn btn-neutral" onClick={() => setConfirmClear(false)}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger" onClick={clearModels}>
                Clear models
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
