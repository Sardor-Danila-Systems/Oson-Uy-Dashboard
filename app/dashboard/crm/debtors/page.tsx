"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ChevronDown, Download, Loader2, PartyPopper } from "lucide-react";
import * as XLSX from "xlsx";
import {
  crmApi,
  type CrmDebtorRow,
  type CrmQuery,
  type Currency,
} from "@/lib/crm-api";
import { formatMoney } from "@/lib/currency";
import { formatPhoneNumber } from "@/lib/format";
import {
  CONTRACTS_FORMS,
  MoneyCell,
  NoCrmProjects,
  PageHeader,
  Pager,
  ProjectSelect,
  SearchBox,
  TableState,
  bothCurrencies,
  btnCls,
  cardCls,
  contractHref,
  fmtDate,
  fmtNum,
  inputCls,
  plural,
  theadCls,
  useCrmProjects,
  useCrmQuery,
} from "@/components/crm/crm-shared";

const apt = (r: CrmDebtorRow) =>
  `${r.apartment.sectionKey ? `${r.apartment.sectionKey} · ` : ""}№${r.apartment.number}`;

const LIMIT = 50;

const BUCKETS = [
  { key: "d30", label: "До 30 дней", min: 0, tone: "text-amber-700" },
  { key: "d60", label: "31–60 дней", min: 31, tone: "text-orange-700" },
  { key: "d90", label: "61–90 дней", min: 61, tone: "text-red-600" },
  { key: "d90p", label: "Больше 90 дней", min: 91, tone: "text-red-700" },
] as const;

const daysTone = (d: number) =>
  d > 90
    ? "bg-red-600 text-white"
    : d > 60
      ? "bg-red-100 text-red-700"
      : d > 30
        ? "bg-orange-100 text-orange-700"
        : "bg-amber-100 text-amber-700";

