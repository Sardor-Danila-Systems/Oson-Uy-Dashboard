"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { crmApi, type CrmProject, type CrmQuery } from "@/lib/crm-api";
import { formatCompact, formatDateWords, formatPhoneNumber, todayIso } from "@/lib/format";
import {
  MoneyCell,
  SummaryCard,
  TableState,
  cardCls,
  contractHref,
  daysTone,
  fmtNum,
  useCrmQuery,
} from "@/components/crm/crm-shared";
import { MonthBars } from "@/components/home/MonthBars";

const MONTHS = 6;

/** YYYY-MM-DD; день 0 — последний день предыдущего месяца. */
const isoDay = (y: number, m: number, d: number) =>
  new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);

/**
 * Цифры главной на дату: месяц с начала, тот же отрезок прошлого месяца,
 * поступления за полгода и крупные долги. Итоги считает сервер.
 */
async function loadSales(q: CrmQuery) {
  const [y, m1, d] = String(q.day).split("-").map(Number);
  const m = m1 - 1;
  const monthStart = isoDay(y, m, 1);
  // 31-го числа сравниваем с последним днём более короткого месяца
  const prevDay = Math.min(d, new Date(Date.UTC(y, m, 0)).getUTCDate());
  const prevTo = isoDay(y, m - 1, prevDay);

  const [all, sold, overdue, prev, ...months] = await Promise.all([
    crmApi.contracts({ limit: 1 }),
    crmApi.contracts({ from: monthStart, limit: 1 }),
    crmApi.contracts({ overdue: true, sort: "overdue", limit: 5 }),
    q.payments ? crmApi.payments({ from: isoDay(y, m - 1, 1), to: prevTo, limit: 1 }) : null,
    ...(q.payments
      ? Array.from({ length: MONTHS }, async (_, i) => {
          const from = isoDay(y, m - MONTHS + 1 + i, 1);
          const { summary } = await crmApi.payments({
            from,
            to: isoDay(y, m - MONTHS + 2 + i, 0),
            limit: 1,
          });
          return { from, sum: summary.receivedUzs, count: summary.count };
        })
      : []),
  ]);
  return {
    totals: all.summary,
    sold: sold.summary,
    debts: overdue.items,
    prev: prev && { to: prevTo, sum: prev.summary.receivedUzs },
    months,
  };
}

