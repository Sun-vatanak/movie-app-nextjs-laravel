"use client";

import { useState, type ReactNode } from "react";
import type { AuthUser } from "@/lib/auth";
import { MobileTabBarLinks } from "@/components/MobileTabBar";
import ThemeToggle from "@/components/ThemeToggle";
import { AdminTabContext } from "@/components/AdminTabContext";
import {
  AdminIcon,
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
} from "@/components/icons";

/** Dashboard layout for the account, admin and pricing pages, with the
 *  same sidebar as the home page. On the admin page the sidebar switches
 *  to the admin sections (Dashboard, Movies, Upload Movie, Categories,
 *  User) and drives the admin view through AdminTabContext; everywhere
 *  else the browse items link back to the home page. */
export default function DashShell({
  active,
  user,
  children,
}: {
  active: "account" | "admin" | "pricing";
  user: AuthUser | null;
  children: ReactNode;
}) {
  const [adminTab, setAdminTab] = useState("dashboard");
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
  ];

  return (
    <AdminTabContext.Provider value={{ tab: adminTab, setTab: setAdminTab }}>
      <div className="shell">
        <aside className="sidebar box">
          <div className="brand">
            <span className="brand-mark"><FilmIcon size={18} /></span>
            <span className="brand-name">Movieflix</span>
          </div>

          <nav className="side-nav" aria-label="Main">
            {isAdminPage ? (
              <>
                {adminNav.map((item) => (
                  <button
                    key={item.id}
                    className={adminTab === item.id ? "side-link side-link-active" : "side-link"}
                    onClick={() => setAdminTab(item.id)}
                  >
                    <span className="side-icon"><item.Icon size={19} /></span>
                    {item.label}
                  </button>
                ))}
                <a className="side-link" href="/pricing">
                  <span className="side-icon"><PricingIcon size={19} /></span>Pricing
                </a>
              </>
            ) : (
              browseNav.map((item) => (
                <a key={item.label} className="side-link" href="/">
                  <span className="side-icon"><item.Icon size={19} /></span>
                  {item.label}
                </a>
              ))
            )}
          </nav>

          <div className="side-bottom">
            {!isAdminPage && (
              <>
                <a className={active === "pricing" ? "side-link side-link-active" : "side-link"} href="/pricing">
                  <span className="side-icon"><PricingIcon size={19} /></span>Pricing
                </a>
                <a className={active === "account" ? "side-link side-link-active" : "side-link"} href="/account">
                  <span className="side-icon"><SettingsIcon size={19} /></span>Settings
                </a>
                {user?.role === "admin" && (
                  <a className="side-link" href="/admin">
                    <span className="side-icon"><AdminIcon size={19} /></span>Admin
                  </a>
                )}
              </>
            )}
            <ThemeToggle className="side-link" label />
          </div>
        </aside>

        <main className="main-col">{children}</main>

        <MobileTabBarLinks active={active === "account" ? "profile" : undefined} />
      </div>
    </AdminTabContext.Provider>
  );
}
