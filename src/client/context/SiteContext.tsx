import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { ReactNode } from "react";
import { useLocation } from "react-router-dom";
import type { MeResponse, PublicConfig } from "../../shared/types";
import { ApiClientError, apiGet, setDevEmail } from "../lib/api";

interface SiteContextValue {
  config: PublicConfig | null;
  me: MeResponse | null;
  loading: boolean;
  error: Error | null;
  refreshMe: () => Promise<void>;
  switchDevIdentity: (email: string | null) => void;
}

const SiteContext = createContext<SiteContextValue | null>(null);

function isStudioPath(pathname: string): boolean {
  return (
    pathname === "/review" ||
    pathname.startsWith("/review/") ||
    pathname === "/admin" ||
    pathname.startsWith("/admin/")
  );
}

async function fetchMe(studioMode: boolean): Promise<MeResponse> {
  if (!studioMode) return apiGet<MeResponse>("/api/me");
  try {
    // Under /api/review/*, Cloudflare Access authenticates the request and
    // injects the signed assertion header. This is what boots the studio SPA.
    return await apiGet<MeResponse>("/api/review/me");
  } catch (error) {
    // If Access is not wired up (for example a self-hosted local preview
    // without the dev bypass), fall back to the public guest probe so the page
    // can render an explanatory access gate instead of a generic crash.
    if (error instanceof ApiClientError && error.status === 401) {
      return apiGet<MeResponse>("/api/me");
    }
    throw error;
  }
}

export function SiteProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const studio = isStudioPath(location.pathname);
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [meLoading, setMeLoading] = useState(true);
  // Config and identity are independent requests: a successful /api/me must
  // never erase a config failure that the upload form needs to surface.
  const [configError, setConfigError] = useState<Error | null>(null);
  const [meError, setMeError] = useState<Error | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiGet<PublicConfig>("/api/config")
      .then((payload) => {
        if (cancelled) return;
        setConfig(payload);
        setConfigError(null);
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        setConfigError(reason instanceof Error ? reason : new Error("站点配置载入失败"));
      })
      .finally(() => {
        if (!cancelled) setConfigLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setMeLoading(true);
    setMeError(null);
    fetchMe(studio)
      .then((payload) => {
        if (cancelled) return;
        setMe(payload);
        setMeError(null);
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        setMeError(reason instanceof Error ? reason : new Error("身份信息载入失败"));
      })
      .finally(() => {
        if (!cancelled) setMeLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [studio]);

  const refreshMe = useCallback(async () => {
    try {
      setMe(await fetchMe(isStudioPath(window.location.pathname)));
      setMeError(null);
    } catch {
      // Preserve the last known identity; studio pages surface their own errors.
    }
  }, []);

  const switchDevIdentity = useCallback((email: string | null) => {
    setDevEmail(email);
    window.location.reload();
  }, []);

  const value = useMemo<SiteContextValue>(
    () => ({
      config,
      me,
      loading: configLoading || meLoading,
      error: configError ?? meError,
      refreshMe,
      switchDevIdentity,
    }),
    [config, me, configLoading, meLoading, configError, meError, refreshMe, switchDevIdentity],
  );

  return <SiteContext.Provider value={value}>{children}</SiteContext.Provider>;
}

export function useSite(): SiteContextValue {
  const context = useContext(SiteContext);
  if (!context) throw new Error("useSite must be used inside SiteProvider");
  return context;
}