export default function CrmDebtorsPage() {
  const projects = useCrmProjects();
  const allowed = projects?.filter((p) => p.permissions.finance) ?? null;
  const [projectId, setProjectId] = useState<number | "">("");
  const [currency, setCurrency] = useState<Currency | "">("");
  const [minDays, setMinDays] = useState(0);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"days" | "amount">("days");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Set<number>>(new Set());

  const filters: CrmQuery = {
    projectId: projectId || undefined,
    currency: currency || undefined,
    minDays: minDays || undefined,
    search: search || undefined,
  };
  const { data, loading, error } = useCrmQuery(crmApi.debtors, filters);
  /** Сменили фильтр — показываем с первой страницы. */
  const set =
    <T,>(fn: (v: T) => void) =>
    (v: T) => {
      fn(v);
      setPage(1);
    };
  // С сервера строки приходят по давности просрочки
  const rows = useMemo(
    () =>
      sort === "amount"
        ? [...(data?.rows ?? [])].sort((a, b) => b.overdueUzs - a.overdueUzs)
        : (data?.rows ?? []),
    [data, sort],
  );
  const pageRows = rows.slice((page - 1) * LIMIT, page * LIMIT);

  const toggle = (id: number) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const exportXlsx = () => {
    if (!data) return;
    const debtors = data.rows.map((r) => ({
      "Клиент": r.customer.name,
      "Телефон": [r.customer.phone, ...(r.customer.extraPhones ?? [])]
        .map((p) => formatPhoneNumber(p))
        .join(", "),
      "Проект": r.project.name,
      "№ договора": r.number,
      "Квартира": apt(r),
      "Валюта": r.currency,
      "Просрочено": r.overdueAmount,
      "Просрочено, сум": r.overdueUzs,
      "Дней просрочки": r.overdueDays,
      "Просрочка с": fmtDate(r.overdueSince),
      "Просроченных платежей": r.overdueItems.length,
      "Последний платёж": fmtDate(r.lastPaymentAt),
      "Следующий платёж": r.nextDue ? fmtDate(r.nextDue.dueDate) : "",
      "Сумма следующего": r.nextDue?.left ?? "",
      "Сумма договора": r.totalAmount,
      "Оплачено": r.paidAmount,
      "Остаток": r.remainingAmount,
      "Менеджер": r.manager?.name ?? "",
    }));
    const items = data.rows.flatMap((r) =>
      r.overdueItems.map((i) => ({
        "Клиент": r.customer.name,
        "Телефон": formatPhoneNumber(r.customer.phone),
        "Проект": r.project.name,
        "№ договора": r.number,
        "Платёж": i.id == null ? "Первоначальный взнос" : "По графику",
        "Срок": fmtDate(i.dueDate),
        "Валюта": r.currency,
        "По графику": i.amount,
        "Оплачено": i.paidAmount,
        "Не оплачено": i.left,
        "Не оплачено, сум": i.leftUzs,
        "Дней просрочки": i.days,
      })),
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(debtors), "Должники");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(items), "Просроченные платежи");
    XLSX.writeFile(wb, `dolzhniki_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  if (allowed && allowed.length === 0) return <NoCrmProjects what="Должники" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Должники"
        sub={
          <>
            Просрочка по графику во всех проектах{allowed ? ` (${allowed.length})` : ""}
            {data ? ` · ${plural(data.count, CONTRACTS_FORMS)}` : ""}
          </>
        }
      >
        <button onClick={exportXlsx} disabled={!data?.count} className={btnCls}>
          <Download className="h-4 w-4" /> Excel
        </button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <div className="col-span-2 rounded-2xl border border-red-200 bg-red-50 p-3 sm:p-4 lg:col-span-1">
          <p className="text-xs font-medium text-red-700">Всего просрочено</p>
          <p className="mt-1 text-xl font-bold leading-tight tabular-nums text-red-700">
            {data ? `${fmtNum(data.totalUzs)} сум` : "…"}
          </p>
          {data && (
            <p className="mt-1 text-xs text-red-700/80">
              {bothCurrencies(data.byCurrency)}
            </p>
          )}
        </div>
        {BUCKETS.map((b) => (
          <button
            key={b.key}
            onClick={() => set(setMinDays)(minDays === b.min && b.min > 0 ? 0 : b.min)}
            aria-pressed={minDays === b.min && b.min > 0}
            className={`rounded-2xl border bg-white p-3 text-left sm:p-4 transition-colors hover:border-slate-400 ${
              minDays === b.min && b.min > 0 ? "border-[#1E3A8A] ring-2 ring-[#1E3A8A]/15" : "border-slate-200"
            }`}
            title={b.min ? `Показать с просрочкой от ${b.min} дней` : undefined}
          >
            <p className="text-xs font-medium text-slate-500">{b.label}</p>
            <p className={`mt-1 text-[15px] font-bold leading-tight tabular-nums sm:text-xl ${b.tone}`}>
              {data ? `${fmtNum(data.buckets[b.key])} сум` : "…"}
            </p>
          </button>
        ))}
      </div>

      <div className={`${cardCls} flex flex-wrap items-center gap-3 p-3`}>
        <SearchBox onSearch={set(setSearch)} placeholder="Клиент, телефон, № договора, квартира…" />
        {allowed && allowed.length > 1 && (
          <ProjectSelect projects={allowed} value={projectId} onChange={set(setProjectId)} />
        )}
        <select
          value={currency}
          onChange={(e) => set(setCurrency)(e.target.value as Currency | "")}
          className={inputCls}
          aria-label="Валюта"
        >
          <option value="">Сум и USD</option>
          <option value="UZS">Договоры в сумах</option>
          <option value="USD">Договоры в USD</option>
        </select>
        <select
          value={minDays}
          onChange={(e) => set(setMinDays)(Number(e.target.value))}
          className={inputCls}
          aria-label="Просрочка от"
        >
          <option value={0}>Любая просрочка</option>
          <option value={7}>от 7 дней</option>
          <option value={31}>от 31 дня</option>
          <option value={61}>от 61 дня</option>
          <option value={91}>от 91 дня</option>
        </select>
        <select
          value={sort}
          onChange={(e) => {
            setSort(e.target.value as "days" | "amount");
            setPage(1);
          }}
          className={inputCls}
          aria-label="Сортировка"
        >
          <option value="days">Сначала давние</option>
          <option value="amount">Сначала крупные</option>
        </select>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {error}
        </div>
      )}

      <div className={`${cardCls} relative overflow-hidden`}>
        {loading && data && (
          <Loader2 className="absolute right-4 top-3 z-10 h-4 w-4 animate-spin text-slate-400" />
        )}
        {!data ? (
          <TableState text="Загрузка…" />
        ) : data.rows.length === 0 ? (
          <TableState icon={PartyPopper} text="Просроченных платежей нет" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className={theadCls}>
                <tr>
                  <th className="w-8 py-3 pl-3" />
                  <th className="px-3 py-3">Клиент</th>
                  <th className="px-3 py-3">Договор</th>
                  <th className="px-3 py-3 text-right">Просрочено</th>
                  <th className="px-3 py-3">Дней</th>
                  <th className="px-3 py-3">Последний платёж</th>
                  <th className="px-3 py-3">Следующий платёж</th>
                  <th className="px-3 py-3 text-right">Остаток</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageRows.map((r) => {
                  const isOpen = open.has(r.contractId);
                  return (
                    <Fragment key={r.contractId}>
                      <tr
                        onClick={() => toggle(r.contractId)}
                        className={`cursor-pointer transition-colors ${isOpen ? "bg-slate-50" : "hover:bg-slate-50"}`}
                      >
                        <td className="py-2.5 pl-3 text-slate-400">
                          <button
                            type="button"
                            aria-expanded={isOpen}
                            aria-label={isOpen ? "Свернуть" : "Показать неоплаченные платежи"}
                            className="block rounded p-0.5 hover:text-slate-700"
                          >
                            <ChevronDown
                              className={`h-4 w-4 transition-transform ${isOpen ? "rotate-180" : ""}`}
                            />
                          </button>
                        </td>
                        <td className="px-3 py-2.5">
                          <p
                            className="max-w-[190px] truncate font-semibold text-slate-900 min-[1500px]:max-w-[240px] min-[1700px]:max-w-[320px]"
                            title={r.customer.name}
                          >
                            {r.customer.name}
                          </p>
                          <p className="flex flex-wrap gap-x-2 text-xs text-slate-500">
                            {[r.customer.phone, ...(r.customer.extraPhones ?? [])].map((p) => (
                              <a
                                key={p}
                                href={`tel:+${p.replace(/\D/g, "")}`}
                                onClick={(e) => e.stopPropagation()}
                                className="whitespace-nowrap hover:text-[#1E3A8A] hover:underline"
                              >
                                {formatPhoneNumber(p)}
                              </a>
                            ))}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <Link
                            href={contractHref(r.project.id, r.contractId)}
                            onClick={(e) => e.stopPropagation()}
                            className="font-bold text-[#1E3A8A] hover:underline"
                          >
                            {r.number}
                          </Link>
                          <p className="text-xs text-slate-500">
                            {r.project.name} · {apt(r)}
                            {r.manager ? ` · ${r.manager.name}` : ""}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold text-red-600">
                          <MoneyCell amount={r.overdueAmount} uzs={r.overdueUzs} currency={r.currency} />
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${daysTone(r.overdueDays)}`}>
                            {r.overdueDays} дн.
                          </span>
                          <p className="mt-0.5 text-xs text-slate-500">с {fmtDate(r.overdueSince)}</p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">
                          {r.lastPaymentAt ? fmtDate(r.lastPaymentAt) : "не было"}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">
                          {r.nextDue ? (
                            <>
                              {fmtDate(r.nextDue.dueDate)}
                              <span className="block text-xs text-slate-500">
                                {formatMoney(r.nextDue.left, r.currency)}
                              </span>
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold text-slate-700">
                          <MoneyCell amount={r.remainingAmount} currency={r.currency} />
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-slate-50">
                          <td />
                          <td colSpan={7} className="px-3 pb-4">
                            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                              <table className="w-full text-xs">
                                <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-500">
                                  <tr>
                                    <th className="px-3 py-2">Срок</th>
                                    <th className="px-3 py-2">Платёж</th>
                                    <th className="px-3 py-2 text-right">По графику</th>
                                    <th className="px-3 py-2 text-right">Оплачено</th>
                                    <th className="px-3 py-2 text-right">Не оплачено</th>
                                    <th className="px-3 py-2">Дней</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {r.overdueItems.map((i) => (
                                    <tr key={`${i.id ?? "dep"}-${i.dueDate}`}>
                                      <td className="px-3 py-2 font-bold text-slate-700">{fmtDate(i.dueDate)}</td>
                                      <td className="px-3 py-2 text-slate-500">
                                        {i.id == null ? "Первоначальный взнос" : "По графику"}
                                      </td>
                                      <td className="px-3 py-2 text-right text-slate-700">
                                        {formatMoney(i.amount, r.currency)}
                                      </td>
                                      <td className="px-3 py-2 text-right text-emerald-600">
                                        {i.paidAmount > 0 ? formatMoney(i.paidAmount, r.currency) : "—"}
                                      </td>
                                      <td className="px-3 py-2 text-right font-black text-red-600">
                                        {formatMoney(i.left, r.currency)}
                                      </td>
                                      <td className="px-3 py-2">
                                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${daysTone(i.days)}`}>
                                          {i.days} дн.
                                        </span>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pager page={page} total={rows.length} limit={LIMIT} onPage={setPage} />}
      </div>

      {data && data.count > 0 && (
        <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
          <AlertTriangle className="h-3.5 w-3.5" />
          Просрочка считается по графику: недоплата первоначального взноса и непокрытые
          части прошедших платежей. Нажмите на строку, чтобы увидеть, какие именно платежи
          не оплачены.
        </p>
      )}
    </div>
  );
}
