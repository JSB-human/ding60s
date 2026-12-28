import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "./globals.css";

function safeOrigin(hostValue: string | null, protocolValue: string | null) {
  const host = hostValue && /^[a-z0-9.-]+(?::\d+)?$/i.test(hostValue)
    ? hostValue
    : "localhost:3000";
  const protocol = protocolValue === "http" || protocolValue === "https"
    ? protocolValue
    : host.startsWith("localhost")
      ? "http"
      : "https";
  return `${protocol}://${host}`;
}

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const origin = safeOrigin(
    requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host"),
    requestHeaders.get("x-forwarded-proto"),
  );
  const previewImage = `${origin}/og.png`;

  return {
    metadataBase: new URL(origin),
    title: {
      default: "딩! 60초 | 빌딩의 아침을 구하라",
      template: "%s | 딩! 60초",
    },
    description:
      "60초 동안 9층 빌딩 엘리베이터를 한 손으로 조작해 승객을 목적층에 내려 보내는 한국어 아케이드 게임.",
    applicationName: "딩! 60초",
    manifest: "/manifest.webmanifest",
    keywords: [
      "딩! 60초",
      "엘리베이터 게임",
      "모바일 웹게임",
      "한국어 게임",
      "아케이드",
    ],
    openGraph: {
      title: "딩! 60초",
      description: "빌딩의 아침을 구하라",
      locale: "ko_KR",
      type: "website",
      images: [
        {
          url: previewImage,
          width: 1536,
          height: 1024,
          alt: "딩! 60초 - 빌딩의 아침을 구하라",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: "딩! 60초",
      description: "빌딩의 아침을 구하라",
      images: [previewImage],
    },
  };
}

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: "#a0e1f2",
  colorScheme: "light",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko-KR">
      <body>{children}</body>
    </html>
  );
}
