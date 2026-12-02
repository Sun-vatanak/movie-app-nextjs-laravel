"use client";

import type { ReactNode } from "react";
import type { AuthUser } from "@/lib/auth";
import {
  AdminIcon,
  ExploreIcon,
  FavouriteIcon,
  FilmIcon,
  HomeIcon,
  PricingIcon,
  SettingsIcon,
} from "@/components/icons";

/** Dashboard layout shared by the account and admin pages:
 *  white sidebar box + white content boxes on the #F2F2F2 background,
 *  matching the home page design. */
export default function DashShell({
  active,
  user,
  onLogout,
  children,
}: {
  active: "account" | "admin";
  user: AuthUser | null;
  onLogout?: () => void;
  children: ReactNode;
}) {
  const links = [
    { href: "/", label: "Home", Icon: HomeIcon, isActive: false },
    { href: "/", label: "Explore", Icon: ExploreIcon, isActive: false },
    { href: "/pricing", label: "Pricing", Icon: PricingIcon, isActive: false },
    { href: "/account", label: "My Account", Icon: SettingsIcon, isActive: active === "account" },
    ...(user?.role === "admin"
      ? [{ href: "/admin", label: "Admin", Icon: AdminIcon, isActive: active === "admin" }]
      : []),
  ];

  return (
    <div className="shell">
      <aside className="sidebar box">
        <div className="brand">
          <span className="brand-mark"><FilmIcon size={18} /></span>
          <span className="brand-name">Movieflix</span>
        </div>

        <nav className="side-nav" aria-label="Dashboard">
          {links.map((l) => (
            <a key={l.label} href={l.href} className={l.isActive ? "side-link side-link-active" : "side-link"}>
              <span className="side-icon"><l.Icon size={19} /></span>
              {l.label}
            </a>
          ))}
          <a href="/" className="side-link">
            <span className="side-icon"><FavouriteIcon size={19} /></span>
            Favourites
          </a>
        </nav>

        <div className="side-bottom">
          {user && (
            <div className="side-user">
              {user.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="side-avatar" src={user.avatar_url} alt="" />
              ) : (
                <span className="avatar">{user.name.charAt(0).toUpperCase()}</span>
              )}
              <span className="profile-text">
                <strong>{user.name}</strong>
                <small>{user.email}</small>
              </span>
            </div>
          )}
          {onLogout && (
            <button className="side-link" onClick={onLogout}>
              <span className="side-icon"><SettingsIcon size={19} /></span>
              Log out
            </button>
          )}
        </div>
      </aside>

      <main className="main-col">{children}</main>
    </div>
  );
}
