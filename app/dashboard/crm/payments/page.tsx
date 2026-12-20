"use client";

import { useState } from "react";
import Link from "next/link";
import { Download, Loader2, Wallet } from "lucide-react";
import * as XLSX from "xlsx";
import {
  crmApi,
  PAY_METHOD_LABEL,
  PAY_METHOD_STYLE,
  type CrmPaymentRow,
  type CrmQuery,
  type Currency,
  type PaymentChannel,
} from "@/lib/crm-api";
import { formatMoney } from "@/lib/currency";
import { formatPhoneNumber } from "@/lib/format";
import {
  NoCrmProjects,
  OPS_FORMS,
  Pager,
  ProjectSelect,
  SearchBox,
  SummaryCard,
  bothCurrencies,
  contractHref,
  fmtDate,
  fmtNum,
  inputCls,
  plural,
  useCrmProjects,
  useCrmQuery,
} from "@/components/crm/crm-shared";

const LIMIT = 50;
const CHANNELS: PaymentChannel[] = ["CASH", "TERMINAL", "P2P", "BANK", "BALANCE"];

/** Что это за движение денег: взнос, рассрочка, на баланс, возврат… */
function kindOf(p: CrmPaymentRow): { text: string; tone: string } {
  if (p.amount < 0)
    return p.method === "BALANCE"
      ? { text: "Возврат на баланс", tone: "text-red-600" }
      : { text: "Возврат", tone: "text-red-600" };
  if (p.type === "BALANCE")
    return p.balanceSourceId
      ? { text: "Переплата на баланс", tone: "text-amber-700" }
      : { text: "Пополнение баланса", tone: "text-amber-700" };
  if (p.method === "BALANCE") return { text: "Оплата с баланса", tone: "text-slate-500" };
  if (p.type === "DEPOSIT") return { text: "Первоначальный взнос", tone: "text-slate-600" };
  if (p.type === "FULL") return { text: "Полная оплата", tone: "text-slate-600" };
  return { text: "Оплата", tone: "text-slate-600" };
}

const monthStart = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), 1)).toISOString().slice(0, 10);
};

