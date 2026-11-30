import { REPO_URL } from "../config";
import { CpuIcon, ExternalLinkIcon, GitHubIcon, MoonIcon, RefreshIcon, SunIcon, TrashIcon } from "./Icons";

interface Props {
  theme: "light" | "dark";
  modelName: string;
  onReset: () => void;
  onToggleTheme: () => void;
  onPickModel: () => void;
  onClearModels: () => void;
}

/**
 * Mirrors the launch-week sidebar: Reset Thread, Dark Mode, OpenAI Discord,
 * Learn More, Log out. Discord became "Star on GitHub", and Log out (there is no
 * account) became the model controls.
 */
export function SidebarNav({ theme, modelName, onReset, onToggleTheme, onPickModel, onClearModels }: Props) {
  return (
    <nav>
      <button type="button" className="side-link" onClick={onReset}>
        <RefreshIcon className="icon-4" />
        Reset Thread
      </button>
      <button type="button" className="side-link" onClick={onToggleTheme}>
        {theme === "dark" ? <SunIcon className="icon-4" /> : <MoonIcon className="icon-4" />}
        {theme === "dark" ? "Light Mode" : "Dark Mode"}
      </button>
      <a className="side-link" href={REPO_URL} target="_blank" rel="noreferrer noopener">
        <GitHubIcon className="icon-4" />
        Star on GitHub
      </a>
      <a className="side-link" href={`${REPO_URL}#readme`} target="_blank" rel="noreferrer noopener">
        <ExternalLinkIcon className="icon-4" />
        Learn More
      </a>
      <button type="button" className="side-link" onClick={onPickModel}>
        <CpuIcon className="icon-4" />
        <span className="grow">{modelName}</span>
        <span className="hint">Change</span>
      </button>
      <button type="button" className="side-link" onClick={onClearModels}>
        <TrashIcon className="icon-4" />
        Clear downloaded models
      </button>
    </nav>
  );
}
