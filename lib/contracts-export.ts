import * as XLSX from "xlsx";
import type { CrmContractRow } from "@/lib/crm-api";
import { formatPhoneNumber } from "@/lib/format";
import { fmtDate } from "@/components/crm/crm-shared";
import { CONTRACT_STATUS_LABEL, contractApt } from "@/components/crm/ContractsTable";

/** Строка Excel-выгрузки договоров (общая для всех проектов и для одного). */
export const contractExportRow = (c: CrmContractRow) => ({
  "№ договора": c.number,
  "Дата": fmtDate(c.contractDate),
  "Статус": CONTRACT_STATUS_LABEL[c.status],
  "Клиент": c.customer.name,
  "Телефон": formatPhoneNumber(c.customer.phone),
  "Квартира": contractApt(c),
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
});

export function saveContractsXlsx(rows: Record<string, string | number>[], fileName: string) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Договоры");
  XLSX.writeFile(wb, `${fileName}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
