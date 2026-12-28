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
      default: "딩! 60초 | 그랜드 호텔",
      template: "%s | 딩! 60초",
    },
    description:
      "구름 위 호텔에서 정차 순서를 설계하고 동물 손님을 태우는 60초 엘리베이터 전략 게임.",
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
      description: "그랜드 호텔",
      locale: "ko_KR",
      type: "website",
      images: [
        {
          url: previewImage,
          width: 1536,
          height: 1024,
          alt: "딩! 60초 - 그랜드 호텔",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: "딩! 60초",
      description: "그랜드 호텔",
      images: [previewImage],
    },
  };
}

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: "#071923",
  colorScheme: "dark",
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
