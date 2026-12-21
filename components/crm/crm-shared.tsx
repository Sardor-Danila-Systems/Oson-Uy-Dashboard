"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Search, type LucideIcon } from "lucide-react";
import { crmApi, type CrmProject, type CrmQuery, type Currency } from "@/lib/crm-api";
import { formatMoney } from "@/lib/currency";

export const inputCls =
  "h-10 px-3 text-sm font-medium text-slate-900 bg-white border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]";

/** Шапка таблиц CRM. */
export const theadCls =
  "border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-500 [&_th]:whitespace-nowrap";

/** Белая карточка раздела: фильтры, таблица. */
export const cardCls = "rounded-2xl border border-slate-200 bg-white";

/** Второстепенная кнопка в шапке раздела (Excel, настройки…). */
export const btnCls =
  "inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50";

/** Главная кнопка раздела. */
export const btnPrimaryCls =
  "inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-xl bg-[#F97316] px-4 text-sm font-bold text-white transition-colors hover:bg-orange-600 disabled:opacity-50";

export const fmtNum = (v: number | string | null | undefined) =>
  Number(v ?? 0).toLocaleString("ru-RU", { maximumFractionDigits: 2 });

/** 1 договор, 2 договора, 5 договоров. */
export function plural(n: number, forms: [string, string, string]): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  const f = a > 10 && a < 20 ? forms[2] : b === 1 ? forms[0] : b >= 2 && b <= 4 ? forms[1] : forms[2];
  return `${n} ${f}`;
}
export const CONTRACTS_FORMS: [string, string, string] = ["договор", "договора", "договоров"];
export const OPS_FORMS: [string, string, string] = ["операция", "операции", "операций"];

export const fmtDate = (v: string | null | undefined) =>
  v ? new Date(v).toLocaleDateString("ru-RU") : "—";

/** Период «с … по …». На телефоне занимает всю строку. */
export function DateRange({
  from,
  to,
  onFrom,
  onTo,
}: {
  from: string;
  to: string;
  onFrom: (v: string) => void;
  onTo: (v: string) => void;
}) {
  const cls = `${inputCls} min-w-0 flex-1 px-2 sm:flex-none sm:px-3`;
  return (
    <div className="flex w-full items-center gap-1.5 text-sm font-medium text-slate-500 sm:w-auto">
      с
      <input type="date" aria-label="С даты" value={from} onChange={(e) => onFrom(e.target.value)} className={cls} />
      по
      <input type="date" aria-label="По дату" value={to} onChange={(e) => onTo(e.target.value)} className={cls} />
    </div>
  );
}

/** Пустое состояние или загрузка вместо таблицы. */
export function TableState({ text, icon: Icon }: { text: string; icon?: LucideIcon }) {
  return (
    <div className="flex h-40 flex-col items-center justify-center gap-2 text-slate-400">
      {Icon && <Icon className="h-8 w-8" />}
      <p className="text-sm font-semibold">{text}</p>
    </div>
  );
}

