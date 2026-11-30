import { useEffect, useRef, useState } from "react";
import { MODELS } from "../config";
import { formatSize, modelSizeMB, resolveModelId, type GpuInfo } from "../engine";
import { CheckIcon, ChevronDownIcon } from "./Icons";

const GROUP_LABELS = { latest: "Latest small models", classic: "Classics (2024)" } as const;

interface Props {
  value: string;
  gpu: GpuInfo | null;
  cached: Record<string, boolean>;
  onChange: (key: string) => void;
}

const FALLBACK_GPU: GpuInfo = { supported: true, f16: true };

export function describeModel(key: string, gpu: GpuInfo | null, cached: Record<string, boolean>) {
  const option = MODELS.find((m) => m.key === key) ?? MODELS[0];
  const id = resolveModelId(option, gpu ?? FALLBACK_GPU);
  const size = id ? formatSize(modelSizeMB(id)) : "";
  return { option, id, size, cached: !!cached[key] };
}

/** Styled after the early-2023 "Model" dropdown on the empty thread screen. */
export function ModelSelect({ value, gpu, cached, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = describeModel(value, gpu, cached);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="model-select" ref={ref}>
      <button
        type="button"
        className="model-select-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="label">Model</span>
        <span className="value">
          {current.option.name}
          {current.size && <span style={{ color: "var(--gray-500)" }}>&nbsp;· {current.size}</span>}
        </span>
        <span className="chevron">
          <ChevronDownIcon className="icon-4" />
        </span>
      </button>
      {open && (
        <ModelList
          value={value}
          gpu={gpu}
          cached={cached}
          onChange={(k) => {
            onChange(k);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

export function ModelList({ value, gpu, cached, onChange, inline }: Props & { inline?: boolean }) {
  return (
    <ul className={`model-menu${inline ? " inline" : ""}`} role="listbox">
      {MODELS.map((m, i) => {
        const d = describeModel(m.key, gpu, cached);
        const unavailable = !d.id;
        const header = i === 0 || MODELS[i - 1].group !== m.group ? GROUP_LABELS[m.group] : null;
        return (
          <li key={m.key}>
            {header && (
              <div className="model-group" role="presentation">
                {header}
              </div>
            )}
            <button
              type="button"
              role="option"
              aria-selected={m.key === value}
              className={`model-option${m.key === value ? " active" : ""}`}
              disabled={unavailable}
              onClick={() => onChange(m.key)}
            >
              <span>{m.name}</span>
              <span className="meta">
                {unavailable ? "Needs shader-f16 GPU support" : m.blurb}
                {d.size && ` · ${d.size}`}
                {d.cached && <span className="cached"> · downloaded</span>}
              </span>
              {m.key === value && (
                <span className="tick">
                  <CheckIcon className="icon-4" />
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
