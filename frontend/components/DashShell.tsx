"use client";

import type { ReactNode } from "react";
import type { AuthUser } from "@/lib/auth";
import { MobileTabBarLinks } from "@/components/MobileTabBar";
import ThemeToggle from "@/components/ThemeToggle";
import {
  CategoryIcon,
  ContinueIcon,
  DashboardIcon,
  DownloadIcon,
  ExploreIcon,
  FavouriteIcon,
  FilmIcon,
  GenresIcon,
  HomeIcon,
  PricingIcon,
  RecentIcon,
  SettingsIcon,
  UploadIcon,
  UsersIcon,
  ToolsIcon,
} from "@/components/icons";

/** ONE sidebar style for every logged-in page (account, admin, pricing —
 *  and the home page uses the same structure): browse menu on top, an
 *  Admin section for admins, and Pricing / Settings / Dark mode at the
 *  bottom. On the admin page itself the Admin items are buttons that
 *  switch the section (the page passes adminTab / onAdminTabChange);
 *  from any other page they open /admin at that section (?tab=). */
export default function DashShell({
  active,
  user,
  adminTab,
  onAdminTabChange,
  children,
}: {
  active: "account" | "admin" | "pricing";
  user: AuthUser | null;
  adminTab?: string;
  onAdminTabChange?: (tab: string) => void;
  children: ReactNode;
}) {
  const currentAdminTab = adminTab ?? "dashboard";
  const isAdminPage = active === "admin";

  const browseNav = [
    { label: "Home", Icon: HomeIcon },
    { label: "Explore", Icon: ExploreIcon },
    { label: "Favourites", Icon: FavouriteIcon },
    { label: "Genres", Icon: GenresIcon },
    { label: "Recently Added", Icon: RecentIcon },
    { label: "Continue Watching", Icon: ContinueIcon },
    { label: "Downloads", Icon: DownloadIcon },
  ];

  const adminNav = [
    { id: "dashboard", label: "Dashboard", Icon: DashboardIcon },
    { id: "movies", label: "Movies", Icon: FilmIcon },
    { id: "upload", label: "Upload Movie", Icon: UploadIcon },
    { id: "categories", label: "Categories", Icon: CategoryIcon },
    { id: "users", label: "User", Icon: UsersIcon },
    { id: "tools", label: "AI Tools", Icon: ToolsIcon },
  ];

  return (
    <div className="shell">
      <aside className="sidebar box">
        <div className="brand">
          <span className="brand-mark"><FilmIcon size={18} /></span>
          <span className="brand-name">Movieflix</span>
        </div>

        <nav className="side-nav" aria-label="Main">
          {user?.role !== "admin" &&
            browseNav.map((item) => (
              <a key={item.label} className="side-link" href="/">
                <span className="side-icon"><item.Icon size={19} /></span>
                {item.label}
              </a>
            ))}

          {user?.role === "admin" && (
            <>
              <p className="side-label">Admin</p>
              {adminNav.map((item) =>
                isAdminPage ? (
                  <button
                    key={item.id}
                    className={currentAdminTab === item.id ? "side-link side-link-active" : "side-link"}
                    onClick={() => onAdminTabChange?.(item.id)}
                  >
                    <span className="side-icon"><item.Icon size={19} /></span>
                    {item.label}
                  </button>
                ) : (
                  <a key={item.id} className="side-link" href={`/admin?tab=${item.id}`}>
                    <span className="side-icon"><item.Icon size={19} /></span>
                    {item.label}
                  </a>
                )
              )}
            </>
          )}
        </nav>

        <div className="side-bottom">
          <a className={active === "pricing" ? "side-link side-link-active" : "side-link"} href="/pricing">
            <span className="side-icon"><PricingIcon size={19} /></span>Pricing
          </a>
          <a className={active === "account" ? "side-link side-link-active" : "side-link"} href="/account">
            <span className="side-icon"><SettingsIcon size={19} /></span>Settings
          </a>
          <ThemeToggle className="side-link" label />
        </div>
      </aside>

      <main className="main-col">{children}</main>

      <MobileTabBarLinks active={active === "account" ? "profile" : undefined} />
    </div>
  );
}