/** Заголовок раздела: название, подпись и кнопки справа. */
export function PageHeader({
  title,
  sub,
  children,
}: {
  title: string;
  sub?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">{title}</h1>
        {sub && <p className="mt-0.5 text-sm text-slate-500">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/** Сумма в валюте договора; для USD — с эквивалентом в сумах второй строкой. */
export function MoneyCell({
  amount,
  uzs,
  currency,
  className = "",
}: {
  amount: number;
  uzs?: number;
  currency: Currency;
  className?: string;
}) {
  return (
    <span className={`whitespace-nowrap ${className}`}>
      {formatMoney(amount, currency)}
      {currency === "USD" && uzs != null && (
        <span className="block text-xs font-normal text-slate-500">
          ≈ {fmtNum(uzs)} сум
        </span>
      )}
    </span>
  );
}

/** Сумма в сумах и в долларах одной строкой, без нулевых частей. */
export function bothCurrencies(v: Record<Currency, number>): string {
  const parts = [
    v.UZS ? formatMoney(v.UZS, "UZS") : "",
    v.USD ? formatMoney(v.USD, "USD") : "",
  ].filter(Boolean);
  return parts.length ? parts.join(" + ") : "0";
}

/**
 * Загрузка данных раздела по параметрам. Пока идёт новый запрос, остаются
 * прежние данные (loading = true), чтобы таблица не мигала.
 */
export function useCrmQuery<T>(
  fetcher: (q: CrmQuery) => Promise<T>,
  query: CrmQuery,
  reload = 0,
) {
  const key = JSON.stringify({ query, reload });
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>({
    key: "",
  });
  useEffect(() => {
    let alive = true;
    const { query: q } = JSON.parse(key) as { query: CrmQuery };
    fetcher(q).then(
      (data) => {
        if (alive) setState({ key, data });
      },
      (e: unknown) => {
        if (alive)
          setState((s) => ({
            key,
            data: s.data,
            error: e instanceof Error ? e.message : "Ошибка загрузки",
          }));
      },
    );
    return () => {
      alive = false;
    };
  }, [fetcher, key]);
  return {
    data: state.data,
    error: state.key === key ? state.error : undefined,
    loading: state.key !== key,
  };
}

/** Проекты с CRM; null — ещё грузятся. */
export function useCrmProjects() {
  const [projects, setProjects] = useState<CrmProject[] | null>(null);
  useEffect(() => {
    let alive = true;
    crmApi.projects().then(
      (p) => alive && setProjects(p),
      () => alive && setProjects([]),
    );
    return () => {
      alive = false;
    };
  }, []);
  return projects;
}

export function SearchBox({
  onSearch,
  placeholder,
}: {
  onSearch: (v: string) => void;
  placeholder: string;
}) {
  const [value, setValue] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return (
    <div className="relative min-w-[220px] flex-1">
      <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input
        value={value}
        onChange={(e) => {
          const v = e.target.value;
          setValue(v);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => onSearch(v.trim()), 400);
        }}
        placeholder={placeholder}
        className={`${inputCls} w-full pl-10 font-medium`}
      />
    </div>
  );
}

export function ProjectSelect({
  projects,
  value,
  onChange,
}: {
  projects: CrmProject[];
  value: number | "";
  onChange: (v: number | "") => void;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value ? Number(e.target.value) : "")}
      className={inputCls}
      aria-label="Проект"
    >
      <option value="">Все проекты</option>
      {projects.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  );
}

export function SummaryCard({
  label,
  value,
  sub,
  tone = "text-slate-900",
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: string;
}) {
  return (
    <div className={`${cardCls} p-3 sm:p-4`}>
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={`mt-1 text-[15px] font-bold leading-tight tabular-nums sm:text-xl ${tone}`}>{value}</p>
      {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
    </div>
  );
}

export function Pager({
  page,
  total,
  limit,
  onPage,
}: {
  page: number;
  total: number;
  limit: number;
  onPage: (p: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / limit));
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm font-medium text-slate-500">
      <span>
        {(page - 1) * limit + 1}–{Math.min(total, page * limit)} из {total}
      </span>
      <div className="flex items-center gap-1">
        <button
          onClick={() => onPage(page - 1)}
          disabled={page <= 1}
          className="rounded-lg p-1.5 hover:bg-slate-100 disabled:opacity-30"
          aria-label="Назад"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="px-2">
          {page} / {pages}
        </span>
        <button
          onClick={() => onPage(page + 1)}
          disabled={page >= pages}
          className="rounded-lg p-1.5 hover:bg-slate-100 disabled:opacity-30"
          aria-label="Вперёд"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

/** Нет ни одного проекта, где этот раздел доступен. */
export function NoCrmProjects({ what }: { what: string }) {
  return (
    <div className="mx-auto max-w-lg rounded-[2rem] border border-slate-100 bg-white p-10 text-center shadow-sm">
      <p className="text-lg font-black text-slate-900">{what} пока недоступны</p>
      <p className="mt-2 text-sm font-medium text-slate-500">
        Раздел собирает данные всех проектов на тарифе Ultra, где у вас есть
        доступ. Подключите Ultra или попросите владельца проекта выдать права.
      </p>
      <Link
        href="/dashboard/projects"
        className="mt-5 inline-flex rounded-2xl bg-[#1E3A8A] px-5 py-2.5 text-sm font-black text-white"
      >
        К проектам
      </Link>
    </div>
  );
}

/** Цвет метки «N дн. просрочки»: чем давнее, тем заметнее. */
export const daysTone = (d: number) =>
  d > 90
    ? "bg-red-600 text-white"
    : d > 60
      ? "bg-red-100 text-red-700"
      : d > 30
        ? "bg-orange-100 text-orange-700"
        : "bg-amber-100 text-amber-700";

/** Ссылка на карточку договора внутри проекта. */
export const contractHref = (projectId: number, contractId: number) =>
  `/dashboard/projects/${projectId}/contracts/${contractId}`;

// ── Текущее время для «осталось N дней» ──────────────────────────────────────

const NOW_STEP_MS = 30_000;
const subscribeNow = (cb: () => void) => {
  const t = setInterval(cb, NOW_STEP_MS);
  return () => clearInterval(t);
};
const nowSnapshot = () => Math.floor(Date.now() / NOW_STEP_MS) * NOW_STEP_MS;

/** Текущее время с шагом 30 секунд; компонент перерисуется, когда оно сменится. */
export function useNow(): number {
  return useSyncExternalStore(subscribeNow, nowSnapshot, nowSnapshot);
}
