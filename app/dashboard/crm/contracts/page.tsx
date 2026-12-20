"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, FileText, Loader2 } from "lucide-react";
import * as XLSX from "xlsx";
import {
  crmApi,
  type ContractStatus,
  type CrmContractRow,
  type CrmQuery,
  type Currency,
} from "@/lib/crm-api";
import { formatMoney } from "@/lib/currency";
import { formatPhoneNumber } from "@/lib/format";
import {
  CONTRACTS_FORMS,
  MoneyCell,
  bothCurrencies,
  NoCrmProjects,
  Pager,
  ProjectSelect,
  SearchBox,
  SummaryCard,
  contractHref,
  fmtDate,
  fmtNum,
  inputCls,
  plural,
  useCrmProjects,
  useCrmQuery,
} from "@/components/crm/crm-shared";

const STATUS_LABEL: Record<ContractStatus, string> = {
  ACTIVE: "Активный",
  BOOKED: "Забронирован",
  COMPLETED: "Завершён",
  CANCELED: "Отменён",
};
const STATUS_STYLE: Record<ContractStatus, string> = {
  ACTIVE: "bg-emerald-100 text-emerald-700",
  BOOKED: "bg-amber-100 text-amber-700",
  COMPLETED: "bg-blue-100 text-blue-700",
  CANCELED: "bg-red-100 text-red-700",
};
const LIMIT = 50;

const apt = (c: CrmContractRow) =>
  `${c.apartment.sectionKey ? `${c.apartment.sectionKey} · ` : ""}№${c.apartment.number}`;

