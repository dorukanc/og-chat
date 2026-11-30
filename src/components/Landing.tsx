import { APP_NAME, CAPABILITIES, EXAMPLES, LIMITATIONS } from "../config";
import type { GpuInfo } from "../engine";
import { AlertIcon, SunIcon, ZapIcon } from "./Icons";
import { ModelSelect } from "./ModelSelect";

interface Props {
  gpu: GpuInfo | null;
  modelKey: string;
  cached: Record<string, boolean>;
  onModelChange: (key: string) => void;
  onExample: (text: string) => void;
}

export function Landing({ gpu, modelKey, cached, onModelChange, onExample }: Props) {
  return (
    <div className="landing">
      <div className="landing-top">
        <ModelSelect value={modelKey} gpu={gpu} cached={cached} onChange={onModelChange} />
      </div>
      {gpu && !gpu.supported && (
        <div className="error-box" style={{ marginTop: "1rem" }}>
          {gpu.reason}
        </div>
      )}
      <h1>{APP_NAME}</h1>
      <div className="landing-cols">
        <div className="landing-col">
          <h2>
            <SunIcon className="icon-6" />
            Examples
          </h2>
          <ul>
            {EXAMPLES.map((e) => (
              <li key={e}>
                <button type="button" className="landing-card" onClick={() => onExample(e)}>
                  "{e}" →
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="landing-col">
          <h2>
            <ZapIcon className="icon-6" />
            Capabilities
          </h2>
          <ul>
            {CAPABILITIES.map((c) => (
              <li key={c} className="landing-card">
                {c}
              </li>
            ))}
          </ul>
        </div>
        <div className="landing-col">
          <h2>
            <AlertIcon className="icon-6" />
            Limitations
          </h2>
          <ul>
            {LIMITATIONS.map((l) => (
              <li key={l} className="landing-card">
                {l}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
