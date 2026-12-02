"use client";

import { useEffect } from "react";

/** Registers the service worker in production builds only, so the app can
 *  be installed like a mobile app (PWA). Dev mode is left alone to avoid
 *  stale-cache surprises while developing. */
export default function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Installability is a nice-to-have; never break the app for it.
      });
    }
  }, []);
  return null;
}
