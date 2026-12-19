"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Save,
  Loader2,
  Check,
  RotateCcw,
  Eye,
  EyeOff,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  CaseUpper,
  Sun,
  Moon,
  NotebookPen,
  Sparkles,
  AlertTriangle,
  Tags,
} from "lucide-react";
import {
  DEFAULT_TAG_STYLE_DARK,
  DEFAULT_TELEPROMPTER_CONFIG,
  TAG_COLOR_SWATCHES,
  TeleprompterBorderStyle,
  TeleprompterConfig,
  TeleprompterTagDefinition,
  TeleprompterTagStyle,
  buildTeleprompterTagCss,
  deriveAutoLightStyle,
  normalizeTeleprompterConfig,
} from "@/lib/teleprompter-config";
import { applyDynamicTagsToHtml } from "@/lib/notes-utils";
import {
  getSessionCache,
  hydrateSessionCacheFromStorage,
  setSessionCache,
} from "@/lib/session-cache";

const TELEPROMPTER_CACHE_KEY = "settings:teleprompter";

type PreviewMode = "dark" | "light" | "editor";

export function TeleprompterTab() {
  const initialCache = getSessionCache<TeleprompterConfig>(TELEPROMPTER_CACHE_KEY);

  const [loading, setLoading] = useState(!initialCache);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [config, setConfig] = useState<TeleprompterConfig>(
    initialCache ? normalizeTeleprompterConfig(initialCache) : DEFAULT_TELEPROMPTER_CONFIG
  );
  const [savedSnapshot, setSavedSnapshot] = useState<string>(
    JSON.stringify(
      initialCache ? normalizeTeleprompterConfig(initialCache) : DEFAULT_TELEPROMPTER_CONFIG
    )
  );

  const [selectedTagId, setSelectedTagId] = useState<string>(
    (initialCache?.tags?.[0]?.id || DEFAULT_TELEPROMPTER_CONFIG.tags[0].id)
  );
  const [editingSurface, setEditingSurface] = useState<"dark" | "light">("dark");
  const [previewMode, setPreviewMode] = useState<PreviewMode>("dark");

  useEffect(() => {
    async function loadConfig(silent = false) {
      try {
        if (!silent) setLoading(true);
        setError(null);
        const res = await fetch("/api/settings/teleprompter", { cache: "no-store" });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          if (!silent) setError(data.error || "Failed to load teleprompter configuration.");
          return;
        }
        const data = normalizeTeleprompterConfig(await res.json());
        setConfig(data);
        setSavedSnapshot(JSON.stringify(data));
        setSessionCache(TELEPROMPTER_CACHE_KEY, data);
        if (data.tags.length > 0) {
          setSelectedTagId((prev) =>
            data.tags.some((t) => t.id === prev) ? prev : data.tags[0].id
          );
        }
      } catch (err) {
        console.error("Failed to fetch teleprompter config:", err);
        if (!silent) setError("Network error loading teleprompter configuration.");
      } finally {
        if (!silent) setLoading(false);
      }
    }

    const cached =
      getSessionCache<TeleprompterConfig>(TELEPROMPTER_CACHE_KEY) ||
      hydrateSessionCacheFromStorage<TeleprompterConfig>(TELEPROMPTER_CACHE_KEY);
    if (cached) {
      const normalized = normalizeTeleprompterConfig(cached);
      setConfig(normalized);
      setSavedSnapshot(JSON.stringify(normalized));
      if (normalized.tags.length > 0) {
        setSelectedTagId(normalized.tags[0].id);
      }
      setLoading(false);
      loadConfig(true);
    } else {
      loadConfig(false);
    }
  }, []);

  const selectedTag = useMemo(
    () => config.tags.find((t) => t.id === selectedTagId) || config.tags[0] || null,
    [config.tags, selectedTagId]
  );

  const isDirty = useMemo(
    () => JSON.stringify(config) !== savedSnapshot,
    [config, savedSnapshot]
  );

  const updateTag = (tagId: string, updater: (t: TeleprompterTagDefinition) => TeleprompterTagDefinition) => {
    setConfig((prev) => ({
      ...prev,
      tags: prev.tags.map((t) => (t.id === tagId ? updater(t) : t)),
    }));
  };

  const updateActiveStyle = (partial: Partial<TeleprompterTagStyle>) => {
    if (!selectedTag) return;
    updateTag(selectedTag.id, (t) => {
      if (editingSurface === "dark") {
        return { ...t, darkStyle: { ...t.darkStyle, ...partial } };
      }
      const baseLight = t.lightStyle || deriveAutoLightStyle(t.darkStyle);
      return {
        ...t,
        useLightOverride: true,
        lightStyle: { ...baseLight, ...partial },
      };
    });
  };

  const handleAddTag = () => {
    const newId = `tag_${Date.now()}`;
    const accent = TAG_COLOR_SWATCHES[config.tags.length % TAG_COLOR_SWATCHES.length];
    const newTag: TeleprompterTagDefinition = {
      id: newId,
      name: `Custom Tag ${config.tags.length + 1}`,
      startTag: "[CUE]",
      endTag: "[/CUE]",
      caseSensitive: false,
      enabled: true,
      darkStyle: {
        ...DEFAULT_TAG_STYLE_DARK,
        highlightColor: accent === "#ffffff" || accent === "#0f172a" ? "#a855f7" : accent,
        borderColor: accent === "#ffffff" || accent === "#0f172a" ? "#c084fc" : accent,
        badgeBgColor: accent === "#ffffff" || accent === "#0f172a" ? "#a855f7" : accent,
        badgeTextColor: "#020617",
        borderStyle: "solid",
      },
      useLightOverride: false,
    };

    setConfig((prev) => ({
      ...prev,
      tags: [...prev.tags, newTag],
    }));
    setSelectedTagId(newId);
    setEditingSurface("dark");
  };

  const handleDeleteTag = (tagId: string) => {
    setConfig((prev) => {
      const nextTags = prev.tags.filter((t) => t.id !== tagId);
      if (selectedTagId === tagId) {
        setSelectedTagId(nextTags[0]?.id || "");
      }
      return { ...prev, tags: nextTags };
    });
  };

  const handleMoveTag = (index: number, direction: "up" | "down") => {
    const target = direction === "up" ? index - 1 : index + 1;
    if (target < 0 || target >= config.tags.length) return;
    setConfig((prev) => {
      const next = [...prev.tags];
      const temp = next[index];
      next[index] = next[target];
      next[target] = temp;
      return { ...prev, tags: next };
    });
  };

  const handleResetDefaults = () => {
    if (!window.confirm("Reset Teleprompter Tag Register back to default Spoken Dialogue and Tab Annotation tags?")) {
      return;
    }
    setConfig(DEFAULT_TELEPROMPTER_CONFIG);
    setSelectedTagId(DEFAULT_TELEPROMPTER_CONFIG.tags[0].id);
    setEditingSurface("dark");
  };

  const handleSave = async () => {
    setError(null);
    for (const tag of config.tags) {
      if (!tag.name.trim() || !tag.startTag.trim() || !tag.endTag.trim()) {
        setError(`Tag "${tag.name || "Untitled"}" must have a Name, Start Tag, and End Tag.`);
        return;
      }
    }

    try {
      setSaving(true);
      const res = await fetch("/api/settings/teleprompter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Failed to save teleprompter configuration.");
        return;
      }
      const saved = normalizeTeleprompterConfig(data);
      setConfig(saved);
      setSavedSnapshot(JSON.stringify(saved));
      setSessionCache(TELEPROMPTER_CACHE_KEY, saved);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2500);
    } catch (err) {
      console.error("Save teleprompter config error:", err);
      setError("Network error while saving teleprompter configuration.");
    } finally {
      setSaving(false);
    }
  };

  const activeStyle: TeleprompterTagStyle | null = useMemo(() => {
    if (!selectedTag) return null;
    if (editingSurface === "dark") return selectedTag.darkStyle;
    if (selectedTag.useLightOverride && selectedTag.lightStyle) return selectedTag.lightStyle;
    return deriveAutoLightStyle(selectedTag.darkStyle);
  }, [selectedTag, editingSurface]);

  // Build live preview sample HTML containing all enabled tags
  const previewSurface: "dark" | "light" = previewMode === "light" ? "light" : "dark";
  const previewCss = useMemo(
    () => buildTeleprompterTagCss(config, previewSurface, ".cp-settings-preview"),
    [config, previewSurface]
  );

  const previewHtml = useMemo(() => {
    const lines: string[] = [
      "<p>Scene 1 — Intro cue (unwrapped script metadata / pacing note)</p>",
    ];
    for (const tag of config.tags) {
      if (!tag.enabled) continue;
      const sampleText =
        tag.id === "tag_spoken_dialogue"
          ? "Welcome back! Today we are breaking down our exact production workflow."
          : tag.id === "tag_tab_annotation"
          ? "Draw an arrow connecting Hook to Retention on the tablet screen."
          : `Sample text styled with ${tag.name}`;
      lines.push(`<p>${tag.startTag}${sampleText}${tag.endTag}</p>`);
    }
    const rawSample = lines.join("");
    return applyDynamicTagsToHtml(
      rawSample,
      config,
      previewMode === "editor" ? "editor" : "teleprompter",
      previewSurface
    ).html;
  }, [config, previewMode, previewSurface]);

  if (loading) {
    return (
      <div className="card-theme p-12 text-center flex flex-col items-center justify-center gap-3 rounded-2xl">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
        <span className="font-mono text-xs text-muted-foreground">
          Loading Teleprompter Configuration...
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3.5 rounded-2xl bg-destructive/15 border border-destructive/30 text-destructive text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Top Header & Save Bar */}
      <div className="card-theme rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Tags className="w-4 h-4 text-primary" />
            <h2 className="text-base font-bold tracking-tight">
              Teleprompter Configuration &amp; Tag Register
            </h2>
          </div>
          <p className="text-xs text-muted-foreground">
            Define custom start/end tags and font visuals. In Script Notes, raw tags remain visible
            while inner text renders with your style; in Teleprompter, raw tags are replaced with a
            compact Tag Name badge.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="px-3 py-2 rounded-xl text-xs font-semibold bg-muted/70 hover:bg-muted text-muted-foreground hover:text-foreground border border-border flex items-center gap-1.5 cursor-pointer transition-colors"
            title="Restore default Spoken Dialogue and Tab Annotation tags"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Defaults</span>
          </button>

          <button
            type="button"
            disabled={!isDirty || saving}
            onClick={handleSave}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all shadow-xs ${
              saveSuccess
                ? "bg-emerald-600 text-white border border-emerald-600"
                : isDirty
                ? "bg-primary text-primary-foreground hover:bg-primary/90 border border-primary cursor-pointer ring-2 ring-primary/20"
                : "bg-muted text-muted-foreground border border-border opacity-55 cursor-not-allowed"
            }`}
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : saveSuccess ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>{saveSuccess ? "Saved!" : "Save Configuration"}</span>
          </button>
        </div>
      </div>

      {/* Main Split Grid: Left Tag Register + Unwrapped Settings | Right Tag Editor + Live Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: Tag Register List & Unwrapped Text Settings */}
        <div className="lg:col-span-4 space-y-5">
          <div className="card-theme rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-muted-foreground">
                Registered Tags ({config.tags.length})
              </span>
              <button
                type="button"
                onClick={handleAddTag}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-primary text-primary-foreground hover:bg-primary/90 flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Plus className="w-3 h-3" />
                <span>Add Tag</span>
              </button>
            </div>

            {config.tags.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground border border-dashed border-border rounded-xl">
                No tags registered yet. Click <strong>Add Tag</strong> to create one.
              </div>
            ) : (
              <div className="space-y-1.5">
                {config.tags.map((tag, idx) => {
                  const isSelected = selectedTag?.id === tag.id;
                  return (
                    <div
                      key={tag.id}
                      onClick={() => {
                        setSelectedTagId(tag.id);
                        setEditingSurface("dark");
                      }}
                      className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                        isSelected
                          ? "bg-primary/10 border-primary/50 shadow-2xs"
                          : "bg-background/50 border-border/70 hover:bg-muted/50"
                      } ${!tag.enabled ? "opacity-55" : ""}`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/25"
                            style={{ backgroundColor: tag.darkStyle.badgeBgColor }}
                          />
                          <span className="text-xs font-semibold truncate">{tag.name}</span>
                        </div>
                        <div className="text-[10px] font-mono text-muted-foreground truncate">
                          {tag.startTag} … {tag.endTag}
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-0.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            updateTag(tag.id, (t) => ({ ...t, enabled: !t.enabled }))
                          }
                          className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
                          title={tag.enabled ? "Disable tag" : "Enable tag"}
                        >
                          {tag.enabled ? (
                            <Eye className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveTag(idx, "up")}
                          className="p-1 rounded hover:bg-muted text-muted-foreground disabled:opacity-25 cursor-pointer"
                          title="Move priority up"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === config.tags.length - 1}
                          onClick={() => handleMoveTag(idx, "down")}
                          className="p-1 rounded hover:bg-muted text-muted-foreground disabled:opacity-25 cursor-pointer"
                          title="Move priority down"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteTag(tag.id)}
                          className="p-1 rounded hover:bg-destructive/15 text-muted-foreground hover:text-destructive cursor-pointer"
                          title={`Delete ${tag.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Unwrapped / Meta Text Controls */}
          <div className="card-theme rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-muted-foreground">
                Unwrapped / Meta Text
              </span>
              <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.dimUnwrappedText}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, dimUnwrappedText: e.target.checked }))
                  }
                  className="accent-primary cursor-pointer"
                />
                <span>Dim in Teleprompter</span>
              </label>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              When a script page contains registered tags, dimming unwrapped text helps your eyes
              lock onto tagged dialogue and cues immediately.
            </p>
            {config.dimUnwrappedText && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="text-muted-foreground">Meta Text Opacity</span>
                  <span className="font-bold text-foreground">{config.unwrappedOpacity}%</span>
                </div>
                <input
                  type="range"
                  min={35}
                  max={100}
                  step={5}
                  value={config.unwrappedOpacity}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      unwrappedOpacity: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-primary cursor-pointer"
                />
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Selected Tag Editor + Live 3-Mode Preview */}
        <div className="lg:col-span-8 space-y-5">
          {selectedTag && activeStyle ? (
            <div className="card-theme rounded-2xl p-5 space-y-5">
              {/* Tag Identity & Delimiters */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="font-semibold block mb-1">Tag Name *</label>
                  <input
                    type="text"
                    value={selectedTag.name}
                    onChange={(e) =>
                      updateTag(selectedTag.id, (t) => ({ ...t, name: e.target.value }))
                    }
                    placeholder="e.g. Spoken Dialogue"
                    className="w-full h-9 px-3 rounded-xl bg-background border border-border focus:outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Start Tag *</label>
                  <input
                    type="text"
                    value={selectedTag.startTag}
                    onChange={(e) =>
                      updateTag(selectedTag.id, (t) => ({ ...t, startTag: e.target.value }))
                    }
                    placeholder="e.g. { or [TAB-ANNOTATION]"
                    className="w-full h-9 px-3 rounded-xl bg-background border border-border focus:outline-none focus:border-primary font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">End Tag *</label>
                  <input
                    type="text"
                    value={selectedTag.endTag}
                    onChange={(e) =>
                      updateTag(selectedTag.id, (t) => ({ ...t, endTag: e.target.value }))
                    }
                    placeholder="e.g. } or [/TAB-ANNOTATION]"
                    className="w-full h-9 px-3 rounded-xl bg-background border border-border focus:outline-none focus:border-primary font-mono"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-border/60 text-xs">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeStyle.showBadge}
                      onChange={(e) => updateActiveStyle({ showBadge: e.target.checked })}
                      className="accent-primary cursor-pointer"
                    />
                    <span>Show Tag Name badge in Teleprompter</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedTag.caseSensitive}
                      onChange={(e) =>
                        updateTag(selectedTag.id, (t) => ({
                          ...t,
                          caseSensitive: e.target.checked,
                        }))
                      }
                      className="accent-primary cursor-pointer"
                    />
                    <span>Case-sensitive tag match</span>
                  </label>
                </div>

                {/* Dark vs Daylight Style Switcher */}
                <div className="flex items-center gap-1 p-0.5 rounded-xl bg-muted/70 border border-border text-[11px] font-mono">
                  <button
                    type="button"
                    onClick={() => setEditingSurface("dark")}
                    className={`px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer transition-all ${
                      editingSurface === "dark"
                        ? "bg-primary text-primary-foreground font-bold shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Moon className="w-3 h-3" />
                    <span>Dark Style</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingSurface("light")}
                    className={`px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer transition-all ${
                      editingSurface === "light"
                        ? "bg-primary text-primary-foreground font-bold shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Sun className="w-3 h-3" />
                    <span>Daylight Style</span>
                  </button>
                </div>
              </div>

              {editingSurface === "light" && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-muted/50 border border-border/70 text-[11px]">
                  <span className="text-muted-foreground">
                    {selectedTag.useLightOverride
                      ? "Using custom Daylight colors for this tag."
                      : "Auto-contrast active: Daylight colors are derived automatically from Dark Style. Edit any field below to customize."}
                  </span>
                  {selectedTag.useLightOverride && (
                    <button
                      type="button"
                      onClick={() =>
                        updateTag(selectedTag.id, (t) => ({
                          ...t,
                          useLightOverride: false,
                          lightStyle: undefined,
                        }))
                      }
                      className="text-primary font-semibold hover:underline shrink-0 cursor-pointer"
                    >
                      Use Auto-Contrast
                    </button>
                  )}
                </div>
              )}

              {/* Typography Toggles & Scale */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="space-y-1.5">
                  <label className="font-semibold block">Text Formatting</label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { key: "bold", label: "Bold", icon: Bold },
                        { key: "italic", label: "Italic", icon: Italic },
                        { key: "underline", label: "Underline", icon: Underline },
                        { key: "strikethrough", label: "Strike", icon: Strikethrough },
                        { key: "uppercase", label: "CAPS", icon: CaseUpper },
                      ] as const
                    ).map((opt) => {
                      const Icon = opt.icon;
                      const active = activeStyle[opt.key];
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => updateActiveStyle({ [opt.key]: !active })}
                          className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-all ${
                            active
                              ? "bg-primary text-primary-foreground border-primary shadow-2xs"
                              : "bg-background/60 text-muted-foreground border-border hover:text-foreground"
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="font-semibold">Relative Font Size</label>
                    <span className="font-mono text-[11px] font-bold text-primary">
                      {activeStyle.fontScale.toFixed(2)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.85}
                    max={1.3}
                    step={0.05}
                    value={activeStyle.fontScale}
                    onChange={(e) =>
                      updateActiveStyle({ fontScale: parseFloat(e.target.value) })
                    }
                    className="w-full accent-primary cursor-pointer"
                  />
                </div>
              </div>

              {/* Colors: Font Color, Highlight Color + Opacity, Border, Badge */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs pt-2 border-t border-border/60">
                {/* Font Color */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="font-semibold">Font Color</label>
                    <button
                      type="button"
                      onClick={() => updateActiveStyle({ fontColor: "auto" })}
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded cursor-pointer ${
                        activeStyle.fontColor === "auto"
                          ? "bg-primary/20 text-primary font-bold"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Auto
                    </button>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      type="color"
                      value={
                        activeStyle.fontColor === "auto"
                          ? editingSurface === "dark"
                            ? "#ffffff"
                            : "#0f172a"
                          : activeStyle.fontColor
                      }
                      onChange={(e) => updateActiveStyle({ fontColor: e.target.value })}
                      className="w-8 h-8 rounded-lg border border-border cursor-pointer bg-transparent p-0.5"
                    />
                    {TAG_COLOR_SWATCHES.map((hex) => (
                      <button
                        key={`font_${hex}`}
                        type="button"
                        onClick={() => updateActiveStyle({ fontColor: hex })}
                        className={`w-5 h-5 rounded-full border cursor-pointer transition-transform ${
                          activeStyle.fontColor.toLowerCase() === hex
                            ? "scale-115 ring-2 ring-primary border-white"
                            : "border-border hover:scale-110"
                        }`}
                        style={{ backgroundColor: hex }}
                        title={hex}
                      />
                    ))}
                  </div>
                </div>

                {/* Highlight Color & Opacity */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="font-semibold">
                      Highlight Color ({activeStyle.highlightOpacity}%)
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        updateActiveStyle({ highlightColor: "none", highlightOpacity: 0 })
                      }
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded cursor-pointer ${
                        activeStyle.highlightColor === "none"
                          ? "bg-primary/20 text-primary font-bold"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      None
                    </button>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      type="color"
                      value={
                        activeStyle.highlightColor === "none"
                          ? "#10b981"
                          : activeStyle.highlightColor
                      }
                      onChange={(e) =>
                        updateActiveStyle({
                          highlightColor: e.target.value,
                          highlightOpacity:
                            activeStyle.highlightOpacity === 0
                              ? 25
                              : activeStyle.highlightOpacity,
                        })
                      }
                      className="w-8 h-8 rounded-lg border border-border cursor-pointer bg-transparent p-0.5"
                    />
                    {TAG_COLOR_SWATCHES.slice(0, 8).map((hex) => (
                      <button
                        key={`hl_${hex}`}
                        type="button"
                        onClick={() =>
                          updateActiveStyle({
                            highlightColor: hex,
                            highlightOpacity:
                              activeStyle.highlightOpacity === 0
                                ? 25
                                : activeStyle.highlightOpacity,
                          })
                        }
                        className={`w-5 h-5 rounded-full border cursor-pointer transition-transform ${
                          activeStyle.highlightColor.toLowerCase() === hex
                            ? "scale-115 ring-2 ring-primary border-white"
                            : "border-border hover:scale-110"
                        }`}
                        style={{ backgroundColor: hex }}
                        title={hex}
                      />
                    ))}
                  </div>
                  {activeStyle.highlightColor !== "none" && (
                    <input
                      type="range"
                      min={0}
                      max={85}
                      step={5}
                      value={activeStyle.highlightOpacity}
                      onChange={(e) =>
                        updateActiveStyle({ highlightOpacity: Number(e.target.value) })
                      }
                      className="w-full accent-primary cursor-pointer"
                    />
                  )}
                </div>

                {/* Border Style & Color */}
                <div className="space-y-2">
                  <label className="font-semibold block">Border Accent</label>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(
                      [
                        { id: "none", label: "None" },
                        { id: "underline", label: "Bottom" },
                        { id: "solid", label: "Solid" },
                        { id: "dashed", label: "Dashed" },
                      ] as { id: TeleprompterBorderStyle; label: string }[]
                    ).map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => updateActiveStyle({ borderStyle: b.id })}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-all ${
                          activeStyle.borderStyle === b.id
                            ? "bg-primary text-primary-foreground border-primary font-semibold"
                            : "bg-background/60 text-muted-foreground border-border hover:text-foreground"
                        }`}
                      >
                        {b.label}
                      </button>
                    ))}
                    {activeStyle.borderStyle !== "none" && (
                      <input
                        type="color"
                        value={
                          activeStyle.borderColor === "auto"
                            ? activeStyle.highlightColor !== "none"
                              ? activeStyle.highlightColor
                              : activeStyle.badgeBgColor
                            : activeStyle.borderColor
                        }
                        onChange={(e) => updateActiveStyle({ borderColor: e.target.value })}
                        title="Border Color"
                        className="w-7 h-7 rounded-lg border border-border cursor-pointer bg-transparent p-0.5 ml-1"
                      />
                    )}
                  </div>
                </div>

                {/* Badge Colors */}
                <div className="space-y-2">
                  <label className="font-semibold block">Tag Name Badge Colors</label>
                  <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <input
                        type="color"
                        value={activeStyle.badgeBgColor}
                        onChange={(e) => updateActiveStyle({ badgeBgColor: e.target.value })}
                        className="w-7 h-7 rounded-lg border border-border cursor-pointer bg-transparent p-0.5"
                      />
                      <span>Badge BG</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <input
                        type="color"
                        value={activeStyle.badgeTextColor}
                        onChange={(e) => updateActiveStyle({ badgeTextColor: e.target.value })}
                        className="w-7 h-7 rounded-lg border border-border cursor-pointer bg-transparent p-0.5"
                      />
                      <span>Badge Text</span>
                    </label>
                    <span
                      className="px-2 py-0.5 rounded-md font-mono text-[10px] font-bold uppercase tracking-wider ml-auto"
                      style={{
                        backgroundColor: activeStyle.badgeBgColor,
                        color: activeStyle.badgeTextColor,
                      }}
                    >
                      {selectedTag.name || "TAG"}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="card-theme rounded-2xl p-8 text-center text-xs text-muted-foreground">
              Select or add a tag to customize its delimiters and visuals.
            </div>
          )}

          {/* Live 3-Mode Preview Card */}
          <div className="card-theme rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold">
                <Sparkles className="w-3.5 h-3.5 text-primary" />
                <span>Live Preview</span>
              </div>

              <div className="flex items-center gap-1 p-0.5 rounded-xl bg-muted/70 border border-border text-[11px] font-mono">
                <button
                  type="button"
                  onClick={() => setPreviewMode("dark")}
                  className={`px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer transition-all ${
                    previewMode === "dark"
                      ? "bg-primary text-primary-foreground font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Moon className="w-3 h-3" />
                  <span>Dark Teleprompter</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode("light")}
                  className={`px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer transition-all ${
                    previewMode === "light"
                      ? "bg-primary text-primary-foreground font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Sun className="w-3 h-3" />
                  <span>Daylight</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode("editor")}
                  className={`px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer transition-all ${
                    previewMode === "editor"
                      ? "bg-primary text-primary-foreground font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <NotebookPen className="w-3 h-3" />
                  <span>Script Notes</span>
                </button>
              </div>
            </div>

            <style>{previewCss}</style>
            <div
              className={`cp-settings-preview rounded-xl border p-5 space-y-3 leading-relaxed transition-colors ${
                previewMode === "light"
                  ? "bg-[#f8fafc] text-[#0f172a] border-slate-200 text-lg"
                  : previewMode === "dark"
                  ? "bg-[#06080e] text-[#f8fafc] border-white/10 text-lg"
                  : "bg-background/90 text-foreground border-border text-sm"
              }`}
              style={
                previewMode !== "editor" && config.dimUnwrappedText
                  ? {
                      color:
                        previewMode === "dark"
                          ? `rgba(248, 250, 252, ${config.unwrappedOpacity / 100})`
                          : `rgba(15, 23, 42, ${config.unwrappedOpacity / 100})`,
                    }
                  : undefined
              }
              dangerouslySetInnerHTML={{ __html: previewHtml }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
