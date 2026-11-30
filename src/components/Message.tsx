import { memo, useEffect, useRef, useState } from "react";
import { Markdown } from "./Markdown";
import { EditIcon, LogoMark, ThumbsDownIcon, ThumbsUpIcon, UserIcon } from "./Icons";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  error?: string;
  feedback?: "up" | "down";
}

interface Props {
  message: ChatMessage;
  streaming: boolean;
  busy: boolean;
  onEdit: (id: string, content: string) => void;
  onFeedback: (id: string, value: "up" | "down") => void;
}

function MessageImpl({ message, streaming, busy, onEdit, onFeedback }: Props) {
  const isUser = message.role === "user";
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const editRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = editRef.current;
    if (!editing || !el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [editing, draft]);

  useEffect(() => {
    if (editing) editRef.current?.focus();
  }, [editing]);

  return (
    <div className={`row ${message.role}`}>
      <div className="row-inner">
        <div className="avatar-col">
          {isUser ? (
            <div className="avatar user">
              <UserIcon />
            </div>
          ) : (
            <div className="avatar bot">
              <LogoMark />
            </div>
          )}
        </div>

        <div className="body-col">
          {isUser && editing ? (
            <div className="edit-box">
              <textarea
                ref={editRef}
                value={draft}
                rows={1}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setEditing(false);
                }}
              />
              <div className="edit-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!draft.trim()}
                  onClick={() => {
                    setEditing(false);
                    onEdit(message.id, draft.trim());
                  }}
                >
                  Save &amp; Submit
                </button>
                <button
                  type="button"
                  className="btn btn-neutral"
                  onClick={() => {
                    setDraft(message.content);
                    setEditing(false);
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : isUser ? (
            <div className="user-text">{message.content}</div>
          ) : message.error && !message.content ? (
            <div className="error-box">{message.error}</div>
          ) : (
            <>
              <Markdown content={message.content} streaming={streaming} />
              {message.error && <div className="error-box">{message.error}</div>}
            </>
          )}

          {!editing && (
            <div className="msg-actions">
              {isUser ? (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Edit message"
                  disabled={busy}
                  onClick={() => {
                    setDraft(message.content);
                    setEditing(true);
                  }}
                >
                  <EditIcon className="icon-4" />
                </button>
              ) : (
                !streaming && (
                  <>
                    <button
                      type="button"
                      className={`icon-btn${message.feedback === "up" ? " active" : ""}`}
                      aria-label="Good response"
                      onClick={() => onFeedback(message.id, "up")}
                    >
                      <ThumbsUpIcon className="icon-4" />
                    </button>
                    <button
                      type="button"
                      className={`icon-btn${message.feedback === "down" ? " active" : ""}`}
                      aria-label="Bad response"
                      onClick={() => onFeedback(message.id, "down")}
                    >
                      <ThumbsDownIcon className="icon-4" />
                    </button>
                  </>
                )
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export const Message = memo(MessageImpl);
