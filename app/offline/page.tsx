"use client";

import React, { useEffect } from "react";
import { Clapperboard, WifiOff, RefreshCw } from "lucide-react";

export default function OfflinePage() {
  useEffect(() => {
    const handleOnline = () => {
      window.location.reload();
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, []);

  return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-md glass-floating rounded-3xl border border-border p-8 text-center space-y-5 shadow-2xl">
        <div className="relative mx-auto w-14 h-14">
          <div className="w-14 h-14 rounded-2xl bg-primary/15 border border-primary/30 flex items-center justify-center text-primary">
            <Clapperboard className="w-7 h-7" />
          </div>
          <div className="w-6 h-6 rounded-full bg-rose-500 text-white border-2 border-background flex items-center justify-center absolute -bottom-1 -right-1">
            <WifiOff className="w-3 h-3" />
          </div>
        </div>

        <div className="space-y-1.5">
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            You&apos;re Offline
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            ContentPipe needs an internet connection to sync your scripts,
            tracker schedule, and Google Drive assets. We&apos;ll reconnect
            automatically as soon as you&apos;re back online.
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.location.reload()}
          className="w-full h-11 px-4 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Retry Connection</span>
        </button>

        <p className="text-[11px] font-mono text-muted-foreground/80">
          ContentPipe • Creator Production Hub
        </p>
      </div>
    </main>
  );
}
