"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Download,
  ChevronDown,
  Trash2,
  CheckCircle2,
  Clock,
  Plus,
  Loader2,
  Pencil,
  X,
  XCircle,
} from "lucide-react";
import {
  contractsApi,
  crmSettingsApi,
  downloadContractDocument,
  Contract,
  ContractPayment,
  CrmSettings,
  Currency,
  PAY_METHOD_LABEL,
  PAY_METHOD_STYLE,
  PaymentChannel,
  PaymentMethod,
} from "@/lib/crm-api";
import {
  currencyDecimals,
  formatAmountInput,
  formatMoney,
  formatMoneyInput,
  parseAmountInput,
} from "@/lib/currency";
import { formatPhoneNumber } from "@/lib/format";

const STATUS_LABEL: Record<string, string> = {
  ACTIVE: "Активный",
  BOOKED: "Забронирован",
  COMPLETED: "Завершён",
  CANCELED: "Отменён",
};
const STATUS_STYLE: Record<string, string> = {
  ACTIVE: "bg-emerald-100 text-emerald-700 border-emerald-200",
  BOOKED: "bg-amber-100 text-amber-700 border-amber-200",
  COMPLETED: "bg-blue-100 text-blue-700 border-blue-200",
  CANCELED: "bg-red-100 text-red-700 border-red-200",
};
const METHOD_LABEL: Record<PaymentMethod, string> = {
  CASH: "Наличные",
  INSTALLMENT: "Рассрочка",
  MORTGAGE: "Ипотека",
  FULL: "Полная оплата",
};

function fmt(v: string | number | null | undefined) {
  if (v == null) return "0";
  return Number(v).toLocaleString("ru-RU");
}
/** Сумма в валюте договора; для UZS-договоров и старых данных — в сумах. */
function money(
  amount: number | null | undefined,
  amountUzs: string | number | null | undefined,
  currency: Currency = "UZS",
) {
  if (currency === "USD" && amount != null) return formatMoney(amount, "USD");
  return `${fmt(amountUzs)} сум`;
}
const day = (v: string | null | undefined) =>
  v ? new Date(v).toLocaleDateString("ru-RU") : "";

function pct(paid: string | number, total: string | number) {
  const t = Number(total);
  return t ? Math.min(100, Math.round((Number(paid) / t) * 100)) : 0;
}

const CHANNELS: PaymentChannel[] = ["CASH", "TERMINAL", "P2P", "BANK", "BALANCE"];
const curSign = (c: Currency) => (c === "USD" ? "$" : "сум");

/** Пересчёт как на сервере: в сумы — до целых, в доллары — до центов. */
function convertAmount(v: number, from: Currency, to: Currency, rate: number): number {
  if (from === to) return v;
  if (!rate) return 0;
  return from === "USD"
    ? Math.round(v * rate)
    : Math.round((v / rate) * 100) / 100;
}

/** Сумма платежа в его валюте (старые платежи — в сумах). */
const payAmountOf = (p: ContractPayment) =>
  p.amount != null ? p.amount : Number(p.amountUzs);
const payCurrencyOf = (p: ContractPayment): Currency => p.currency ?? "UZS";

