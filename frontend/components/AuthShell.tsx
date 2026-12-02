"use client";

import type { ReactNode } from "react";
import { FilmIcon } from "@/components/icons";
import ThemeToggle from "@/components/ThemeToggle";

// Free illustration from Iconscout (iconscout.com) — "Man having Movie Night
// with the Family". Free assets need attribution, shown under the image.
const ILLUSTRATION_URL =
  "https://cdni.iconscout.com/illustration/free/thumb/free-man-having-movie-night-with-the-family-illustration-svg-download-png-12462770.png";

/** Split-card layout for the login/register pages, in the style the user
 *  picked: colorful panel with headline + illustration on the left,
 *  form on the right, all inside one big white card. */
export default function AuthShell({
  headline,
  subtext,
  title,
  subtitle,
  children,
}: {
  headline: string;
  subtext: string;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <main className="auth-wrap">
      <div className="auth-theme"><ThemeToggle /></div>
      <div className="auth-card">
        <section className="auth-left">
          <h2 className="auth-headline">{headline}</h2>
          <p className="auth-subtext">{subtext}</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="auth-illustration" src={ILLUSTRATION_URL} alt="Family having a movie night" />
          <p className="auth-credit">Illustration from Iconscout</p>
        </section>

        <section className="auth-right">
          <div className="auth-brand">
            <span className="brand-mark"><FilmIcon size={20} /></span>
            <span className="auth-brand-name">Movieflix</span>
          </div>
          <h1 className="auth-title">{title}</h1>
          <p className="auth-subtitle">{subtitle}</p>
          {children}
        </section>
      </div>
    </main>
  );
}
