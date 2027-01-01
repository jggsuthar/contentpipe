import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";

const ICON_VARIANTS: Record<string, { size: number; maskable: boolean }> = {
  "192": { size: 192, maskable: false },
  "512": { size: 512, maskable: false },
  "maskable-192": { size: 192, maskable: true },
  "maskable-512": { size: 512, maskable: true },
  "apple-180": { size: 180, maskable: true },
};

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ variant: string }> }
) {
  const { variant } = await params;
  const spec = ICON_VARIANTS[variant] ?? ICON_VARIANTS["192"];
  const { size, maskable } = spec;
  const borderRadius = maskable ? 0 : Math.round(size * 0.22);
  const iconSize = Math.round(size * (maskable ? 0.56 : 0.68));

  return new ImageResponse(
    (
      <div
        style={{
          width: `${size}px`,
          height: `${size}px`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)",
          borderRadius: `${borderRadius}px`,
        }}
      >
        <svg
          width={iconSize}
          height={iconSize}
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <rect
            x="10"
            y="24"
            width="44"
            height="30"
            rx="4"
            stroke="#ffffff"
            strokeWidth="4.2"
            strokeLinejoin="round"
          />
          <rect
            x="10"
            y="12"
            width="44"
            height="12"
            rx="3"
            stroke="#ffffff"
            strokeWidth="4.2"
            strokeLinejoin="round"
          />
          <line
            x1="21"
            y1="12"
            x2="26"
            y2="24"
            stroke="#ffffff"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <line
            x1="36"
            y1="12"
            x2="41"
            y2="24"
            stroke="#ffffff"
            strokeWidth="4"
            strokeLinecap="round"
          />
        </svg>
      </div>
    ),
    {
      width: size,
      height: size,
      headers: {
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    }
  );
}
