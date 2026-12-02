import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Movieflix — Browse Movies",
  description: "Browse and search movies, powered by a Laravel API.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
