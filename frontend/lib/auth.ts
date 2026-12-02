export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: "user" | "admin";
  avatar_url?: string | null;
  active_subscription?: {
    status: string;
    ends_at: string | null;
    plan: { id: number; name: string; price: number };
  } | null;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

export function saveSession(token: string, user: AuthUser) {
  localStorage.setItem("token", token);
  localStorage.setItem("user", JSON.stringify(user));
}

export function getToken(): string | null {
  return typeof window === "undefined" ? null : localStorage.getItem("token");
}

export function getSavedUser(): AuthUser | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem("user");
  return raw ? (JSON.parse(raw) as AuthUser) : null;
}

export function clearSession() {
  localStorage.removeItem("token");
  localStorage.removeItem("user");
}

async function post(path: string, body: unknown, token?: string) {
  const res = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Something went wrong. Is the backend running?");
  return data;
}

export async function login(email: string, password: string) {
  const data = await post("/login", { email, password });
  saveSession(data.token, data.user);
  return data.user as AuthUser;
}

/** Step 1 of registration: ask the backend to email a 6-digit code.
 *  In local dev the backend also returns debug_code (no real email sent). */
export async function sendRegisterCode(email: string) {
  return post("/register/send-code", { email }) as Promise<{
    message: string;
    debug_code?: string;
  }>;
}

/** Step 2: create the account with the emailed code. */
export async function register(name: string, email: string, password: string, code: string) {
  const data = await post("/register", {
    name,
    email,
    password,
    password_confirmation: password,
    code,
  });
  saveSession(data.token, data.user);
  return data.user as AuthUser;
}

export async function fetchMe(): Promise<AuthUser> {
  const token = getToken();
  const res = await fetch(`${API_URL}/me`, {
    headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!res.ok) throw new Error("Could not load your account.");
  const user = (await res.json()) as AuthUser;
  localStorage.setItem("user", JSON.stringify(user));
  return user;
}

export async function updateProfile(name: string, email: string): Promise<AuthUser> {
  const token = getToken();
  const res = await fetch(`${API_URL}/me`, {
    method: "PUT",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ name, email }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Updating your profile failed.");
  const user = data as AuthUser;
  localStorage.setItem("user", JSON.stringify(user));
  return user;
}

/** Upload a new profile photo; returns the refreshed user (with avatar_url). */
export async function uploadAvatar(file: File): Promise<AuthUser> {
  const token = getToken();
  const fd = new FormData();
  fd.append("avatar", file);
  const res = await fetch(`${API_URL}/me/avatar`, {
    method: "POST",
    headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    body: fd,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Photo upload failed.");
  const user = data as AuthUser;
  localStorage.setItem("user", JSON.stringify(user));
  return user;
}

export async function changePassword(current: string, next: string) {
  const token = getToken();
  return post(
    "/me/password",
    { current_password: current, password: next, password_confirmation: next },
    token ?? undefined
  );
}

export async function subscribe(planId: number) {
  const token = getToken();
  if (!token) throw new Error("Please log in first.");
  return post("/subscribe", { plan_id: planId }, token);
}

export async function fetchPlans() {
  const res = await fetch(`${API_URL}/plans`, { cache: "no-store" });
  if (!res.ok) throw new Error("Could not load plans");
  return res.json();
}

export async function fetchAdminStats() {
  const token = getToken();
  const res = await fetch(`${API_URL}/admin/stats`, {
    headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!res.ok) throw new Error("Admins only, or the backend is offline.");
  return res.json();
}
