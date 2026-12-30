"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { readApiJson } from "@/lib/api-response";
import { apiUrl } from "@/lib/api-url";
import { ThemeToggle } from "../theme-provider";

// Minimal type for the Google GSI credential response
interface GoogleCredentialResponse {
  credential: string;
}

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

function safeReturnTo(): string | null {
  const requested = new URLSearchParams(window.location.search).get("returnTo");
  if (!requested || !requested.startsWith("/") || requested.startsWith("//") || requested.includes("\\")) {
    return null;
  }
  const destination = new URL(requested, window.location.origin);
  if (destination.origin !== window.location.origin) return null;
  return `${destination.pathname}${destination.search}${destination.hash}`;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: GoogleCredentialResponse) => void;
            auto_select?: boolean;
            use_fedcm_for_prompt?: boolean;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: string;
              size?: string;
              width?: number;
              text?: string;
              shape?: string;
            },
          ) => void;
          disableAutoSelect: () => void;
        };
      };
    };
  }
}

export default function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [installMessage, setInstallMessage] = useState("");
  const [appInstalled, setAppInstalled] = useState(false);
  const googleButtonRef = useRef<HTMLDivElement>(null);
  const backgroundVideoRef = useRef<HTMLVideoElement>(null);

  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "";

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches ||
      ("standalone" in navigator && navigator.standalone === true);
    const standaloneTimer = window.setTimeout(() => setAppInstalled(standalone), 0);

    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((registrationError: unknown) => {
        console.error("Clieto Fit service worker registration failed.", registrationError);
      });
    }

    function captureInstallPrompt(event: Event) {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    }

    function markInstalled() {
      setAppInstalled(true);
      setInstallPrompt(null);
      setInstallMessage("Clieto Fit is installed on this device.");
    }

    window.addEventListener("beforeinstallprompt", captureInstallPrompt);
    window.addEventListener("appinstalled", markInstalled);
    return () => {
      window.clearTimeout(standaloneTimer);
      window.removeEventListener("beforeinstallprompt", captureInstallPrompt);
      window.removeEventListener("appinstalled", markInstalled);
    };
  }, []);

  useEffect(() => {
    const video = backgroundVideoRef.current;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    function syncVideoPlayback() {
      if (!video) return;
      if (reducedMotion.matches) {
        video.pause();
        return;
      }

      void video.play().catch((playbackError: unknown) => {
        console.warn("Clieto Fit login background video could not start.", playbackError);
      });
    }

    syncVideoPlayback();
    reducedMotion.addEventListener("change", syncVideoPlayback);
    return () => reducedMotion.removeEventListener("change", syncVideoPlayback);
  }, []);

  // Called by GSI after the user picks a Google account
  const handleGoogleCredential = useCallback(
    async (response: GoogleCredentialResponse) => {
      setError("");
      setGoogleLoading(true);
      try {
        const apiResponse = await fetch(apiUrl("/api/auth/google"), {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken: response.credential }),
        });
        const result = await readApiJson<{ error?: string; redirectTo?: string }>(apiResponse);
        if (!apiResponse.ok) throw new Error(result.error ?? "Google sign-in failed.");
        router.replace(safeReturnTo() ?? result.redirectTo ?? "/dashboard");
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Google sign-in failed.");
      } finally {
        setGoogleLoading(false);
      }
    },
    [router],
  );

  // Load the GSI script once and render the button when ready
  useEffect(() => {
    if (!clientId) return;

    function initGoogle() {
      if (!window.google || !googleButtonRef.current) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: handleGoogleCredential,
        auto_select: false,
        use_fedcm_for_prompt: true,
      });
      window.google.accounts.id.renderButton(googleButtonRef.current, {
        theme: "outline",
        size: "large",
        width: googleButtonRef.current.offsetWidth || 360,
        text: "signin_with",
        shape: "rectangular",
      });
    }

    if (window.google) {
      initGoogle();
      return;
    }

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = initGoogle;
    document.head.appendChild(script);

    return () => {
      window.google?.accounts.id.disableAutoSelect();
    };
  }, [clientId, handleGoogleCredential]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const response = await fetch(apiUrl("/api/auth/login"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const result = await readApiJson<{ error?: string; redirectTo?: string }>(response);
      if (!response.ok) throw new Error(result.error ?? "Unable to sign in.");
      router.replace(safeReturnTo() ?? result.redirectTo ?? "/dashboard");
      router.refresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to sign in.");
    } finally {
      setLoading(false);
    }
  }

  async function installApp() {
    if (!installPrompt) {
      const isAppleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent);
      setInstallMessage(
        isAppleMobile
          ? "In Safari, tap Share, then choose Add to Home Screen."
          : "Open your browser menu and choose Install app or Add to Home screen.",
      );
      return;
    }

    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      setInstallPrompt(null);
      setInstallMessage(
        choice.outcome === "accepted"
          ? "Clieto Fit is being installed."
          : "You can install Clieto Fit later from your browser menu.",
      );
    } catch (installError) {
      console.error("Clieto Fit installation prompt failed.", installError);
      setInstallMessage("Installation could not start. Try your browser menu's Install app option.");
    }
  }

  return (
    <main className="login-shell">
      {/* Mixkit clip 100538: https://mixkit.co/free-stock-video/man-exercising-on-chest-press-machine-in-gym-100538/ */}
      <video
        ref={backgroundVideoRef}
        className="login-background-video"
        muted
        loop
        playsInline
        preload="metadata"
        poster="/videos/login-gym-poster.jpg"
        aria-hidden="true"
        tabIndex={-1}
      >
        <source src="/videos/login-gym-background.mp4" type="video/mp4" />
      </video>
      <div className="login-video-overlay" aria-hidden="true" />
      <section className="login-main">
        <ThemeToggle />
        <div className="login-brand">
          <Link className="brand" href="/">
            <span className="brand-mark">C</span>
            <span>clieto<span className="brand-accent">fit</span></span>
          </Link>
        </div>
        <div className="login-card">
          <span className="eyebrow">WELCOME BACK</span>
          <h2>Sign in to your account</h2>
          <p className="muted">Enter your credentials or continue with Google.</p>

          {/* Google Sign-In button rendered by GSI */}
          {clientId && (
            <div className="google-sso">
              <div
                ref={googleButtonRef}
                className="google-sso-button"
                aria-label="Sign in with Google"
              />
              {googleLoading && (
                <p className="google-sso-loading" aria-live="polite">Signing in with Google…</p>
              )}
            </div>
          )}

          {/* Divider */}
          {clientId && (
            <div className="login-divider" aria-hidden="true">
              <span>or</span>
            </div>
          )}

          <form onSubmit={submit} className="form-stack">
            <label className="field">
              <span>Email address</span>
              <input
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@yourgym.com"
              />
            </label>
            <label className="field">
              <span>Password</span>
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Your password"
              />
            </label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="button button-primary button-wide" disabled={loading || googleLoading}>
              {loading ? "Signing in..." : "Sign in"}
              <span aria-hidden="true">→</span>
            </button>
          </form>
          <p className="login-help">Need access? Ask your gym administrator to set up your account.</p>
          <section className="pwa-install" aria-label="Install Clieto Fit">
            <div className="pwa-install-copy">
              <Image src="/icons/icon-192.png" width={42} height={42} alt="" />
              <div>
                <strong>Use Clieto Fit like an app</strong>
                <span>Install it on this device for quick access.</span>
              </div>
            </div>
            {appInstalled ? (
              <span className="pwa-installed" role="status">Installed</span>
            ) : (
              <button className="button button-outline pwa-install-button" type="button" onClick={() => void installApp()}>
                <svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none">
                  <path d="M10 2.5v9m0 0 3.5-3.5M10 11.5 6.5 8M3.5 13.5v2a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Install app
              </button>
            )}
            {installMessage && <p className="pwa-install-message" role="status">{installMessage}</p>}
          </section>
          <div className="login-security"><span aria-hidden="true">◈</span> Secure sign-in · Your gym data stays private</div>
        </div>
      </section>
    </main>
  );
}
