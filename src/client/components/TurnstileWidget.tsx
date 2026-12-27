import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { AlertTriangle, RotateCcw, ShieldCheck } from "lucide-react";
import { loadTurnstileScript } from "../lib/turnstile";

interface TurnstileRenderOptions {
  sitekey: string;
  action: string;
  theme: "dark" | "light" | "auto";
  language?: string;
  callback: (token: string) => void;
  "expired-callback"?: () => void;
  "timeout-callback"?: () => void;
  "error-callback"?: (code?: string) => boolean | void;
  "unsupported-callback"?: () => void;
  retry?: "auto" | "never";
  "refresh-expired"?: "auto" | "manual" | "never";
}

interface TurnstileApi {
  render(container: HTMLElement, options: TurnstileRenderOptions): string;
  reset(widgetId?: string): void;
  remove(widgetId?: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

export interface TurnstileHandle {
  reset: () => void;
}

interface TurnstileWidgetProps {
  siteKey: string;
  bypass: boolean;
  action?: string;
  onTokenChange: (token: string | null) => void;
}

/**
 * Explicitly rendered Cloudflare Turnstile widget (Managed mode, action=upload).
 * The token is held in component state by the parent and never persisted.
 * In loopback development, a Worker-gated bypass renders a clearly marked local
 * verification card instead. Production responses never enable that bypass.
 */
export const TurnstileWidget = forwardRef<TurnstileHandle, TurnstileWidgetProps>(
  function TurnstileWidget({ siteKey, bypass, action = "upload", onTokenChange }, ref) {
    const containerRef = useRef<HTMLDivElement>(null);
    const widgetIdRef = useRef<string | null>(null);
    const onTokenChangeRef = useRef(onTokenChange);
    const [error, setError] = useState<string | null>(null);
    const [retryNonce, setRetryNonce] = useState(0);
    const [ready, setReady] = useState(false);
    onTokenChangeRef.current = onTokenChange;

    useImperativeHandle(ref, () => ({
      reset() {
        onTokenChangeRef.current(null);
        if (bypass) return;
        setError(null);
        if (widgetIdRef.current && window.turnstile) {
          try {
            window.turnstile.reset(widgetIdRef.current);
          } catch {
            // A subsequent render attempt can recover if the widget was removed.
          }
        }
      },
    }));

    useEffect(() => {
      if (bypass) {
        onTokenChangeRef.current(null);
      }
    }, [bypass]);

    useEffect(() => {
      if (bypass) return;
      if (!siteKey) {
        setError("Turnstile Site Key 尚未配置，当前无法进行人机验证。");
        return;
      }
      let cancelled = false;
      let pollTimer: number | undefined;
      let attempts = 0;
      setError(null);
      setReady(false);

      const mount = () => {
        if (cancelled) return;
        const container = containerRef.current;
        const turnstile = window.turnstile;
        if (!container) return;
        if (!turnstile) {
          attempts += 1;
          if (attempts > 80) {
            setError("人机验证组件加载超时，请检查网络后重试。");
            return;
          }
          pollTimer = window.setTimeout(mount, 150);
          return;
        }
        try {
          container.innerHTML = "";
          const widgetId = turnstile.render(container, {
            sitekey: siteKey,
            action,
            theme: "dark",
            language: "zh-cn",
            retry: "auto",
            "refresh-expired": "auto",
            callback: (token: string) => {
              setError(null);
              onTokenChangeRef.current(token);
            },
            "expired-callback": () => onTokenChangeRef.current(null),
            "timeout-callback": () => onTokenChangeRef.current(null),
            "error-callback": () => {
              onTokenChangeRef.current(null);
              setError("人机验证组件出错，请点击重试。");
              return true;
            },
            "unsupported-callback": () => {
              onTokenChangeRef.current(null);
              setError("当前浏览器无法运行人机验证组件，请更换或更新浏览器。");
            },
          });
          widgetIdRef.current = widgetId;
          setReady(true);
        } catch {
          setError("人机验证组件初始化失败，请点击重试。");
        }
      };

      // Load the challenge script on demand; it is not part of public pages.
      void loadTurnstileScript()
        .then(() => {
          if (!cancelled) mount();
        })
        .catch(() => {
          if (!cancelled) setError("人机验证组件加载失败，请检查网络后重试。");
        });
      return () => {
        cancelled = true;
        if (pollTimer) window.clearTimeout(pollTimer);
        const id = widgetIdRef.current;
        widgetIdRef.current = null;
        if (id && window.turnstile) {
          try {
            window.turnstile.remove(id);
          } catch {
            // Widget may already be gone after a script reload.
          }
        }
      };
    }, [action, bypass, retryNonce, siteKey]);

    if (bypass) {
      return (
        <div className="turnstile-dev" role="note">
          <span className="turnstile-dev__icon" aria-hidden="true">
            <ShieldCheck size={20} />
          </span>
          <div>
            <strong>本地开发 · 人机验证已豁免</strong>
            <p>仅 localhost / 127.0.0.1 且 DEVELOPMENT 开关开启时生效；线上必须通过 Turnstile Siteverify。</p>
          </div>
        </div>
      );
    }

    return (
      <div className="turnstile-shell">
        <div
          ref={containerRef}
          className="turnstile-widget"
          aria-label="Cloudflare Turnstile 人机验证"
        />
        {!ready && !error && (
          <p className="turnstile-status" role="status">
            正在载入 Cloudflare 人机验证…
          </p>
        )}
        {error && (
          <div className="turnstile-error" role="alert">
            <AlertTriangle size={16} aria-hidden="true" />
            <span>{error}</span>
            {siteKey && (
              <button
                type="button"
                className="turnstile-retry"
                onClick={() => setRetryNonce((value) => value + 1)}
              >
                <RotateCcw size={13} aria-hidden="true" />
                重试
              </button>
            )}
          </div>
        )}
      </div>
    );
  },
);
