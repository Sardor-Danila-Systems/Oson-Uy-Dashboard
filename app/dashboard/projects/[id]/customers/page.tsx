"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Copy,
  Loader2,
  RefreshCw,
  Users,
  Pencil,
  Plus,
  X,
  CreditCard,
  Search,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { apiFetch, apiFetchAll } from "@/lib/api";
import {
  currencyDecimals,
  formatAmountInput,
  formatMoney,
  formatMoneyInput,
  formatUzs,
  parseAmountInput,
  parseMoneyInput,
} from "@/lib/currency";
import { formatPhoneInput, formatPhoneNumber, phoneDigitsOnly, todayIso } from "@/lib/format";
import { hasUltimateWorkspaceAccess } from "@/lib/subscription-access";
import {
  contractsApi,
  crmSettingsApi,
  customersApi,
  PAY_METHOD_LABEL,
  type Currency,
  type CurrencyBalance,
  type Customer,
  type CustomerBalanceEntry,
  type CustomerBalanceResponse,
  type PayMethod,
  type PaymentChannel,
} from "@/lib/crm-api";
import {
  PageHeader,
  Pager,
  TableState,
  btnCls,
  btnPrimaryCls,
  cardCls,
  contractHref,
  inputCls,
  theadCls,
} from "@/components/crm/crm-shared";
import CustomerProfileFields, {
  CustomerTypeToggle,
  draftFromCustomer,
  emptyProfileDraft,
  profilePayload,
  validateProfileDraft,
  type ProfileDraft,
} from "@/components/crm/CustomerProfileFields";

type ApartmentOpt = {
  id: number;
  number: string;
  floor: number;
  sectionKey?: string | null;
};

type CustomerFinance = {
  contractId: number;
  contractNumber: string;
  status: string;
  totalPriceUzs: number;
  paidUzs: number;
  remainingUzs: number;
  debtUzs: number;
};

type CustomerRow = Partial<
  Omit<Customer, "id" | "name" | "phone" | "accessCode">
> & {
  id: number;
  name: string;
  phone: string;
  accessCode: string;
  apartmentId: number | null;
  totalPriceUzs: number | null;
  monthlyDueUzs: number | null;
  notes: string | null;
  apartment: {
    id: number;
    number: string;
    floor: number;
    sectionKey?: string | null;
  } | null;
  finance?: CustomerFinance | null;
  /** Баланс клиента по валютам (null — пусто). */
  balance?: CurrencyBalance | null;
};

type CustomerFilter = "all" | "debtors" | "installment" | "paid";

type CustomerPayment = {
  id: number;
  amountUzs: number;
  currency?: Currency;
  amount?: number;
  method?: PaymentChannel;
  contractId?: number | null;
  paidAt: string;
  comment: string | null;
  type: string;
};

/** Договор клиента в окне «Оплаты». */
type PayContract = {
  id: number;
  number: string;
  remainingUzs?: string | number;
  overdueUzs?: string | number;
};

/** «AVE-12 (4-Blok) · просрочено 32 500 000 сум» — чтобы не перепутать договоры. */
function payContractLabel(c: PayContract): string {
  if (Number(c.overdueUzs) > 0) return `№${c.number} · просрочено ${formatUzs(Number(c.overdueUzs))}`;
  if (Number(c.remainingUzs) > 0) return `№${c.number} · остаток ${formatUzs(Number(c.remainingUzs))}`;
  return `№${c.number} · оплачен`;
}

const LIMIT = 50;

const iconBtnCls =
  "inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200 hover:text-slate-700 disabled:opacity-50";

const KASSA: PayMethod[] = ["CASH", "TERMINAL", "P2P", "BANK"];

function balanceText(b: CurrencyBalance | null | undefined): string {
  if (!b) return "";
  return [
    b.USD ? formatMoney(b.USD, "USD") : "",
    b.UZS ? formatMoney(b.UZS, "UZS") : "",
  ]
    .filter(Boolean)
    .join(" + ");
}

/** Что произошло с балансом: пополнение, переплата, списание, возврат. */
function balanceEntryLabel(e: CustomerBalanceEntry): string {
  const n = e.contract ? ` по договору №${e.contract.number}` : "";
  if (e.type === "BALANCE")
    return e.balanceSourceId
      ? `Переплата${n}`
      : `Пополнение · ${PAY_METHOD_LABEL[e.method] ?? e.method}`;
  if (e.amount < 0) return `Возврат${n}`;
  return `Оплата${n}`;
}

type CustomerDetail = CustomerRow & {
  payments: CustomerPayment[];
};

function aptLabel(a: ApartmentOpt) {
  const sk = (a.sectionKey ?? "").trim();
  return sk ? `${sk} · №${a.number} (${a.floor} эт.)` : `№${a.number} (${a.floor} эт.)`;
}

