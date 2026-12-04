import type { Metadata, Viewport } from "next";
import "./globals.css";
import PwaRegister from "@/components/PwaRegister";

export const metadata: Metadata = {
  title: "Movieflix — Browse Movies",
  description: "Browse and search movies, powered by a Laravel API.",
  applicationName: "Movieflix",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Movieflix",
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#16a34a",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        {/* Apply the saved theme before first paint (no flash of wrong theme). */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('movieflix-theme');if(t==='dark'){document.documentElement.dataset.theme='dark';}}catch(e){}",
          }}
        />
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
