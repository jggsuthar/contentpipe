"use client";

import React from "react";
import {
  Film,
  Smartphone,
  Mic,
  Clapperboard,
  Video,
  Tv,
  Radio,
  Camera,
  Flame,
  Zap,
  Sparkles,
  BookOpen,
  Headphones,
  Gamepad2,
  Globe,
  Layers,
  Music,
  Rocket,
  Compass,
  Star,
  type LucideIcon,
} from "lucide-react";

export interface SeriesIconPreset {
  id: string;
  label: string;
  Icon: LucideIcon;
}

export const SERIES_ICON_PRESETS: SeriesIconPreset[] = [
  { id: "film", label: "Long-Form / Film", Icon: Film },
  { id: "smartphone", label: "Shorts / Vertical", Icon: Smartphone },
  { id: "mic", label: "Podcast / Interview", Icon: Mic },
  { id: "clapperboard", label: "Production", Icon: Clapperboard },
  { id: "video", label: "Video", Icon: Video },
  { id: "tv", label: "Show / Series", Icon: Tv },
  { id: "radio", label: "Live / Broadcast", Icon: Radio },
  { id: "camera", label: "Vlog / BTS", Icon: Camera },
  { id: "flame", label: "Trending / Viral", Icon: Flame },
  { id: "zap", label: "Quick Hit", Icon: Zap },
  { id: "sparkles", label: "Special / Feature", Icon: Sparkles },
  { id: "book-open", label: "Tutorial / Guide", Icon: BookOpen },
  { id: "headphones", label: "Audio / Essay", Icon: Headphones },
  { id: "gamepad-2", label: "Gaming", Icon: Gamepad2 },
  { id: "globe", label: "News / World", Icon: Globe },
  { id: "layers", label: "Deep Dive", Icon: Layers },
  { id: "music", label: "Music", Icon: Music },
  { id: "rocket", label: "Launch / Growth", Icon: Rocket },
  { id: "compass", label: "Explore / Travel", Icon: Compass },
  { id: "star", label: "Flagship", Icon: Star },
];

const ICON_MAP = new Map<string, LucideIcon>(
  SERIES_ICON_PRESETS.map((preset) => [preset.id, preset.Icon])
);

export function getSeriesIconLabel(iconId?: string | null): string | null {
  if (!iconId) return null;
  return SERIES_ICON_PRESETS.find((p) => p.id === iconId)?.label || null;
}

interface SeriesIconProps {
  icon?: string | null;
  brandColor?: string | null;
  className?: string;
  title?: string;
  filled?: boolean;
}

export function SeriesIcon({
  icon,
  brandColor = "#6366f1",
  className = "w-4 h-4",
  title,
  filled = true,
}: SeriesIconProps) {
  if (!icon) return null;
  const IconComp = ICON_MAP.get(icon);
  if (!IconComp) return null;

  const color = brandColor || "#6366f1";

  return (
    <span
      className="inline-flex items-center justify-center shrink-0"
      title={title}
      aria-label={title}
    >
      <IconComp
        className={className}
        style={{
          color,
          fill: filled ? `${color}33` : "none",
        }}
        strokeWidth={2.2}
      />
    </span>
  );
}

interface SeriesIconPickerProps {
  value: string | null;
  onChange: (iconId: string | null) => void;
  brandColor?: string | null;
}

export function SeriesIconPicker({
  value,
  onChange,
  brandColor = "#6366f1",
}: SeriesIconPickerProps) {
  const color = brandColor || "#6366f1";

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="font-semibold block text-xs">Series Identifier Icon</label>
        <span className="text-[10px] font-mono text-muted-foreground flex items-center gap-1.5">
          {value ? (
            <>
              <SeriesIcon icon={value} brandColor={color} className="w-3.5 h-3.5" />
              <span>{getSeriesIconLabel(value) || value}</span>
            </>
          ) : (
            <span>None (empty in Tracker)</span>
          )}
        </span>
      </div>

      <div className="p-2.5 rounded-xl bg-muted/30 border border-border grid grid-cols-7 sm:grid-cols-11 gap-1.5">
        <button
          type="button"
          onClick={() => onChange(null)}
          className={`h-8 rounded-lg border text-[10px] font-mono font-semibold flex items-center justify-center transition-all cursor-pointer ${
            !value
              ? "bg-primary/15 border-primary text-primary ring-1 ring-primary/40"
              : "bg-background/70 border-border text-muted-foreground hover:text-foreground hover:bg-muted"
          }`}
          title="No Icon (shows empty in Tracker)"
        >
          —
        </button>

        {SERIES_ICON_PRESETS.map(({ id, label, Icon }) => {
          const isSelected = value === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange(id)}
              title={label}
              aria-label={label}
              className={`h-8 rounded-lg border flex items-center justify-center transition-all cursor-pointer ${
                isSelected
                  ? "border-primary bg-primary/15 ring-1 ring-primary/40 scale-105 shadow-xs"
                  : "bg-background/70 border-border hover:bg-muted hover:border-border/80"
              }`}
            >
              <Icon
                className="w-4 h-4"
                style={{
                  color,
                  fill: `${color}33`,
                }}
                strokeWidth={2.2}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
