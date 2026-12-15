import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "@iconify/react";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import homePageGif from "@/assets/homePagegif.gif";
import heroLightModeImg from "@/assets/heroLightMode.jpg";

import { LogistelLogo } from "@/components/LogistelLogo";
import { TelegramCommunityWidget } from "@/components/TelegramCommunityWidget";
import { ThemeToggle } from "@/components/ThemeToggle";

export function LandingPage() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { actualTheme } = useTheme();
  const isDark = actualTheme === "dark";
  const telegramUrl = import.meta.env.VITE_TELEGRAM_COMMUNITY_URL || "https://t.me/logistel_community";

  // Set page title & scroll-reveal observer for sections and cards
  useEffect(() => {
    document.title = "Logistel | The Operating System for Global Logistics";

    const elements = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    if (!("IntersectionObserver" in window)) {
      elements.forEach((el) => el.classList.add("is-visible", "reveal-done"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const el = entry.target as HTMLElement;
            el.classList.add("is-visible");
            const delayMs = parseInt(el.dataset.revealDelay || "0", 10);
            window.setTimeout(() => el.classList.add("reveal-done"), delayMs + 700);
            observer.unobserve(el);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="min-h-screen w-full bg-slate-50 text-slate-900 dark:bg-[#080d1a] dark:text-slate-100 font-sans relative overflow-x-hidden selection:bg-teal-500 selection:text-slate-950 transition-colors duration-200">

      {/* ─── Dynamic Visual Canvas (Theme-Aware) ─── */}
      {isDark ? (
        <div className="absolute top-0 left-0 w-full h-[640px] z-0 overflow-hidden pointer-events-none opacity-40">
          {/* Dark Mode: Real Dynamic Logistics Grid Animated Canvas (GIF) */}
          <img
            src={homePageGif}
            alt="Logistel Hero Background"
            className="w-full h-full object-cover object-center filter saturate-[1.2] brightness-75 contrast-125"
          />
          {/* Crisp gradient overlay that fades into dark theme below */}
          <div className="absolute inset-0 bg-gradient-to-b from-[#080d1a]/30 via-[#080d1a]/40 to-[#080d1a]"></div>
        </div>
      ) : (
        <div className="absolute top-0 left-0 w-full h-[680px] sm:h-[720px] z-0 overflow-hidden pointer-events-none">
          {/* Light Mode: Clean custom high-key 3D logistics hero backdrop (no grid lines) */}
          <img
            src={heroLightModeImg}
            alt="Logistel Daylight Fleet, Warehouses, and Live GPS Dispatch Network"
            className="absolute inset-0 w-full h-full object-cover object-bottom opacity-95 mix-blend-multiply"
          />
          {/* Strong center clarity halo so headline & subtitle stay razor-sharp over the illustration */}
          <div
            className="absolute inset-0"
            style={{
              backgroundImage:
                "radial-gradient(ellipse at 50% 38%, rgba(248, 250, 252, 0.9) 0%, rgba(248, 250, 252, 0.6) 40%, rgba(248, 250, 252, 0) 70%)",
            }}
          />
          {/* Smooth fade into bg-slate-50 at the bottom edge */}
          <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-b from-transparent to-slate-50"></div>
        </div>
      )}

      {/* Ambient Radial Color Blobs */}
      <div className="absolute top-0 left-1/4 w-[500px] h-[500px] bg-teal-500/15 dark:bg-teal-500/20 rounded-full blur-[120px] -z-10 pointer-events-none mix-blend-multiply dark:mix-blend-screen"></div>
      <div className="absolute top-96 right-1/4 w-[400px] h-[400px] bg-sky-500/10 dark:bg-sky-500/15 rounded-full blur-[100px] -z-10 pointer-events-none mix-blend-multiply dark:mix-blend-screen"></div>

      {/* ─── TOP APP BAR NAVIGATION ─── */}
      <nav className="fixed top-0 left-0 w-full z-50 flex items-center justify-between px-6 md:px-12 h-16 bg-white/80 dark:bg-[#080d1a]/85 backdrop-blur-xl border-b border-slate-200 dark:border-slate-800/80 transition-colors duration-200">
        <LogistelLogo size="md" onClick={() => navigate("/")} titleClassName="text-teal-600 dark:text-teal-400" />

        {/* Navigation Links */}
        <div className="hidden md:flex items-center gap-8">
          <a href="#features" className="text-xs font-semibold text-slate-600 hover:text-teal-600 dark:text-slate-400 dark:hover:text-teal-400 uppercase tracking-widest transition-colors">Features</a>
          <a href="#solutions" className="text-xs font-semibold text-slate-600 hover:text-teal-600 dark:text-slate-400 dark:hover:text-teal-400 uppercase tracking-widest transition-colors">Solutions</a>
          <a href="#pricing" className="text-xs font-semibold text-slate-600 hover:text-teal-600 dark:text-slate-400 dark:hover:text-teal-400 uppercase tracking-widest transition-colors">Pricing</a>
          <button
            onClick={() => navigate("/track")}
            className="text-xs font-semibold text-teal-600 hover:text-teal-700 dark:text-teal-400 dark:hover:text-teal-300 uppercase tracking-widest transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <Icon icon="solar:map-point-wave-bold" className="text-sm" />
            <span>Track Shipment</span>
          </button>
        </div>

        {/* Call to Actions */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          {/* Light / Dark Mode Toggle */}
          <ThemeToggle variant="compact" />

          <a
            href={telegramUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Telegram Community"
            className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-900/90 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 flex items-center justify-center transition-all hover:scale-105 active:scale-95 shadow-sm"
          >
            <Icon icon="logos:telegram" className="text-lg" />
          </a>

          <button
            onClick={() => navigate("/track")}
            className="px-3 py-1.5 rounded-xl bg-teal-500/10 hover:bg-teal-500/20 text-teal-700 dark:text-teal-300 border border-teal-500/30 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shadow-sm"
          >
            <Icon icon="solar:map-point-wave-bold" className="text-sm text-teal-600 dark:text-teal-400 animate-pulse" />
            <span className="hidden sm:inline">Track</span> Order
          </button>

          {isAuthenticated ? (
            <button
              onClick={() => navigate("/dashboard")}
              className="bg-teal-500 hover:bg-teal-400 text-slate-950 px-4 py-2 rounded-xl text-xs font-extrabold uppercase tracking-wider transition-all cursor-pointer shadow-sm flex items-center gap-1.5"
            >
              <span>Dashboard</span>
              <Icon icon="lucide:arrow-right" className="text-sm text-slate-950" />
            </button>
          ) : (
            <>
              <button
                onClick={() => navigate("/login")}
                className="text-slate-700 hover:text-teal-600 dark:text-slate-300 dark:hover:text-teal-400 text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer"
              >
                Sign In
              </button>
              <button
                onClick={() => navigate("/onboard")}
                className="bg-teal-500 hover:bg-teal-400 text-slate-950 px-4 py-2 rounded-xl text-xs font-extrabold uppercase tracking-wider transition-all cursor-pointer shadow-sm"
              >
                Get Started
              </button>
            </>
          )}
        </div>
      </nav>

      {/* ─── MAIN CANVAS CONTENT ─── */}
      <main className="flex-grow pt-24 pb-16 px-6 md:px-12 max-w-7xl mx-auto w-full z-10 flex flex-col gap-16">

        {/* HERO HEADER SECTION */}
        <section className="flex flex-col items-center justify-center text-center py-16 md:py-24 relative">
          <div data-reveal data-reveal-delay="0" style={{ ["--reveal-delay" as any]: "0ms" }} className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 mb-6 shadow-sm">
            <span className="w-2 h-2 rounded-full bg-teal-500 dark:bg-teal-400 animate-pulse shadow-[0_0_8px_rgba(45,212,191,0.8)]"></span>
            <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider">Logistel OS v2.4 Live</span>
          </div>

          <h1 data-reveal data-reveal-delay="100" style={{ ["--reveal-delay" as any]: "100ms" }} className="font-display text-4xl md:text-6xl text-slate-900 dark:text-slate-100 font-bold tracking-tight mb-6 max-w-4xl leading-tight">
            Next-Gen Autonomous Freight Telematics & Route Dispatch
          </h1>

          <p data-reveal data-reveal-delay="200" style={{ ["--reveal-delay" as any]: "200ms" }} className="text-sm md:text-base font-medium text-slate-800 dark:text-slate-300 max-w-2xl mb-10 leading-relaxed">
            Transform chaotic global supply chain data into a streamlined, executable interface. Achieve unprecedented technical precision, reduce operational bloat, and unlock massive cost-savings across your entire fleet ecosystem.
          </p>

          {/* Action Buttons with Glassmorphic Design */}
          <div data-reveal data-reveal-delay="300" style={{ ["--reveal-delay" as any]: "300ms" }} className="flex flex-col sm:flex-row gap-4 w-full sm:w-auto">
            <button
              onClick={() => navigate("/track")}
              className="glass-panel border border-teal-600/40 dark:border-teal-500/50 bg-white/85 dark:bg-teal-500/20 hover:bg-teal-50 dark:hover:bg-teal-500/30 text-slate-900 dark:text-white backdrop-blur-xl px-8 py-4 rounded-xl text-sm font-bold transition-all shadow-xl shadow-teal-500/10 flex items-center justify-center gap-2 cursor-pointer active:scale-95 hover:border-teal-500"
            >
              <Icon icon="solar:map-point-wave-bold" className="text-teal-600 dark:text-teal-400 text-lg" />
              <span>Track a Shipment</span>
            </button>
            <button
              onClick={() => navigate("/onboard")}
              className="glass-panel border border-teal-600/35 dark:border-teal-500/40 bg-white/85 dark:bg-teal-500/15 hover:bg-teal-50 dark:hover:bg-teal-500/25 text-slate-900 dark:text-white backdrop-blur-xl px-8 py-4 rounded-xl text-sm font-bold transition-all shadow-xl shadow-teal-500/10 flex items-center justify-center gap-2 cursor-pointer active:scale-95 hover:border-teal-500"
            >
              <Icon icon="solar:buildings-2-bold" className="text-teal-600 dark:text-teal-400 text-lg" />
              <span>Register Company</span>
            </button>
            <button
              onClick={() => navigate("/register")}
              className="glass-panel border border-slate-300 dark:border-slate-700/80 bg-white/85 dark:bg-slate-900/60 hover:bg-teal-50 dark:hover:bg-slate-800/80 text-slate-900 dark:text-white backdrop-blur-xl px-8 py-4 rounded-xl text-sm font-bold transition-all shadow-xl shadow-slate-900/5 flex items-center justify-center gap-2 cursor-pointer active:scale-95 hover:border-teal-500 dark:hover:border-slate-500"
            >
              <Icon icon="solar:delivery-bold" className="text-teal-600 dark:text-teal-400 text-lg" />
              <span>Join as Driver</span>
            </button>
          </div>
        </section>

        {/* ─── VALUE PROPOSITIONS BENTO GRID (6 Feature Cards) ─── */}
        <section id="features" className="py-8 scroll-mt-20">
          <div data-reveal className="text-center mb-16">
            <span className="text-[10px] font-bold text-teal-700 dark:text-teal-400 uppercase tracking-widest bg-white dark:bg-slate-900/90 px-3.5 py-1.5 rounded-full border border-slate-200 dark:border-slate-800 shadow-sm">
              Full Logistics Platform Capabilities
            </span>
            <h2 className="font-display text-2xl md:text-4xl text-slate-900 dark:text-slate-100 font-bold mt-4 mb-4">
              Engineered for Operational Excellence
            </h2>
            <p className="text-xs md:text-sm text-slate-600 dark:text-slate-400 max-w-xl mx-auto leading-relaxed">
              Real-road routing, tamper-proof GPS telemetry audits, and automated dynamic pricing built for modern carrier fleets.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

            {/* Bento Card 1: OSRM Real-Road Engine */}
            <div data-reveal data-reveal-delay="0" style={{ ["--reveal-delay" as any]: "0ms" }} className="glass-panel rounded-2xl p-6 flex flex-col h-[320px] group hover:border-teal-500/40 hover:-translate-y-1.5 hover:shadow-xl hover:shadow-teal-500/10 transition-all border border-slate-200 dark:border-slate-800 relative overflow-hidden">
              <div className="absolute inset-0 opacity-5 pointer-events-none bg-[radial-gradient(circle_at_center,rgba(45,52,73,0.4)_1px,transparent_1px)] bg-[size:16px_16px]"></div>
              <div className="relative z-10 flex flex-col h-full">
                <div className="w-12 h-12 rounded-xl bg-teal-500/10 flex items-center justify-center mb-5 border border-teal-500/20 group-hover:border-teal-500/50 group-hover:scale-110 transition-all">
                  <Icon icon="solar:routing-bold-duotone" className="text-teal-600 dark:text-teal-400 text-2xl" />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-2">OSRM Real-Road Engine</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed flex-grow">
                  Turn-by-turn road geometry, accurate drive-time ETAs, and interactive polyline maps snapped directly to actual transport highways.
                </p>
                <div className="mt-auto flex items-center justify-between border-t border-slate-200 dark:border-slate-800/80 pt-4">
                  <span className="text-[10px] font-mono text-teal-600 dark:text-teal-400">OpenSource Routing Engine</span>
                  <Icon icon="lucide:arrow-right" className="text-slate-400 group-hover:text-teal-500 group-hover:translate-x-1 transition-all" />
                </div>
              </div>
            </div>

            {/* Bento Card 2: GPS Breadcrumb Audit Trail */}
            <div data-reveal data-reveal-delay="100" style={{ ["--reveal-delay" as any]: "100ms" }} className="glass-panel rounded-2xl p-6 flex flex-col h-[320px] group hover:border-orange-500/40 hover:-translate-y-1.5 hover:shadow-xl hover:shadow-orange-500/10 transition-all border border-slate-200 dark:border-slate-800 relative overflow-hidden">
              <div className="relative z-10 flex flex-col h-full">
                <div className="w-12 h-12 rounded-xl bg-orange-500/10 flex items-center justify-center mb-5 border border-orange-500/20 group-hover:border-orange-500/50 group-hover:scale-110 transition-all">
                  <Icon icon="solar:map-point-wave-bold-duotone" className="text-orange-500 dark:text-orange-400 text-2xl" />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-2">GPS Breadcrumb Audit</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed flex-grow">
                  Anti-cargo diversion & transloading fraud prevention. Every driver location update is permanently logged for complete map replay.
                </p>
                <div className="mt-auto flex items-center justify-between border-t border-slate-200 dark:border-slate-800/80 pt-4">
                  <span className="text-[10px] font-mono text-orange-500 dark:text-orange-400">Append-Only Audit Ledger</span>
                  <Icon icon="lucide:arrow-right" className="text-slate-400 group-hover:text-orange-500 group-hover:translate-x-1 transition-all" />
                </div>
              </div>
            </div>

            {/* Bento Card 3: Dynamic Distance Pricing */}
            <div data-reveal data-reveal-delay="200" style={{ ["--reveal-delay" as any]: "200ms" }} className="glass-panel rounded-2xl p-6 flex flex-col h-[320px] group hover:border-emerald-500/40 hover:-translate-y-1.5 hover:shadow-xl hover:shadow-emerald-500/10 transition-all border border-slate-200 dark:border-slate-800 relative overflow-hidden">
              <div className="relative z-10 flex flex-col h-full">
                <div className="w-12 h-12 rounded-xl bg-emerald-500/10 flex items-center justify-center mb-5 border border-emerald-500/20 group-hover:border-emerald-500/50 group-hover:scale-110 transition-all">
                  <Icon icon="solar:calculator-minimalistic-bold-duotone" className="text-emerald-600 dark:text-emerald-400 text-2xl" />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-2">Dynamic Fare Engine</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed flex-grow">
                  Automated pricing rules based on road distance (km), base fares, and vehicle type multipliers (Bike, Car, Van, Truck).
                </p>
                <div className="mt-auto flex items-center justify-between border-t border-slate-200 dark:border-slate-800/80 pt-4">
                  <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">Real-time Rate Calculator</span>
                  <Icon icon="lucide:arrow-right" className="text-slate-400 group-hover:text-emerald-500 group-hover:translate-x-1 transition-all" />
                </div>
              </div>
            </div>

            {/* Bento Card 4: Digital Proof of Delivery */}
            <div data-reveal data-reveal-delay="0" style={{ ["--reveal-delay" as any]: "0ms" }} className="glass-panel rounded-2xl p-6 flex flex-col h-[320px] group hover:border-sky-500/40 hover:-translate-y-1.5 hover:shadow-xl hover:shadow-sky-500/10 transition-all border border-slate-200 dark:border-slate-800 relative overflow-hidden">
              <div className="relative z-10 flex flex-col h-full">
                <div className="w-12 h-12 rounded-xl bg-sky-500/10 flex items-center justify-center mb-5 border border-sky-500/20 group-hover:border-sky-500/50 group-hover:scale-110 transition-all">
                  <Icon icon="solar:verified-check-bold-duotone" className="text-sky-600 dark:text-sky-400 text-2xl" />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-2">Proof of Delivery (POD)</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed flex-grow">
                  Digital signature canvas capture, photo proof uploads, and secure OTP handoff codes to guarantee delivery fulfillment.
                </p>
                <div className="mt-auto flex items-center justify-between border-t border-slate-200 dark:border-slate-800/80 pt-4">
                  <span className="text-[10px] font-mono text-sky-600 dark:text-sky-400">OTP & Signature Verification</span>
                  <Icon icon="lucide:arrow-right" className="text-slate-400 group-hover:text-sky-500 group-hover:translate-x-1 transition-all" />
                </div>
              </div>
            </div>

            {/* Bento Card 5: Real-time Socket Dispatch */}
            <div data-reveal data-reveal-delay="100" style={{ ["--reveal-delay" as any]: "100ms" }} className="glass-panel rounded-2xl p-6 flex flex-col h-[320px] group hover:border-indigo-500/40 hover:-translate-y-1.5 hover:shadow-xl hover:shadow-indigo-500/10 transition-all border border-slate-200 dark:border-slate-800 relative overflow-hidden">
              <div className="relative z-10 flex flex-col h-full">
                <div className="w-12 h-12 rounded-xl bg-indigo-500/10 flex items-center justify-center mb-5 border border-indigo-500/20 group-hover:border-indigo-500/50 group-hover:scale-110 transition-all">
                  <Icon icon="solar:transmission-bold-duotone" className="text-indigo-600 dark:text-indigo-400 text-2xl" />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-2">Live Socket Dispatch</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed flex-grow">
                  Bi-directional Socket.io telemetry streaming driver coordinates live to dispatchers and end customers with sub-50ms latency.
                </p>
                <div className="mt-auto flex items-center justify-between border-t border-slate-200 dark:border-slate-800/80 pt-4">
                  <span className="text-[10px] font-mono text-indigo-600 dark:text-indigo-400">WebSocket Live Telemetry</span>
                  <Icon icon="lucide:arrow-right" className="text-slate-400 group-hover:text-indigo-500 group-hover:translate-x-1 transition-all" />
                </div>
              </div>
            </div>

            {/* Bento Card 6: Developer REST API & Webhooks */}
            <div data-reveal data-reveal-delay="200" style={{ ["--reveal-delay" as any]: "200ms" }} className="glass-panel rounded-2xl p-6 flex flex-col h-[320px] group hover:border-violet-500/40 hover:-translate-y-1.5 hover:shadow-xl hover:shadow-violet-500/10 transition-all border border-slate-200 dark:border-slate-800 relative overflow-hidden">
              <div className="relative z-10 flex flex-col h-full">
                <div className="w-12 h-12 rounded-xl bg-violet-500/10 flex items-center justify-center mb-5 border border-violet-500/20 group-hover:border-violet-500/50 group-hover:scale-110 transition-all">
                  <Icon icon="solar:code-square-bold-duotone" className="text-violet-600 dark:text-violet-400 text-2xl" />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-2">Developer API & Webhooks</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed flex-grow">
                  Let e-commerce stores, pharmacies, and marketplaces connect directly to your fleet. Automate order booking, distance pricing, and real-time status webhooks.
                </p>
                <div className="mt-auto flex items-center justify-between border-t border-slate-200 dark:border-slate-800/80 pt-4">
                  <span className="text-[10px] font-mono text-violet-600 dark:text-violet-400">REST API & Webhooks Engine</span>
                  <Icon icon="lucide:arrow-right" className="text-slate-400 group-hover:text-violet-500 group-hover:translate-x-1 transition-all" />
                </div>
              </div>
            </div>

          </div>
        </section>

        {/* ─── SOLUTIONS SECTION ─── */}
        <section id="solutions" className="py-16 scroll-mt-20 border-t border-slate-200 dark:border-slate-900/60">
          <div data-reveal className="text-center mb-16">
            <span className="text-[10px] font-bold text-teal-700 dark:text-teal-400 uppercase tracking-widest bg-white dark:bg-slate-900/80 px-3.5 py-1.5 rounded-full border border-slate-200 dark:border-slate-800 shadow-sm">
              Ecosystem Roles
            </span>
            <h2 className="font-display text-2xl md:text-3xl text-slate-900 dark:text-slate-100 font-bold mt-4 mb-4">
              Unified Solutions for Every Stakeholder
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-lg mx-auto leading-relaxed">
              Logistel brings dispatchers, drivers, and customers together in one seamless, real-time environment.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-5xl mx-auto items-stretch">
            {/* Solution 1: Dispatchers */}
            <div data-reveal data-reveal-delay="0" style={{ ["--reveal-delay" as any]: "0ms" }} className="glass-panel rounded-2xl p-6 border border-slate-200 dark:border-slate-800/80 flex flex-col group hover:border-teal-500/40 hover:-translate-y-1.5 hover:shadow-xl hover:shadow-teal-500/10 transition-all duration-300">
              <div className="w-10 h-10 rounded-xl bg-teal-500/10 border border-teal-500/20 flex items-center justify-center mb-5 group-hover:scale-110 transition-transform">
                <Icon icon="solar:user-speak-bold-duotone" className="text-teal-600 dark:text-teal-400 text-xl" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-2">For Fleet Dispatchers</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Complete visibility of your operations. Manage your fleet, assign shipments, and monitor delivery earnings with real-time maps.
              </p>
            </div>

            {/* Solution 2: Drivers */}
            <div data-reveal data-reveal-delay="120" style={{ ["--reveal-delay" as any]: "120ms" }} className="glass-panel rounded-2xl p-6 border border-slate-200 dark:border-slate-800/80 flex flex-col group hover:border-amber-500/40 hover:-translate-y-1.5 hover:shadow-xl hover:shadow-amber-500/10 transition-all duration-300">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center mb-5 group-hover:scale-110 transition-transform">
                <Icon icon="solar:transmission-bold-duotone" className="text-amber-600 dark:text-amber-400 text-xl" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-2">For Delivery Drivers</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                A simple mobile companion desk. Access active shipments, coordinate routes, and upload instant digital proof of delivery (POD).
              </p>
            </div>

            {/* Solution 3: Customers */}
            <div data-reveal data-reveal-delay="240" style={{ ["--reveal-delay" as any]: "240ms" }} className="glass-panel rounded-2xl p-6 border border-slate-200 dark:border-slate-800/80 flex flex-col group hover:border-sky-500/40 hover:-translate-y-1.5 hover:shadow-xl hover:shadow-sky-500/10 transition-all duration-300">
              <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center mb-5 group-hover:scale-110 transition-transform">
                <Icon icon="solar:bill-list-bold-duotone" className="text-sky-600 dark:text-sky-400 text-xl" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-2">For End Customers</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Zero friction package tracking. Book orders directly through your portal and watch package movements in real-time.
              </p>
            </div>
          </div>
        </section>

        {/* ─── PRICING SECTION ─── */}
        <section id="pricing" className="py-12 scroll-mt-20 border-t border-slate-200 dark:border-slate-900/60 pt-16">
          <div data-reveal className="text-center mb-16">
            <h2 className="font-display text-2xl md:text-3xl text-slate-900 dark:text-slate-100 font-bold mb-4">
              Flexible Plans Built for Growth
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-lg mx-auto leading-relaxed">
              No hidden fees, no credit card required to start. Select a tier that fits your fleet's delivery volume.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-5xl mx-auto items-stretch">

            {/* Tier 1: 30-Day Free Pilot */}
            <div data-reveal data-reveal-delay="0" style={{ ["--reveal-delay" as any]: "0ms" }} className="glass-panel rounded-2xl p-8 flex flex-col border border-slate-200 dark:border-slate-800 relative hover:border-slate-300 dark:hover:border-slate-700 hover:-translate-y-1.5 hover:shadow-xl transition-all">
              <div className="mb-6">
                <span className="text-[10px] font-bold text-teal-700 dark:text-teal-400 uppercase tracking-widest bg-white dark:bg-slate-900 px-3 py-1 rounded-full border border-slate-200 dark:border-slate-800 shadow-sm">
                  30-Day Free Pilot
                </span>
                <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-4">Starter Pilot</h3>
                <p className="text-xs text-slate-500 mt-1">Full enterprise access for 30 days with zero upfront payment.</p>
              </div>
              <div className="mb-6 flex flex-col">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-3xl font-bold text-slate-900 dark:text-slate-100">$0</span>
                  <span className="text-xs text-teal-600 dark:text-teal-400 font-semibold">/ first 30 days</span>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">Renews at $65/month after trial</span>
              </div>
              <ul className="space-y-3.5 mb-8 flex-grow">
                <li className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                  <Icon icon="lucide:check" className="text-teal-500 dark:text-teal-400 text-sm shrink-0" />
                  <span><strong>30 days</strong> unrestricted pilot access</span>
                </li>
                <li className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                  <Icon icon="lucide:check" className="text-teal-500 dark:text-teal-400 text-sm shrink-0" />
                  <span>Up to 1,000 deliveries during trial</span>
                </li>
                <li className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                  <Icon icon="lucide:check" className="text-teal-500 dark:text-teal-400 text-sm shrink-0" />
                  <span>1 dispatcher dashboard seat</span>
                </li>
                <li className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                  <Icon icon="lucide:check" className="text-teal-500 dark:text-teal-400 text-sm shrink-0" />
                  <span>Distance-based quoting engine</span>
                </li>
                <li className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                  <Icon icon="lucide:check" className="text-teal-500 dark:text-teal-400 text-sm shrink-0" />
                  <span>Live customer map tracking links</span>
                </li>
                <li className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                  <Icon icon="lucide:check" className="text-teal-500 dark:text-teal-400 text-sm shrink-0" />
                  <span>Developer API sandbox & test keys</span>
                </li>
                <li className="flex items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
                  <Icon icon="lucide:shield-check" className="text-emerald-500 dark:text-emerald-400 text-sm shrink-0" />
                  <span>No credit card required to start</span>
                </li>
              </ul>
              <button
                onClick={() => navigate("/onboard")}
                className="w-full bg-slate-100 hover:bg-teal-500 hover:text-slate-950 text-slate-800 dark:bg-slate-900 dark:hover:bg-teal-500 dark:hover:text-slate-950 dark:text-slate-100 py-3 rounded-xl text-xs font-bold transition-all border border-slate-200 dark:border-slate-800 cursor-pointer text-center"
              >
                Start 30-Day Free Trial
              </button>
            </div>

            {/* Tier 2: Pro */}
            <div data-reveal data-reveal-delay="120" style={{ ["--reveal-delay" as any]: "120ms" }} className="glass-panel rounded-2xl p-8 flex flex-col border border-teal-500/40 relative shadow-xl shadow-teal-500/5 hover:-translate-y-1.5 hover:shadow-2xl hover:shadow-teal-500/15 transition-all">
              <div className="absolute -top-3 right-6 bg-teal-500 text-slate-950 text-[10px] font-extrabold uppercase tracking-widest px-3 py-1 rounded-full shadow-sm">
                Most Popular
              </div>
              <div className="mb-6">
                <span className="text-[10px] font-bold text-teal-700 dark:text-teal-400 uppercase tracking-widest bg-white dark:bg-slate-900 px-3 py-1 rounded-full border border-slate-200 dark:border-slate-800 shadow-sm">Growth</span>
                <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-4">Fleet Hub</h3>
                <p className="text-xs text-slate-500 mt-1">For expanding carriers managing regular drivers.</p>
              </div>
              <div className="mb-6 flex items-baseline gap-1">
                <span className="text-3xl font-bold text-slate-900 dark:text-slate-100">$65</span>
                <span className="text-xs text-slate-500">/ month</span>
              </div>
              <ul className="space-y-3.5 mb-8 flex-grow">
                <li className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                  <Icon icon="lucide:check" className="text-teal-500 dark:text-teal-400 text-sm shrink-0" />
                  <span>Up to 25,000 deliveries / month</span>
                </li>
                <li className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                  <Icon icon="lucide:check" className="text-teal-500 dark:text-teal-400 text-sm shrink-0" />
                  <span>5 dispatcher dashboard seats</span>
                </li>
                <li className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                  <Icon icon="lucide:check" className="text-teal-500 dark:text-teal-400 text-sm shrink-0" />
                  <span>Automated driver matching queue</span>
                </li>
                <li className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                  <Icon icon="lucide:check" className="text-teal-500 dark:text-teal-400 text-sm shrink-0" />
                  <span>OTP delivery handoff & signatures</span>
                </li>
                <li className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                  <Icon icon="lucide:check" className="text-teal-500 dark:text-teal-400 text-sm shrink-0" />
                  <span>Socket.io live map tracking</span>
                </li>
                <li className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                  <Icon icon="lucide:check" className="text-teal-500 dark:text-teal-400 text-sm shrink-0" />
                  <span><strong>Developer REST API & Webhooks</strong> for e-commerce</span>
                </li>
              </ul>
              <button
                onClick={() => navigate("/onboard")}
                className="w-full bg-[#29a195] hover:bg-[#22877d] text-slate-950 py-3 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-md text-center"
              >
                Upgrade Hub
              </button>
            </div>

            {/* Tier 3: Enterprise */}
            <div data-reveal data-reveal-delay="240" style={{ ["--reveal-delay" as any]: "240ms" }} className="glass-panel rounded-2xl p-8 flex flex-col border border-slate-200 dark:border-slate-800 relative hover:border-slate-300 dark:hover:border-slate-700 hover:-translate-y-1.5 hover:shadow-xl transition-all">
              <div className="mb-6">
                <span className="text-[10px] font-bold text-teal-700 dark:text-teal-400 uppercase tracking-widest bg-white dark:bg-slate-900 px-3 py-1 rounded-full border border-slate-200 dark:border-slate-800 shadow-sm">Custom</span>
                <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-4">Enterprise</h3>
                <p className="text-xs text-slate-500 mt-1">For national and global shipping networks.</p>
              </div>
              <div className="mb-6 flex items-baseline gap-1">
                <span className="text-3xl font-bold text-slate-900 dark:text-slate-100">Custom</span>
              </div>
              <ul className="space-y-3.5 mb-8 flex-grow">
                <li className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                  <Icon icon="lucide:check" className="text-teal-500 dark:text-teal-400 text-sm shrink-0" />
                  <span>Unlimited delivery volume</span>
                </li>
                <li className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                  <Icon icon="lucide:check" className="text-teal-500 dark:text-teal-400 text-sm shrink-0" />
                  <span>Unlimited dispatcher seats</span>
                </li>
                <li className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                  <Icon icon="lucide:check" className="text-teal-500 dark:text-teal-400 text-sm shrink-0" />
                  <span>White-label customer portals</span>
                </li>
                <li className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                  <Icon icon="lucide:check" className="text-teal-500 dark:text-teal-400 text-sm shrink-0" />
                  <span>Dedicated support & custom SLA</span>
                </li>
                <li className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                  <Icon icon="lucide:check" className="text-teal-500 dark:text-teal-400 text-sm shrink-0" />
                  <span>High-volume API quotas & custom webhook SLA</span>
                </li>
              </ul>
              <button
                onClick={() => window.location.href = "mailto:sales@logistel.com"}
                className="w-full bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800 dark:text-slate-100 py-3 rounded-xl text-xs font-bold transition-all border border-slate-200 dark:border-slate-800 cursor-pointer text-center"
              >
                Contact Sales
              </button>
            </div>

          </div>
        </section>

      </main>

      {/* ─── SMOOTH SCROLL & SCROLL-REVEAL ANIMATION STYLES ─── */}
      <style>{`
        html { scroll-behavior: smooth; }
        [data-reveal]:not(.is-visible):not(.reveal-done) {
          opacity: 0;
          transform: translateY(32px) scale(0.98);
        }
        [data-reveal]:not(.reveal-done) {
          transition: opacity 0.65s cubic-bezier(0.22, 1, 0.36, 1), transform 0.65s cubic-bezier(0.22, 1, 0.36, 1);
          transition-delay: var(--reveal-delay, 0ms);
          will-change: opacity, transform;
        }
        [data-reveal].is-visible:not(.reveal-done) {
          opacity: 1;
          transform: translateY(0) scale(1);
        }
        [data-reveal].reveal-done {
          opacity: 1;
          will-change: auto;
        }
        @media (prefers-reduced-motion: reduce) {
          [data-reveal] {
            opacity: 1 !important;
            transform: none !important;
            transition: none !important;
          }
        }
      `}</style>

      {/* ─── RICH ENTERPRISE FOOTER ─── */}
      <footer className="border-t border-slate-200 dark:border-slate-800/80 mt-20 pt-16 pb-12 bg-white/90 dark:bg-slate-950/80 backdrop-blur-2xl relative z-10 transition-colors duration-200">
        <div className="max-w-7xl mx-auto px-6 md:px-12">
          
          {/* Top Grid Section */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-10 pb-12 border-b border-slate-200 dark:border-slate-800/80">
            
            {/* Column 1: Brand & Bio */}
            <div className="md:col-span-1 flex flex-col gap-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-teal-500/10 border border-teal-500/30 flex items-center justify-center text-teal-600 dark:text-teal-400 font-bold text-sm">
                  L
                </div>
                <span className="font-display font-bold text-base text-slate-900 dark:text-slate-100 tracking-tight">
                  LOGISTEL <span className="text-teal-600 dark:text-teal-400 font-normal">SYSTEMS</span>
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Next-generation multi-tenant logistics & dispatch management platform engineered for real-road routing, telemetry audits, and automated pricing.
              </p>
              <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400 mt-2">
                <Icon icon="solar:letter-bold-duotone" className="text-teal-600 dark:text-teal-400 text-sm" />
                <span>support@logistel.com</span>
              </div>
            </div>

            {/* Column 2: Platform Capabilities */}
            <div className="flex flex-col gap-3">
              <h4 className="text-xs font-bold text-slate-900 dark:text-slate-200 uppercase tracking-wider">Capabilities</h4>
              <ul className="space-y-2.5 text-xs text-slate-600 dark:text-slate-400">
                <li><a href="#features" className="hover:text-teal-600 dark:hover:text-teal-400 transition-colors">OSRM Real-Road Engine</a></li>
                <li><a href="#features" className="hover:text-teal-600 dark:hover:text-teal-400 transition-colors">GPS Breadcrumb Audit</a></li>
                <li><a href="#features" className="hover:text-teal-600 dark:hover:text-teal-400 transition-colors">Dynamic Fare Calculator</a></li>
                <li><a href="#features" className="hover:text-teal-600 dark:hover:text-teal-400 transition-colors">Proof of Delivery (POD)</a></li>
                <li><a href="#features" className="hover:text-teal-600 dark:hover:text-teal-400 transition-colors">Live Socket Telemetry</a></li>
              </ul>
            </div>

            {/* Column 3: Ecosystem Portals */}
            <div className="flex flex-col gap-3">
              <h4 className="text-xs font-bold text-slate-900 dark:text-slate-200 uppercase tracking-wider">Ecosystem</h4>
              <ul className="space-y-2.5 text-xs text-slate-600 dark:text-slate-400">
                <li><button onClick={() => navigate("/onboard")} className="hover:text-teal-600 dark:hover:text-teal-400 transition-colors text-left cursor-pointer">Fleet Admin Portal</button></li>
                <li><button onClick={() => navigate("/register")} className="hover:text-teal-600 dark:hover:text-teal-400 transition-colors text-left cursor-pointer">Driver Onboarding</button></li>
                <li><button onClick={() => navigate("/login")} className="hover:text-teal-600 dark:hover:text-teal-400 transition-colors text-left cursor-pointer">Customer Dashboard</button></li>
                <li><button onClick={() => navigate("/track")} className="hover:text-teal-600 dark:hover:text-teal-400 transition-colors text-left cursor-pointer">Public Shipment Tracker</button></li>
              </ul>
            </div>

            {/* Column 4: Legal & Security */}
            <div className="flex flex-col gap-3">
              <h4 className="text-xs font-bold text-slate-900 dark:text-slate-200 uppercase tracking-wider">Legal & Security</h4>
              <ul className="space-y-2.5 text-xs text-slate-600 dark:text-slate-400">
                <li><a href="#" className="hover:text-teal-600 dark:hover:text-teal-400 transition-colors">Privacy Policy</a></li>
                <li><a href="#" className="hover:text-teal-600 dark:hover:text-teal-400 transition-colors">Terms of Service</a></li>
                <li><a href="#" className="hover:text-teal-600 dark:hover:text-teal-400 transition-colors">Refund & Return Policy</a></li>
                <li><a href="#" className="hover:text-teal-600 dark:hover:text-teal-400 transition-colors">Security Architecture</a></li>
              </ul>
            </div>

          </div>

          {/* Bottom Bar */}
          <div className="pt-8 flex flex-col md:flex-row justify-between items-center gap-4 text-xs text-slate-500">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse"></span>
              <span className="font-mono text-[11px]">All Systems Operational (99.98% Uptime)</span>
            </div>

            <div className="font-mono text-[11px]">
              © {new Date().getFullYear()} Logistel Systems Inc. All rights reserved.
            </div>

            <div className="flex items-center gap-4 text-slate-500 dark:text-slate-400">
              <a
                href={telegramUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Join our Telegram Community"
                className="hover:text-sky-500 dark:hover:text-sky-400 transition-colors flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:scale-110"
              >
                <Icon icon="logos:telegram" className="text-lg" />
              </a>
              <a href="#" className="hover:text-teal-600 dark:hover:text-teal-400 transition-colors"><Icon icon="solar:shield-check-bold-duotone" className="text-lg" /></a>
              <a href="#" className="hover:text-teal-600 dark:hover:text-teal-400 transition-colors"><Icon icon="solar:lock-bold-duotone" className="text-lg" /></a>
              <a href="#" className="hover:text-teal-600 dark:hover:text-teal-400 transition-colors"><Icon icon="solar:server-bold-duotone" className="text-lg" /></a>
            </div>
          </div>

        </div>
      </footer>

      {/* Floating Interactive Telegram Academy & Community Widget */}
      <TelegramCommunityWidget channelUrl={telegramUrl} />

    </div>
  );
}
