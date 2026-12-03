"use client";

import type { ReactNode } from "react";
import type { AuthUser } from "@/lib/auth";
import { MobileTabBarLinks } from "@/components/MobileTabBar";
import ThemeToggle from "@/components/ThemeToggle";
import {
  AdminIcon,
  ContinueIcon,
  DownloadIcon,
  ExploreIcon,
  FavouriteIcon,
  FilmIcon,
  GenresIcon,
  HomeIcon,
  PricingIcon,
  RecentIcon,
  SettingsIcon,
} from "@/components/icons";

/** Layout for the account, admin and pricing pages. There is no left
 *  sidebar anymore: the brand sits in a top bar and every section is a
 *  pill in a tab bar under it (same style as the admin tabs). The browse
 *  items link back to the home page; Pricing / Settings / Admin highlight
 *  on their own page. On mobile the tab bar hides and the bottom tab bar
 *  takes over. */
export default function DashShell({
  active,
  user,
  children,
}: {
  active: "account" | "admin" | "pricing";
  user: AuthUser | null;
  children: ReactNode;
}) {
  const browse = [
    { label: "Home", Icon: HomeIcon },
    { label: "Explore", Icon: ExploreIcon },
    { label: "Favourites", Icon: FavouriteIcon },
    { label: "Genres", Icon: GenresIcon },
    { label: "Recently Added", Icon: RecentIcon },
    { label: "Continue Watching", Icon: ContinueIcon },
    { label: "Downloads", Icon: DownloadIcon },
  ];

  return (
    <div className="dash-wrap">
      <header className="dash-top box">
        <a className="brand" href="/">
          <span className="brand-mark"><FilmIcon size={18} /></span>
          <span className="brand-name">Movieflix</span>
        </a>
        <ThemeToggle className="admin-tab dash-theme" label />
      </header>

      <nav className="admin-tabs dash-tabs" aria-label="Main">
        {browse.map((item) => (
          <a key={item.label} className="admin-tab" href="/">
            <item.Icon size={17} /> {item.label}
          </a>
        ))}
        <a className={active === "pricing" ? "admin-tab admin-tab-active" : "admin-tab"} href="/pricing">
          <PricingIcon size={17} /> Pricing
        </a>
        <a className={active === "account" ? "admin-tab admin-tab-active" : "admin-tab"} href="/account">
          <SettingsIcon size={17} /> Settings
        </a>
        {user?.role === "admin" && (
          <a className={active === "admin" ? "admin-tab admin-tab-active" : "admin-tab"} href="/admin">
            <AdminIcon size={17} /> Admin
          </a>
        )}
      </nav>

      <main className="dash-main">{children}</main>

      <MobileTabBarLinks active={active === "account" ? "profile" : undefined} />
    </div>
  );
}
