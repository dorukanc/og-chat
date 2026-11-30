import { memo, useRef, useState, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import { CheckIcon, ClipboardIcon } from "./Icons";

function CodeBlock({ language, children }: { language: string; children: ReactNode }) {
  const ref = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    const text = ref.current?.innerText ?? "";
    try {
      await navigator.clipboard.writeText(text.replace(/▋$/, ""));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked */
    }
  };

  return (
    <div className="code-block">
      <div className="code-header">
        {/* The launch UI showed no language label; keep it for screen readers. */}
        <span className="sr-only">{language}</span>
        <button type="button" onClick={copy}>
          {copied ? <CheckIcon className="icon-4" /> : <ClipboardIcon className="icon-4" />}
          {copied ? "Copied!" : "Copy code"}
        </button>
      </div>
      <pre ref={ref}>{children}</pre>
    </div>
  );
}

const components: Components = {
  pre({ node, children }) {
    const code = node?.children[0];
    const classes = code && code.type === "element" ? (code.properties.className as string[] | undefined) : undefined;
    const lang = classes?.find((c) => c.startsWith("language-"))?.slice("language-".length) ?? "";
    return <CodeBlock language={lang}>{children}</CodeBlock>;
  },
  a({ children, href }) {
    return (
      <a href={href} target="_blank" rel="noreferrer noopener">
        {children}
      </a>
    );
  },
};

function MarkdownImpl({ content, streaming }: { content: string; streaming: boolean }) {
  return (
    <div className={`markdown${streaming ? " result-streaming" : ""}`}>
      {content ? (
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          rehypePlugins={[[rehypeHighlight, { detect: true, ignoreMissing: true }]]}
          components={components}
        >
          {content}
        </ReactMarkdown>
      ) : (
        <p />
      )}
    </div>
  );
}

export const Markdown = memo(MarkdownImpl);