export default function CrmPaymentsPage() {
  const projects = useCrmProjects();
  const allowed = projects?.filter((p) => p.permissions.payments) ?? null;
  const [projectId, setProjectId] = useState<number | "">("");
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState("");
  const [method, setMethod] = useState<PaymentChannel | "">("");
  const [currency, setCurrency] = useState<Currency | "">("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  const filters: CrmQuery = {
    projectId: projectId || undefined,
    from: from || undefined,
    to: to || undefined,
    method: method || undefined,
    currency: currency || undefined,
    search: search || undefined,
  };
  const { data, loading, error } = useCrmQuery(crmApi.payments, {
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
      const all = await crmApi.payments({ ...filters, page: 1, limit: 5000 });
      const rows = all.items.map((p) => ({
        "Дата": fmtDate(p.paidAt),
        "Проект": p.project.name,
        "Клиент": p.customer.name,
        "Телефон": formatPhoneNumber(p.customer.phone),
        "Договор": p.contract?.number ?? "",
        "Операция": kindOf(p).text,
        "Касса": PAY_METHOD_LABEL[p.method] ?? p.method,
        "Валюта": p.currency,
        "Сумма": p.amount,
        "Курс": p.exchangeRate ?? "",
        "Сумма, сум": p.amountUzs,
        "Зачтено в договор": p.contract ? p.contractAmount : "",
        "Комментарий": p.comment ?? "",
      }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Платежи");
      XLSX.writeFile(wb, `platezhi_${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Не удалось выгрузить");
    } finally {
      setExporting(false);
    }
  };

  if (allowed && allowed.length === 0) return <NoCrmProjects what="Платежи" />;

  const s = data?.summary;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900">Платежи</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Все проекты{allowed ? ` (${allowed.length})` : ""}
            {data ? ` · ${plural(data.total, OPS_FORMS)}` : ""}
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

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
        <div className="col-span-2">
          <SummaryCard
            label="Поступило в кассы"
            value={`${fmtNum(s?.receivedUzs)} сум`}
            sub={s ? `по валютам: ${bothCurrencies(s.receivedByCurrency)}` : undefined}
            tone="text-emerald-600"
          />
        </div>
        {(["CASH", "TERMINAL", "P2P", "BANK"] as const).map((m) => (
          <SummaryCard
            key={m}
            label={PAY_METHOD_LABEL[m]}
            value={`${fmtNum(s?.byMethod[m]?.sumUzs)} сум`}
            sub={s ? plural(s.byMethod[m]?.count ?? 0, OPS_FORMS) : undefined}
          />
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-[1.5rem] border border-slate-100 bg-white p-4 shadow-sm">
        <SearchBox onSearch={set(setSearch)} placeholder="Клиент, телефон, № договора, комментарий…" />
        {allowed && allowed.length > 1 && (
          <ProjectSelect projects={allowed} value={projectId} onChange={set(setProjectId)} />
        )}
        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
          с
          <input type="date" value={from} onChange={(e) => set(setFrom)(e.target.value)} className={inputCls} />
          по
          <input type="date" value={to} onChange={(e) => set(setTo)(e.target.value)} className={inputCls} />
        </label>
        <select
          value={method}
          onChange={(e) => set(setMethod)(e.target.value as PaymentChannel | "")}
          className={inputCls}
          aria-label="Касса"
        >
          <option value="">Все кассы</option>
          {CHANNELS.map((m) => (
            <option key={m} value={m}>
              {PAY_METHOD_LABEL[m]}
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
          <option value="UZS">В сумах</option>
          <option value="USD">В долларах</option>
        </select>
      </div>

      {s && s.byMethod.BALANCE?.count > 0 && (
        <p className="text-xs font-medium text-slate-500">
          Оплаты с баланса клиента ({s.byMethod.BALANCE.count}) показаны в списке, но в
          «Поступило» не входят: эти деньги уже пришли раньше как аванс или переплата.
        </p>
      )}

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
            <Wallet className="h-8 w-8" />
            <p className="text-sm font-bold">Платежей за этот период нет</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-100 bg-slate-50 text-left text-[10px] font-black uppercase tracking-widest text-slate-400">
                <tr>
                  <th className="px-4 py-3.5">Дата</th>
                  <th className="px-4 py-3.5">Клиент</th>
                  <th className="px-4 py-3.5">Договор</th>
                  <th className="px-4 py-3.5">Операция</th>
                  <th className="px-4 py-3.5 text-right">Сумма</th>
                  <th className="px-4 py-3.5">Касса</th>
                  <th className="px-4 py-3.5">Комментарий</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {data.items.map((p) => {
                  const kind = kindOf(p);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/60">
                      <td className="whitespace-nowrap px-4 py-3 text-slate-500">{fmtDate(p.paidAt)}</td>
                      <td className="px-4 py-3">
                        <p className="max-w-[180px] truncate font-bold text-slate-900">{p.customer.name}</p>
                        <p className="text-xs text-slate-400">
                          {formatPhoneNumber(p.customer.phone)} · {p.project.name}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        {p.contract ? (
                          <Link
                            href={contractHref(p.project.id, p.contract.id)}
                            className="font-black text-[#1E3A8A] hover:underline"
                          >
                            №{p.contract.number}
                          </Link>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className={`px-4 py-3 text-xs font-bold ${kind.tone}`}>{kind.text}</td>
                      <td
                        className={`whitespace-nowrap px-4 py-3 text-right font-black ${p.amount < 0 ? "text-red-600" : p.method === "BALANCE" ? "text-slate-400" : "text-emerald-600"}`}
                      >
                        {p.amount < 0 ? "−" : "+"}
                        {formatMoney(Math.abs(p.amount), p.currency)}
                        {p.currency === "USD" && (
                          <span className="block text-[11px] font-medium text-slate-400">
                            ≈ {fmtNum(Math.abs(p.amountUzs))} сум
                          </span>
                        )}
                        {p.contract && p.contract.currency !== p.currency && p.contractAmount !== 0 && (
                          <span className="block text-[11px] font-medium text-slate-400">
                            = {formatMoney(Math.abs(p.contractAmount), p.contract.currency)} по договору
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-lg px-2 py-1 text-[10px] font-black text-white ${PAY_METHOD_STYLE[p.method] ?? "bg-slate-400"}`}
                        >
                          {p.amount < 0 && p.method === "BALANCE"
                            ? "На баланс"
                            : (PAY_METHOD_LABEL[p.method] ?? p.method)}
                        </span>
                      </td>
                      <td className="max-w-[220px] truncate px-4 py-3 text-xs text-slate-500">
                        {p.comment ?? ""}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pager page={page} total={data.total} limit={LIMIT} onPage={setPage} />}
      </div>
    </div>
  );
}
