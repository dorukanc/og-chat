import { useEffect, useRef, type ReactNode } from "react";
import { SendIcon } from "./Icons";

interface Props {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  busy: boolean;
  status: ReactNode;
  footer: ReactNode;
}

export function Composer({ value, onChange, onSubmit, busy, status, footer }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);

  // Auto-grow up to 200px, then scroll — like the original.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "24px";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
    el.style.overflowY = el.scrollHeight > 200 ? "auto" : "hidden";
  }, [value]);

  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) ref.current?.focus();
  }, []);

  const canSend = !busy && value.trim().length > 0;

  return (
    <div className="composer">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (canSend) onSubmit();
        }}
      >
        <div className="composer-status">{status}</div>
        <div className="input-box">
          <textarea
            ref={ref}
            rows={1}
            value={value}
            tabIndex={0}
            placeholder=""
            aria-label="Message"
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (canSend) onSubmit();
              }
            }}
          />
          <button type="submit" className="send-btn" disabled={!canSend} aria-label="Send message">
            {busy ? (
              <span className="dots">
                <span>·</span>
                <span>·</span>
                <span>·</span>
              </span>
            ) : (
              <SendIcon className="icon-4" />
            )}
          </button>
        </div>
      </form>
      <div className="footer-note">{footer}</div>
    </div>
  );
}
