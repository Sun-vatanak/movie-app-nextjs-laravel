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

/** Dashboard layout for the account and admin pages. The sidebar is the
 *  SAME full sidebar as the home page (same items, icons and order);
 *  the browse items link back to the home page, and Settings / Admin
 *  show as active depending on the page. */
export default function DashShell({
  active,
  user,
  children,
}: {
  active: "account" | "admin" | "pricing";
  user: AuthUser | null;
  children: ReactNode;
}) {
  const nav = [
    { label: "Home", Icon: HomeIcon },
    { label: "Explore", Icon: ExploreIcon },
    { label: "Favourites", Icon: FavouriteIcon },
    { label: "Genres", Icon: GenresIcon },
    { label: "Recently Added", Icon: RecentIcon },
    { label: "Continue Watching", Icon: ContinueIcon },
    { label: "Downloads", Icon: DownloadIcon },
  ];

  return (
    <div className="shell">
      <aside className="sidebar box">
        <div className="brand">
          <span className="brand-mark"><FilmIcon size={18} /></span>
          <span className="brand-name">Movieflix</span>
        </div>

        <nav className="side-nav" aria-label="Main">
          {nav.map((item) => (
            <a key={item.label} className="side-link" href="/">
              <span className="side-icon"><item.Icon size={19} /></span>
              {item.label}
            </a>
          ))}
        </nav>

        <div className="side-bottom">
          <a className={active === "pricing" ? "side-link side-link-active" : "side-link"} href="/pricing">
            <span className="side-icon"><PricingIcon size={19} /></span>Pricing
          </a>
          <a className={active === "account" ? "side-link side-link-active" : "side-link"} href="/account">
            <span className="side-icon"><SettingsIcon size={19} /></span>Settings
          </a>
          {user?.role === "admin" && (
            <a className={active === "admin" ? "side-link side-link-active" : "side-link"} href="/admin">
              <span className="side-icon"><AdminIcon size={19} /></span>Admin
            </a>
          )}
          <ThemeToggle className="side-link" label />
        </div>
      </aside>

      <main className="main-col">{children}</main>

      <MobileTabBarLinks active={active === "account" ? "profile" : undefined} />
    </div>
  );
}
