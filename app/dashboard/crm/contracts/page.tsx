"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import {
  crmApi,
  type ContractStatus,
  type CrmQuery,
  type Currency,
} from "@/lib/crm-api";
import { contractExportRow, saveContractsXlsx } from "@/lib/contracts-export";
import {
  CONTRACTS_FORMS,
  DateRange,
  NoCrmProjects,
  PageHeader,
  Pager,
  ProjectSelect,
  SearchBox,
  btnCls,
  cardCls,
  inputCls,
  plural,
  useCrmProjects,
  useCrmQuery,
} from "@/components/crm/crm-shared";
import { ContractsSummary } from "@/components/crm/ContractsSummary";
import {
  CONTRACT_STATUS_LABEL,
  ContractsTable,
} from "@/components/crm/ContractsTable";

const LIMIT = 50;

export default function CrmContractsPage() {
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
      saveContractsXlsx(
        all.items.map((c) => ({ "Проект": c.project.name, ...contractExportRow(c) })),
        "dogovory",
      );
    } catch (e) {
      alert(e instanceof Error ? e.message : "Не удалось выгрузить");
    } finally {
      setExporting(false);
    }
  };

  if (projects && projects.length === 0) return <NoCrmProjects what="Договоры" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Договоры"
        sub={
          <>
            Все проекты{projects ? ` (${projects.length})` : ""}
            {data ? ` · ${plural(data.total, CONTRACTS_FORMS)}` : ""}
          </>
        }
      >
        <button onClick={() => void exportXlsx()} disabled={exporting || !data?.total} className={btnCls}>
          {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          Excel
        </button>
      </PageHeader>

      <ContractsSummary summary={data?.summary} />

      <div className={`${cardCls} flex flex-wrap items-center gap-3 p-3`}>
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
          {(Object.keys(CONTRACT_STATUS_LABEL) as ContractStatus[]).map((v) => (
            <option key={v} value={v}>
              {CONTRACT_STATUS_LABEL[v]}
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
        <DateRange from={from} to={to} onFrom={set(setFrom)} onTo={set(setTo)} />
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
        <label className="flex cursor-pointer items-center gap-2 h-10 rounded-xl border border-slate-200 px-3 text-sm font-medium text-slate-900">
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

      <div className={`${cardCls} relative overflow-hidden`}>
        {loading && data && (
          <Loader2 className="absolute right-4 top-3 z-10 h-4 w-4 animate-spin text-slate-400" />
        )}
        <ContractsTable rows={data?.items} showProject />
        {data && <Pager page={page} total={data.total} limit={LIMIT} onPage={setPage} />}
      </div>
    </div>
  );
}
