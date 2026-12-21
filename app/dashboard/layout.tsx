"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import {
   ApiAuthError, apiFetch, clearSession } from "@/lib/api";
import { 
  LayoutDashboard, 
  Users, 
  Building2,
  Layers,
  UserCircle, 
  LogOut, 
  Menu,
  Building,
  CreditCard,
  Info,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Wallet,
  AlertTriangle,
} from "lucide-react";
import { Onboarding } from "@/components/dashboard/Onboarding";
import { AnimatePresence } from "framer-motion";
import { useTranslations, useLocale } from "next-intl";

const STORAGE_KEY = "oson_uy_developer_name";
const TOKEN_KEY = "oson_uy_token";
const getInitialName = () =>
  typeof window === "undefined" ? "" : (window.localStorage.getItem(STORAGE_KEY) ?? "");
const getInitialToken = () =>
  typeof window === "undefined" ? "" : (window.localStorage.getItem(TOKEN_KEY) ?? "");

export default function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const t = useTranslations("Dashboard");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [developerName, setDeveloperName] = useState(getInitialName);
  const [draftName, setDraftName] = useState(getInitialName);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [token, setToken] = useState(getInitialToken);
  const [isRegister, setIsRegister] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [accountRole, setAccountRole] = useState<"OWNER" | "MANAGER" | "SALES">("OWNER");
  /** Права в проектах с CRM (тариф Ultra): какие сквозные разделы показать. */
  const [crmAccess, setCrmAccess] = useState({ contracts: false, payments: false, finance: false });

  const toggleLocale = () => {
    const nextLocale = locale === "ru" ? "uz" : "ru";
    fetch("/api/locale", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ locale: nextLocale }),
    }).finally(() => {
      router.refresh();
    });
  };

  useEffect(() => {
    const hasSeenOnboarding = window.localStorage.getItem("oson_uy_onboarding_seen");
    if (!hasSeenOnboarding && developerName && token) {
      setShowOnboarding(true);
    }
  }, [developerName, token]);

  const closeOnboarding = () => {
    setShowOnboarding(false);
    window.localStorage.setItem("oson_uy_onboarding_seen", "true");
  };

  const saveName = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void (async () => {
      try {
        setError(null);
        const endpoint = isRegister ? "register" : "login";
        const data = await apiFetch<{
          token: string;
          developer: { name: string };
        }>(`/auth/${endpoint}`, {
          method: "POST",
          body: JSON.stringify(
            isRegister
              ? { name: draftName.trim(), email: email.trim(), password }
              : { email: email.trim(), password },
          ),
        });
        window.localStorage.setItem(STORAGE_KEY, data.developer.name);
        window.localStorage.setItem(TOKEN_KEY, data.token);
        setDeveloperName(data.developer.name);
        setToken(data.token);
        setCheckingSession(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Ошибка авторизации");
      }
    })();
  };

  const logout = () => {
    clearSession();
    setDeveloperName("");
    setToken("");
    setCheckingSession(false);
    setIsSidebarOpen(false);
  };

  useEffect(() => {
    void (async () => {
      if (!token) {
        setCheckingSession(false);
        return;
      }
      try {
        await apiFetch<{ developerId: number }>("/auth/me");
        // роль аккаунта → адаптируем навигацию под сотрудника
        const dev = await apiFetch<{ accountRole?: "OWNER" | "MANAGER" | "SALES" }>(
          "/developers",
        );
        if (dev.accountRole) setAccountRole(dev.accountRole);
        // Сквозные разделы CRM — только если есть проекты на Ultra (старый API отдаст 404)
        try {
          const crm = await apiFetch<{ permissions: Record<string, boolean> }[]>("/crm/projects");
          setCrmAccess({
            contracts: crm.length > 0,
            payments: crm.some((p) => p.permissions.payments),
            finance: crm.some((p) => p.permissions.finance),
          });
        } catch {
          /* раздел недоступен */
        }
      } catch (err) {
        if (err instanceof ApiAuthError) {
          logout();
        }
      } finally {
        setCheckingSession(false);
      }
    })();
  }, [token]);

  // Пункты меню с уровнем доступа: sales — минимум, manager — без биллинга, owner — всё
  const ALL_NAV = [
    { name: t("nav.dashboard"), href: "/dashboard", icon: LayoutDashboard, min: "SALES", group: "main" },
    { name: t("nav.leads"), href: "/dashboard/leads", icon: Users, min: "SALES", group: "main" },
    { name: t("nav.projects"), href: "/dashboard/projects", icon: Building2, min: "SALES", group: "main" },
    { name: t("nav.crmContracts"), href: "/dashboard/crm/contracts", icon: FileText, min: "SALES", crm: "contracts", group: "sales" },
    { name: t("nav.crmPayments"), href: "/dashboard/crm/payments", icon: Wallet, min: "SALES", crm: "payments", group: "sales" },
    { name: t("nav.crmDebtors"), href: "/dashboard/crm/debtors", icon: AlertTriangle, min: "SALES", crm: "finance", group: "sales" },
    { name: t("nav.progress"), href: "/dashboard/progress", icon: CheckCircle2, min: "MANAGER", group: "object" },
    { name: t("nav.floors"), href: "/dashboard/floors", icon: Layers, min: "MANAGER", group: "object" },
    { name: t("nav.subscriptions"), href: "/dashboard/subscriptions", icon: CreditCard, min: "OWNER", group: "account" },
    { name: t("nav.profile"), href: "/dashboard/profile", icon: UserCircle, min: "OWNER", group: "account" },
  ] as const;
  const RANK: Record<string, number> = { SALES: 0, MANAGER: 1, OWNER: 2 };
  const navItems = ALL_NAV.filter(
    (i) => RANK[accountRole] >= RANK[i.min] && (!("crm" in i) || crmAccess[i.crm]),
  );
  const navGroups = (["main", "sales", "object", "account"] as const)
    .map((key) => ({ key, items: navItems.filter((i) => i.group === key) }))
    .filter((g) => g.items.length > 0);
  // Внутренние страницы (проект, договор) тоже подсвечивают свой раздел
  const isActiveHref = (href: string) =>
    href === "/dashboard"
      ? pathname === href
      : pathname === href || pathname.startsWith(`${href}/`);
  const roleLabel =
    accountRole === "SALES"
      ? "Отдел продаж"
      : accountRole === "MANAGER"
        ? "Менеджер"
        : t("common.developer");

  const sidebarClass = `fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-slate-200 transition-transform duration-300 transform md:translate-x-0 ${isSidebarOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full"}`;

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col md:flex-row">
      {/* Sidebar Desktop & Mobile */}
      <aside className={sidebarClass}>
        <div className="flex h-full min-h-0 flex-col">
          {/* Logo Section */}
          <div className="shrink-0 px-5 py-5">
            <Link href="/dashboard" className="flex items-center gap-3">
              <div className="rounded-xl bg-[#1E3A8A] p-2 text-white">
                <Building className="h-5 w-5" />
              </div>
              <div>
                <p className="text-lg font-black leading-tight text-[#1E3A8A]">Oson <span className="text-[#F97316]">Uy</span></p>
                <p className="text-[11px] font-medium text-slate-500">{t("nav.cabinet")}</p>
              </div>
            </Link>
          </div>

          {/* Navigation */}
          <nav className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
            {navGroups.map((group) => (
              <div key={group.key} className="mb-3">
                {group.key !== "main" && (
                  <p className="px-3 pb-1 text-[11px] font-semibold text-slate-400">
                    {t(`nav.groups.${group.key}`)}
                  </p>
                )}
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const isActive = isActiveHref(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={isActive ? "page" : undefined}
                        onClick={() => setIsSidebarOpen(false)}
                        className={`group flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${
                          isActive
                            ? "bg-[#1E3A8A] text-white"
                            : "text-slate-600 hover:bg-slate-100 hover:text-[#1E3A8A]"
                        }`}
                      >
                        <item.icon className={`h-[18px] w-[18px] shrink-0 ${isActive ? "text-white" : "text-slate-400 group-hover:text-[#1E3A8A]"}`} />
                        {item.name}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          {/* Bottom Section */}
          <div className="shrink-0 border-t border-slate-100 p-3">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setShowOnboarding(true);
                  setIsSidebarOpen(false);
                }}
                className="flex flex-1 items-center gap-2 rounded-xl px-3 py-2 text-[13px] font-semibold text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#1E3A8A]"
              >
                <Info className="h-4 w-4" />
                {t("nav.onboarding")}
              </button>
              <button
                type="button"
                onClick={toggleLocale}
                className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-[13px] font-semibold text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#1E3A8A]"
              >
                <Globe className="h-4 w-4" />
                {locale === "ru" ? "O'zbekcha" : "Русский"}
              </button>
            </div>
            <div className="mt-2 flex items-center gap-2 rounded-xl bg-slate-50 py-2 pl-3 pr-2">
              <div className="min-w-0 flex-1">
                {/* До проверки сессии имя не показываем: на сервере его нет */}
                <p className="truncate text-sm font-bold text-slate-900">
                  {(!checkingSession && developerName) || "—"}
                </p>
                <p className="text-[11px] font-medium text-slate-500">{roleLabel}</p>
              </div>
              <button
                type="button"
                onClick={logout}
                aria-label={t("common.logout")}
                title={t("common.logout")}
                className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
              >
                <LogOut className="h-[18px] w-[18px]" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Overlay Mobile */}
      {isSidebarOpen && (
        <div 
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-40 md:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 md:ml-64 min-h-screen">
        {/* Top Header Mobile */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-100 bg-white/80 px-4 py-4 backdrop-blur md:hidden">
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-[#1E3A8A] p-1.5 text-white">
              <Building className="h-4 w-4" />
            </div>
            <span className="font-black text-[#1E3A8A]">Oson Uy</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={logout}
              className="rounded-xl border border-slate-100 bg-slate-50 p-2 text-red-500 transition-colors hover:bg-red-50"
              aria-label={t("common.logout")}
              title={t("common.logout")}
            >
              <LogOut className="h-6 w-6" />
            </button>
            <button
              type="button"
              onClick={() => setIsSidebarOpen(true)}
              className="rounded-xl border border-slate-100 bg-slate-50 p-2 text-slate-600"
              aria-label="Menu"
            >
              <Menu className="h-6 w-6" />
            </button>
          </div>
        </header>

        {/* Content Container */}
        <main className="mx-auto w-full max-w-[1600px] px-4 py-6 md:px-8 md:py-8">
          {!checkingSession && developerName && token ? children : null}
        </main>
      </div>

      {/* Auth Modal */}
      {!checkingSession && (!developerName || !token) ? (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0F172A]/80 backdrop-blur-md p-4">
          <div className="w-full max-w-md bg-white rounded-[3rem] shadow-2xl overflow-hidden border border-white/20 animate-in zoom-in-95 duration-300">
            <div className="bg-[#1E3A8A] p-10 text-center text-white relative">
              <div className="absolute top-0 right-0 p-8 opacity-10">
                <Building className="h-32 w-32" />
              </div>
              <h2 className="text-3xl font-black uppercase italic tracking-tight">
                {isRegister ? t("auth.registerTitle") : t("auth.loginTitle")}
              </h2>
              <p className="mt-2 text-blue-100/60 font-bold uppercase text-[10px] tracking-[0.2em]">
                {t("common.title")}
              </p>
            </div>
            
            <form onSubmit={saveName} className="p-10 space-y-6">
              {error && (
                <div className="p-4 bg-red-50 border border-red-100 rounded-2xl text-red-600 text-sm font-bold text-center italic">
                  {error}
                </div>
              )}
              
              <div className="space-y-4">
                {isRegister && (
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-4">{t("auth.company")}</label>
                    <input
                      value={draftName}
                      onChange={(event) => setDraftName(event.target.value)}
                      placeholder="OOO Grand Build"
                      className="h-14 w-full rounded-2xl bg-slate-50 border border-slate-100 px-6 text-sm font-bold outline-none ring-blue-600/10 focus:ring-4 focus:bg-white focus:border-blue-600 transition-all text-black"
                      required
                    />
                  </div>
                )}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-4">{t("auth.email")}</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="email@example.com"
                    className="h-14 w-full rounded-2xl bg-slate-50 border border-slate-100 px-6 text-sm font-bold outline-none ring-blue-600/10 focus:ring-4 focus:bg-white focus:border-blue-600 transition-all text-black"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-4">{t("auth.password")}</label>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="••••••••"
                      autoComplete={isRegister ? "new-password" : "current-password"}
                      className="h-14 w-full rounded-2xl border border-slate-100 bg-slate-50 py-0 pl-6 pr-14 text-sm font-bold text-black outline-none ring-blue-600/10 transition-all focus:border-blue-600 focus:bg-white focus:ring-4"
                      required
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                      aria-label={showPassword ? t("auth.hidePassword") : t("auth.showPassword")}
                    >
                      {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                className="h-16 w-full rounded-2xl bg-[#F97316] text-white font-black uppercase tracking-widest shadow-xl shadow-orange-900/20 hover:bg-orange-600 transition-all active:scale-[0.98]"
              >
                {isRegister ? t("auth.registerBtn") : t("auth.loginBtn")}
              </button>
              
              <button
                type="button"
                onClick={() => {
                  setIsRegister(!isRegister);
                  setError(null);
                }}
                className="w-full text-center text-xs font-bold text-slate-400 hover:text-[#1E3A8A] transition-colors"
              >
                {isRegister ? t("auth.toggleLogin") : t("auth.toggleRegister")}
              </button>
            </form>
          </div>
        </div>
      ) : null}

      <AnimatePresence>
        {showOnboarding && <Onboarding onClose={closeOnboarding} />}
      </AnimatePresence>
    </div>
  );
}
