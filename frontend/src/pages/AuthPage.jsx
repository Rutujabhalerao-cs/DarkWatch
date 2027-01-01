import { useState } from "react";
import { Activity, ArrowRight, Eye, EyeOff, Shield } from "lucide-react";

export default function AuthPage({ onAuthenticate, busy, error, clearError }) {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  async function submit(event) {
    event.preventDefault();
    await onAuthenticate(mode, email, password);
  }

  function changeMode(nextMode) {
    clearError();
    setMode(nextMode);
  }

  return (
    <main className="auth-shell">
      <div className="auth-glow auth-glow-one" />
      <div className="auth-glow auth-glow-two" />
      <section className="auth-card">
        <div className="auth-brand">
          <div className="brand-mark"><Shield size={22} /></div>
          <div><strong>darkwatch</strong><span>DEFENSIVE INTELLIGENCE</span></div>
        </div>
        <div className="auth-eyebrow"><Activity size={14} /> PRIVATE LOCAL WORKSPACE</div>
        <h1>{mode === "login" ? "Welcome back" : "Create your workspace"}</h1>
        <p className="auth-description">
          {mode === "login"
            ? "Sign in to review your synthetic exposure monitoring."
            : "Create an account to start monitoring your sample keywords."}
        </p>
        <div className="auth-tabs" role="tablist" aria-label="Account action">
          <button className={mode === "login" ? "auth-tab active" : "auth-tab"} onClick={() => changeMode("login")}>Sign in</button>
          <button className={mode === "register" ? "auth-tab active" : "auth-tab"} onClick={() => changeMode("register")}>Create account</button>
        </div>
        <form className="auth-form" onSubmit={submit}>
          <label htmlFor="email">Email address</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@organization.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            maxLength={254}
            required
          />
          <label htmlFor="password">Password</label>
          <div className="password-input">
            <input
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              placeholder="At least 12 characters"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={12}
              maxLength={72}
              required
            />
            <button type="button" className="password-toggle" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"}>
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
          {error && <div className="form-error" role="alert">{error}</div>}
          <button className="button button-primary auth-submit" disabled={busy}>
            {busy ? "Please wait…" : mode === "login" ? "Sign in securely" : "Create account"}
            {!busy && <ArrowRight size={16} />}
          </button>
        </form>
        <div className="auth-footnote"><Shield size={14} /> All scans use local synthetic data only.</div>
      </section>
      <footer className="auth-footer">DARKWATCH <span>·</span> DEFENSIVE THREAT INTELLIGENCE <span>·</span> MOCK MODE</footer>
    </main>
  );
}
