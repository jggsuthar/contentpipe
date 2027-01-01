import type { MetadataRoute } from "next";

type ExtendedManifest = MetadataRoute.Manifest & {
  share_target?: {
    action: string;
    method?: "GET" | "POST";
    params: {
      title?: string;
      text?: string;
      url?: string;
    };
  };
};

export default function manifest(): ExtendedManifest {
  return {
    id: "/",
    name: "ContentPipe — Creator Production Hub",
    short_name: "ContentPipe",
    description:
      "Production tracker, script studio, teleprompter, and review hub for creators.",
    start_url: "/tracker",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#090d16",
    theme_color: "#090d16",
    icons: [
      {
        src: "/pwa-icon/192",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/pwa-icon/512",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/pwa-icon/maskable-192",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/pwa-icon/maskable-512",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Tracker",
        short_name: "Tracker",
        description: "Open production schedule matrix",
        url: "/tracker",
        icons: [{ src: "/pwa-icon/192", sizes: "192x192" }],
      },
      {
        name: "Dashboard",
        short_name: "Dashboard",
        description: "Open creator overview & focus radar",
        url: "/creator/dashboard",
        icons: [{ src: "/pwa-icon/192", sizes: "192x192" }],
      },
      {
        name: "+ Quick Idea",
        short_name: "Quick Idea",
        description: "Capture a new video idea immediately",
        url: "/tracker?quickIdea=1",
        icons: [{ src: "/pwa-icon/192", sizes: "192x192" }],
      },
    ],
    share_target: {
      action: "/share-target",
      method: "GET",
      params: {
        title: "title",
        text: "text",
        url: "url",
      },
    },
  };
}