export default function ContractDetailPage() {
  const params = useParams();
  const projectId = Number(params.id);
  const contractId = Number(params.contractId);

  const [contract, setContract] = useState<Contract | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"history" | "schedule">("history");
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [downloadingType, setDownloadingType] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payDate, setPayDate] = useState(
    new Date().toISOString().split("T")[0],
  );
  const [payComment, setPayComment] = useState("");
  const [payMethod, setPayMethod] = useState<PaymentChannel>("CASH");
  /** null — валюта договора. */
  const [payCurrency, setPayCurrency] = useState<Currency | null>(null);
  /** null — курс по умолчанию (курс компании или договора). */
  const [payRate, setPayRate] = useState<string | null>(null);
  const [payRateLoading, setPayRateLoading] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [payLoading, setPayLoading] = useState(false);
  const [payDayEdit, setPayDayEdit] = useState("");
  const [savingDay, setSavingDay] = useState(false);

  // ── Editing (fix sales-team mistakes) ──────────────────────────────────────
  const [editOpen, setEditOpen] = useState(false);
  const [edTotal, setEdTotal] = useState("");
  const [edFirst, setEdFirst] = useState("");
  const [edTerm, setEdTerm] = useState("");
  const [edDiscount, setEdDiscount] = useState("");
  const [edMethod, setEdMethod] = useState<PaymentMethod>("INSTALLMENT");
  const [edStatus, setEdStatus] = useState("ACTIVE");
  const [edNotes, setEdNotes] = useState("");
  const [edNumber, setEdNumber] = useState("");
  const [edRate, setEdRate] = useState("");
  const [edDiscountAmt, setEdDiscountAmt] = useState("");
  const [edPenaltyRate, setEdPenaltyRate] = useState("");
  const [edPenaltyGrace, setEdPenaltyGrace] = useState("");
  const [edPenaltyMax, setEdPenaltyMax] = useState("");
  const [edSaving, setEdSaving] = useState(false);
  const [settings, setSettings] = useState<CrmSettings | null>(null);
  const [edError, setEdError] = useState<string | null>(null);

  const [schedEditId, setSchedEditId] = useState<number | null>(null);
  const [schedAmount, setSchedAmount] = useState("");
  const [schedDate, setSchedDate] = useState("");
  const [schedSaving, setSchedSaving] = useState(false);

  const [payEditId, setPayEditId] = useState<number | null>(null);
  const [payEditAmount, setPayEditAmount] = useState("");
  const [payEditDate, setPayEditDate] = useState("");
  const [payEditComment, setPayEditComment] = useState("");
  const [payEditRate, setPayEditRate] = useState("");
  const [payEditMethod, setPayEditMethod] = useState<PaymentChannel>("CASH");
  const [payEditError, setPayEditError] = useState<string | null>(null);
  const [payEditSaving, setPayEditSaving] = useState(false);

  // ── Расторжение с возвратом ────────────────────────────────────────────────
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelRefund, setCancelRefund] = useState("");
  const [cancelMethod, setCancelMethod] = useState<PaymentChannel>("CASH");
  const [cancelCurrency, setCancelCurrency] = useState<Currency>("UZS");
  const [cancelRate, setCancelRate] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const openCancel = () => {
    if (!contract) return;
    // по умолчанию возвращаем всё оплаченное, в валюте договора
    const cur = contract.currency ?? "UZS";
    setCancelCurrency(cur);
    setCancelRefund(
      formatAmountInput(
        String(contract.paidAmount ?? contract.paidUzs),
        currencyDecimals(cur),
      ),
    );
    setCancelRate(
      formatAmountInput(String(settings?.usdRate ?? contract.exchangeRate ?? ""), 2),
    );
    setCancelMethod("CASH");
    setCancelReason("");
    setCancelError(null);
    setCancelOpen(true);
  };

  const doCancel = async () => {
    if (!contract) return;
    setCancelBusy(true);
    setCancelError(null);
    try {
      const refund = parseAmountInput(cancelRefund);
      const usd = cancelCurrency === "USD" || contract.currency === "USD";
      const rate = parseAmountInput(cancelRate);
      if (refund > 0 && usd && rate <= 0) {
        setCancelError("Укажите курс (сумов за 1 USD)");
        return;
      }
      const updated = await contractsApi.cancelWithRefund(projectId, contractId, {
        refund,
        currency: cancelCurrency,
        exchangeRate: refund > 0 && usd ? rate : undefined,
        method: cancelMethod,
        reason: cancelReason.trim() || undefined,
      });
      setContract(updated);
      setCancelOpen(false);
    } catch (err) {
      setCancelError(
        err instanceof Error ? err.message : "Не удалось расторгнуть договор",
      );
    } finally {
      setCancelBusy(false);
    }
  };

  const openEdit = () => {
    if (!contract) return;
    const cur = contract.currency ?? "UZS";
    const dp = currencyDecimals(cur);
    const amt = (v: number | undefined, uzs: string) =>
      formatAmountInput(String(v ?? uzs), dp);
    setEdTotal(amt(contract.totalAmount, contract.totalPriceUzs));
    setEdFirst(amt(contract.firstPaymentAmount, contract.firstPaymentUzs));
    setEdTerm(String(contract.termMonths));
    setEdDiscount(String(contract.discountPercent ?? 0));
    setEdDiscountAmt(
      contract.discountAmount ? formatAmountInput(String(contract.discountAmount), dp) : "",
    );
    setEdNumber(contract.number);
    setEdRate(
      contract.exchangeRate ? formatAmountInput(String(contract.exchangeRate), 2) : "",
    );
    const opt = (v: number | null | undefined) => (v == null ? "" : String(v));
    setEdPenaltyRate(opt(contract.penaltyRatePerDay));
    setEdPenaltyGrace(opt(contract.penaltyGraceDays));
    setEdPenaltyMax(opt(contract.penaltyMaxPercent));
    setEdMethod(contract.paymentMethod);
    setEdStatus(contract.status);
    setEdNotes(contract.notes ?? "");
    setEdError(null);
    setEditOpen(true);
  };

  const saveEdit = async () => {
    setEdSaving(true);
    setEdError(null);
    try {
      // Пустое поле пени — вернуть к настройкам проекта (null)
      const penalty = (v: string) => {
        const t = v.trim().replace(",", ".");
        return t ? Number(t) : null;
      };
      const isUsd = contract?.currency === "USD";
      if (isUsd && parseAmountInput(edRate) <= 0) {
        setEdError("Укажите курс (сумов за 1 USD)");
        return;
      }
      const updated = await contractsApi.update(projectId, contractId, {
        totalAmount: parseAmountInput(edTotal),
        firstPaymentAmount: parseAmountInput(edFirst),
        exchangeRate: isUsd ? parseAmountInput(edRate) : undefined,
        discountAmount: parseAmountInput(edDiscountAmt),
        number: edNumber.trim() || undefined,
        termMonths: Math.max(1, parseInt(edTerm || "1", 10)),
        discountPercent: Number(edDiscount) || 0,
        penaltyRatePerDay: penalty(edPenaltyRate),
        penaltyGraceDays: penalty(edPenaltyGrace),
        penaltyMaxPercent: penalty(edPenaltyMax),
        paymentMethod: edMethod,
        status: edStatus,
        notes: edNotes.trim() || null,
      });
      setContract(updated);
      setEditOpen(false);
    } catch (err) {
      setEdError(
        err instanceof Error && err.message
          ? err.message
          : "Не удалось сохранить изменения",
      );
    } finally {
      setEdSaving(false);
    }
  };

  const startSchedEdit = (item: {
    id: number;
    amountUzs: string;
    amount?: number;
    dueDate: string;
  }) => {
    setSchedEditId(item.id);
    setSchedAmount(
      contract?.currency === "USD" && item.amount != null
        ? formatAmountInput(String(item.amount), 2)
        : formatMoneyInput(String(item.amountUzs)),
    );
    setSchedDate(item.dueDate.split("T")[0]);
  };

  const saveSchedEdit = async () => {
    if (schedEditId == null) return;
    setSchedSaving(true);
    try {
      const updated = await contractsApi.updateScheduleItem(
        projectId,
        contractId,
        schedEditId,
        { amount: parseAmountInput(schedAmount), dueDate: schedDate },
      );
      setContract(updated);
      setSchedEditId(null);
    } finally {
      setSchedSaving(false);
    }
  };

  const startPayEdit = (p: ContractPayment) => {
    const cur = payCurrencyOf(p);
    setPayEditId(p.id);
    setPayEditAmount(
      formatAmountInput(String(Math.abs(payAmountOf(p))), currencyDecimals(cur)),
    );
    setPayEditRate(p.exchangeRate ? formatAmountInput(String(p.exchangeRate), 2) : "");
    setPayEditMethod(p.method ?? "CASH");
    setPayEditDate(p.paidAt.split("T")[0]);
    setPayEditComment(p.comment ?? "");
    setPayEditError(null);
  };

  const savePayEdit = async () => {
    if (payEditId == null || !contract) return;
    const p = contract.payments.find((x) => x.id === payEditId);
    if (!p) return;
    setPayEditSaving(true);
    setPayEditError(null);
    try {
      const body: Parameters<typeof contractsApi.updatePayment>[3] = {
        paidAt: payEditDate,
        method: payEditMethod,
        comment: payEditComment.trim() || null,
      };
      const amount = parseAmountInput(payEditAmount);
      if (payAmountOf(p) > 0 && amount !== payAmountOf(p)) body.amount = amount;
      const rate = parseAmountInput(payEditRate);
      if (rate > 0 && rate !== (p.exchangeRate ?? 0)) body.exchangeRate = rate;
      const updated = await contractsApi.updatePayment(
        projectId,
        contractId,
        payEditId,
        body,
      );
      setContract(updated);
      setPayEditId(null);
    } catch (err) {
      setPayEditError(
        err instanceof Error ? err.message : "Не удалось сохранить платёж",
      );
    } finally {
      setPayEditSaving(false);
    }
  };

  const load = async () => {
    setLoading(true);
    try {
      setContract(await contractsApi.findOne(projectId, contractId));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [projectId, contractId]);

  // Настройки проекта: пени по умолчанию (для подсказок и «Данных договора»)
  useEffect(() => {
    let alive = true;
    crmSettingsApi
      .get(projectId)
      .then((s) => alive && setSettings(s))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [projectId]);

  const handleAddPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payAmount || !contract) return;
    const cur = payCurrency ?? contract.currency ?? "UZS";
    const usd = cur === "USD" || contract.currency === "USD";
    const rate =
      payRate != null
        ? parseAmountInput(payRate)
        : (settings?.usdRate ?? contract.exchangeRate ?? 0);
    if (usd && rate <= 0) {
      setPayError("Укажите курс (сумов за 1 USD)");
      return;
    }
    setPayLoading(true);
    setPayError(null);
    try {
      const updated = await contractsApi.addPayment(projectId, contractId, {
        amount: parseAmountInput(payAmount),
        currency: cur,
        exchangeRate: usd ? rate : undefined,
        paidAt: payDate,
        comment: payComment.trim() || undefined,
        type: "INSTALLMENT",
        method: payMethod,
      });
      setContract(updated);
      setPayAmount("");
      setPayComment("");
      if (payMethod === "BALANCE") setPayMethod("CASH");
    } catch (err) {
      setPayError(err instanceof Error ? err.message : "Не удалось внести платёж");
    } finally {
      setPayLoading(false);
    }
  };

  const loadCbuRate = async (onRate: (v: string) => void, date: string) => {
    setPayRateLoading(true);
    try {
      const r = await crmSettingsApi.usdRate(projectId, date);
      if (r.rate) onRate(formatAmountInput(String(r.rate), 2));
    } catch {
      /* ЦБ недоступен — курс вводится вручную */
    } finally {
      setPayRateLoading(false);
    }
  };

  const handleDeletePayment = async (paymentId: number) => {
    if (!confirm("Удалить платёж?")) return;
    try {
      setContract(
        await contractsApi.removePayment(projectId, contractId, paymentId),
      );
    } catch (err) {
      alert(err instanceof Error ? err.message : "Не удалось удалить платёж");
    }
  };

  useEffect(() => {
    setPayDayEdit(
      contract?.paymentDay != null ? String(contract.paymentDay) : "",
    );
  }, [contract?.paymentDay]);

  const handleSaveDay = async () => {
    const day = Math.min(31, Math.max(1, parseInt(payDayEdit || "1", 10)));
    setSavingDay(true);
    try {
      const updated = await contractsApi.update(projectId, contractId, {
        paymentDay: day,
      });
      setContract(updated);
    } finally {
      setSavingDay(false);
    }
  };

  const handleDownload = async (type: string, lang = "uz") => {
    const key = `${type}_${lang}`;
    setDownloadingType(key);
    setDownloadOpen(false);
    try {
      await downloadContractDocument(
        projectId,
        contractId,
        type as "contract" | "guarantee-letter" | "payment-schedule",
        lang as "uz" | "uz_cyrillic" | "ru",
      );
    } catch (err) {
      alert(err instanceof Error ? err.message : "Ошибка скачивания документа");
    } finally {
      setDownloadingType(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#1E3A8A] border-t-transparent" />
      </div>
    );
  }
  if (!contract) return null;

  const contractCur: Currency = contract.currency ?? "UZS";
  const progress =
    contract.paidAmount != null && contract.totalAmount
      ? pct(contract.paidAmount, contract.totalAmount)
      : pct(contract.paidUzs, contract.totalPriceUzs);
  const edCur = contract.currency === "USD" ? "$" : "сум";
  const edDp = currencyDecimals(contractCur);

  // ── Предпросмотр платежа: сколько в договор, сколько на баланс ──
  const balance = contract.customerBalance ?? { UZS: 0, USD: 0 };
  const hasBalance = balance.UZS > 0 || balance.USD > 0;
  const remaining = contract.remainingAmount ?? Number(contract.remainingUzs);
  const payCur: Currency = payCurrency ?? contractCur;
  const payNeedsRate = payCur === "USD" || contractCur === "USD";
  const defaultRate = settings?.usdRate ?? contract.exchangeRate ?? 0;
  const payRateNum = payRate != null ? parseAmountInput(payRate) : defaultRate;
  const payNum = parseAmountInput(payAmount);
  const payInContract = convertAmount(payNum, payCur, contractCur, payRateNum);
  const payRemainingInPayCur =
    payCur === contractCur
      ? remaining
      : convertAmount(remaining, contractCur, payCur, payRateNum);
  const payExcess =
    payInContract > remaining ? Math.max(0, payNum - payRemainingInPayCur) : 0;
  const payFromBalanceShort = payMethod === "BALANCE" && payNum > balance[payCur];
  const payBlocked =
    payMethod === "BALANCE" && payNum > 0 && (payFromBalanceShort || payExcess > 0);
  const canPay =
    (contract.status === "ACTIVE" || contract.status === "BOOKED") && remaining > 0;

  const choosePayMethod = (m: PaymentChannel) => {
    setPayMethod(m);
    if (m !== "BALANCE") return;
    // С баланса: берём валюту, в которой есть деньги, и предлагаем сумму
    let cur = payCur;
    if (balance[cur] <= 0) {
      const other: Currency = cur === "USD" ? "UZS" : "USD";
      if (balance[other] > 0) cur = other;
    }
    setPayCurrency(cur);
    if (!payAmount) {
      const need =
        cur === contractCur ? remaining : convertAmount(remaining, contractCur, cur, payRateNum);
      const v = Math.min(balance[cur], need || balance[cur]);
      if (v > 0) setPayAmount(formatAmountInput(String(v), currencyDecimals(cur)));
    }
  };

  const choosePayCurrency = (c: Currency) => {
    setPayCurrency(c);
    setPayAmount((a) => formatAmountInput(a.replace(/\s/g, ""), currencyDecimals(c)));
  };

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <div className="flex items-center gap-3">
        <Link
          href={`/dashboard/projects/${projectId}/contracts`}
          className="flex items-center gap-1.5 text-sm font-bold text-slate-500 hover:text-[#1E3A8A] transition-colors"
        >
          <ArrowLeft className="h-4 w-4" /> Договоры
        </Link>
        <span className="text-slate-300">/</span>
        <span className="text-sm font-black text-[#1E3A8A]">
          №{contract.number}
        </span>
      </div>

      {/* Header */}
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-black text-slate-900">
            №{contract.number}
          </h1>
          <span
            className={`px-3 py-1 rounded-full text-xs font-black uppercase border ${STATUS_STYLE[contract.status]}`}
          >
            {STATUS_LABEL[contract.status]}
          </span>
        </div>

        {/* Actions */}
        <div className="relative flex items-center gap-2">
          <button
            onClick={openEdit}
            className="flex items-center gap-2 px-4 py-2.5 rounded-2xl border border-slate-200 text-sm font-bold hover:bg-slate-50 transition"
          >
            <Pencil className="h-4 w-4" />
            Изменить
          </button>
          {contract.status !== "CANCELED" && (
            <button
              onClick={openCancel}
              className="flex items-center gap-2 px-4 py-2.5 rounded-2xl border border-red-200 text-sm font-bold text-red-600 hover:bg-red-50 transition"
            >
              <XCircle className="h-4 w-4" />
              Расторгнуть
            </button>
          )}
          <button
            onClick={() => setDownloadOpen((v) => !v)}
            disabled={downloadingType != null}
            className="flex items-center gap-2 px-4 py-2.5 rounded-2xl border border-slate-200 text-sm font-bold hover:bg-slate-50 transition disabled:opacity-60"
          >
            {downloadingType != null ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            {downloadingType != null ? "Загрузка…" : "Скачать"}
            <ChevronDown
              className={`h-3 w-3 transition-transform ${downloadOpen ? "rotate-180" : ""}`}
            />
          </button>
          {downloadOpen && (
            <div className="absolute right-0 top-full mt-1 w-56 bg-white rounded-2xl border border-slate-100 shadow-xl z-20 py-2">
              {[
                { label: "Договор (uz)", type: "contract", lang: "uz" },
                {
                  label: "Договор (uz-кириллица)",
                  type: "contract",
                  lang: "uz_cyrillic",
                },
                { label: "Договор (ru)", type: "contract", lang: "ru" },
                null,
                {
                  label: "Гарантийное письмо",
                  type: "guarantee-letter",
                  lang: "uz",
                },
                {
                  label: "График платежей",
                  type: "payment-schedule",
                  lang: "uz",
                },
              ].map((item, i) =>
                item === null ? (
                  <div key={i} className="my-1 border-t border-slate-100" />
                ) : (
                  <button
                    key={i}
                    onClick={() => void handleDownload(item.type, item.lang)}
                    className="w-full text-left px-4 py-2.5 text-sm font-medium hover:bg-slate-50 text-slate-700 transition"
                  >
                    {item.label}
                  </button>
                ),
              )}
            </div>
          )}
        </div>
      </div>

      {/* Financial cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          {
            label: "Сумма договора",
            value: money(contract.totalAmount, contract.totalPriceUzs, contract.currency),
            sub:
              contract.currency === "USD"
                ? `≈ ${fmt(contract.totalPriceUzs)} сум`
                : undefined,
            style: "border-[#1E3A8A]/20 bg-blue-50",
          },
          {
            label: "Первый взнос",
            value: money(
              contract.firstPaymentAmount,
              contract.firstPaymentUzs,
              contract.currency,
            ),
            style: "",
          },
          { label: "Срок", value: `${contract.termMonths} мес.`, style: "" },
          {
            label: "Оплачено",
            value: money(contract.paidAmount, contract.paidUzs, contract.currency),
            sub:
              contract.currency === "USD"
                ? `≈ ${fmt(contract.paidUzs)} сум`
                : undefined,
            style: "border-emerald-200 bg-emerald-50",
          },
          {
            label: "Остаток",
            value: money(
              contract.remainingAmount,
              contract.remainingUzs,
              contract.currency,
            ),
            sub:
              contract.currency === "USD"
                ? `≈ ${fmt(contract.remainingUzs)} сум`
                : undefined,
            style: "border-orange-200 bg-orange-50",
          },
          {
            label: "Просрочено",
            value: money(
              contract.overdueAmount,
              contract.overdueUzs ?? contract.debtUzs,
              contract.currency,
            ),
            sub: contract.overdueDays
              ? `${contract.overdueDays} дн. с ${day(contract.overdueSince)}`
              : undefined,
            style:
              Number(contract.overdueUzs ?? contract.debtUzs) > 0
                ? "border-red-200 bg-red-50"
                : "",
          },
        ].map((c) => (
          <div
            key={c.label}
            className={`rounded-2xl border px-3 py-3 bg-white ${c.style || "border-slate-100"}`}
          >
            <p className="text-[9px] font-black uppercase tracking-widest text-slate-400 mb-1">
              {c.label}
            </p>
            <p className="text-xs font-black text-slate-900 leading-tight">
              {c.value}
            </p>
            {"sub" in c && c.sub && (
              <p className="mt-0.5 text-[10px] font-bold text-slate-400">{c.sub}</p>
            )}
          </div>
        ))}
      </div>

      {/* Progress */}
      <div className="rounded-[2rem] border border-slate-100 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-bold text-slate-600">
            Прогресс оплаты
          </span>
          <span className="text-sm font-black text-slate-900">{progress}%</span>
        </div>
        <div className="h-3 rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full rounded-full bg-[#1E3A8A] transition-all duration-700"
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="flex justify-between mt-2 text-xs text-slate-400 font-bold">
          <span>{METHOD_LABEL[contract.paymentMethod]}</span>
          <span>
            Скидка:{" "}
            {contract.discountPercent > 0 || (contract.discountAmount ?? 0) > 0
              ? [
                  contract.discountPercent > 0 ? `${contract.discountPercent}%` : "",
                  (contract.discountAmount ?? 0) > 0
                    ? formatMoney(contract.discountAmount ?? 0, contract.currency ?? "UZS")
                    : "",
                ]
                  .filter(Boolean)
                  .join(" · ")
              : "—"}
          </span>
        </div>
      </div>

      {/* 2-col layout */}
      <div className="grid md:grid-cols-2 gap-5">
        {/* Payments */}
        <div className="rounded-[2rem] border border-slate-100 bg-white shadow-sm overflow-hidden">
          <div className="flex border-b border-slate-100">
            {(["history", "schedule"] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`flex-1 py-3.5 text-sm font-black uppercase tracking-wide transition ${
                  activeTab === tab
                    ? "text-[#1E3A8A] border-b-2 border-[#1E3A8A]"
                    : "text-slate-400 hover:text-slate-600"
                }`}
              >
                {tab === "history" ? "История" : "График"}
              </button>
            ))}
          </div>

          <div className="p-5 space-y-3">
            {activeTab === "history" && (
              <>
                {canPay ? (
                  <form
                    onSubmit={handleAddPayment}
                    className="rounded-2xl bg-slate-50 border border-slate-100 p-4 space-y-2.5"
                  >
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                      Внести платёж
                    </p>
                    {payError && (
                      <div className="rounded-xl border border-red-100 bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
                        {payError}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <input
                        value={payAmount}
                        onChange={(e) =>
                          setPayAmount(
                            formatAmountInput(e.target.value, currencyDecimals(payCur)),
                          )
                        }
                        placeholder="0"
                        inputMode="decimal"
                        required
                        aria-label="Сумма платежа"
                        className="min-w-0 flex-1 h-9 px-3 text-sm font-bold text-slate-900 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]"
                      />
                      <div className="flex shrink-0 rounded-xl border border-slate-200 bg-white p-0.5">
                        {(["UZS", "USD"] as const).map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => choosePayCurrency(c)}
                            className={`rounded-lg px-2.5 text-xs font-black transition ${
                              payCur === c
                                ? "bg-[#1E3A8A] text-white"
                                : "text-slate-500 hover:bg-slate-100"
                            }`}
                          >
                            {curSign(c)}
                          </button>
                        ))}
                      </div>
                      <input
                        type="date"
                        value={payDate}
                        onChange={(e) => setPayDate(e.target.value)}
                        className="h-9 px-2 text-sm text-slate-900 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]"
                      />
                    </div>
                    {payNeedsRate && (
                      <div className="flex items-center gap-2 text-[11px] font-bold text-slate-500">
                        <span>Курс</span>
                        <input
                          value={
                            payRate ??
                            (defaultRate ? formatAmountInput(String(defaultRate), 2) : "")
                          }
                          onChange={(e) => setPayRate(formatAmountInput(e.target.value, 2))}
                          inputMode="decimal"
                          placeholder="12 900"
                          aria-label="Курс, сумов за 1 USD"
                          className="w-28 h-8 px-2 text-sm font-bold text-slate-900 border border-slate-200 rounded-lg outline-none focus:border-[#1E3A8A] bg-white"
                        />
                        <span>сум за 1 $</span>
                        <button
                          type="button"
                          onClick={() => void loadCbuRate((v) => setPayRate(v), payDate)}
                          disabled={payRateLoading}
                          className="ml-auto rounded-lg px-2 py-1 font-black text-[#1E3A8A] hover:bg-blue-50 disabled:opacity-50"
                        >
                          {payRateLoading ? "…" : "Курс ЦБ на дату"}
                        </button>
                      </div>
                    )}
                    <div className="flex gap-2">
                      <select
                        value={payMethod}
                        onChange={(e) => choosePayMethod(e.target.value as PaymentChannel)}
                        className="h-9 px-2 text-sm font-bold text-slate-900 border border-slate-200 rounded-xl outline-none focus:border-[#1E3A8A]"
                        title="Касса (способ оплаты)"
                      >
                        {CHANNELS.map((m) => (
                          <option
                            key={m}
                            value={m}
                            disabled={m === "BALANCE" && !hasBalance}
                          >
                            {PAY_METHOD_LABEL[m]}
                            {m === "BALANCE"
                              ? hasBalance
                                ? ` (${[
                                    balance.USD > 0 ? formatMoney(balance.USD, "USD") : "",
                                    balance.UZS > 0 ? formatMoney(balance.UZS, "UZS") : "",
                                  ]
                                    .filter(Boolean)
                                    .join(" + ")})`
                                : " (пусто)"
                              : ""}
                          </option>
                        ))}
                      </select>
                      <input
                        value={payComment}
                        onChange={(e) => setPayComment(e.target.value)}
                        placeholder="Комментарий (необязательно)"
                        className="min-w-0 flex-1 h-9 px-3 text-sm text-slate-900 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]"
                      />
                    </div>
                    {payNum > 0 && (
                      <div className="space-y-0.5 rounded-xl border border-slate-100 bg-white px-3 py-2 text-[11px] font-bold text-slate-600">
                        {payCur !== contractCur && (
                          <p>
                            По договору:{" "}
                            <b className="text-slate-900">
                              {formatMoney(payInContract, contractCur)}
                            </b>
                          </p>
                        )}
                        {payNeedsRate && (
                          <p className="text-slate-400">
                            ≈ {formatMoney(convertAmount(payNum, payCur, "UZS", payRateNum), "UZS")}
                          </p>
                        )}
                        {payFromBalanceShort ? (
                          <p className="text-red-600">
                            На балансе клиента только {formatMoney(balance[payCur], payCur)}
                          </p>
                        ) : payExcess > 0 ? (
                          payMethod === "BALANCE" ? (
                            <p className="text-red-600">
                              Больше остатка по договору ({formatMoney(remaining, contractCur)})
                            </p>
                          ) : (
                            <p className="text-amber-700">
                              В договор {formatMoney(payNum - payExcess, payCur)}, остаток{" "}
                              {formatMoney(payExcess, payCur)} уйдёт на баланс клиента
                            </p>
                          )
                        ) : (
                          <p className="text-slate-400">
                            Остаток после оплаты:{" "}
                            {formatMoney(Math.max(0, remaining - payInContract), contractCur)}
                          </p>
                        )}
                      </div>
                    )}
                    <button
                      type="submit"
                      disabled={payLoading || payBlocked}
                      className="w-full py-2.5 rounded-xl bg-[#F97316] text-white text-sm font-black disabled:opacity-50 hover:bg-orange-600 transition"
                    >
                      {payLoading ? "Сохранение…" : "Добавить платёж"}
                    </button>
                  </form>
                ) : contract.status === "COMPLETED" ? (
                  <p className="rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-700">
                    Договор оплачен полностью
                  </p>
                ) : null}

                {contract.payments.length === 0 ? (
                  <p className="text-sm text-slate-400 text-center py-6">
                    Платежей нет
                  </p>
                ) : (
                  contract.payments.map((p, i) =>
                    payEditId === p.id ? (
                      <div
                        key={p.id}
                        className="space-y-2 rounded-2xl border-2 border-[#1E3A8A]/30 bg-blue-50/50 p-3"
                      >
                        <p className="text-[10px] font-black uppercase tracking-widest text-[#1E3A8A]">
                          Изменение платежа
                        </p>
                        {payEditError && (
                          <div className="rounded-xl border border-red-100 bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
                            {payEditError}
                          </div>
                        )}
                        {(payAmountOf(p) < 0 || (p.overpayments?.length ?? 0) > 0) && (
                          <p className="text-[11px] font-bold text-amber-700">
                            {payAmountOf(p) < 0
                              ? "Сумму возврата изменить нельзя: удалите его и оформите заново."
                              : "Часть платежа ушла на баланс клиента: сумму изменить нельзя, только удалить и внести заново."}
                          </p>
                        )}
                        <div className="flex gap-2">
                          <div className="relative flex-1">
                            <input
                              value={payEditAmount}
                              onChange={(e) =>
                                setPayEditAmount(
                                  formatAmountInput(
                                    e.target.value,
                                    currencyDecimals(payCurrencyOf(p)),
                                  ),
                                )
                              }
                              disabled={
                                payAmountOf(p) < 0 || (p.overpayments?.length ?? 0) > 0
                              }
                              inputMode="decimal"
                              className="w-full h-9 pl-3 pr-10 text-sm font-bold text-slate-900 border border-slate-200 rounded-xl outline-none focus:border-[#1E3A8A] bg-white disabled:bg-slate-100 disabled:text-slate-500"
                            />
                            <span className="absolute right-3 top-2 text-xs font-black text-slate-400">
                              {curSign(payCurrencyOf(p))}
                            </span>
                          </div>
                          <input
                            type="date"
                            value={payEditDate}
                            onChange={(e) => setPayEditDate(e.target.value)}
                            className="h-9 px-2 text-sm text-slate-900 border border-slate-200 rounded-xl outline-none focus:border-[#1E3A8A] bg-white"
                          />
                        </div>
                        <div className="flex gap-2">
                          <select
                            value={payEditMethod}
                            onChange={(e) =>
                              setPayEditMethod(e.target.value as PaymentChannel)
                            }
                            className="h-9 px-2 text-sm font-bold text-slate-900 border border-slate-200 rounded-xl outline-none focus:border-[#1E3A8A] bg-white"
                          >
                            {CHANNELS.map((m) => (
                              <option key={m} value={m}>
                                {PAY_METHOD_LABEL[m]}
                              </option>
                            ))}
                          </select>
                          {(payCurrencyOf(p) === "USD" || contractCur === "USD") && (
                            <input
                              value={payEditRate}
                              onChange={(e) =>
                                setPayEditRate(formatAmountInput(e.target.value, 2))
                              }
                              disabled={
                                payAmountOf(p) < 0 || (p.overpayments?.length ?? 0) > 0
                              }
                              inputMode="decimal"
                              placeholder="Курс"
                              title="Курс, сумов за 1 USD"
                              className="w-28 h-9 px-2 text-sm font-bold text-slate-900 border border-slate-200 rounded-xl outline-none focus:border-[#1E3A8A] bg-white disabled:bg-slate-100"
                            />
                          )}
                        </div>
                        <input
                          value={payEditComment}
                          onChange={(e) => setPayEditComment(e.target.value)}
                          placeholder="Комментарий"
                          className="w-full h-9 px-3 text-sm text-slate-900 border border-slate-200 rounded-xl outline-none focus:border-[#1E3A8A] bg-white"
                        />
                        <div className="flex gap-2">
                          <button
                            onClick={() => void savePayEdit()}
                            disabled={payEditSaving}
                            className="flex-1 py-2 rounded-xl bg-[#1E3A8A] text-white text-xs font-black disabled:opacity-50"
                          >
                            {payEditSaving ? "Сохранение…" : "Сохранить"}
                          </button>
                          <button
                            onClick={() => setPayEditId(null)}
                            className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-black text-slate-500"
                          >
                            Отмена
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        key={p.id}
                        className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50"
                      >
                        <span className="text-xs text-slate-400 w-5 text-center">
                          {i + 1}
                        </span>
                        <div className="flex-1 min-w-0">
                          <p
                            className={`font-black text-sm ${payAmountOf(p) < 0 ? "text-red-600" : "text-slate-900"}`}
                          >
                            {payAmountOf(p) < 0 ? "Возврат " : ""}
                            {formatMoney(Math.abs(payAmountOf(p)), payCurrencyOf(p))}
                            {payCurrencyOf(p) !== contractCur && p.contractAmount != null && (
                              <span className="ml-1.5 text-[11px] font-bold text-slate-400">
                                = {formatMoney(Math.abs(p.contractAmount), contractCur)}
                              </span>
                            )}
                            {payCurrencyOf(p) === "USD" && contractCur === "USD" && (
                              <span className="ml-1.5 text-[11px] font-bold text-slate-400">
                                ≈ {fmt(Math.abs(Number(p.amountUzs)))} сум
                              </span>
                            )}
                          </p>
                          {(p.overpayments ?? []).map((o) => (
                            <p key={o.id} className="text-[11px] font-bold text-amber-700">
                              + {formatMoney(o.amount, o.currency)} на баланс клиента
                            </p>
                          ))}
                          <p className="text-xs text-slate-400">
                            {new Date(p.paidAt).toLocaleDateString("ru-RU")}
                            {p.exchangeRate &&
                            (payCurrencyOf(p) === "USD" || contractCur === "USD")
                              ? ` · курс ${fmt(p.exchangeRate)}`
                              : ""}
                            {p.comment ? ` · ${p.comment}` : ""}
                          </p>
                        </div>
                        <span
                          className={`text-[10px] font-black px-2 py-0.5 rounded-full text-white ${
                            PAY_METHOD_STYLE[p.method ?? "CASH"] ?? "bg-slate-400"
                          }`}
                        >
                          {payAmountOf(p) < 0 && p.method === "BALANCE"
                            ? "На баланс"
                            : (PAY_METHOD_LABEL[p.method ?? "CASH"] ?? p.method)}
                        </span>
                        <button
                          onClick={() => startPayEdit(p)}
                          title="Изменить платёж"
                          className="p-1.5 rounded-xl hover:bg-blue-50 text-slate-300 hover:text-[#1E3A8A] transition"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeletePayment(p.id)}
                          className="p-1.5 rounded-xl hover:bg-red-50 text-slate-300 hover:text-red-500 transition"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ),
                  )
                )}
              </>
            )}

            {activeTab === "schedule" &&
              (contract.paymentSchedule.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-6">
                  График не сформирован
                </p>
              ) : (
                <>
                  <p className="rounded-xl bg-blue-50 px-3 py-2 text-[11px] font-bold text-[#1E3A8A]">
                    Нажмите ✎ у строки, чтобы вручную изменить сумму или дату
                    (например, 11 месяцев по N и крупный платёж в конце).
                  </p>
                  {contract.paymentSchedule.map((item) =>
                    schedEditId === item.id ? (
                      <div
                        key={item.id}
                        className="space-y-2 rounded-2xl border-2 border-[#1E3A8A]/30 bg-blue-50/50 p-3"
                      >
                        <div className="flex gap-2">
                          <input
                            value={schedAmount}
                            onChange={(e) =>
                              setSchedAmount(
                                formatAmountInput(
                                  e.target.value,
                                  currencyDecimals(contract.currency ?? "UZS"),
                                ),
                              )
                            }
                            inputMode="decimal"
                            className="flex-1 h-9 px-3 text-sm font-bold text-slate-900 border border-slate-200 rounded-xl outline-none focus:border-[#1E3A8A] bg-white"
                          />
                          <input
                            type="date"
                            value={schedDate}
                            onChange={(e) => setSchedDate(e.target.value)}
                            className="h-9 px-2 text-sm text-slate-900 border border-slate-200 rounded-xl outline-none focus:border-[#1E3A8A] bg-white"
                          />
                        </div>
                        <div className="flex gap-2">
                          <button
                            onClick={() => void saveSchedEdit()}
                            disabled={schedSaving}
                            className="flex-1 py-2 rounded-xl bg-[#1E3A8A] text-white text-xs font-black disabled:opacity-50"
                          >
                            {schedSaving ? "Сохранение…" : "Сохранить"}
                          </button>
                          <button
                            onClick={() => setSchedEditId(null)}
                            className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-black text-slate-500"
                          >
                            Отмена
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        key={item.id}
                        className={`group flex items-center gap-3 p-3 rounded-2xl text-sm ${
                          item.isPaid
                            ? "bg-emerald-50"
                            : (item.paidAmount ?? 0) > 0
                              ? "bg-amber-50"
                              : new Date(item.dueDate) < new Date()
                                ? "bg-red-50/70"
                                : "bg-slate-50"
                        }`}
                      >
                        {item.isPaid ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                        ) : (
                          <Clock
                            className={`h-4 w-4 shrink-0 ${
                              (item.paidAmount ?? 0) > 0
                                ? "text-amber-500"
                                : new Date(item.dueDate) < new Date()
                                  ? "text-red-400"
                                  : "text-slate-300"
                            }`}
                          />
                        )}
                        <span
                          className={`text-xs w-24 shrink-0 ${
                            !item.isPaid && new Date(item.dueDate) < new Date()
                              ? "font-bold text-red-500"
                              : "text-slate-400"
                          }`}
                        >
                          {new Date(item.dueDate).toLocaleDateString("ru-RU", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                        <span
                          className={`flex-1 font-black ${item.isPaid ? "text-emerald-600" : "text-slate-900"}`}
                        >
                          {money(item.amount, item.amountUzs, contract.currency)}
                          {contract.currency === "USD" && (
                            <span className="ml-1.5 text-[11px] font-bold text-slate-400">
                              ≈ {fmt(item.amountUzs)} сум
                            </span>
                          )}
                          {!item.isPaid && (item.paidAmount ?? 0) > 0 && (
                            <span className="block text-[11px] font-bold text-amber-700">
                              оплачено {formatMoney(item.paidAmount ?? 0, contractCur)}, осталось{" "}
                              {formatMoney(
                                Math.max(
                                  0,
                                  (item.amount ?? Number(item.amountUzs)) - (item.paidAmount ?? 0),
                                ),
                                contractCur,
                              )}
                            </span>
                          )}
                        </span>
                        {item.isPaid && item.paidAt && (
                          <span className="text-xs text-slate-400">
                            {new Date(item.paidAt).toLocaleDateString("ru-RU")}
                          </span>
                        )}
                        {!item.isPaid && (
                          <button
                            onClick={() => startSchedEdit(item)}
                            title="Изменить сумму/дату"
                            className="p-1.5 rounded-xl text-slate-300 opacity-0 transition group-hover:opacity-100 hover:bg-blue-100 hover:text-[#1E3A8A]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ),
                  )}
                </>
              ))}
          </div>
        </div>

        {/* Client + Apartment + Meta */}
        <div className="space-y-4">
          {/* Client */}
          <div className="rounded-[2rem] border border-slate-100 bg-white p-5 shadow-sm">
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-4">
              Информация о клиенте
            </p>
            <div className="flex items-center gap-3 mb-4">
              <div className="h-11 w-11 rounded-full bg-[#1E3A8A]/10 flex items-center justify-center font-black text-[#1E3A8A]">
                {contract.customer.name.charAt(0)}
              </div>
              <div>
                <p className="font-black text-slate-900">
                  {contract.customer.name}
                  {contract.customer.type === "LEGAL" && (
                    <span className="ml-2 rounded-md bg-slate-100 px-1.5 py-0.5 align-middle text-[10px] font-black uppercase text-slate-500">
                      Юр. лицо
                    </span>
                  )}
                </p>
                <p className="text-sm text-slate-500">
                  {[contract.customer.phone, ...(contract.customer.extraPhones ?? [])]
                    .map((p) => formatPhoneNumber(p))
                    .join(", ")}
                </p>
              </div>
            </div>
            {hasBalance && (
              <div className="mb-4 rounded-2xl border border-amber-100 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">
                На балансе клиента:{" "}
                {[
                  balance.USD > 0 ? formatMoney(balance.USD, "USD") : "",
                  balance.UZS > 0 ? formatMoney(balance.UZS, "UZS") : "",
                ]
                  .filter(Boolean)
                  .join(" и ")}
                {canPay ? ". Можно зачесть: способ оплаты «С баланса»." : ""}
              </div>
            )}
            <div className="space-y-2 text-sm">
              {contract.customer.type === "LEGAL" ? (
                <>
                  {contract.customer.inn && (
                    <InfoRow label="ИНН" value={contract.customer.inn} />
                  )}
                  {contract.customer.directorName && (
                    <InfoRow label="Директор" value={contract.customer.directorName} />
                  )}
                  {contract.customer.bankName && (
                    <InfoRow label="Банк" value={contract.customer.bankName} />
                  )}
                  {contract.customer.bankMfo && (
                    <InfoRow label="МФО" value={contract.customer.bankMfo} />
                  )}
                  {contract.customer.bankAccount && (
                    <InfoRow label="Р/с" value={contract.customer.bankAccount} />
                  )}
                </>
              ) : (
                <>
                  {(contract.customer.passportSeries ||
                    contract.customer.passportNumber) && (
                    <InfoRow
                      label="Паспорт"
                      value={`${contract.customer.passportSeries ?? ""} ${contract.customer.passportNumber ?? ""}`.trim()}
                    />
                  )}
                  {(contract.customer.passportIssuedBy ||
                    contract.customer.passportIssuedAt) && (
                    <InfoRow
                      label="Выдан"
                      value={[
                        contract.customer.passportIssuedBy,
                        day(contract.customer.passportIssuedAt),
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    />
                  )}
                  {contract.customer.passportExpiresAt && (
                    <InfoRow
                      label="Действителен до"
                      value={day(contract.customer.passportExpiresAt)}
                    />
                  )}
                  {contract.customer.birthDate && (
                    <InfoRow
                      label="Дата рождения"
                      value={day(contract.customer.birthDate)}
                    />
                  )}
                  {contract.customer.pinfl && (
                    <InfoRow label="ПИНФЛ" value={contract.customer.pinfl} />
                  )}
                </>
              )}
              {contract.customer.address && (
                <InfoRow label="Адрес" value={contract.customer.address} />
              )}
              {contract.customer.region && (
                <InfoRow
                  label="Регион"
                  value={`${contract.customer.region}${contract.customer.city ? ", " + contract.customer.city : ""}`}
                />
              )}
            </div>
          </div>

          {/* Apartment */}
          <div className="rounded-[2rem] border border-slate-100 bg-white p-5 shadow-sm">
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-4">
              Информация о квартире
            </p>
            {contract.apartment.layoutImageUrl && (
              <img
                src={contract.apartment.layoutImageUrl}
                alt="Планировка"
                className="w-full max-h-36 object-contain rounded-2xl bg-slate-50 border border-slate-100 mb-4"
              />
            )}
            <div className="space-y-2 text-sm">
              <InfoRow label="Здание" value={contract.apartment.project.name} />
              <InfoRow
                label="Блок"
                value={contract.apartment.sectionKey || "—"}
              />
              <InfoRow label="Этаж" value={String(contract.apartment.floor)} />
              <InfoRow
                label="Квартира"
                value={`№${contract.apartment.number}`}
              />
              <InfoRow
                label="Комнат"
                value={String(contract.apartment.rooms)}
              />
              <InfoRow
                label="Площадь"
                value={`${contract.apartment.areaSqm} м²`}
              />
              {contract.apartment.pricePerM2Uzs && (
                <InfoRow
                  label="Цена 1 м²"
                  value={`${fmt(contract.apartment.pricePerM2Uzs)} сум`}
                />
              )}
            </div>
          </div>

          {/* Contract meta */}
          <div className="rounded-[2rem] border border-slate-100 bg-white p-5 shadow-sm">
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3">
              Данные договора
            </p>
            <div className="space-y-2 text-sm">
              <InfoRow
                label="Дата создания"
                value={new Date(contract.contractDate).toLocaleDateString(
                  "ru-RU",
                )}
              />
              <InfoRow
                label="Валюта"
                value={
                  contract.currency === "USD"
                    ? `USD, курс ${fmt(contract.exchangeRate)} сум`
                    : "Сум"
                }
              />
              {contract.pricePerM2 != null && contract.pricePerM2 > 0 && (
                <InfoRow
                  label="Цена 1 м² по договору"
                  value={formatMoney(contract.pricePerM2, contract.currency ?? "UZS")}
                />
              )}
              <InfoRow label="Пени" value={penaltyText(contract, settings)} />
              <InfoRow
                label="Ответственный"
                value={contract.manager?.name ?? "—"}
              />
              {contract.broker && (
                <InfoRow label="Посредник" value={contract.broker.name} />
              )}
            </div>

            {/* Payment day editor */}
            <div className="mt-4 rounded-2xl bg-slate-50 border border-slate-100 p-4">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2">
                День ежемесячного платежа
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={payDayEdit}
                  onChange={(e) => setPayDayEdit(e.target.value)}
                  placeholder="1"
                  className="w-20 h-9 px-3 text-sm font-bold text-slate-900 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]"
                />
                <span className="text-xs text-slate-500 flex-1">
                  число каждого месяца
                </span>
                <button
                  onClick={handleSaveDay}
                  disabled={
                    savingDay ||
                    !payDayEdit ||
                    payDayEdit === String(contract.paymentDay ?? "")
                  }
                  className="px-3 py-2 rounded-xl bg-[#1E3A8A] text-white text-xs font-black disabled:opacity-40 hover:bg-blue-900 transition"
                >
                  {savingDay ? "…" : "Сохранить"}
                </button>
              </div>
              <p className="mt-2 text-[11px] text-slate-400 leading-snug">
                Изменение сдвинет даты всех <b>неоплаченных</b> платежей на это
                число.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Contract edit modal */}
      {editOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
          <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-[2rem] bg-white shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 p-6">
              <div>
                <h2 className="text-xl font-black text-[#1E3A8A]">
                  Изменить договор №{contract.number}
                </h2>
                <p className="mt-1 text-xs font-medium text-slate-500">
                  Исправление ошибок при оформлении
                </p>
              </div>
              <button
                onClick={() => setEditOpen(false)}
                className="rounded-xl p-2 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-6">
              {edError && (
                <div className="rounded-xl border border-red-100 bg-red-50 p-3 text-sm font-bold text-red-700">
                  {edError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                    Номер договора
                  </span>
                  <input
                    value={edNumber}
                    onChange={(e) => setEdNumber(e.target.value)}
                    className="w-full h-10 px-3 text-sm font-bold text-slate-900 border border-slate-200 rounded-xl outline-none focus:border-[#1E3A8A]"
                  />
                </label>
                {contract.currency === "USD" ? (
                  <label className="space-y-1">
                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                      Курс, сум за 1 $
                    </span>
                    <input
                      value={edRate}
                      onChange={(e) => setEdRate(formatAmountInput(e.target.value, 2))}
                      inputMode="decimal"
                      className="w-full h-10 px-3 text-sm font-bold text-slate-900 border border-slate-200 rounded-xl outline-none focus:border-[#1E3A8A]"
                    />
                  </label>
                ) : (
                  <div />
                )}
                <label className="col-span-2 space-y-1">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                    Сумма договора ({edCur})
                  </span>
                  <input
                    value={edTotal}
                    onChange={(e) => setEdTotal(formatAmountInput(e.target.value, edDp))}
                    inputMode="decimal"
                    className="w-full h-10 px-3 text-sm font-bold text-slate-900 border border-slate-200 rounded-xl outline-none focus:border-[#1E3A8A]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                    Первый взнос ({edCur})
                  </span>
                  <input
                    value={edFirst}
                    onChange={(e) => setEdFirst(formatAmountInput(e.target.value, edDp))}
                    inputMode="decimal"
                    className="w-full h-10 px-3 text-sm font-bold text-slate-900 border border-slate-200 rounded-xl outline-none focus:border-[#1E3A8A]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                    Срок (месяцев)
                  </span>
                  <input
                    type="number"
                    min={1}
                    value={edTerm}
                    onChange={(e) => setEdTerm(e.target.value)}
                    className="w-full h-10 px-3 text-sm font-bold text-slate-900 border border-slate-200 rounded-xl outline-none focus:border-[#1E3A8A]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                    Скидка (%)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={edDiscount}
                    onChange={(e) => setEdDiscount(e.target.value)}
                    className="w-full h-10 px-3 text-sm font-bold text-slate-900 border border-slate-200 rounded-xl outline-none focus:border-[#1E3A8A]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                    Скидка ({edCur})
                  </span>
                  <input
                    value={edDiscountAmt}
                    onChange={(e) => setEdDiscountAmt(formatAmountInput(e.target.value, edDp))}
                    inputMode="decimal"
                    className="w-full h-10 px-3 text-sm font-bold text-slate-900 border border-slate-200 rounded-xl outline-none focus:border-[#1E3A8A]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                    Способ оплаты
                  </span>
                  <select
                    value={edMethod}
                    onChange={(e) => setEdMethod(e.target.value as PaymentMethod)}
                    className="w-full h-10 px-3 text-sm font-bold text-slate-900 border border-slate-200 rounded-xl outline-none focus:border-[#1E3A8A]"
                  >
                    {(Object.keys(METHOD_LABEL) as PaymentMethod[]).map((m) => (
                      <option key={m} value={m}>
                        {METHOD_LABEL[m]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="col-span-2 space-y-1">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                    Статус
                  </span>
                  <select
                    value={edStatus}
                    onChange={(e) => setEdStatus(e.target.value)}
                    className="w-full h-10 px-3 text-sm font-bold text-slate-900 border border-slate-200 rounded-xl outline-none focus:border-[#1E3A8A]"
                  >
                    {Object.keys(STATUS_LABEL).map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABEL[s]}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="col-span-2 grid grid-cols-3 gap-3 rounded-xl border border-slate-100 p-3">
                  <p className="col-span-3 text-[10px] font-black uppercase tracking-widest text-slate-500">
                    Пени (пусто — как в настройках проекта)
                  </p>
                  {(
                    [
                      ["% в день", edPenaltyRate, setEdPenaltyRate, settings?.penaltyRatePerDay],
                      ["Льгота, дн.", edPenaltyGrace, setEdPenaltyGrace, settings?.penaltyGraceDays],
                      ["Не более, %", edPenaltyMax, setEdPenaltyMax, settings?.penaltyMaxPercent],
                    ] as const
                  ).map(([label, value, setter, def]) => (
                    <label key={label} className="space-y-1">
                      <span className="text-[10px] font-bold text-slate-500">{label}</span>
                      <input
                        value={value}
                        onChange={(e) => setter(e.target.value.replace(/[^\d.,]/g, ""))}
                        placeholder={def != null ? String(def) : "—"}
                        inputMode="decimal"
                        className="w-full h-9 px-3 text-sm font-bold text-slate-900 border border-slate-200 rounded-xl outline-none focus:border-[#1E3A8A]"
                      />
                    </label>
                  ))}
                </div>
                <label className="col-span-2 space-y-1">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                    Примечание
                  </span>
                  <input
                    value={edNotes}
                    onChange={(e) => setEdNotes(e.target.value)}
                    className="w-full h-10 px-3 text-sm text-slate-900 border border-slate-200 rounded-xl outline-none focus:border-[#1E3A8A]"
                  />
                </label>
              </div>

              <div className="rounded-xl bg-amber-50 border border-amber-100 px-3 py-2 text-[11px] font-bold leading-snug text-amber-800">
                Изменение первого взноса автоматически поправит платёж
                «Первоначальный взнос». Новый курс пересчитает суммы в сумах
                по договору и графику. График платежей при смене суммы/срока
                не пересобирается — при необходимости отредактируйте строки
                графика вручную на вкладке «График». Статус «Отменён»
                освободит квартиру.
              </div>
            </div>

            <div className="flex shrink-0 gap-3 border-t border-slate-100 p-6">
              <button
                onClick={() => setEditOpen(false)}
                className="flex-1 rounded-2xl border border-slate-200 py-3 text-sm font-black uppercase tracking-widest text-slate-600"
              >
                Отмена
              </button>
              <button
                onClick={() => void saveEdit()}
                disabled={edSaving}
                className="flex flex-[2] items-center justify-center gap-2 rounded-2xl bg-[#F97316] py-3 text-sm font-black uppercase tracking-widest text-white shadow-lg disabled:opacity-50"
              >
                {edSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Pencil className="h-4 w-4" />
                )}
                Сохранить
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel with refund modal */}
      {cancelOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md overflow-hidden rounded-[2rem] bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-100 p-6">
              <div>
                <h2 className="text-xl font-black text-red-600">
                  Расторжение договора №{contract.number}
                </h2>
                <p className="mt-1 text-xs font-medium text-slate-500">
                  Отмена рассрочки/покупки с возвратом средств
                </p>
              </div>
              <button
                onClick={() => setCancelOpen(false)}
                className="rounded-xl p-2 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 p-6">
              {cancelError && (
                <div className="rounded-xl border border-red-100 bg-red-50 p-3 text-sm font-bold text-red-700">
                  {cancelError}
                </div>
              )}
              <div className="rounded-xl bg-slate-50 px-3 py-2 text-sm font-medium text-slate-600">
                Оплачено по договору:{" "}
                <b className="text-slate-900">
                  {money(contract.paidAmount, contract.paidUzs, contract.currency)}
                </b>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                    Сумма возврата
                  </span>
                  <div className="flex gap-1.5">
                    <input
                      value={cancelRefund}
                      onChange={(e) =>
                        setCancelRefund(
                          formatAmountInput(e.target.value, currencyDecimals(cancelCurrency)),
                        )
                      }
                      inputMode="decimal"
                      className="min-w-0 flex-1 h-10 px-3 text-sm font-bold text-slate-900 border border-slate-200 rounded-xl outline-none focus:border-red-400"
                    />
                    <select
                      value={cancelCurrency}
                      onChange={(e) => {
                        const c = e.target.value as Currency;
                        setCancelCurrency(c);
                        setCancelRefund((v) => formatAmountInput(v, currencyDecimals(c)));
                      }}
                      aria-label="Валюта возврата"
                      className="h-10 px-1.5 text-sm font-black text-slate-900 border border-slate-200 rounded-xl outline-none focus:border-red-400"
                    >
                      <option value="UZS">сум</option>
                      <option value="USD">$</option>
                    </select>
                  </div>
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                    Куда вернуть
                  </span>
                  <select
                    value={cancelMethod}
                    onChange={(e) => setCancelMethod(e.target.value as PaymentChannel)}
                    className="w-full h-10 px-3 text-sm font-bold text-slate-900 border border-slate-200 rounded-xl outline-none focus:border-red-400"
                  >
                    {CHANNELS.map((m) => (
                      <option key={m} value={m}>
                        {m === "BALANCE" ? "На баланс клиента" : `Из кассы: ${PAY_METHOD_LABEL[m]}`}
                      </option>
                    ))}
                  </select>
                </label>
                {(cancelCurrency === "USD" || contract.currency === "USD") && (
                  <label className="col-span-2 space-y-1">
                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                      Курс, сум за 1 $
                    </span>
                    <div className="flex gap-2">
                      <input
                        value={cancelRate}
                        onChange={(e) => setCancelRate(formatAmountInput(e.target.value, 2))}
                        inputMode="decimal"
                        className="min-w-0 flex-1 h-10 px-3 text-sm font-bold text-slate-900 border border-slate-200 rounded-xl outline-none focus:border-red-400"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void loadCbuRate(
                            (v) => setCancelRate(v),
                            new Date().toISOString().split("T")[0],
                          )
                        }
                        disabled={payRateLoading}
                        className="rounded-xl border border-slate-200 px-3 text-xs font-black text-[#1E3A8A] hover:bg-blue-50 disabled:opacity-50"
                      >
                        Курс ЦБ
                      </button>
                    </div>
                  </label>
                )}
                <label className="col-span-2 space-y-1">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                    Причина (необязательно)
                  </span>
                  <input
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="Отказ покупателя, перепродажа…"
                    className="w-full h-10 px-3 text-sm text-slate-900 border border-slate-200 rounded-xl outline-none focus:border-red-400"
                  />
                </label>
              </div>
              <div className="rounded-xl border border-amber-100 bg-amber-50 px-3 py-2 text-[11px] font-bold leading-snug text-amber-800">
                Договор станет «Отменён», квартира{" "}
                <b>{contract.apartment?.number ?? ""}</b> освободится.{" "}
                {cancelMethod === "BALANCE"
                  ? "Деньги останутся на балансе клиента: их можно зачесть в оплату другого договора."
                  : "Возврат уменьшит баланс кассы и прибыль."}{" "}
                Оставьте сумму 0, чтобы расторгнуть без возврата.
              </div>
            </div>

            <div className="flex gap-3 border-t border-slate-100 p-6">
              <button
                onClick={() => setCancelOpen(false)}
                className="flex-1 rounded-2xl border border-slate-200 py-3 text-sm font-black uppercase tracking-widest text-slate-600"
              >
                Отмена
              </button>
              <button
                onClick={() => void doCancel()}
                disabled={cancelBusy}
                className="flex flex-[2] items-center justify-center gap-2 rounded-2xl bg-red-600 py-3 text-sm font-black uppercase tracking-widest text-white shadow-lg hover:bg-red-700 disabled:opacity-50"
              >
                {cancelBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <XCircle className="h-4 w-4" />
                )}
                Расторгнуть
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function penaltyText(c: Contract, s: CrmSettings | null): string {
  const own = c.penaltyRatePerDay != null;
  const rate = own ? c.penaltyRatePerDay : s?.penaltyRatePerDay;
  if (!rate) return own ? "Без пени" : "Не настроены";
  const grace = c.penaltyGraceDays ?? s?.penaltyGraceDays ?? 0;
  const max = c.penaltyMaxPercent ?? s?.penaltyMaxPercent;
  return (
    `${rate}% в день` +
    (grace ? `, льгота ${grace} дн.` : "") +
    (max ? `, не более ${max}%` : "") +
    (own ? "" : " (проект)")
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <span className="text-slate-400 shrink-0">{label}</span>
      <span className="font-bold text-slate-800 text-right">{value}</span>
    </div>
  );
}
