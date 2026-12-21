"use client";

import type { CrmContractsResponse } from "@/lib/crm-api";
import { formatMoney } from "@/lib/currency";
import {
  CONTRACTS_FORMS,
  SummaryCard,
  bothCurrencies,
  fmtNum,
  plural,
} from "@/components/crm/crm-shared";

/**
 * Итоги по всем договорам, подходящим под фильтры (их считает сервер),
 * а не только по открытой странице. Отменённые договоры в суммы не входят.
 */
export function ContractsSummary({
  summary: s,
}: {
  summary: CrmContractsResponse["summary"] | undefined;
}) {
  const usd = s?.byCurrency.USD;
  const uzs = s?.byCurrency.UZS;
  const subUsd = (v: number | undefined) =>
    usd && usd.count ? `в т. ч. ${formatMoney(v ?? 0, "USD")} по USD-договорам` : undefined;
  const sum = (v: number | undefined) => (s ? `${fmtNum(v)} сум` : "…");

  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <SummaryCard label="Сумма договоров" value={sum(s?.totalUzs)} sub={subUsd(usd?.total)} />
      <SummaryCard
        label="Оплачено"
        value={sum(s?.paidUzs)}
        sub={subUsd(usd?.paid)}
        tone="text-emerald-700"
      />
      <SummaryCard label="Остаток" value={sum(s?.remainingUzs)} sub={subUsd(usd?.remaining)} />
      <SummaryCard
        label="Просрочено"
        value={sum(s?.overdueUzs)}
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
  );
}
