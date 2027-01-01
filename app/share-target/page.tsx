"use client";

import React, { useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";

function ShareTargetRedirect() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const title = (searchParams.get("title") || "").trim();
    const text = (searchParams.get("text") || "").trim();
    const url = (searchParams.get("url") || "").trim();

    const params = new URLSearchParams();
    params.set("quickIdea", "1");
    if (title) params.set("shareTitle", title);
    if (text) params.set("shareText", text);
    if (url) params.set("shareUrl", url);

    router.replace(`/tracker?${params.toString()}`);
  }, [router, searchParams]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-3 px-4 text-center">
      <Loader2 className="w-6 h-6 animate-spin text-primary" />
      <p className="text-xs font-mono text-muted-foreground">
        Opening Idea Bank...
      </p>
    </div>
  );
}

export default function ShareTargetPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex flex-col items-center justify-center gap-3 px-4 text-center">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
          <p className="text-xs font-mono text-muted-foreground">
            Opening Idea Bank...
          </p>
        </div>
      }
    >
      <ShareTargetRedirect />
    </Suspense>
  );
}
