"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import { Lightbulb } from "lucide-react";
import {
  IdeaBankModal,
  IdeaBankItem,
  BrandOption,
  ContentSeriesOption,
} from "@/components/ideas/idea-bank-modal";

export function IdeaBankFab() {
  const { data: session, status } = useSession();
  const pathname = usePathname();

  const isCreator =
    status === "authenticated" && session?.user?.role === "creator";

  const [isOpen, setIsOpen] = useState(false);
  const [ideas, setIdeas] = useState<IdeaBankItem[]>([]);
  const [brands, setBrands] = useState<BrandOption[]>([]);
  const [contentTypes, setContentTypes] = useState<ContentSeriesOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [initialQuickDraft, setInitialQuickDraft] = useState<{
    title: string;
    excerpt: string;
    nonce: number;
  } | null>(null);

  const [isQueryFullscreen, setIsQueryFullscreen] = useState(false);

  // Sync URL ?fullscreen=true without requiring a Suspense boundary in RootLayout
  useEffect(() => {
    const syncFullscreenParam = () => {
      if (typeof window === "undefined") return;
      const params = new URLSearchParams(window.location.search);
      setIsQueryFullscreen(params.get("fullscreen") === "true");
    };
    syncFullscreenParam();
    window.addEventListener("popstate", syncFullscreenParam);
    return () => window.removeEventListener("popstate", syncFullscreenParam);
  }, [pathname]);

  const fetchIdeasOnly = useCallback(async () => {
    if (!isCreator) return;
    try {
      const ideasRes = await fetch("/api/ideas?all=true");
      if (ideasRes.ok) {
        const ideasData = await ideasRes.json();
        setIdeas(Array.isArray(ideasData) ? ideasData : []);
      }
    } catch (err) {
      console.error("Error loading Idea Bank badge count:", err);
    }
  }, [isCreator]);

  const fetchIdeasAndMeta = useCallback(async () => {
    if (!isCreator) return;
    setLoading(true);
    try {
      const [ideasRes, brandsRes, typesRes] = await Promise.all([
        fetch("/api/ideas?all=true"),
        fetch("/api/settings/brands"),
        fetch("/api/settings/content-types"),
      ]);

      if (ideasRes.ok) {
        const ideasData = await ideasRes.json();
        setIdeas(Array.isArray(ideasData) ? ideasData : []);
      }
      if (brandsRes.ok) {
        const brandsData = await brandsRes.json();
        setBrands(Array.isArray(brandsData) ? brandsData : []);
      }
      if (typesRes.ok) {
        const typesData = await typesRes.json();
        setContentTypes(Array.isArray(typesData) ? typesData : []);
      }
    } catch (err) {
      console.error("Error loading Idea Bank metadata:", err);
    } finally {
      setLoading(false);
    }
  }, [isCreator]);

  // Defer lightweight badge fetch slightly so active page API calls get priority
  useEffect(() => {
    if (!isCreator) return;
    const timer = setTimeout(() => {
      fetchIdeasOnly();
    }, 800);
    return () => clearTimeout(timer);
  }, [isCreator, fetchIdeasOnly]);

  // Load full Brands & Content Series options only when Idea Bank modal opens
  useEffect(() => {
    if (isOpen && isCreator) {
      fetchIdeasAndMeta();
    }
  }, [isOpen, isCreator, fetchIdeasAndMeta]);

  useEffect(() => {
    if (!isCreator) return;
    const handleIdeasUpdated = () => {
      fetchIdeasAndMeta();
    };
    window.addEventListener("contentpipe:ideas-updated", handleIdeasUpdated);
    return () =>
      window.removeEventListener("contentpipe:ideas-updated", handleIdeasUpdated);
  }, [isCreator, fetchIdeasAndMeta]);

  // Global Alt + I keyboard shortcut
  useEffect(() => {
    if (!isCreator) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "i") {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isCreator]);

  const hasMissingDetails = useMemo(
    () => ideas.some((i) => !i.brand_id || !i.content_type_id),
    [ideas]
  );

  // Broadcast Idea Bank count & missing-details state for mobile bottom nav + listen for open triggers
  useEffect(() => {
    if (!isCreator) return;

    const broadcastState = () => {
      window.dispatchEvent(
        new CustomEvent("contentpipe:idea-bank-state", {
          detail: { count: ideas.length, hasMissingDetails },
        })
      );
    };

    const handleOpenEvent = () => {
      setIsOpen(true);
    };

    broadcastState();
    window.addEventListener("contentpipe:open-idea-bank", handleOpenEvent);
    window.addEventListener("contentpipe:request-idea-bank-state", broadcastState);
    return () => {
      window.removeEventListener("contentpipe:open-idea-bank", handleOpenEvent);
      window.removeEventListener("contentpipe:request-idea-bank-state", broadcastState);
    };
  }, [isCreator, ideas.length, hasMissingDetails]);

  // Handle Home Screen "+ Quick Idea" shortcut and Android Share Sheet pre-fill params
  useEffect(() => {
    if (!isCreator || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const hasQuickIdea = params.get("quickIdea") === "1";
    const shareTitle = (params.get("shareTitle") || "").trim();
    const shareText = (params.get("shareText") || "").trim();
    const shareUrl = (params.get("shareUrl") || "").trim();

    if (!hasQuickIdea && !shareTitle && !shareText && !shareUrl) {
      return;
    }

    let derivedTitle = shareTitle;
    if (!derivedTitle && shareText) {
      const firstLine = shareText.split(/\r?\n/)[0]?.trim() || "";
      if (firstLine && firstLine !== shareUrl && firstLine.length <= 120) {
        derivedTitle = firstLine;
      }
    }
    if (!derivedTitle && shareUrl) {
      try {
        const parsed = new URL(shareUrl);
        derivedTitle = `Shared link (${parsed.hostname.replace(/^www\./, "")})`;
      } catch {
        derivedTitle = "";
      }
    }

    const excerptParts: string[] = [];
    if (shareText) {
      excerptParts.push(shareText);
    }
    if (shareUrl && !shareText.includes(shareUrl)) {
      excerptParts.push(shareUrl);
    }

    setInitialQuickDraft({
      title: derivedTitle,
      excerpt: excerptParts.join("\n"),
      nonce: Date.now(),
    });
    setIsOpen(true);

    params.delete("quickIdea");
    params.delete("shareTitle");
    params.delete("shareText");
    params.delete("shareUrl");
    const nextSearch = params.toString();
    const cleanedUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
    window.history.replaceState(null, "", cleanedUrl);
  }, [isCreator, pathname]);

  const isHiddenRoute =
    pathname === "/" ||
    pathname === "/privacy" ||
    pathname === "/terms" ||
    pathname === "/unauthorized" ||
    pathname === "/offline" ||
    pathname === "/share-target";
  if (!isCreator || isHiddenRoute || isQueryFullscreen) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="hidden md:flex fixed bottom-5 right-5 z-40 glass-floating rounded-full shadow-lg hover:scale-105 transition-all px-4 py-2.5 items-center gap-2 border border-border cursor-pointer group"
        title="Open Idea Bank (Alt + I)"
        aria-label="Open Idea Bank"
      >
        <span className="relative flex items-center justify-center text-amber-500">
          <Lightbulb className="w-4 h-4" />
          {hasMissingDetails && (
            <span
              className="w-2 h-2 rounded-full bg-amber-500 ring-2 ring-background absolute -top-1 -right-1"
              title="Some ideas are missing Brand or Content Pipe"
            />
          )}
        </span>
        <span className="text-xs font-bold tracking-tight text-foreground">
          Idea Bank
        </span>
        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-primary/15 text-primary border border-primary/25 leading-none">
          {ideas.length}
        </span>
      </button>

      <IdeaBankModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        ideas={ideas}
        loading={loading}
        brands={brands}
        contentTypes={contentTypes}
        onRefreshIdeas={fetchIdeasAndMeta}
        onIdeaCreated={(created) => {
          setIdeas((prev) => [created, ...prev]);
        }}
        onIdeaUpdated={(updated) => {
          setIdeas((prev) =>
            prev.map((item) => (item.id === updated.id ? updated : item))
          );
        }}
        onIdeaDeleted={(deletedId) => {
          setIdeas((prev) => prev.filter((item) => item.id !== deletedId));
        }}
        initialQuickDraft={initialQuickDraft}
        onConsumeQuickDraft={() => setInitialQuickDraft(null)}
      />
    </>
  );
}
