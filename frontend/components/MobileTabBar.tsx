"use client";

import {
  DownloadIcon,
  ExploreIcon,
  FavouriteIcon,
  HomeIcon,
  ProfileIcon,
} from "@/components/icons";

export type TabKey = "home" | "explore" | "favourites" | "downloads" | "profile";

const TABS: { key: TabKey; label: string; Icon: typeof HomeIcon }[] = [
  { key: "home", label: "Home", Icon: HomeIcon },
  { key: "explore", label: "Explore", Icon: ExploreIcon },
  { key: "favourites", label: "Favourites", Icon: FavouriteIcon },
  { key: "downloads", label: "Downloads", Icon: DownloadIcon },
  { key: "profile", label: "Profile", Icon: ProfileIcon },
];

/** Bottom tab bar shown only on mobile (CSS hides it on desktop).
 *  Interactive version for the home page, where tabs switch the view. */
export function MobileTabBar({
  active,
  favouritesCount,
  onSelect,
}: {
  active: TabKey;
  favouritesCount?: number;
  onSelect: (tab: TabKey) => void;
}) {
  return (
    <nav className="tabbar" aria-label="Mobile">
      {TABS.map(({ key, label, Icon }) => (
        <button
          key={key}
          className={active === key ? "tab-item tab-item-active" : "tab-item"}
          onClick={() => onSelect(key)}
        >
          <Icon size={22} />
          <span>{label}</span>
          {key === "favourites" && !!favouritesCount && (
            <span className="tab-badge">{favouritesCount}</span>
          )}
        </button>
      ))}
    </nav>
  );
}

/** Link version for pages without view state (account, admin, watch). */
export function MobileTabBarLinks({ active }: { active?: TabKey }) {
  const hrefs: Record<TabKey, string> = {
    home: "/",
    explore: "/",
    favourites: "/",
    downloads: "/",
    profile: "/account",
  };
  return (
    <nav className="tabbar" aria-label="Mobile">
      {TABS.map(({ key, label, Icon }) => (
        <a
          key={key}
          href={hrefs[key]}
          className={active === key ? "tab-item tab-item-active" : "tab-item"}
        >
          <Icon size={22} />
          <span>{label}</span>
        </a>
      ))}
    </nav>
  );
}
