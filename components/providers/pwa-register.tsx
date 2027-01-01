"use client";

import { useEffect } from "react";

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

declare global {
  interface Window {
    __contentPipeInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

export function isRunningStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function getDeferredInstallPrompt(): BeforeInstallPromptEvent | null {
  if (typeof window === "undefined") return null;
  return window.__contentPipeInstallPrompt ?? null;
}

export async function triggerPwaInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const deferred = getDeferredInstallPrompt();
  if (!deferred) return "unavailable";
  try {
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    if (outcome === "accepted") {
      window.__contentPipeInstallPrompt = null;
      window.dispatchEvent(new CustomEvent("contentpipe:pwa-install-change", { detail: { available: false } }));
    }
    return outcome;
  } catch {
    return "dismissed";
  }
}

export function PwaRegister() {
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      window.__contentPipeInstallPrompt = e as BeforeInstallPromptEvent;
      window.dispatchEvent(
        new CustomEvent("contentpipe:pwa-install-change", { detail: { available: true } })
      );
    };

    const handleAppInstalled = () => {
      window.__contentPipeInstallPrompt = null;
      window.dispatchEvent(
        new CustomEvent("contentpipe:pwa-install-change", { detail: { available: false } })
      );
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    let cleanupLoad: (() => void) | undefined;
    if ("serviceWorker" in navigator) {
      const register = () => {
        navigator.serviceWorker
          .register("/sw.js", { scope: "/", updateViaCache: "none" })
          .catch(() => {
            // Silently ignore registration issues (e.g., restricted browser contexts)
          });
      };

      if (document.readyState === "complete") {
        register();
      } else {
        window.addEventListener("load", register);
        cleanupLoad = () => window.removeEventListener("load", register);
      }
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
      cleanupLoad?.();
    };
  }, []);

  return null;
}
