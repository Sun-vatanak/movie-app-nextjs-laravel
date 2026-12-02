"use client";

import { useEffect, useState } from "react";
import { MoonIcon, SunIcon } from "@/components/icons";

/** Light / dark mode switch. The choice is saved in localStorage and
 *  applied as data-theme="dark" on <html>; the dark palette lives in
 *  globals.css. A tiny script in the root layout applies the saved theme
 *  before first paint so there is no flash of the wrong theme. */
export default function ThemeToggle({
  className,
  label,
}: {
  className?: string;
  label?: boolean;
}) {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    setDark(document.documentElement.dataset.theme === "dark");
  }, []);

  function toggle() {
    const next = !dark;
    setDark(next);
    if (next) {
      document.documentElement.dataset.theme = "dark";
    } else {
      delete document.documentElement.dataset.theme;
    }
    try {
      localStorage.setItem("movieflix-theme", next ? "dark" : "light");
    } catch {
      // Private mode etc. — the toggle still works for this visit.
    }
  }

  return (
    <button
      type="button"
      className={className ?? "theme-toggle"}
      onClick={toggle}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Light mode" : "Dark mode"}
    >
      {dark ? <SunIcon size={20} /> : <MoonIcon size={20} />}
      {label && <span>{dark ? "Light mode" : "Dark mode"}</span>}
    </button>
  );
}
