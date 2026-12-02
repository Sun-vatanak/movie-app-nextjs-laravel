"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  changePassword,
  clearSession,
  fetchMe,
  getSavedUser,
  updateProfile,
  type AuthUser,
} from "@/lib/auth";

export default function AccountView() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [profileMsg, setProfileMsg] = useState("");
  const [pwMsg, setPwMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const saved = getSavedUser();
    if (!saved) {
      router.push("/login");
      return;
    }
    setUser(saved);
    setName(saved.name);
    setEmail(saved.email);
    // Refresh from the API so the plan shown is current.
    fetchMe()
      .then((fresh) => {
        setUser(fresh);
        setName(fresh.name);
        setEmail(fresh.email);
      })
      .catch(() => {});
  }, [router]);

  if (!user) return <main className="page"><p className="meta">Loading…</p></main>;

  const sub = user.active_subscription;

  async function onSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setProfileMsg("");
    try {
      const updated = await updateProfile(name, email);
      setUser(updated);
      setProfileMsg("Profile updated.");
    } catch (err) {
      setProfileMsg(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setBusy(false);
    }
  }

  async function onChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setPwMsg("");
    try {
      const data = await changePassword(currentPw, newPw);
      setPwMsg(data.message || "Password changed.");
      setCurrentPw("");
      setNewPw("");
    } catch (err) {
      setPwMsg(err instanceof Error ? err.message : "Password change failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page narrow">
      <h1>My Account</h1>
      <div className="panel">
        <p><strong>{user.name}</strong></p>
        <p className="meta">{user.email} · Role: {user.role}</p>
        {sub ? (
          <p>Current plan: <strong>{sub.plan.name}</strong> (${Number(sub.plan.price).toFixed(2)}/month) — {sub.status}
            {sub.ends_at ? `, renews/ends ${new Date(sub.ends_at).toLocaleDateString()}` : ""}</p>
        ) : (
          <p>No active plan yet. <a href="/pricing">See plans</a></p>
        )}
        <div className="row">
          <a className="list-btn" href="/pricing">Change plan</a>
          <a className="list-btn" href="/">Browse movies</a>
          <button className="close-btn" onClick={() => { clearSession(); router.push("/"); }}>
            Log out
          </button>
        </div>
      </div>

      <h2>Update profile</h2>
      <form className="form" onSubmit={onSaveProfile}>
        <label>Name
          <input value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" />
        </label>
        <label>Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        </label>
        {profileMsg && <p className="success" role="status">{profileMsg}</p>}
        <button className="primary-btn" type="submit" disabled={busy}>Save profile</button>
      </form>

      <h2>Change password</h2>
      <form className="form" onSubmit={onChangePassword}>
        <label>Current password
          <input type="password" value={currentPw} onChange={(e) => setCurrentPw(e.target.value)} required autoComplete="current-password" />
        </label>
        <label>New password (min 8 characters)
          <input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} required minLength={8} autoComplete="new-password" />
        </label>
        {pwMsg && <p className="success" role="status">{pwMsg}</p>}
        <button className="primary-btn" type="submit" disabled={busy}>Change password</button>
      </form>
    </main>
  );
}
