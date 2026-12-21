"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText } from "lucide-react";
import type { ContractStatus, CrmContractRow } from "@/lib/crm-api";
import { formatPhoneNumber } from "@/lib/format";
import {
  MoneyCell,
  TableState,
  contractHref,
  fmtDate,
  theadCls,
} from "@/components/crm/crm-shared";

export const CONTRACT_STATUS_LABEL: Record<ContractStatus, string> = {
  ACTIVE: "Активный",
  BOOKED: "Забронирован",
  COMPLETED: "Завершён",
  CANCELED: "Отменён",
};

const STATUS_STYLE: Record<ContractStatus, string> = {
  ACTIVE: "bg-emerald-100 text-emerald-800",
  BOOKED: "bg-amber-100 text-amber-800",
  COMPLETED: "bg-blue-100 text-blue-800",
  CANCELED: "bg-slate-200 text-slate-600",
};

/** «4-Blok · №13» */
export const contractApt = (c: CrmContractRow) =>
  `${c.apartment.sectionKey ? `${c.apartment.sectionKey} · ` : ""}№${c.apartment.number}`;

/** Таблица договоров: общая для раздела «Договоры» и вкладки внутри проекта. */
export function ContractsTable({
  rows,
  showProject = false,
}: {
  /** undefined — ещё грузится. */
  rows: CrmContractRow[] | undefined;
  showProject?: boolean;
}) {
  const router = useRouter();
  if (!rows) return <TableState text="Загрузка…" />;
  if (rows.length === 0) return <TableState icon={FileText} text="Договоры не найдены" />;

  const showManager = rows.some((c) => c.manager);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className={theadCls}>
          <tr>
            <th className="py-3 pl-4 pr-3">Договор</th>
            <th className="px-3 py-3">Клиент</th>
            <th className="px-3 py-3">Квартира</th>
            <th className="px-3 py-3 text-right">Сумма</th>
            <th className="px-3 py-3 text-right">Оплачено</th>
            <th className="px-3 py-3 text-right">Остаток</th>
            <th className="px-3 py-3 text-right">Просрочено</th>
            <th className="px-3 py-3">Статус</th>
            {showManager && <th className="px-3 py-3">Менеджер</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((c) => {
            const canceled = c.status === "CANCELED";
            return (
              <tr
                key={c.id}
                onClick={() => router.push(contractHref(c.project.id, c.id))}
                className={`cursor-pointer transition-colors hover:bg-slate-50 ${canceled ? "opacity-60" : ""}`}
              >
                <td className="whitespace-nowrap py-2.5 pl-4 pr-3">
                  <Link
                    href={contractHref(c.project.id, c.id)}
                    onClick={(e) => e.stopPropagation()}
                    className="font-bold text-[#1E3A8A] hover:underline"
                  >
                    {c.number}
                  </Link>
                  <p className="text-xs text-slate-500">
                    {showProject ? `${c.project.name} · ` : "от "}
                    {fmtDate(c.contractDate)}
                  </p>
                </td>
                <td className="px-3 py-2.5">
                  <p
                    className="max-w-[180px] truncate font-semibold text-slate-900 min-[1700px]:max-w-[320px]"
                    title={c.customer.name}
                  >
                    {c.customer.name}
                  </p>
                  <p className="whitespace-nowrap text-xs text-slate-500">
                    {formatPhoneNumber(c.customer.phone)}
                  </p>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">
                  {contractApt(c)}
                  <p className="text-xs text-slate-500">{c.apartment.floor} этаж</p>
                </td>
                <td className="px-3 py-2.5 text-right font-semibold text-slate-900">
                  <MoneyCell amount={c.totalAmount} uzs={c.totalPriceUzs} currency={c.currency} />
                </td>
                <td className="px-3 py-2.5 text-right font-semibold text-emerald-700">
                  <MoneyCell amount={c.paidAmount} uzs={c.paidUzs} currency={c.currency} />
                </td>
                <td className="px-3 py-2.5 text-right font-semibold text-slate-700">
                  <MoneyCell amount={c.remainingAmount} uzs={c.remainingUzs} currency={c.currency} />
                </td>
                <td className="px-3 py-2.5 text-right">
                  {c.overdueAmount > 0 ? (
                    <span className="font-bold text-red-600">
                      <MoneyCell amount={c.overdueAmount} currency={c.currency} />
                      <span className="block text-xs font-medium">{c.overdueDays} дн.</span>
                    </span>
                  ) : (
                    <span className="text-slate-300">—</span>
                  )}
                </td>
                <td className="px-3 py-2.5">
                  <span
                    className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLE[c.status]}`}
                  >
                    {CONTRACT_STATUS_LABEL[c.status]}
                  </span>
                </td>
                {showManager && (
                  <td className="max-w-[140px] truncate px-3 py-2.5 text-xs text-slate-600">
                    {c.manager?.name ?? "—"}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