export default function ProjectCustomersPage() {
  const params = useParams();
  const projectId = Number(params.id);
  const t = useTranslations("Dashboard.customers");

  const [rows, setRows] = useState<CustomerRow[]>([]);
  const [searchText, setSearchText] = useState("");
  const [filterMode, setFilterMode] = useState<CustomerFilter>("all");
  const [apartments, setApartments] = useState<ApartmentOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [planLocked, setPlanLocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [createName, setCreateName] = useState("");
  const [createPhone, setCreatePhone] = useState("");
  const [createAptId, setCreateAptId] = useState<string>("");
  const [createTotal, setCreateTotal] = useState("");
  const [createMonthly, setCreateMonthly] = useState("");
  const [createNotes, setCreateNotes] = useState("");

  const [editId, setEditId] = useState<number | null>(null);
  const editRow = useMemo(
    () => rows.find((r) => r.id === editId) ?? null,
    [rows, editId],
  );

  const debtorsCount = useMemo(
    () => rows.filter((r) => (r.finance?.debtUzs ?? 0) > 0).length,
    [rows],
  );

  const filteredRows = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    return rows.filter((r) => {
      const f = r.finance;
      if (q) {
        const matchName = r.name.toLowerCase().includes(q);
        // Поиск по цифрам: основной и доп. телефоны, паспорт, ПИНФЛ, ИНН.
        // Если в запросе есть буквы («AVE-39»), это не телефон.
        const matchPhone = digits && !/\p{L}/u.test(q)
          ? [
              r.phone,
              ...(r.extraPhones ?? []),
              r.passportNumber,
              r.pinfl,
              r.inn,
            ].some((v) => (v ?? "").replace(/\D/g, "").includes(digits))
          : false;
        const matchApt = r.apartment
          ? String(r.apartment.number).toLowerCase().includes(q)
          : false;
        const matchContract = !!f?.contractNumber?.toLowerCase().includes(q);
        if (!matchName && !matchPhone && !matchApt && !matchContract) return false;
      }
      if (filterMode === "debtors") return !!f && f.debtUzs > 0;
      if (filterMode === "paid") return !!f && f.remainingUzs <= 0;
      if (filterMode === "installment")
        return !!f && f.remainingUzs > 0 && f.status !== "COMPLETED";
      return true;
    });
  }, [rows, searchText, filterMode]);
  const pageRows = filteredRows.slice((page - 1) * LIMIT, page * LIMIT);
  // Редкие колонки показываем, только если они у кого-то заполнены
  const showMonthly = rows.some((r) => r.monthlyDueUzs != null);
  const showBalance = rows.some((r) => r.balance);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editAptId, setEditAptId] = useState<string>("");
  const [editTotal, setEditTotal] = useState("");
  const [editMonthly, setEditMonthly] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editProfile, setEditProfile] = useState<ProfileDraft>(emptyProfileDraft);

  /** Клиент, чьё окно «Оплаты» открыто. */
  const [payRow, setPayRow] = useState<CustomerRow | null>(null);
  const payOpenId = payRow?.id ?? null;
  const [payDetail, setPayDetail] = useState<CustomerDetail | null>(null);
  const [payLoading, setPayLoading] = useState(false);
  const [payAmount, setPayAmount] = useState("");
  const [payDate, setPayDate] = useState(() =>
    todayIso(),
  );
  const [payComment, setPayComment] = useState("");
  /** Договор, в который пойдёт оплата, и все действующие договоры клиента. */
  const [payContractId, setPayContractId] = useState<number | null>(null);
  const [payContracts, setPayContracts] = useState<PayContract[]>([]);
  const payContract = payContracts.find((c) => c.id === payContractId);
  const [payMethod, setPayMethod] = useState<PayMethod>("CASH");

  // ── Баланс клиента ──
  const [bal, setBal] = useState<CustomerBalanceResponse | null>(null);
  const [topUpOpen, setTopUpOpen] = useState(false);
  const [topUpAmount, setTopUpAmount] = useState("");
  const [topUpCurrency, setTopUpCurrency] = useState<Currency>("USD");
  const [topUpRate, setTopUpRate] = useState("");
  const [topUpMethod, setTopUpMethod] = useState<PayMethod>("CASH");
  const [topUpDate, setTopUpDate] = useState(() =>
    todayIso(),
  );
  const [topUpComment, setTopUpComment] = useState("");
  const [topUpError, setTopUpError] = useState<string | null>(null);
  const [topUpSaving, setTopUpSaving] = useState(false);

  useEffect(() => {
    if (!editRow) return;
    setEditName(editRow.name);
    setEditPhone(formatPhoneInput(editRow.phone));
    setEditAptId(editRow.apartmentId != null ? String(editRow.apartmentId) : "");
    setEditTotal(
      editRow.totalPriceUzs != null
        ? formatMoneyInput(String(editRow.totalPriceUzs))
        : "",
    );
    setEditMonthly(
      editRow.monthlyDueUzs != null
        ? formatMoneyInput(String(editRow.monthlyDueUzs))
        : "",
    );
    setEditNotes(editRow.notes ?? "");
    setEditProfile(draftFromCustomer(editRow));
  }, [editRow]);

  const loadPayDetail = useCallback(
    async (customerId: number) => {
      setPayLoading(true);
      try {
        const [d, b] = await Promise.all([
          apiFetch<CustomerDetail>(
            `/projects/${projectId}/customers/${customerId}`,
          ),
          customersApi.balance(projectId, customerId).catch(() => null),
        ]);
        setPayDetail(d);
        setBal(b);
      } catch {
        setError(t("loadError"));
      } finally {
        setPayLoading(false);
      }
    },
    [projectId, t],
  );

  useEffect(() => {
    if (!payRow) {
      setPayDetail(null);
      setPayContractId(null);
      setPayContracts([]);
      setBal(null);
      setTopUpOpen(false);
      return;
    }
    void loadPayDetail(payRow.id);

    // Сразу ставим договор, долг которого показан в строке клиента
    const f = payRow.finance;
    setPayContractId(f?.contractId ?? null);
    setPayContracts(
      f?.contractId ? [{ id: f.contractId, number: f.contractNumber ?? "" }] : [],
    );
    // и подгружаем остальные его договоры. Ищем по телефону, а не среди
    // последних 200 договоров: в большом проекте старый договор туда не попадёт.
    let alive = true;
    void (async () => {
      try {
        const res = await contractsApi.list(projectId, {
          search: payRow.phone,
          limit: "200",
        });
        const own = res.items.filter(
          (c) => c.status !== "CANCELED" && c.customer.id === payRow.id,
        );
        if (!alive || own.length === 0) return;
        setPayContracts(own);
        const linked =
          payRow.apartmentId && own.find((c) => c.apartment?.id === payRow.apartmentId);
        if (linked) setPayContractId(linked.id);
      } catch {
        /* остаётся договор из строки клиента */
      }
    })();
    return () => {
      alive = false;
    };
  }, [payRow, loadPayDetail, projectId]);

  const load = useCallback(async () => {
    if (!projectId || Number.isNaN(projectId)) return;
    setLoading(true);
    setError(null);
    setPlanLocked(false);
    try {
      const proj = await apiFetch<{
        subscription?: { plan: string; status: string };
      }>(`/projects/${projectId}`);
      if (!hasUltimateWorkspaceAccess(proj.subscription)) {
        setPlanLocked(true);
        setRows([]);
        setApartments([]);
        return;
      }
      const [listRes, aptRes] = await Promise.all([
        apiFetchAll<CustomerRow>(`/projects/${projectId}/customers`, 200),
        apiFetchAll<ApartmentOpt>(`/projects/${projectId}/apartments`, 500),
      ]);
      setRows(listRes);
      setApartments(aptRes);
    } catch {
      setError(t("loadError"));
    } finally {
      setLoading(false);
    }
  }, [projectId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setNotice(t("copied"));
      setTimeout(() => setNotice(null), 2500);
    } catch {
      setNotice(t("copyFail"));
      setTimeout(() => setNotice(null), 2500);
    }
  };

  const regenerate = async (customerId: number) => {
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ accessCode: string }>(
        `/projects/${projectId}/customers/${customerId}/access-code`,
        { method: "POST", body: "{}" },
      );
      setRows((prev) =>
        prev.map((r) =>
          r.id === customerId ? { ...r, accessCode: res.accessCode } : r,
        ),
      );
      setNotice(t("regenerated"));
      setTimeout(() => setNotice(null), 2500);
    } catch {
      setError(t("regenerateError"));
    } finally {
      setSaving(false);
    }
  };

  const submitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {
        name: createName.trim(),
        phone: phoneDigitsOnly(createPhone) || createPhone.trim(),
        ...(createAptId ? { apartmentId: Number(createAptId) } : {}),
        ...(createTotal.trim()
          ? { totalPriceUzs: parseMoneyInput(createTotal) }
          : {}),
        ...(createMonthly.trim()
          ? { monthlyDueUzs: parseMoneyInput(createMonthly) }
          : {}),
        ...(createNotes.trim() ? { notes: createNotes.trim() } : {}),
      };
      await apiFetch(`/projects/${projectId}/customers`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      setCreateName("");
      setCreatePhone("");
      setCreateAptId("");
      setCreateTotal("");
      setCreateMonthly("");
      setCreateNotes("");
      setCreateOpen(false);
      await load();
      setNotice(t("created"));
      setTimeout(() => setNotice(null), 2500);
    } catch {
      setError(t("saveError"));
    } finally {
      setSaving(false);
    }
  };

  const submitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editId) return;
    const profileProblem = validateProfileDraft(editProfile);
    if (profileProblem) {
      setError(profileProblem);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {
        ...profilePayload(editProfile, "update"),
        name: editName.trim(),
        phone: phoneDigitsOnly(editPhone) || editPhone.trim(),
        apartmentId: editAptId ? Number(editAptId) : null,
        totalPriceUzs: editTotal.trim() ? parseMoneyInput(editTotal) : null,
        monthlyDueUzs: editMonthly.trim()
          ? parseMoneyInput(editMonthly)
          : null,
        notes: editNotes.trim() || null,
      };
      await apiFetch(`/projects/${projectId}/customers/${editId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      setEditId(null);
      await load();
      setNotice(t("saved"));
      setTimeout(() => setNotice(null), 2500);
    } catch {
      setError(t("saveError"));
    } finally {
      setSaving(false);
    }
  };

  const submitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (payOpenId == null || !payAmount.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const paidAt = new Date(payDate);
      paidAt.setHours(12, 0, 0, 0);
      const amountUzs = parseMoneyInput(payAmount);
      const paidAtIso = paidAt.toISOString();
      const commentBody = payComment.trim()
        ? { comment: payComment.trim() }
        : {};

      if (payContractId) {
        // Linked to a contract → record once through the contract so it is
        // counted in the contract balance, analytics AND the buyer cabinet
        // (the payment is tied to the same customer). Avoids double-counting.
        await contractsApi.addPayment(projectId, payContractId, {
          amountUzs,
          paidAt: paidAtIso,
          type: "INSTALLMENT",
          method: payMethod,
          ...commentBody,
        });
      } else {
        // No linked contract → standalone customer payment.
        await apiFetch(
          `/projects/${projectId}/customers/${payOpenId}/payments`,
          {
            method: "POST",
            body: JSON.stringify({
              amountUzs,
              paidAt: paidAtIso,
              ...commentBody,
            }),
          },
        );
      }

      setPayAmount("");
      setPayComment("");
      await loadPayDetail(payOpenId);
      await load();
      setNotice(t("paymentAdded"));
      setTimeout(() => setNotice(null), 2500);
    } catch {
      setError(t("paymentError"));
    } finally {
      setSaving(false);
    }
  };

  const openTopUp = async () => {
    setTopUpOpen(true);
    setTopUpError(null);
    if (topUpRate) return;
    try {
      const st = await crmSettingsApi.get(projectId);
      if (st.usdRate) {
        setTopUpRate(formatAmountInput(String(st.usdRate), 2));
        return;
      }
      const cbu = await crmSettingsApi.usdRate(projectId);
      if (cbu.rate) setTopUpRate(formatAmountInput(String(cbu.rate), 2));
    } catch {
      /* курс вводится вручную */
    }
  };

  const submitTopUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (payOpenId == null) return;
    const amount = parseAmountInput(topUpAmount);
    const rate = parseAmountInput(topUpRate);
    if (amount <= 0) {
      setTopUpError("Укажите сумму");
      return;
    }
    if (topUpCurrency === "USD" && rate <= 0) {
      setTopUpError("Укажите курс (сумов за 1 USD)");
      return;
    }
    setTopUpSaving(true);
    setTopUpError(null);
    try {
      const paidAt = new Date(topUpDate);
      paidAt.setHours(12, 0, 0, 0);
      const b = await customersApi.topUpBalance(projectId, payOpenId, {
        amount,
        currency: topUpCurrency,
        exchangeRate: topUpCurrency === "USD" ? rate : undefined,
        method: topUpMethod,
        paidAt: paidAt.toISOString(),
        comment: topUpComment.trim() || undefined,
      });
      setBal(b);
      setTopUpAmount("");
      setTopUpComment("");
      setTopUpOpen(false);
      await loadPayDetail(payOpenId);
      await load();
      setNotice("Баланс пополнен");
      setTimeout(() => setNotice(null), 2500);
    } catch (err) {
      setTopUpError(err instanceof Error ? err.message : "Не удалось пополнить баланс");
    } finally {
      setTopUpSaving(false);
    }
  };

  const inputClass =
    "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-[#1E3A8A] focus:ring-2 focus:ring-[#1E3A8A]/15";

  if (!projectId || Number.isNaN(projectId)) {
    return (
      <div className="p-10 text-slate-500 font-medium">{t("badProject")}</div>
    );
  }

  if (loading) {
    return (
      <div className="flex h-[50vh] items-center justify-center">
        <Loader2 className="h-10 w-10 animate-spin text-[#1E3A8A]" />
      </div>
    );
  }

  if (planLocked) {
    return (
      <div className="mx-auto flex max-w-lg flex-col items-center gap-6 px-4 py-20 text-center animate-in fade-in duration-500">
        <h1 className="text-2xl font-black text-[#1E3A8A] md:text-3xl">{t("ultraRequiredTitle")}</h1>
        <p className="text-sm font-medium leading-relaxed text-slate-600 md:text-base">
          {t("ultraRequiredBody")}
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link
            href="/dashboard/subscriptions"
            className="inline-flex h-12 items-center justify-center rounded-2xl bg-[#1E3A8A] px-8 text-sm font-black uppercase tracking-widest text-white shadow-lg hover:bg-[#172554]"
          >
            {t("ultraRequiredCta")}
          </Link>
          <Link
            href="/dashboard/projects"
            className="inline-flex h-12 items-center justify-center rounded-2xl border border-slate-200 bg-white px-8 text-sm font-black uppercase tracking-widest text-slate-800 hover:bg-slate-50"
          >
            {t("back")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-in fade-in duration-500">
      <PageHeader title={t("title")} sub={t("listHint")}>
        <button type="button" onClick={() => setCreateOpen(true)} className={btnPrimaryCls}>
          <Plus className="h-4 w-4" /> {t("createTitle")}
        </button>
      </PageHeader>

      {notice && (
        <div className="rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {error}
        </div>
      )}

      <section className={`${cardCls} overflow-hidden`}>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-3">
          <div className="relative min-w-[220px] flex-1 sm:max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                setPage(1);
              }}
              placeholder="Имя, телефон, договор, квартира…"
              className={`${inputCls} w-full pl-9`}
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: "all", label: "Все" },
                { key: "debtors", label: `Должники${debtorsCount ? ` · ${debtorsCount}` : ""}` },
                { key: "installment", label: "В рассрочке" },
                { key: "paid", label: "Оплачено" },
              ] as { key: CustomerFilter; label: string }[]
            ).map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={filterMode === f.key}
                onClick={() => {
                  setFilterMode(f.key);
                  setPage(1);
                }}
                className={`h-10 rounded-xl px-3 text-sm font-semibold transition-colors ${
                  filterMode === f.key
                    ? "bg-[#1E3A8A] text-white"
                    : "border border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <span className="ml-auto text-sm text-slate-500">
            {filteredRows.length === rows.length
              ? `Всего ${rows.length}`
              : `Найдено ${filteredRows.length} из ${rows.length}`}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className={theadCls}>
              <tr>
                <th className="px-4 py-3">{t("name")}</th>
                <th className="px-4 py-3">{t("apartmentShort")}</th>
                <th className="px-4 py-3">Договор</th>
                <th className="px-4 py-3 text-right">Остаток</th>
                <th className="px-4 py-3 text-right">Просрочено</th>
                {showBalance && <th className="px-4 py-3 text-right">Баланс</th>}
                {showMonthly && <th className="px-4 py-3 text-right">{t("monthlyDueShort")}</th>}
                <th className="px-4 py-3">{t("accessCode")}</th>
                <th className="px-4 py-3 text-right">{t("actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageRows.map((r) => {
                const f = r.finance;
                return (
                  <tr key={r.id} className="transition-colors hover:bg-slate-50">
                    <td className="px-4 py-2.5">
                      <p
                        className="max-w-[220px] truncate font-semibold text-slate-900 min-[1700px]:max-w-[340px]"
                        title={r.name}
                      >
                        {r.name}
                      </p>
                      <a
                        href={`tel:+${r.phone.replace(/\D/g, "")}`}
                        className="whitespace-nowrap text-xs text-slate-500 hover:text-[#1E3A8A] hover:underline"
                      >
                        {formatPhoneNumber(r.phone)}
                      </a>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-slate-700">
                      {r.apartment
                        ? `${(r.apartment.sectionKey ?? "").trim() ? `${r.apartment.sectionKey} · ` : ""}№${r.apartment.number}`
                        : "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5">
                      {f ? (
                        <Link
                          href={contractHref(projectId, f.contractId)}
                          className="font-bold text-[#1E3A8A] hover:underline"
                        >
                          {f.contractNumber}
                        </Link>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right">
                      {!f ? (
                        <span className="text-slate-300">—</span>
                      ) : f.remainingUzs <= 0 ? (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                          Оплачено
                        </span>
                      ) : (
                        <span className="font-semibold text-slate-700">{formatUzs(f.remainingUzs)}</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right">
                      {f && f.debtUzs > 0 ? (
                        <span className="font-bold text-red-600">{formatUzs(f.debtUzs)}</span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    {showBalance && (
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-semibold text-amber-700">
                        {balanceText(r.balance) || <span className="text-slate-300">—</span>}
                      </td>
                    )}
                    {showMonthly && (
                      <td className="whitespace-nowrap px-4 py-2.5 text-right text-slate-700">
                        {r.monthlyDueUzs != null ? formatUzs(r.monthlyDueUzs) : "—"}
                      </td>
                    )}
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => void copyCode(r.accessCode)}
                        title={t("copy")}
                        aria-label={`${t("copy")}: ${r.accessCode}`}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-mono text-xs font-semibold text-slate-700 hover:bg-slate-200"
                      >
                        {r.accessCode}
                        <Copy className="h-3.5 w-3.5 text-slate-400" />
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setPayRow(r)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:border-[#1E3A8A] hover:text-[#1E3A8A]"
                        >
                          <CreditCard className="h-4 w-4" /> {t("payments")}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditId(r.id)}
                          title={t("edit")}
                          aria-label={`${t("edit")}: ${r.name}`}
                          className={iconBtnCls}
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => {
                            // Старый код сразу перестаёт работать — спрашиваем
                            if (confirm(t("regenerateConfirm", { name: r.name }))) void regenerate(r.id);
                          }}
                          title={t("regenerate")}
                          aria-label={`${t("regenerate")}: ${r.name}`}
                          className={iconBtnCls}
                        >
                          <RefreshCw className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {filteredRows.length === 0 && (
          <TableState icon={Users} text={rows.length === 0 ? t("empty") : "Ничего не найдено"} />
        )}
        <Pager page={page} total={filteredRows.length} limit={LIMIT} onPage={setPage} />
      </section>

      {createOpen && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("createTitle")}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">{t("createTitle")}</h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-xl p-2 text-slate-400 hover:bg-slate-100"
                aria-label={t("close")}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {error && (
              <p className="mb-4 rounded-xl border border-red-100 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
                {error}
              </p>
            )}
            <form onSubmit={submitCreate} className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-600">
                  {t("name")}
                </span>
                <input
                  className={inputClass}
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  autoFocus
                  required
                  minLength={2}
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-600">
                  {t("phone")}
                </span>
                <input
                  className={inputClass}
                  value={createPhone}
                  onChange={(e) => setCreatePhone(formatPhoneInput(e.target.value))}
                  required
                  placeholder="+998 __ ___ __ __"
                  autoComplete="tel"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-600">
                  {t("apartment")}
                </span>
                <select
                  className={inputClass}
                  value={createAptId}
                  onChange={(e) => setCreateAptId(e.target.value)}
                >
                  <option value="">{t("apartmentOptional")}</option>
                  {apartments.map((a) => (
                    <option key={a.id} value={a.id}>
                      {aptLabel(a)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-600">
                  {t("totalPrice")}
                </span>
                <input
                  className={inputClass}
                  inputMode="numeric"
                  value={createTotal}
                  onChange={(e) =>
                    setCreateTotal(formatMoneyInput(e.target.value))
                  }
                  placeholder="0"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-600">
                  {t("monthlyDue")}
                </span>
                <input
                  className={inputClass}
                  inputMode="numeric"
                  value={createMonthly}
                  onChange={(e) =>
                    setCreateMonthly(formatMoneyInput(e.target.value))
                  }
                  placeholder="0"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-xs font-semibold text-slate-600">
                  {t("notes")}
                </span>
                <input
                  className={inputClass}
                  value={createNotes}
                  onChange={(e) => setCreateNotes(e.target.value)}
                />
              </label>
              <div className="flex justify-end gap-2 sm:col-span-2">
                <button type="button" onClick={() => setCreateOpen(false)} className={btnCls}>
                  {t("cancel")}
                </button>
                <button type="submit" disabled={saving} className={btnPrimaryCls}>
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {t("createBtn")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {payOpenId != null && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[2rem] bg-white p-8 shadow-2xl">
            <div className="mb-6 flex items-center justify-between">
              <h3 className="text-xl font-black text-[#1E3A8A]">
                {t("paymentsTitle")}
              </h3>
              <button
                type="button"
                onClick={() => setPayRow(null)}
                className="rounded-xl p-2 text-slate-400 hover:bg-slate-100"
                aria-label={t("close")}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {payLoading || !payDetail ? (
              <div className="flex justify-center py-16">
                <Loader2 className="h-10 w-10 animate-spin text-[#1E3A8A]" />
              </div>
            ) : (
              <>
                <p className="mb-4 text-sm font-bold text-slate-800">
                  {payDetail.name}{" "}
                  <span className="font-medium text-slate-500">
                    · {formatPhoneNumber(payDetail.phone)}
                  </span>
                </p>
                <p className="mb-6 text-xs font-medium text-slate-500">
                  {t("paymentsHint")}
                </p>
                <div className="mb-6 space-y-3 rounded-2xl border border-amber-100 bg-amber-50/60 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-widest text-amber-800">
                        Баланс клиента
                      </p>
                      <p className="text-lg font-black text-slate-900">
                        {balanceText(bal?.balance) || "0"}
                      </p>
                    </div>
                    {!topUpOpen && (
                      <button
                        type="button"
                        onClick={() => void openTopUp()}
                        className="rounded-xl border border-amber-200 bg-white px-3 py-2 text-[10px] font-black uppercase tracking-widest text-amber-900 hover:bg-amber-100"
                      >
                        Пополнить
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] font-medium text-amber-900/80">
                    Аванс, переплата или возврат при расторжении. Зачесть в договор —
                    в карточке договора, способ оплаты «С баланса».
                  </p>
                  {topUpOpen && (
                    <form onSubmit={submitTopUp} className="space-y-2 rounded-xl bg-white p-3">
                      {topUpError && (
                        <p className="rounded-lg bg-red-50 px-2 py-1.5 text-xs font-bold text-red-700">
                          {topUpError}
                        </p>
                      )}
                      <div className="flex gap-2">
                        <input
                          className={inputClass}
                          inputMode="decimal"
                          placeholder="Сумма"
                          aria-label="Сумма пополнения"
                          value={topUpAmount}
                          onChange={(e) =>
                            setTopUpAmount(
                              formatAmountInput(e.target.value, currencyDecimals(topUpCurrency)),
                            )
                          }
                        />
                        <select
                          className={`${inputClass} w-24`}
                          value={topUpCurrency}
                          aria-label="Валюта"
                          onChange={(e) => {
                            const c = e.target.value as Currency;
                            setTopUpCurrency(c);
                            setTopUpAmount((v) => formatAmountInput(v, currencyDecimals(c)));
                          }}
                        >
                          <option value="USD">$</option>
                          <option value="UZS">сум</option>
                        </select>
                      </div>
                      {topUpCurrency === "USD" && (
                        <label className="flex items-center gap-2 text-[11px] font-bold text-slate-500">
                          Курс
                          <input
                            className={`${inputClass} w-32`}
                            inputMode="decimal"
                            value={topUpRate}
                            onChange={(e) => setTopUpRate(formatAmountInput(e.target.value, 2))}
                          />
                          сум за 1 $
                        </label>
                      )}
                      <div className="flex gap-2">
                        <select
                          className={inputClass}
                          value={topUpMethod}
                          aria-label="Касса"
                          onChange={(e) => setTopUpMethod(e.target.value as PayMethod)}
                        >
                          {KASSA.map((m) => (
                            <option key={m} value={m}>
                              {PAY_METHOD_LABEL[m]}
                            </option>
                          ))}
                        </select>
                        <input
                          type="date"
                          className={inputClass}
                          value={topUpDate}
                          onChange={(e) => setTopUpDate(e.target.value)}
                        />
                      </div>
                      <input
                        className={inputClass}
                        placeholder="Комментарий (необязательно)"
                        value={topUpComment}
                        onChange={(e) => setTopUpComment(e.target.value)}
                      />
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          disabled={topUpSaving}
                          className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-amber-600 py-2.5 text-xs font-black uppercase tracking-widest text-white disabled:opacity-50"
                        >
                          {topUpSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                          Зачислить на баланс
                        </button>
                        <button
                          type="button"
                          onClick={() => setTopUpOpen(false)}
                          className="rounded-xl border border-slate-200 px-4 text-xs font-black text-slate-500"
                        >
                          Отмена
                        </button>
                      </div>
                    </form>
                  )}
                  {bal && bal.entries.length > 0 && (
                    <ul className="max-h-40 space-y-1.5 overflow-y-auto">
                      {bal.entries.map((e) => (
                        <li
                          key={e.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-1.5 text-xs"
                        >
                          <span className="min-w-0 truncate text-slate-600">
                            {new Date(e.paidAt).toLocaleDateString("ru-RU")} ·{" "}
                            {balanceEntryLabel(e)}
                          </span>
                          <span
                            className={`shrink-0 font-black ${e.delta >= 0 ? "text-emerald-700" : "text-red-600"}`}
                          >
                            {e.delta >= 0 ? "+" : "−"}
                            {formatMoney(Math.abs(e.delta), e.currency)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <form onSubmit={submitPayment} className="mb-8 space-y-3 rounded-2xl border border-slate-100 bg-slate-50/80 p-4">
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-600">
                    {t("paymentAdd")}
                  </p>
                  {payContracts.length > 1 && (
                    <label className="block space-y-1">
                      <span className="text-[10px] font-black uppercase text-slate-500">
                        Договор
                      </span>
                      <select
                        className={inputClass}
                        value={payContractId ?? ""}
                        onChange={(e) => setPayContractId(Number(e.target.value))}
                      >
                        {payContracts.map((c) => (
                          <option key={c.id} value={c.id}>
                            {payContractLabel(c)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {payContract && (
                    <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[10px] font-bold text-emerald-800">
                      Оплата будет учтена в договоре №{payContract.number} и отразится в аналитике.
                      Сумма сверх остатка по договору уйдёт на баланс клиента.
                    </p>
                  )}
                  {payContractId && (
                    <label className="block space-y-1">
                      <span className="text-[10px] font-black uppercase text-slate-500">
                        Касса
                      </span>
                      <select
                        className={inputClass}
                        value={payMethod}
                        onChange={(e) => setPayMethod(e.target.value as PayMethod)}
                      >
                        {KASSA.map((m) => (
                          <option key={m} value={m}>
                            {PAY_METHOD_LABEL[m]}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label className="block space-y-1">
                    <span className="text-[10px] font-black uppercase text-slate-500">
                      {t("paymentAmount")}
                    </span>
                    <input
                      className={inputClass}
                      inputMode="numeric"
                      value={payAmount}
                      onChange={(e) =>
                        setPayAmount(formatMoneyInput(e.target.value))
                      }
                      required
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10px] font-black uppercase text-slate-500">
                      {t("paymentDate")}
                    </span>
                    <input
                      type="date"
                      className={inputClass}
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                      required
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10px] font-black uppercase text-slate-500">
                      {t("paymentComment")}
                    </span>
                    <input
                      className={inputClass}
                      value={payComment}
                      onChange={(e) => setPayComment(e.target.value)}
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1E3A8A] py-3 text-xs font-black uppercase tracking-widest text-white disabled:opacity-50"
                  >
                    {saving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : null}
                    {t("paymentSubmit")}
                  </button>
                </form>
                <div>
                  <p className="mb-2 text-[10px] font-black uppercase tracking-widest text-slate-500">
                    {t("paymentsList")}
                  </p>
                  {payDetail.payments?.length ? (
                    <ul className="max-h-48 space-y-2 overflow-y-auto">
                      {payDetail.payments.map((p) => (
                        <li
                          key={p.id}
                          className="flex justify-between gap-2 rounded-xl border border-slate-100 bg-white px-3 py-2 text-sm"
                        >
                          <span
                            className={`font-black ${p.amountUzs < 0 ? "text-red-600" : "text-slate-900"}`}
                          >
                            {p.currency === "USD" && p.amount != null
                              ? formatMoney(p.amount, "USD")
                              : formatUzs(p.amountUzs)}
                            {p.type === "BALANCE" && (
                              <span className="ml-1.5 text-[10px] font-black text-amber-700">
                                на баланс
                              </span>
                            )}
                            {p.method === "BALANCE" && (
                              <span className="ml-1.5 text-[10px] font-black text-slate-500">
                                {p.amountUzs < 0 ? "возврат на баланс" : "с баланса"}
                              </span>
                            )}
                          </span>
                          <span className="shrink-0 text-xs text-slate-500">
                            {new Date(p.paidAt).toLocaleDateString()}{" "}
                            {p.method && p.method !== "BALANCE"
                              ? `· ${PAY_METHOD_LABEL[p.method]} `
                              : ""}
                            {p.comment ? `· ${p.comment}` : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-slate-400">{t("paymentsEmpty")}</p>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {editId != null && editRow && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-[2rem] bg-white p-8 shadow-2xl">
            <div className="mb-6 flex items-center justify-between">
              <h3 className="text-xl font-black text-[#1E3A8A]">{t("editTitle")}</h3>
              <button
                type="button"
                onClick={() => setEditId(null)}
                className="rounded-xl p-2 text-slate-400 hover:bg-slate-100"
                aria-label={t("close")}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={submitEdit} className="space-y-4">
              {error && (
                <p className="rounded-xl border border-red-100 bg-red-50 px-3 py-2 text-xs font-bold text-red-600">
                  {error}
                </p>
              )}
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                  Тип покупателя
                </span>
                <CustomerTypeToggle
                  value={editProfile.type}
                  onChange={(type) => setEditProfile((p) => ({ ...p, type }))}
                />
              </div>
              <label className="block space-y-1">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                  {editProfile.type === "LEGAL" ? "Наименование организации" : t("name")}
                </span>
                <input
                  className={inputClass}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                  {t("phone")}
                </span>
                <input
                  className={inputClass}
                  value={editPhone}
                  onChange={(e) =>
                    setEditPhone(formatPhoneInput(e.target.value))
                  }
                  required
                  autoComplete="tel"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <CustomerProfileFields
                  value={editProfile}
                  onChange={setEditProfile}
                  inputCls={inputClass}
                  labelCls="mb-1 block text-[10px] font-black uppercase tracking-widest text-slate-500"
                />
              </div>
              <label className="block space-y-1">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                  {t("apartment")}
                </span>
                <select
                  className={inputClass}
                  value={editAptId}
                  onChange={(e) => setEditAptId(e.target.value)}
                >
                  <option value="">{t("apartmentClear")}</option>
                  {apartments.map((a) => (
                    <option key={a.id} value={a.id}>
                      {aptLabel(a)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                  {t("totalPrice")}
                </span>
                <input
                  className={inputClass}
                  inputMode="numeric"
                  value={editTotal}
                  onChange={(e) =>
                    setEditTotal(formatMoneyInput(e.target.value))
                  }
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                  {t("monthlyDue")}
                </span>
                <input
                  className={inputClass}
                  inputMode="numeric"
                  value={editMonthly}
                  onChange={(e) =>
                    setEditMonthly(formatMoneyInput(e.target.value))
                  }
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                  {t("notes")}
                </span>
                <input
                  className={inputClass}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                />
              </label>
              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setEditId(null)}
                  className="flex-1 rounded-2xl border border-slate-200 py-3 text-sm font-black uppercase tracking-widest text-slate-600"
                >
                  {t("cancel")}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#1E3A8A] py-3 text-sm font-black uppercase tracking-widest text-white disabled:opacity-50"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {t("save")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
