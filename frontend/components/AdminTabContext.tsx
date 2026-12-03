"use client";

import { createContext, useContext } from "react";

/** Shares the admin section ("tab") between the sidebar in DashShell and
 *  the AdminDashboard page, so clicking a sidebar item switches the admin
 *  view without reloading the page. */
export interface AdminTabState {
  tab: string;
  setTab: (tab: string) => void;
}

export const AdminTabContext = createContext<AdminTabState | null>(null);

export function useAdminTab(): AdminTabState | null {
  return useContext(AdminTabContext);
}
