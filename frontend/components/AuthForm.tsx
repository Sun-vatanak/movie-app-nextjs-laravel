"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { login, register, sendRegisterCode } from "@/lib/auth";
import AuthShell from "@/components/AuthShell";
import { ViewIcon, ViewOffIcon } from "@/components/icons";

function GoogleLogo() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z" />
      <path fill="#FF3D00" d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z" />
      <path fill="#4CAF50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238A11.91 11.91 0 0 1 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z" />
      <path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z" />
    </svg>
  );
}

function FacebookLogo() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#1877F2" d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
    </svg>
  );
}

export default function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [debugCode, setDebugCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);

  const isLogin = mode === "login";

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
    setNotice("");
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

  function socialNotice(provider: string) {
    setError("");
    setNotice(`${provider} login is not connected yet — please use your email for now.`);
  }

  return (
    <AuthShell
      headline={isLogin ? "Your cinema, anywhere you go." : "Start watching in minutes."}
      subtext="Stream movies in HD, build your own list, and pick up right where you left off — on any screen."
      title={isLogin ? "Welcome Back" : "Create Account"}
      subtitle={isLogin ? "Please login to your account" : "Please create your account to start watching"}
    >
      <form className="auth-form" onSubmit={onSubmit}>
        {mode === "register" && (
          <input
            className="auth-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            autoComplete="name"
            placeholder="Full name"
            aria-label="Full name"
          />
        )}
        <input
          className="auth-input"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          autoComplete="email"
          placeholder="Email address"
          aria-label="Email address"
        />
        <div className="auth-pw">
          <input
            className="auth-input"
            type={showPw ? "text" : "password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={8}
            autoComplete={isLogin ? "current-password" : "new-password"}
            placeholder="Password"
            aria-label="Password"
          />
          <button
            type="button"
            className="auth-eye"
            onClick={() => setShowPw((v) => !v)}
            aria-label={showPw ? "Hide password" : "Show password"}
          >
            {showPw ? <ViewOffIcon size={20} /> : <ViewIcon size={20} />}
          </button>
        </div>

        {isLogin && (
          <div className="auth-forgot-row">
            <button
              type="button"
              className="auth-forgot"
              onClick={() => {
                setError("");
                setNotice("Password reset is not available in this demo yet.");
              }}
            >
              Forgot password?
            </button>
          </div>
        )}

        {mode === "register" && codeSent && (
          <>
            <input
              className="auth-input"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              required
              placeholder="6-digit verification code"
              aria-label="Verification code sent to your email"
            />
            {debugCode && (
              <p className="success">Local test mode — your code is: <strong>{debugCode}</strong></p>
            )}
            <button type="button" className="auth-resend" disabled={busy} onClick={onSendCode}>
              Resend code
            </button>
          </>
        )}

        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p className="success" role="status">{notice}</p>}

        <button className="auth-btn" disabled={busy} type="submit">
          {busy
            ? "Please wait…"
            : isLogin
              ? "Login"
              : codeSent
                ? "Verify code & create account"
                : "Send verification code"}
        </button>
      </form>

      <div className="auth-divider"><span>Or {isLogin ? "login" : "sign up"} with</span></div>
      <div className="social-row">
        <button type="button" className="social-btn" onClick={() => socialNotice("Google")}>
          <GoogleLogo /> Google
        </button>
        <button type="button" className="social-btn" onClick={() => socialNotice("Facebook")}>
          <FacebookLogo /> Facebook
        </button>
      </div>

      <p className="auth-switch">
        {isLogin ? (
          <>Don&apos;t have an account? <a href="/register">Signup</a></>
        ) : (
          <>Already have an account? <a href="/login">Login</a></>
        )}
      </p>

      {isLogin && (
        <p className="auth-demo">
          Demo accounts — Admin: admin@movieflix.test · User: user@movieflix.test · Password: password
        </p>
      )}
    </AuthShell>
  );
}
