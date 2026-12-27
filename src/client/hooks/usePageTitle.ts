import { useEffect } from "react";

export function usePageTitle(title: string, description?: string): void {
  useEffect(() => {
    document.title = title ? `${title} — Terra Lens` : "Terra Lens — 大地无言，影像作证";
    if (description) {
      const meta = document.querySelector('meta[name="description"]');
      if (meta) meta.setAttribute("content", description);
    }
  }, [title, description]);
}
