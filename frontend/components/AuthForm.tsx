"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { login, register, sendRegisterCode } from "@/lib/auth";

export default function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [debugCode, setDebugCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSendCode() {
    setBusy(true);
    setError("");
    try {
      const data = await sendRegisterCode(email);
      setCodeSent(true);
      if (data.debug_code) setDebugCode(data.debug_code);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the code.");
    } finally {
      setBusy(false);
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (mode === "register" && !codeSent) {
        // First submit on the register form just sends the code.
        const data = await sendRegisterCode(email);
        setCodeSent(true);
        if (data.debug_code) setDebugCode(data.debug_code);
        return;
      }
      const user =
        mode === "login"
          ? await login(email, password)
          : await register(name, email, password, code);
      router.push(user.role === "admin" ? "/admin" : "/account");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page narrow">
      <h1>{mode === "login" ? "Log in" : "Create your account"}</h1>
      <form className="form" onSubmit={onSubmit}>
        {mode === "register" && (
          <label>
            Name
            <input value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" />
          </label>
        )}
        <label>
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        </label>
        <label>
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete={mode === "login" ? "current-password" : "new-password"} />
        </label>

        {mode === "register" && codeSent && (
          <>
            <label>
              Verification code (sent to your email)
              <input
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                required
                placeholder="6-digit code"
              />
            </label>
            {debugCode && (
              <p className="success">Local test mode — your code is: <strong>{debugCode}</strong></p>
            )}
            <button type="button" className="list-btn" disabled={busy} onClick={onSendCode}>
              Resend code
            </button>
          </>
        )}

        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary-btn" disabled={busy} type="submit">
          {busy
            ? "Please wait…"
            : mode === "login"
              ? "Log in"
              : codeSent
                ? "Verify code & create account"
                : "Send verification code"}
        </button>
      </form>
      <p className="meta">
        {mode === "login" ? (
          <>No account yet? <a href="/register">Register</a> · Demo admin: admin@movieflix.test / password · Demo user: user@movieflix.test / password</>
        ) : (
          <>Already have an account? <a href="/login">Log in</a></>
        )}
      </p>
    </main>
  );
}
