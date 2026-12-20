"use client";

import { useEffect, useMemo, useState } from "react";
import {
  X,
  Loader2,
  CheckCircle2,
  Download,
  FileText,
  User,
  Building2,
  ArrowRight,
  ChevronDown,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import {
  contractsApi,
  customersApi,
  crmSettingsApi,
  downloadContractDocument,
  Contract,
  CrmSettings,
  Currency,
  PaymentMethod,
} from "@/lib/crm-api";
import CustomerProfileFields, {
  CustomerTypeToggle,
  draftFromCustomer,
  emptyProfileDraft,
  profilePayload,
  validateProfileDraft,
} from "@/components/crm/CustomerProfileFields";
import { formatPhoneInput, phoneDigitsOnly } from "@/lib/format";
import {
  CURRENCY_SHORT,
  currencyDecimals,
  formatAmountInput,
  formatMoney,
  parseAmountInput,
  roundTo,
  splitEvenPreview,
} from "@/lib/currency";

export interface ContractApartmentInput {
  id: number;
  number: string;
  floor: number;
  sectionKey?: string | null;
  rooms: number;
  areaSqm: number;
  priceUzs: number | null;
}

interface Props {
  projectId: number;
  apartment: ContractApartmentInput;
  /** Квартира забронирована за этим клиентом: договор оформляется на него. */
  bookedCustomerId?: number;
  onClose: () => void;
  onCreated?: (contract: Contract) => void;
}

const METHOD_OPTIONS: { value: PaymentMethod; label: string }[] = [
  { value: "INSTALLMENT", label: "Рассрочка" },
  { value: "MORTGAGE", label: "Ипотека" },
  { value: "CASH", label: "Наличные" },
  { value: "FULL", label: "Полная оплата" },
];

const amountToInput = (value: number, currency: Currency) =>
  value > 0
    ? formatAmountInput(
        String(roundTo(value, currencyDecimals(currency))),
        currencyDecimals(currency),
      )
    : "";

const trimOrUndef = (v: string) => v.trim() || undefined;

/** Пустое поле — значение проекта (не отправляем), иначе число. */
const optionalNumber = (v: string): number | undefined => {
  const t = v.trim().replace(",", ".");
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
};

export default function ContractCreateModal({
  projectId,
  apartment,
  bookedCustomerId,
  onClose,
  onCreated,
}: Props) {
  // ── Project settings (номер, валюта, курс, пени) ───────────────────────────
  const [settings, setSettings] = useState<CrmSettings | null>(null);

  // ── Customer fields ───────────────────────────────────────────────────────
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("+998 ");
  const [profile, setProfile] = useState(() => ({
    ...emptyProfileDraft(),
    extraPhones: [""],
  }));

  // ── Contract fields ───────────────────────────────────────────────────────
  const [number, setNumber] = useState("");
  const [currency, setCurrency] = useState<Currency>("UZS");
  const [rate, setRate] = useState("");
  const [rateLoading, setRateLoading] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("INSTALLMENT");
  const [basePrice, setBasePrice] = useState(
    apartment.priceUzs != null ? amountToInput(apartment.priceUzs, "UZS") : "",
  );
  const [discountPct, setDiscountPct] = useState("");
  const [discountAmt, setDiscountAmt] = useState("");
  const [firstPayment, setFirstPayment] = useState("");
  const [termMonths, setTermMonths] = useState("12");
  const [contractDate, setContractDate] = useState(
    new Date().toISOString().split("T")[0],
  );
  const [paymentDay, setPaymentDay] = useState(String(new Date().getDate()));
  const [notes, setNotes] = useState("");
  const [showPenalty, setShowPenalty] = useState(false);
  const [penaltyRate, setPenaltyRate] = useState("");
  const [penaltyGrace, setPenaltyGrace] = useState("");
  const [penaltyMax, setPenaltyMax] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Contract | null>(null);
  /** Покупатель уже создан, а договор нет (например, занят номер) — повтор не плодит дублей. */
  const [customerId, setCustomerId] = useState<number | null>(bookedCustomerId ?? null);
  /** Клиент из брони ещё не привязан к квартире — привяжем при оформлении. */
  const [linkApartment, setLinkApartment] = useState(false);
  const [customerLoading, setCustomerLoading] = useState(bookedCustomerId != null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const decimals = currencyDecimals(currency);
  const cur = CURRENCY_SHORT[currency];
  const isInstallment = paymentMethod === "INSTALLMENT" || paymentMethod === "MORTGAGE";
  const isLegal = profile.type === "LEGAL";

  useEffect(() => {
    let alive = true;
    crmSettingsApi
      .get(projectId)
      .then(async (s) => {
        if (!alive) return;
        setSettings(s);
        if (s.defaultCurrency !== "USD") return;
        // Проект ведёт договоры в долларах: курс из настроек, иначе курс ЦБ
        let r = s.usdRate;
        if (!r) {
          r = await crmSettingsApi
            .usdRate(projectId)
            .then((x) => x.rate)
            .catch(() => null);
        }
        if (!alive) return;
        setCurrency("USD");
        if (r) {
          setRate(formatAmountInput(String(r), 2));
          setBasePrice(
            apartment.priceUzs ? amountToInput(apartment.priceUzs / r, "USD") : "",
          );
        } else {
          setBasePrice("");
        }
      })
      .catch(() => {
        /* настройки необязательны: работаем со значениями по умолчанию */
      });
    return () => {
      alive = false;
    };
  }, [projectId, apartment.priceUzs]);

  // Договор по брони: подставляем клиента, его данные можно дополнить (паспорт и т. д.)
  useEffect(() => {
    if (bookedCustomerId == null) return;
    let alive = true;
    customersApi
      .get(projectId, bookedCustomerId)
      .then((c) => {
        if (!alive) return;
        setName(c.name);
        setPhone(formatPhoneInput(c.phone));
        const draft = draftFromCustomer(c);
        setProfile({
          ...draft,
          extraPhones: draft.extraPhones.length ? draft.extraPhones : [""],
        });
        setLinkApartment(c.apartmentId == null);
      })
      .catch(() => {
        /* оставим поля пустыми — менеджер заполнит вручную */
      })
      .finally(() => {
        if (alive) setCustomerLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [projectId, bookedCustomerId]);

  const rateNum = parseAmountInput(rate);
  const base = parseAmountInput(basePrice);
  const discount = Math.min(parseAmountInput(discountAmt), base);
  const total = roundTo(base - discount, decimals);
  const first = isInstallment ? parseAmountInput(firstPayment) : 0;
  const term = Math.max(1, parseInt(termMonths || "1", 10));

  const schedule = useMemo(() => {
    if (!isInstallment) return null;
    const rem = total - first;
    return rem > 0 ? splitEvenPreview(rem, term, decimals) : null;
  }, [isInstallment, total, first, term, decimals]);

  const toUzs = (v: number) => (currency === "USD" ? Math.round(v * rateNum) : v);

  const fetchCbuRate = async (): Promise<number | null> => {
    setRateLoading(true);
    try {
      const res = await crmSettingsApi.usdRate(projectId, contractDate);
      return res.rate;
    } catch {
      return null;
    } finally {
      setRateLoading(false);
    }
  };

  const applyCbuRate = async () => {
    const r = await fetchCbuRate();
    if (r) setRate(formatAmountInput(String(r), 2));
    else setError("Не удалось получить курс ЦБ — введите курс вручную");
  };

  /** Переключение валюты: суммы пересчитываются по курсу, чтобы не вводить заново. */
  const switchCurrency = async (next: Currency) => {
    if (next === currency) return;
    let r = rateNum;
    if (!r) r = settings?.usdRate ?? 0;
    if (!r) r = (await fetchCbuRate()) ?? 0;
    if (r) setRate(formatAmountInput(String(r), 2));

    // Без курса суммы в старой валюте неверны — очищаем и просим ввести курс
    const convert = (masked: string) => {
      const v = parseAmountInput(masked);
      if (!v) return "";
      if (!r) return "";
      return amountToInput(next === "USD" ? v / r : v * r, next);
    };
    setBasePrice((v) => convert(v));
    setDiscountAmt((v) => convert(v));
    setFirstPayment((v) => convert(v));
    setCurrency(next);
    if (!r && next === "USD") {
      setError("Не удалось получить курс ЦБ — введите курс вручную");
    }
  };

  const onDiscountPct = (raw: string) => {
    const cleaned = raw.replace(/[^\d.,]/g, "").replace(",", ".");
    setDiscountPct(cleaned);
    const pct = Math.min(100, Number(cleaned) || 0);
    setDiscountAmt(pct > 0 && base > 0 ? amountToInput((base * pct) / 100, currency) : "");
  };

  const onDiscountAmt = (raw: string) => {
    const masked = formatAmountInput(raw, decimals);
    setDiscountAmt(masked);
    const amt = parseAmountInput(masked);
    setDiscountPct(amt > 0 && base > 0 ? String(roundTo((amt / base) * 100, 2)) : "");
  };

  const onBasePrice = (raw: string) => {
    const masked = formatAmountInput(raw, decimals);
    setBasePrice(masked);
    const pct = Number(discountPct) || 0;
    const b = parseAmountInput(masked);
    if (pct > 0) setDiscountAmt(b > 0 ? amountToInput((b * pct) / 100, currency) : "");
  };

  const validate = (): string | null => {
    if (name.trim().length < 2) {
      return isLegal ? "Укажите наименование организации" : "Укажите ФИО покупателя";
    }
    if (phoneDigitsOnly(phone).length < 9) return "Укажите корректный телефон";
    const profileProblem = validateProfileDraft(profile);
    if (profileProblem) return profileProblem;
    if (currency === "USD" && rateNum <= 0) {
      return "Для договора в USD укажите курс (сумов за 1 USD)";
    }
    if (total <= 0) return "Укажите стоимость квартиры";
    if (first > total) return "Первоначальный взнос больше суммы договора";
    return null;
  };

  const customerBody = (mode: "create" | "update") => ({
    name: name.trim(),
    phone: phoneDigitsOnly(phone) || phone.trim(),
    ...profilePayload(profile, mode),
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }

    setLoading(true);
    try {
      // 1. Покупатель (при повторе после ошибки — обновляем уже созданного)
      let buyerId = customerId;
      if (buyerId == null) {
        const customer = await customersApi.create(projectId, {
          ...customerBody("create"),
          apartmentId: apartment.id,
          totalPriceUzs: toUzs(total),
        });
        buyerId = customer.id;
        setCustomerId(customer.id);
      } else {
        await customersApi.update(projectId, buyerId, {
          ...customerBody("update"),
          ...(linkApartment
            ? { apartmentId: apartment.id, totalPriceUzs: toUzs(total) }
            : {}),
        });
        setLinkApartment(false);
      }

      // 2. Договор в выбранной валюте
      const contract = await contractsApi.create(projectId, {
        apartmentId: apartment.id,
        customerId: buyerId,
        number: trimOrUndef(number),
        paymentMethod,
        currency,
        exchangeRate: currency === "USD" ? rateNum : undefined,
        totalAmount: total,
        firstPaymentAmount: first,
        discountAmount: discount,
        discountPercent: Math.min(100, Number(discountPct) || 0),
        pricePerM2:
          apartment.areaSqm > 0 ? roundTo(total / apartment.areaSqm, 2) : undefined,
        termMonths: isInstallment ? term : 1,
        paymentDay: isInstallment
          ? Math.min(31, Math.max(1, parseInt(paymentDay || "1", 10)))
          : undefined,
        penaltyRatePerDay: optionalNumber(penaltyRate),
        penaltyGraceDays: optionalNumber(penaltyGrace),
        penaltyMaxPercent: optionalNumber(penaltyMax),
        contractDate,
        notes: notes.trim() || undefined,
      });

      setCreated(contract);
      onCreated?.(contract);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка создания договора");
    } finally {
      setLoading(false);
    }
  };

  const download = async (
    type: "contract" | "guarantee-letter" | "payment-schedule",
    lang: "uz" | "uz_cyrillic" | "ru" = "uz",
  ) => {
    if (!created) return;
    const key = `${type}_${lang}`;
    setDownloading(key);
    setDownloadError(null);
    try {
      await downloadContractDocument(projectId, created.id, type, lang);
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : "Ошибка скачивания документа",
      );
    } finally {
      setDownloading(null);
    }
  };

  const inputCls =
    "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-bold text-slate-900 placeholder:text-slate-400 placeholder:font-medium outline-none focus:border-[#1E3A8A] focus:ring-2 focus:ring-[#1E3A8A]/15 transition";
  const labelCls = "block text-[10px] font-black uppercase tracking-widest text-slate-500 mb-1.5";

  // ── Success screen ──────────────────────────────────────────────────────────
  if (created) {
    return (
      <Overlay onClose={onClose}>
        <div className="p-8 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100">
            <CheckCircle2 className="h-9 w-9 text-emerald-600" />
          </div>
          <h2 className="text-xl font-black text-slate-900">Договор создан</h2>
          <p className="mt-1 text-sm text-slate-500">
            № <span className="font-black text-[#1E3A8A]">{created.number}</span> ·
            Квартира №{apartment.number} · {created.customer.name}
          </p>

          <div className="mt-6 space-y-2">
            <button
              onClick={() => void download("contract", "uz")}
              disabled={downloading != null}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1E3A8A] py-3 text-sm font-black text-white hover:bg-blue-900 disabled:opacity-60 transition"
            >
              {downloading === "contract_uz" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileText className="h-4 w-4" />
              )}
              Скачать договор (uz)
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => void download("contract", "ru")}
                disabled={downloading != null}
                className="flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 py-2.5 text-xs font-black text-slate-600 hover:bg-slate-50 disabled:opacity-60 transition"
              >
                {downloading === "contract_ru" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                Договор (ru)
              </button>
              <button
                onClick={() => void download("payment-schedule", "uz")}
                disabled={downloading != null}
                className="flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 py-2.5 text-xs font-black text-slate-600 hover:bg-slate-50 disabled:opacity-60 transition"
              >
                {downloading === "payment-schedule_uz" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                График
              </button>
            </div>
            {downloadError && (
              <p className="rounded-xl border border-red-100 bg-red-50 px-3 py-2 text-xs font-bold text-red-600">
                {downloadError}
              </p>
            )}
          </div>

          <div className="mt-6 flex items-center gap-2">
            <button
              onClick={onClose}
              className="flex-1 rounded-2xl border border-slate-200 py-3 text-sm font-black text-slate-600 hover:bg-slate-50 transition"
            >
              Закрыть
            </button>
            <Link
              href={`/dashboard/projects/${projectId}/contracts/${created.id}`}
              className="flex-1 flex items-center justify-center gap-1.5 rounded-2xl bg-[#F97316] py-3 text-sm font-black text-white hover:bg-orange-600 transition"
            >
              Открыть <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </Overlay>
    );
  }

  // ── Form screen ──────────────────────────────────────────────────────────────
  const penaltyHint = settings?.penaltyRatePerDay
    ? `В проекте: ${settings.penaltyRatePerDay}% в день` +
      (settings.penaltyGraceDays ? `, льгота ${settings.penaltyGraceDays} дн.` : "") +
      (settings.penaltyMaxPercent ? `, не более ${settings.penaltyMaxPercent}%` : "")
    : "Пени в проекте не настроены (Договоры → Настройки)";

  return (
    <Overlay onClose={onClose}>
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
        <div>
          <h2 className="text-lg font-black text-slate-900">Оформление договора</h2>
          <p className="text-xs font-bold text-slate-400">
            Квартира №{apartment.number} ·{" "}
            {apartment.sectionKey ? `${apartment.sectionKey} · ` : ""}
            {apartment.floor} этаж · {apartment.rooms}-комн · {apartment.areaSqm} м²
          </p>
        </div>
        <button
          onClick={onClose}
          className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 transition"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="max-h-[70vh] overflow-y-auto px-6 py-5 space-y-6">
        {error && (
          <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-bold text-red-600">
            {error}
          </div>
        )}

        {/* Buyer block */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-[#1E3A8A]">
              {isLegal ? <Building2 className="h-3.5 w-3.5" /> : <User className="h-3.5 w-3.5" />} Покупатель
              {bookedCustomerId != null && (
                <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-[9px] text-amber-700">
                  {customerLoading ? "загрузка…" : "из брони"}
                </span>
              )}
            </p>
            <CustomerTypeToggle
              value={profile.type}
              onChange={(type) => setProfile((p) => ({ ...p, type }))}
              disabled={customerId != null && bookedCustomerId == null}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className={labelCls}>{isLegal ? "Наименование организации *" : "ФИО *"}</label>
              <input
                className={inputCls}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={isLegal ? "ООО «Пример»" : "Иванов Иван Иванович"}
              />
            </div>
            <div>
              <label className={labelCls}>Телефон *</label>
              <input className={inputCls} value={phone} onChange={(e) => setPhone(formatPhoneInput(e.target.value))} placeholder="+998 __ ___ __ __" autoComplete="tel" />
            </div>
            <CustomerProfileFields
              value={profile}
              onChange={setProfile}
              inputCls={inputCls}
              labelCls={labelCls}
            />
          </div>
        </section>

        {/* Contract block */}
        <section className="space-y-3">
          <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-[#1E3A8A]">
            <FileText className="h-3.5 w-3.5" /> Условия договора
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Номер договора</label>
              <input
                className={inputCls}
                value={number}
                onChange={(e) => setNumber(e.target.value)}
                placeholder={settings?.nextContractNumber ?? "Автоматически"}
              />
              <p className="mt-1 text-[10px] font-medium text-slate-400">
                Пусто — следующий номер по счётчику проекта
              </p>
            </div>
            <div>
              <label className={labelCls}>Дата договора</label>
              <input type="date" className={inputCls} value={contractDate} onChange={(e) => setContractDate(e.target.value)} />
            </div>
          </div>

          <div>
            <label className={labelCls}>Способ оплаты</label>
            <div className="grid grid-cols-4 gap-2">
              {METHOD_OPTIONS.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setPaymentMethod(m.value)}
                  className={`rounded-xl py-2.5 text-xs font-black transition ${
                    paymentMethod === m.value
                      ? "bg-[#1E3A8A] text-white"
                      : "border border-slate-200 text-slate-500 hover:bg-slate-50"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Валюта договора</label>
              <Segmented
                value={currency}
                onChange={(v) => void switchCurrency(v)}
                disabled={rateLoading}
                options={[
                  { value: "UZS", label: "Сум" },
                  { value: "USD", label: "Доллар" },
                ]}
                wide
              />
            </div>
            {currency === "USD" && (
              <div>
                <label className={labelCls}>Курс, сум за 1 $ *</label>
                <div className="flex gap-2">
                  <input
                    className={inputCls}
                    value={rate}
                    onChange={(e) => setRate(formatAmountInput(e.target.value, 2))}
                    placeholder="12 850,25"
                    inputMode="decimal"
                  />
                  <button
                    type="button"
                    onClick={() => void applyCbuRate()}
                    disabled={rateLoading}
                    title="Курс ЦБ на дату договора"
                    className="shrink-0 rounded-xl border border-slate-200 px-3 text-xs font-black text-slate-500 hover:bg-slate-50 disabled:opacity-50 transition"
                  >
                    {rateLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            <div className="col-span-2">
              <label className={labelCls}>Цена квартиры ({cur}) *</label>
              <input className={inputCls} value={basePrice} onChange={(e) => onBasePrice(e.target.value)} placeholder={currency === "USD" ? "65 000" : "850 000 000"} inputMode="decimal" />
            </div>
            <div>
              <label className={labelCls}>Скидка (%)</label>
              <input className={inputCls} value={discountPct} onChange={(e) => onDiscountPct(e.target.value)} placeholder="0" inputMode="decimal" />
            </div>
            <div>
              <label className={labelCls}>Скидка ({cur})</label>
              <input className={inputCls} value={discountAmt} onChange={(e) => onDiscountAmt(e.target.value)} placeholder="0" inputMode="decimal" />
            </div>
          </div>

          <div className="rounded-2xl bg-slate-50 border border-slate-100 px-4 py-3">
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">
              Сумма договора
            </p>
            <p className="text-lg font-black text-slate-900">{formatMoney(total, currency)}</p>
            <p className="text-xs font-bold text-slate-500">
              {apartment.areaSqm > 0 && total > 0 && (
                <>{formatMoney(roundTo(total / apartment.areaSqm, 2), currency)} за м²</>
              )}
              {currency === "USD" && rateNum > 0 && total > 0 && (
                <> · ≈ {formatMoney(toUzs(total), "UZS")}</>
              )}
            </p>
          </div>

          {isInstallment && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Первоначальный взнос ({cur})</label>
                <input className={inputCls} value={firstPayment} onChange={(e) => setFirstPayment(formatAmountInput(e.target.value, decimals))} placeholder={currency === "USD" ? "6 500" : "85 000 000"} inputMode="decimal" />
              </div>
              <div>
                <label className={labelCls}>Срок (месяцев)</label>
                <input type="number" min={1} className={inputCls} value={termMonths} onChange={(e) => setTermMonths(e.target.value)} />
              </div>
              <div>
                <label className={labelCls}>День платежа (число месяца)</label>
                <input
                  type="number"
                  min={1}
                  max={31}
                  className={inputCls}
                  value={paymentDay}
                  onChange={(e) => setPaymentDay(e.target.value)}
                  placeholder="1"
                />
                <p className="mt-1 text-[10px] font-medium text-slate-400">
                  Клиент платит каждое {paymentDay || "—"} число месяца
                </p>
              </div>
            </div>
          )}

          {schedule && (
            <div className="rounded-2xl bg-orange-50 border border-orange-100 px-4 py-3">
              <p className="text-[10px] font-black uppercase tracking-widest text-orange-700">
                Ежемесячный платёж
              </p>
              <p className="text-lg font-black text-orange-900">{formatMoney(schedule.regular, currency)}</p>
              <p className="text-xs font-bold text-orange-700/70">
                на {term} мес. после взноса {formatMoney(first, currency)}
                {schedule.last !== schedule.regular && term > 1 && (
                  <>, последний — {formatMoney(schedule.last, currency)}</>
                )}
              </p>
            </div>
          )}

          {/* Penalties: по умолчанию — настройки проекта */}
          <div className="rounded-2xl border border-slate-100">
            <button
              type="button"
              onClick={() => setShowPenalty((v) => !v)}
              className="flex w-full items-center justify-between px-4 py-3 text-left"
            >
              <span>
                <span className="block text-[10px] font-black uppercase tracking-widest text-slate-500">
                  Пени за просрочку
                </span>
                <span className="block text-xs font-bold text-slate-400">{penaltyHint}</span>
              </span>
              <ChevronDown className={`h-4 w-4 text-slate-400 transition ${showPenalty ? "rotate-180" : ""}`} />
            </button>
            {showPenalty && (
              <div className="grid grid-cols-3 gap-3 border-t border-slate-100 px-4 py-3">
                <div>
                  <label className={labelCls}>% в день</label>
                  <input className={inputCls} value={penaltyRate} onChange={(e) => setPenaltyRate(e.target.value)} placeholder={settings?.penaltyRatePerDay != null ? String(settings.penaltyRatePerDay) : "0,1"} inputMode="decimal" />
                </div>
                <div>
                  <label className={labelCls}>Льгота, дней</label>
                  <input className={inputCls} value={penaltyGrace} onChange={(e) => setPenaltyGrace(e.target.value.replace(/\D/g, ""))} placeholder={String(settings?.penaltyGraceDays ?? 0)} inputMode="numeric" />
                </div>
                <div>
                  <label className={labelCls}>Не более, %</label>
                  <input className={inputCls} value={penaltyMax} onChange={(e) => setPenaltyMax(e.target.value)} placeholder={settings?.penaltyMaxPercent != null ? String(settings.penaltyMaxPercent) : "—"} inputMode="decimal" />
                </div>
                <p className="col-span-3 text-[10px] font-medium text-slate-400">
                  Заполните, только если для этого договора условия отличаются от проекта
                </p>
              </div>
            )}
          </div>

          <div>
            <label className={labelCls}>Примечание</label>
            <input className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Необязательно" />
          </div>
        </section>
      </form>

      {/* Footer */}
      <div className="flex items-center gap-3 border-t border-slate-100 px-6 py-4">
        <button
          type="button"
          onClick={onClose}
          className="flex-1 rounded-2xl border border-slate-200 py-3 text-sm font-black text-slate-600 hover:bg-slate-50 transition"
        >
          Отмена
        </button>
        <button
          type="button"
          onClick={handleSubmit}
          disabled={loading || customerLoading}
          className="flex-[2] flex items-center justify-center gap-2 rounded-2xl bg-[#F97316] py-3 text-sm font-black text-white shadow-lg shadow-orange-900/20 hover:bg-orange-600 disabled:opacity-50 transition"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
          {loading ? "Создание…" : customerId != null ? "Создать договор" : "Создать договор и покупателя"}
        </button>
      </div>
    </Overlay>
  );
}

function Segmented<T extends string>({
  value,
  onChange,
  options,
  disabled,
  wide,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  disabled?: boolean;
  wide?: boolean;
}) {
  return (
    <div className={`inline-flex rounded-xl bg-slate-100 p-1 ${wide ? "w-full" : ""}`}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={`${wide ? "flex-1" : ""} rounded-lg px-3 py-1.5 text-xs font-black transition disabled:opacity-60 ${
            value === o.value ? "bg-white text-[#1E3A8A] shadow-sm" : "text-slate-500 hover:text-slate-700"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Overlay({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-[2rem] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
