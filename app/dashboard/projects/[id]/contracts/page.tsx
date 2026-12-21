"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Download, FileCog, Loader2, Plus, Settings2 } from "lucide-react";
import {
  crmApi,
  type ContractListItem,
  type ContractStatus,
  type CrmQuery,
} from "@/lib/crm-api";
import { apiFetchAll } from "@/lib/api";
import { contractExportRow, saveContractsXlsx } from "@/lib/contracts-export";
import ContractTemplatesModal from "@/components/crm/ContractTemplatesModal";
import CrmSettingsModal from "@/components/crm/CrmSettingsModal";
import { ContractsSummary } from "@/components/crm/ContractsSummary";
import { CONTRACT_STATUS_LABEL, ContractsTable } from "@/components/crm/ContractsTable";
import {
  CONTRACTS_FORMS,
  PageHeader,
  Pager,
  SearchBox,
  btnCls,
  btnPrimaryCls,
  cardCls,
  inputCls,
  plural,
  useCrmQuery,
} from "@/components/crm/crm-shared";

const LIMIT = 50;

export default function ContractsPage() {
  const params = useParams();
  const projectId = Number(params.id);

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<ContractStatus | "">("");
  const [overdue, setOverdue] = useState(false);
  const [sort, setSort] = useState<"date" | "overdue" | "remaining">("date");
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const filters: CrmQuery = {
    projectId,
    status: status || undefined,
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

  /** Выгружаем все договоры под фильтрами, а не только открытую страницу. */
  const exportXlsx = async () => {
    setExporting(true);
    try {
      const [all, full] = await Promise.all([
        crmApi.contracts({ ...filters, page: 1, limit: 5000 }),
        // Скидка есть только в списке договоров проекта
        apiFetchAll<ContractListItem>(`/projects/${projectId}/contracts`, 200),
      ]);
      const discount = new Map(full.map((c) => [c.id, c.discountPercent]));
      saveContractsXlsx(
        all.items.map((c) => ({
          ...contractExportRow(c),
          "Скидка, %": discount.get(c.id) ?? 0,
        })),
        `dogovory_${projectId}`,
      );
    } catch (e) {
      alert(e instanceof Error ? e.message : "Не удалось выгрузить");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Договоры" sub={data ? plural(data.total, CONTRACTS_FORMS) : undefined}>
        <button onClick={() => setSettingsOpen(true)} className={btnCls}>
          <Settings2 className="h-4 w-4" /> Настройки
        </button>
        <button onClick={() => setTemplatesOpen(true)} className={btnCls}>
          <FileCog className="h-4 w-4" /> Шаблоны
        </button>
        <button
          onClick={() => void exportXlsx()}
          disabled={exporting || !data?.total}
          className={btnCls}
        >
          {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          Excel
        </button>
        <Link href={`/dashboard/projects/${projectId}/contracts/new`} className={btnPrimaryCls}>
          <Plus className="h-4 w-4" /> Новый договор
        </Link>
      </PageHeader>

      <ContractsSummary summary={data?.summary} />

      <div className={`${cardCls} flex flex-wrap items-center gap-3 p-3`}>
        <SearchBox onSearch={set(setSearch)} placeholder="№ договора, клиент, телефон, квартира…" />
        <select
          value={status}
          onChange={(e) => set(setStatus)(e.target.value as ContractStatus | "")}
          className={inputCls}
          aria-label="Статус"
        >
          <option value="">Все статусы</option>
          {(Object.keys(CONTRACT_STATUS_LABEL) as ContractStatus[]).map((s) => (
            <option key={s} value={s}>
              {CONTRACT_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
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
        <label className="flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-medium text-slate-900">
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
        <ContractsTable rows={data?.items} />
        {data && <Pager page={page} total={data.total} limit={LIMIT} onPage={setPage} />}
      </div>

      {settingsOpen && (
        <CrmSettingsModal projectId={projectId} onClose={() => setSettingsOpen(false)} />
      )}
      {templatesOpen && (
        <ContractTemplatesModal projectId={projectId} onClose={() => setTemplatesOpen(false)} />
      )}
    </div>
  );
}