export default function CrmContractsPage() {
  const router = useRouter();
  const projects = useCrmProjects();
  const [projectId, setProjectId] = useState<number | "">("");
  const [status, setStatus] = useState<ContractStatus | "">("");
  const [currency, setCurrency] = useState<Currency | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const [overdue, setOverdue] = useState(false);
  const [sort, setSort] = useState<"date" | "overdue" | "remaining">("date");
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  const filters: CrmQuery = {
    projectId: projectId || undefined,
    status: status || undefined,
    currency: currency || undefined,
    from: from || undefined,
    to: to || undefined,
    search: search || undefined,
    overdue: overdue || undefined,
    sort,
  };
  const { data, loading, error } = useCrmQuery(crmApi.contracts, {
    ...filters,
    page,
    limit: LIMIT,
  });
  const set =
    <T,>(fn: (v: T) => void) =>
    (v: T) => {
      fn(v);
      setPage(1);
    };

  const exportXlsx = async () => {
    setExporting(true);
    try {
      const all = await crmApi.contracts({ ...filters, page: 1, limit: 5000 });
      const rows = all.items.map((c) => ({
        "Проект": c.project.name,
        "№ договора": c.number,
        "Дата": fmtDate(c.contractDate),
        "Статус": STATUS_LABEL[c.status],
        "Клиент": c.customer.name,
        "Телефон": formatPhoneNumber(c.customer.phone),
        "Квартира": apt(c),
        "Валюта": c.currency,
        "Курс": c.exchangeRate ?? "",
        "Сумма": c.totalAmount,
        "Оплачено": c.paidAmount,
        "Остаток": c.remainingAmount,
        "Просрочено": c.overdueAmount,
        "Дней просрочки": c.overdueDays,
        "Сумма, сум": c.totalPriceUzs,
        "Оплачено, сум": c.paidUzs,
        "Остаток, сум": c.remainingUzs,
        "Просрочено, сум": c.overdueUzs,
        "Менеджер": c.manager?.name ?? "",
      }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Договоры");
      XLSX.writeFile(wb, `dogovory_${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Не удалось выгрузить");
    } finally {
      setExporting(false);
    }
  };

  if (projects && projects.length === 0) return <NoCrmProjects what="Договоры" />;

  const s = data?.summary;
  const usd = s?.byCurrency.USD;
  const uzs = s?.byCurrency.UZS;
  const subUsd = (v: number | undefined) =>
    usd && usd.count ? `в т. ч. ${formatMoney(v ?? 0, "USD")} по USD-договорам` : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900">Договоры</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Все проекты{projects ? ` (${projects.length})` : ""}
            {data ? ` · ${plural(data.total, CONTRACTS_FORMS)}` : ""}
          </p>
        </div>
        <button
          onClick={() => void exportXlsx()}
          disabled={exporting || !data?.total}
          className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
        >
          {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          Excel
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <SummaryCard
          label="Сумма договоров"
          value={`${fmtNum(s?.totalUzs)} сум`}
          sub={subUsd(usd?.total)}
        />
        <SummaryCard
          label="Оплачено"
          value={`${fmtNum(s?.paidUzs)} сум`}
          sub={subUsd(usd?.paid)}
          tone="text-emerald-600"
        />
        <SummaryCard
          label="Остаток"
          value={`${fmtNum(s?.remainingUzs)} сум`}
          sub={subUsd(usd?.remaining)}
          tone="text-[#F97316]"
        />
        <SummaryCard
          label="Просрочено"
          value={`${fmtNum(s?.overdueUzs)} сум`}
          sub={
            s
              ? plural(s.overdueCount, CONTRACTS_FORMS) +
                (usd?.overdue
                  ? `: ${bothCurrencies({ UZS: uzs?.overdue ?? 0, USD: usd.overdue })}`
                  : "")
              : undefined
          }
          tone={s?.overdueUzs ? "text-red-600" : "text-slate-900"}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-[1.5rem] border border-slate-100 bg-white p-4 shadow-sm">
        <SearchBox onSearch={set(setSearch)} placeholder="№ договора, клиент, телефон, квартира…" />
        {projects && projects.length > 1 && (
          <ProjectSelect projects={projects} value={projectId} onChange={set(setProjectId)} />
        )}
        <select
          value={status}
          onChange={(e) => set(setStatus)(e.target.value as ContractStatus | "")}
          className={inputCls}
          aria-label="Статус"
        >
          <option value="">Все статусы</option>
          {(Object.keys(STATUS_LABEL) as ContractStatus[]).map((v) => (
            <option key={v} value={v}>
              {STATUS_LABEL[v]}
            </option>
          ))}
        </select>
        <select
          value={currency}
          onChange={(e) => set(setCurrency)(e.target.value as Currency | "")}
          className={inputCls}
          aria-label="Валюта"
        >
          <option value="">Сум и USD</option>
          <option value="UZS">Только сум</option>
          <option value="USD">Только USD</option>
        </select>
        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
          с
          <input type="date" value={from} onChange={(e) => set(setFrom)(e.target.value)} className={inputCls} />
          по
          <input type="date" value={to} onChange={(e) => set(setTo)(e.target.value)} className={inputCls} />
        </label>
        <select
          value={sort}
          onChange={(e) => set(setSort)(e.target.value as typeof sort)}
          className={inputCls}
          aria-label="Сортировка"
        >
          <option value="date">Сначала новые</option>
          <option value="overdue">Большая просрочка</option>
          <option value="remaining">Большой остаток</option>
        </select>
        <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-700">
          <input
            type="checkbox"
            checked={overdue}
            onChange={(e) => set(setOverdue)(e.target.checked)}
            className="h-4 w-4 accent-red-600"
          />
          С просрочкой
        </label>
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
        ) : data.items.length === 0 ? (
          <div className="flex h-40 flex-col items-center justify-center gap-2 text-slate-400">
            <FileText className="h-8 w-8" />
            <p className="text-sm font-bold">Договоры не найдены</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-100 bg-slate-50 text-left text-[10px] font-black uppercase tracking-widest text-slate-400">
                <tr>
                  <th className="px-4 py-3.5">№ / проект</th>
                  <th className="px-4 py-3.5">Клиент</th>
                  <th className="px-4 py-3.5">Квартира</th>
                  <th className="px-4 py-3.5">Дата</th>
                  <th className="px-4 py-3.5 text-right">Сумма</th>
                  <th className="px-4 py-3.5 text-right">Оплачено</th>
                  <th className="px-4 py-3.5 text-right">Остаток</th>
                  <th className="px-4 py-3.5 text-right">Просрочка</th>
                  <th className="px-4 py-3.5">Статус</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {data.items.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => router.push(contractHref(c.project.id, c.id))}
                    className={`cursor-pointer transition ${c.overdueAmount > 0 ? "bg-red-50/40 hover:bg-red-50" : "hover:bg-orange-50/50"}`}
                  >
                    <td className="px-4 py-3">
                      <p className="font-black text-[#1E3A8A]">{c.number}</p>
                      <p className="text-xs text-slate-400">{c.project.name}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="max-w-[180px] truncate font-bold text-slate-900">{c.customer.name}</p>
                      <p className="text-xs text-slate-400">{formatPhoneNumber(c.customer.phone)}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {apt(c)}
                      <p className="text-xs text-slate-400">{c.apartment.floor} эт.</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                      {fmtDate(c.contractDate)}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-slate-900">
                      <MoneyCell amount={c.totalAmount} uzs={c.totalPriceUzs} currency={c.currency} />
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-emerald-600">
                      <MoneyCell amount={c.paidAmount} uzs={c.paidUzs} currency={c.currency} />
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-slate-700">
                      <MoneyCell amount={c.remainingAmount} uzs={c.remainingUzs} currency={c.currency} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {c.overdueAmount > 0 ? (
                        <span className="font-black text-red-600">
                          <MoneyCell amount={c.overdueAmount} currency={c.currency} />
                          <span className="block text-[11px] font-bold">{c.overdueDays} дн.</span>
                        </span>
                      ) : (
                        <span className="text-xs text-slate-300">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wider ${STATUS_STYLE[c.status]}`}
                      >
                        {STATUS_LABEL[c.status]}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pager page={page} total={data.total} limit={LIMIT} onPage={setPage} />}
      </div>
    </div>
  );
}
