"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  changePassword,
  clearSession,
  fetchMe,
  getSavedUser,
  updateProfile,
  uploadAvatar,
  type AuthUser,
} from "@/lib/auth";
import DashShell from "@/components/DashShell";
import { PricingIcon } from "@/components/icons";

export default function AccountView() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [profileMsg, setProfileMsg] = useState("");
  const [pwMsg, setPwMsg] = useState("");
  const [photoMsg, setPhotoMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const photoRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const saved = getSavedUser();
    if (!saved) {
      router.push("/login");
      return;
    }
    setUser(saved);
    setName(saved.name);
    setEmail(saved.email);
    // Refresh from the API so the plan and photo shown are current.
    fetchMe()
      .then((fresh) => {
        setUser(fresh);
        setName(fresh.name);
        setEmail(fresh.email);
      })
      .catch(() => {});
  }, [router]);

  if (!user) {
    return (
      <main className="page"><p className="meta">Loading…</p></main>
    );
  }

  const sub = user.active_subscription;

  async function onPickPhoto(file: File | null) {
    if (!file) return;
    setPhotoBusy(true);
    setPhotoMsg("");
    try {
      const updated = await uploadAvatar(file);
      setUser(updated);
      setPhotoMsg("Photo updated.");
    } catch (err) {
      setPhotoMsg(err instanceof Error ? err.message : "Photo upload failed.");
    } finally {
      setPhotoBusy(false);
      if (photoRef.current) photoRef.current.value = "";
    }
  }

  async function onSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setProfileMsg("");
    try {
      const updated = await updateProfile(name, email);
      setUser({ ...updated, avatar_url: user?.avatar_url ?? updated.avatar_url });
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

  function logout() {
    clearSession();
    router.push("/");
  }

  return (
    <DashShell active="account" user={user}>
      {/* Profile header box with photo */}
      <section className="box section">
        <div className="profile-head">
          {user.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="avatar-lg" src={user.avatar_url} alt={`${user.name} profile photo`} />
          ) : (
            <span className="avatar-lg avatar-initial">{user.name.charAt(0).toUpperCase()}</span>
          )}
          <div className="profile-info">
            <h1>{user.name}</h1>
            <p className="meta">{user.email}</p>
            <p>
              <span className="role-badge">{user.role === "admin" ? "Admin" : "Member"}</span>
              {sub ? (
                <span className="plan-line">
                  <PricingIcon size={15} className="inline-icon" /> {sub.plan.name} plan · ${Number(sub.plan.price).toFixed(2)}/month · {sub.status}
                  {sub.ends_at ? ` · renews/ends ${new Date(sub.ends_at).toLocaleDateString()}` : ""}
                </span>
              ) : (
                <span className="plan-line">No active plan yet. <a href="/pricing">See plans</a></span>
              )}
            </p>
            <div className="row">
              <input
                ref={photoRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={(e) => onPickPhoto(e.target.files?.[0] ?? null)}
              />
              <button className="primary-btn" onClick={() => photoRef.current?.click()} disabled={photoBusy}>
                {photoBusy ? "Uploading…" : user.avatar_url ? "Change photo" : "Upload photo"}
              </button>
              <a className="list-btn" href="/pricing">Change plan</a>
              <a className="list-btn" href="/">Browse movies</a>
              <button className="close-btn" onClick={logout}>Log out</button>
            </div>
            {photoMsg && <p className="success" role="status">{photoMsg}</p>}
            <p className="meta">Profile photo: jpg, png or webp, max 5 MB.</p>
          </div>
        </div>
      </section>

      <div className="dash-grid">
        {/* Update profile */}
        <section className="box section">
          <div className="box-head"><h2>Update profile</h2></div>
          <form className="form form-in-box" onSubmit={onSaveProfile}>
            <label>Name
              <input value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" />
            </label>
            <label>Email
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
            </label>
            {profileMsg && <p className="success" role="status">{profileMsg}</p>}
            <button className="primary-btn" type="submit" disabled={busy}>Save profile</button>
          </form>
        </section>

        {/* Change password */}
        <section className="box section">
          <div className="box-head"><h2>Change password</h2></div>
          <form className="form form-in-box" onSubmit={onChangePassword}>
            <label>Current password
              <input type="password" value={currentPw} onChange={(e) => setCurrentPw(e.target.value)} required autoComplete="current-password" />
            </label>
            <label>New password (min 8 characters)
              <input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} required minLength={8} autoComplete="new-password" />
            </label>
            {pwMsg && <p className="success" role="status">{pwMsg}</p>}
            <button className="primary-btn" type="submit" disabled={busy}>Change password</button>
          </form>
        </section>
      </div>
    </DashShell>
  );
}
