"use client";

import { Fragment, useState } from "react";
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
  ProjectSelect,
  SearchBox,
  bothCurrencies,
  contractHref,
  fmtDate,
  fmtNum,
  inputCls,
  plural,
  useCrmProjects,
  useCrmQuery,
} from "@/components/crm/crm-shared";

const apt = (r: CrmDebtorRow) =>
  `${r.apartment.sectionKey ? `${r.apartment.sectionKey} · ` : ""}№${r.apartment.number}`;

const BUCKETS = [
  { key: "d30", label: "до 30 дней", min: 0, tone: "text-amber-600" },
  { key: "d60", label: "31–60 дней", min: 31, tone: "text-orange-600" },
  { key: "d90", label: "61–90 дней", min: 61, tone: "text-red-500" },
  { key: "d90p", label: "больше 90 дней", min: 91, tone: "text-red-700" },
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
  const [open, setOpen] = useState<Set<number>>(new Set());

  const filters: CrmQuery = {
    projectId: projectId || undefined,
    currency: currency || undefined,
    minDays: minDays || undefined,
    search: search || undefined,
  };
  const { data, loading, error } = useCrmQuery(crmApi.debtors, filters);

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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900">Должники</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Просрочка по графику во всех проектах{allowed ? ` (${allowed.length})` : ""}
            {data ? ` · ${plural(data.count, CONTRACTS_FORMS)}` : ""}
          </p>
        </div>
        <button
          onClick={exportXlsx}
          disabled={!data?.count}
          className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
        >
          <Download className="h-4 w-4" /> Excel
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <div className="rounded-[1.5rem] border border-red-100 bg-red-50 p-5 shadow-sm">
          <p className="text-[10px] font-black uppercase tracking-widest text-red-400">
            Всего просрочено
          </p>
          <p className="mt-1 text-lg font-black leading-tight text-red-600">
            {fmtNum(data?.totalUzs)} сум
          </p>
          {data && (
            <p className="mt-0.5 text-[11px] font-bold text-red-400">
              {bothCurrencies(data.byCurrency)}
            </p>
          )}
        </div>
        {BUCKETS.map((b) => (
          <button
            key={b.key}
            onClick={() => setMinDays(minDays === b.min && b.min > 0 ? 0 : b.min)}
            className={`rounded-[1.5rem] border bg-white p-5 text-left shadow-sm transition hover:border-slate-300 ${
              minDays === b.min && b.min > 0 ? "border-[#1E3A8A] ring-2 ring-[#1E3A8A]/15" : "border-slate-100"
            }`}
            title={b.min ? `Показать с просрочкой от ${b.min} дней` : undefined}
          >
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{b.label}</p>
            <p className={`mt-1 text-lg font-black leading-tight ${b.tone}`}>
              {fmtNum(data?.buckets[b.key])} сум
            </p>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-[1.5rem] border border-slate-100 bg-white p-4 shadow-sm">
        <SearchBox onSearch={setSearch} placeholder="Клиент, телефон, № договора, квартира…" />
        {allowed && allowed.length > 1 && (
          <ProjectSelect projects={allowed} value={projectId} onChange={setProjectId} />
        )}
        <select
          value={currency}
          onChange={(e) => setCurrency(e.target.value as Currency | "")}
          className={inputCls}
          aria-label="Валюта"
        >
          <option value="">Сум и USD</option>
          <option value="UZS">Договоры в сумах</option>
          <option value="USD">Договоры в USD</option>
        </select>
        <select
          value={minDays}
          onChange={(e) => setMinDays(Number(e.target.value))}
          className={inputCls}
          aria-label="Просрочка от"
        >
          <option value={0}>Любая просрочка</option>
          <option value={7}>от 7 дней</option>
          <option value={31}>от 31 дня</option>
          <option value={61}>от 61 дня</option>
          <option value={91}>от 91 дня</option>
        </select>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {error}
        </div>
      )}

      <div className="relative overflow-hidden rounded-[2rem] border border-slate-100 bg-white shadow-sm">
        {loading && data && (
          <div className="absolute right-4 top-3 z-10">
            <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
          </div>
        )}
        {!data ? (
          <div className="flex h-40 items-center justify-center text-sm font-bold text-slate-400">
            Загрузка…
          </div>
        ) : data.rows.length === 0 ? (
          <div className="flex h-40 flex-col items-center justify-center gap-2 text-slate-400">
            <PartyPopper className="h-8 w-8" />
            <p className="text-sm font-bold">Просроченных платежей нет</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-100 bg-slate-50 text-left text-[10px] font-black uppercase tracking-widest text-slate-400">
                <tr>
                  <th className="w-8 px-3 py-3.5" />
                  <th className="px-4 py-3.5">Клиент</th>
                  <th className="px-4 py-3.5">Договор</th>
                  <th className="px-4 py-3.5 text-right">Просрочено</th>
                  <th className="px-4 py-3.5">Дней</th>
                  <th className="px-4 py-3.5">Последний платёж</th>
                  <th className="px-4 py-3.5">Следующий</th>
                  <th className="px-4 py-3.5 text-right">Остаток</th>
                  <th className="px-4 py-3.5">Менеджер</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {data.rows.map((r) => {
                  const isOpen = open.has(r.contractId);
                  return (
                    <Fragment key={r.contractId}>
                      <tr
                        onClick={() => toggle(r.contractId)}
                        className={`cursor-pointer transition ${isOpen ? "bg-slate-50" : "hover:bg-slate-50/60"}`}
                      >
                        <td className="px-3 py-3 text-slate-400">
                          <ChevronDown
                            className={`h-4 w-4 transition-transform ${isOpen ? "rotate-180" : ""}`}
                          />
                        </td>
                        <td className="px-4 py-3">
                          <p className="max-w-[200px] truncate font-bold text-slate-900">
                            {r.customer.name}
                          </p>
                          <p className="whitespace-nowrap text-xs text-slate-500">
                            {[r.customer.phone, ...(r.customer.extraPhones ?? [])]
                              .map((p) => formatPhoneNumber(p))
                              .join(", ")}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <Link
                            href={contractHref(r.project.id, r.contractId)}
                            onClick={(e) => e.stopPropagation()}
                            className="font-black text-[#1E3A8A] hover:underline"
                          >
                            №{r.number}
                          </Link>
                          <p className="text-xs text-slate-400">
                            {r.project.name} · {apt(r)}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right font-black text-red-600">
                          <MoneyCell amount={r.overdueAmount} uzs={r.overdueUzs} currency={r.currency} />
                        </td>
                        <td className="px-4 py-3">
                          <span className={`rounded-full px-2.5 py-1 text-[10px] font-black ${daysTone(r.overdueDays)}`}>
                            {r.overdueDays} дн.
                          </span>
                          <p className="mt-1 whitespace-nowrap text-[11px] text-slate-400">с {fmtDate(r.overdueSince)}</p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                          {fmtDate(r.lastPaymentAt)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                          {r.nextDue ? (
                            <>
                              {fmtDate(r.nextDue.dueDate)}
                              <span className="block font-bold text-slate-700">
                                {formatMoney(r.nextDue.left, r.currency)}
                              </span>
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-slate-700">
                          <MoneyCell amount={r.remainingAmount} currency={r.currency} />
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">{r.manager?.name ?? "—"}</td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-slate-50">
                          <td />
                          <td colSpan={8} className="px-4 pb-4">
                            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                              <table className="w-full text-xs">
                                <thead className="bg-slate-50 text-left text-[10px] font-black uppercase tracking-widest text-slate-400">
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