export function SalesOverview({
  projects,
  children,
}: {
  projects: CrmProject[];
  /** Карточка рядом с долгами (последние заявки). */
  children: React.ReactNode;
}) {
  const t = useTranslations("Dashboard.overview.crm");
  const tOverview = useTranslations("Dashboard.overview");
  const locale = useLocale();
  const canPayments = projects.some((p) => p.permissions.payments);
  const canFinance = projects.some((p) => p.permissions.finance);
  const day = todayIso();
  const { data, error } = useCrmQuery(loadSales, { day, payments: canPayments });

  const month = formatDateWords(day, "month", locale);
  const sum = (v: number | undefined) => (data ? `${fmtNum(v)} сум` : "…");
  const countOf = (s: { byCurrency: Record<"UZS" | "USD", { count: number }> }) =>
    t("contracts", { n: s.byCurrency.UZS.count + s.byCurrency.USD.count });
  const debtorsHref = canFinance ? "/dashboard/crm/debtors" : "/dashboard/crm/contracts";

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {t("loadError")}: {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {canPayments && (
          <CardLink href="/dashboard/crm/payments">
            <SummaryCard
              label={t("received", { month })}
              value={sum(data?.months.at(-1)?.sum)}
              sub={
                data?.prev
                  ? t("was", {
                      date: formatDateWords(data.prev.to, "dayMonth", locale),
                      sum: `${formatCompact(data.prev.sum, locale)} сум`,
                    })
                  : undefined
              }
              tone="text-emerald-700"
            />
          </CardLink>
        )}
        <CardLink href="/dashboard/crm/contracts">
          <SummaryCard
            label={t("sales", { month })}
            value={sum(data?.sold.totalUzs)}
            sub={data && countOf(data.sold)}
          />
        </CardLink>
        <CardLink href={debtorsHref}>
          <SummaryCard
            label={t("overdue")}
            value={sum(data?.totals.overdueUzs)}
            sub={data && t("contracts", { n: data.totals.overdueCount })}
            tone={data?.totals.overdueUzs ? "text-red-600" : "text-slate-900"}
          />
        </CardLink>
        <CardLink href="/dashboard/crm/contracts">
          <SummaryCard
            label={t("remaining")}
            value={sum(data?.totals.remainingUzs)}
            sub={data && countOf(data.totals)}
          />
        </CardLink>
      </div>

      <div className={`grid gap-6 ${canPayments ? "lg:grid-cols-3" : ""}`}>
        {canPayments && (
          <HomeCard
            title={t("byMonth")}
            sub={t("byMonthHint")}
            link={{ href: "/dashboard/crm/payments", text: t("allPayments") }}
            className="lg:col-span-2"
          >
            <MonthBars
              items={(data?.months ?? []).map((x, i, a) => ({
                key: x.from,
                label: formatDateWords(x.from, "monthShort", locale),
                note: i === a.length - 1 ? t("upTo", { day: Number(day.slice(8)) }) : undefined,
                value: x.sum,
                short: formatCompact(x.sum, locale),
                full: `${fmtNum(x.sum)} сум`,
                hint: `${formatDateWords(x.from, "monthYear", locale)} · ${t("ops", { n: x.count })}`,
              }))}
            />
          </HomeCard>
        )}

        <HomeCard title={tOverview("projects")}>
          <ul className="divide-y divide-slate-100">
            {projects.map((p) => (
              <li key={p.id} className="px-4 py-3">
                <Link
                  href={`/dashboard/projects/${p.id}`}
                  className="font-semibold text-slate-900 hover:text-[#1E3A8A] hover:underline"
                >
                  {p.name}
                </Link>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {(["chessboard", "customers", "contracts", "reports"] as const)
                    .filter((k) => p.permissions[k])
                    .map((k) => (
                      <Link
                        key={k}
                        href={`/dashboard/projects/${p.id}/${k}`}
                        className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-[#1E3A8A] hover:text-white"
                      >
                        {t(`projectLinks.${k}`)}
                      </Link>
                    ))}
                </div>
              </li>
            ))}
          </ul>
        </HomeCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <HomeCard title={t("topDebts")} link={{ href: debtorsHref, text: t("allDebts") }}>
          {!data || data.debts.length === 0 ? (
            <TableState text={data ? t("noDebts") : "…"} />
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.debts.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900" title={c.customer.name}>
                      {c.customer.name}
                    </p>
                    <p className="flex flex-wrap gap-x-2 text-xs text-slate-500">
                      <Link
                        href={contractHref(c.project.id, c.id)}
                        className="font-semibold text-[#1E3A8A] hover:underline"
                      >
                        {c.number}
                      </Link>
                      <a
                        href={`tel:+${c.customer.phone.replace(/\D/g, "")}`}
                        className="whitespace-nowrap hover:text-[#1E3A8A] hover:underline"
                      >
                        {formatPhoneNumber(c.customer.phone)}
                      </a>
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <MoneyCell
                      amount={c.overdueAmount}
                      currency={c.currency}
                      className="font-bold text-red-600"
                    />
                    <p className="mt-0.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${daysTone(c.overdueDays)}`}
                      >
                        {t("days", { n: c.overdueDays })}
                      </span>
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </HomeCard>
        {children}
      </div>
    </div>
  );
}

function CardLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="block rounded-2xl transition-shadow hover:shadow-md [&>div]:h-full"
    >
      {children}
    </Link>
  );
}

/** Карточка главной: заголовок, ссылка «все…» и содержимое без отступов. */
export function HomeCard({
  title,
  sub,
  link,
  className = "",
  children,
}: {
  title: string;
  sub?: React.ReactNode;
  link?: { href: string; text: string };
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`${cardCls} min-w-0 overflow-hidden ${className}`}>
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-slate-900">{title}</h2>
          {sub && <p className="text-xs text-slate-500">{sub}</p>}
        </div>
        {link && (
          <Link
            href={link.href}
            className="flex shrink-0 items-center gap-1 text-sm font-semibold text-[#1E3A8A] hover:underline"
          >
            {link.text} <ArrowUpRight className="h-4 w-4" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
