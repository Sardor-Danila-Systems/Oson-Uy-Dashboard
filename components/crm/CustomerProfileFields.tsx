"use client";

import { Plus, X } from "lucide-react";
import type {
  Customer,
  CustomerProfileInput,
  CustomerType,
} from "@/lib/crm-api";
import { formatPhoneInput, phoneDigitsOnly } from "@/lib/format";

/** Черновик карточки клиента в форме (всё строками, как в инпутах). */
export interface ProfileDraft {
  type: CustomerType;
  extraPhones: string[];
  pinfl: string;
  birthDate: string;
  passportSeries: string;
  passportNumber: string;
  passportIssuedBy: string;
  passportIssuedAt: string;
  passportExpiresAt: string;
  inn: string;
  directorName: string;
  bankName: string;
  bankMfo: string;
  bankAccount: string;
  address: string;
  region: string;
  city: string;
}

export const MAX_EXTRA_PHONES = 5;

export const emptyProfileDraft = (): ProfileDraft => ({
  type: "INDIVIDUAL",
  extraPhones: [],
  pinfl: "",
  birthDate: "",
  passportSeries: "",
  passportNumber: "",
  passportIssuedBy: "",
  passportIssuedAt: "",
  passportExpiresAt: "",
  inn: "",
  directorName: "",
  bankName: "",
  bankMfo: "",
  bankAccount: "",
  address: "",
  region: "",
  city: "",
});

const day = (v: string | null | undefined) => (v ? v.slice(0, 10) : "");

export function draftFromCustomer(c: Partial<Customer>): ProfileDraft {
  return {
    type: c.type ?? "INDIVIDUAL",
    extraPhones: (c.extraPhones ?? []).map((p) => formatPhoneInput(p)),
    pinfl: c.pinfl ?? "",
    birthDate: day(c.birthDate),
    passportSeries: c.passportSeries ?? "",
    passportNumber: c.passportNumber ?? "",
    passportIssuedBy: c.passportIssuedBy ?? "",
    passportIssuedAt: day(c.passportIssuedAt),
    passportExpiresAt: day(c.passportExpiresAt),
    inn: c.inn ?? "",
    directorName: c.directorName ?? "",
    bankName: c.bankName ?? "",
    bankMfo: c.bankMfo ?? "",
    bankAccount: c.bankAccount ?? "",
    address: c.address ?? "",
    region: c.region ?? "",
    city: c.city ?? "",
  };
}

const digits = (v: string) => v.replace(/\D/g, "");

/** Проверка формата; null — всё в порядке. */
export function validateProfileDraft(d: ProfileDraft): string | null {
  for (const p of d.extraPhones) {
    const n = phoneDigitsOnly(p).length;
    // "+998 " без номера считаем пустым полем
    if (n > 3 && n < 12) {
      return "Дополнительный телефон указан не полностью";
    }
  }
  if (d.type === "INDIVIDUAL") {
    if (d.pinfl.trim() && digits(d.pinfl).length !== 14) return "ПИНФЛ — 14 цифр";
    if (
      d.passportIssuedAt &&
      d.passportExpiresAt &&
      d.passportExpiresAt <= d.passportIssuedAt
    ) {
      return "Срок действия паспорта должен быть позже даты выдачи";
    }
  } else {
    if (d.inn.trim() && digits(d.inn).length !== 9) return "ИНН — 9 цифр";
    if (d.bankMfo.trim() && digits(d.bankMfo).length !== 5) return "МФО — 5 цифр";
    if (d.bankAccount.trim() && digits(d.bankAccount).length !== 20) {
      return "Расчётный счёт — 20 цифр";
    }
  }
  return null;
}

/**
 * Тело запроса для API. mode "create" — пустые поля не отправляются,
 * "update" — пустые поля очищаются (null). Поля другого типа клиента
 * не трогаем, чтобы случайное переключение не стирало данные.
 */
export function profilePayload(
  d: ProfileDraft,
  mode: "create" | "update",
): CustomerProfileInput {
  const empty = mode === "create" ? undefined : null;
  const text = (v: string) => v.trim() || empty;
  const num = (v: string) => digits(v) || empty;
  const date = (v: string) => v || empty;

  const common: CustomerProfileInput = {
    type: d.type,
    extraPhones: d.extraPhones
      .map((p) => phoneDigitsOnly(p))
      .filter((p) => p.length >= 12),
    address: text(d.address),
    region: text(d.region),
    city: text(d.city),
  };
  if (d.type === "LEGAL") {
    return {
      ...common,
      inn: num(d.inn),
      directorName: text(d.directorName),
      bankName: text(d.bankName),
      bankMfo: num(d.bankMfo),
      bankAccount: num(d.bankAccount),
    };
  }
  return {
    ...common,
    pinfl: num(d.pinfl),
    birthDate: date(d.birthDate),
    passportSeries: text(d.passportSeries),
    passportNumber: text(d.passportNumber),
    passportIssuedBy: text(d.passportIssuedBy),
    passportIssuedAt: date(d.passportIssuedAt),
    passportExpiresAt: date(d.passportExpiresAt),
  };
}

export function CustomerTypeToggle({
  value,
  onChange,
  disabled,
}: {
  value: CustomerType;
  onChange: (v: CustomerType) => void;
  disabled?: boolean;
}) {
  const options: { value: CustomerType; label: string }[] = [
    { value: "INDIVIDUAL", label: "Физ. лицо" },
    { value: "LEGAL", label: "Юр. лицо" },
  ];
  return (
    <div className="inline-flex rounded-xl bg-slate-100 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={`rounded-lg px-3 py-1.5 text-xs font-black transition disabled:opacity-60 ${
            value === o.value
              ? "bg-white text-[#1E3A8A] shadow-sm"
              : "text-slate-500 hover:text-slate-700"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Поля карточки клиента после ФИО/телефона: доп. телефоны, паспорт (физ. лицо)
 * или ИНН и реквизиты (юр. лицо), адрес. Рисуется внутри сетки
 * родителя: `grid grid-cols-2`.
 */
export default function CustomerProfileFields({
  value,
  onChange,
  inputCls,
  labelCls,
}: {
  value: ProfileDraft;
  onChange: (next: ProfileDraft) => void;
  inputCls: string;
  labelCls: string;
}) {
  const set = <K extends keyof ProfileDraft>(key: K, v: ProfileDraft[K]) =>
    onChange({ ...value, [key]: v });
  const isLegal = value.type === "LEGAL";
  const onlyDigits = (key: keyof ProfileDraft, max: number) =>
    (e: React.ChangeEvent<HTMLInputElement>) =>
      set(key, digits(e.target.value).slice(0, max));

  const setExtra = (i: number, v: string) =>
    set(
      "extraPhones",
      value.extraPhones.map((p, j) => (j === i ? formatPhoneInput(v) : p)),
    );

  return (
    <>
      {value.extraPhones.map((p, i) => (
        <div key={i}>
          <label className={labelCls}>Доп. телефон {value.extraPhones.length > 1 ? i + 1 : ""}</label>
          <div className="flex gap-2">
            <input
              className={inputCls}
              value={p}
              onChange={(e) => setExtra(i, e.target.value)}
              placeholder="+998 __ ___ __ __"
            />
            <button
              type="button"
              onClick={() =>
                set("extraPhones", value.extraPhones.filter((_, j) => j !== i))
              }
              className="shrink-0 rounded-xl border border-slate-200 px-2.5 text-slate-400 hover:bg-slate-50"
              aria-label="Убрать телефон"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      ))}
      {value.extraPhones.length < MAX_EXTRA_PHONES && (
        <div className="col-span-2">
          <button
            type="button"
            onClick={() => set("extraPhones", [...value.extraPhones, "+998 "])}
            className="inline-flex items-center gap-1 text-xs font-black text-[#1E3A8A] hover:underline"
          >
            <Plus className="h-3.5 w-3.5" /> Ещё телефон
          </button>
        </div>
      )}

      {isLegal ? (
        <>
          <div>
            <label className={labelCls}>ИНН</label>
            <input className={inputCls} value={value.inn} onChange={onlyDigits("inn", 9)} placeholder="123456789" inputMode="numeric" />
          </div>
          <div>
            <label className={labelCls}>Директор (ФИО)</label>
            <input className={inputCls} value={value.directorName} onChange={(e) => set("directorName", e.target.value)} placeholder="Каримов Анвар" />
          </div>
          <div className="col-span-2">
            <label className={labelCls}>Банк</label>
            <input className={inputCls} value={value.bankName} onChange={(e) => set("bankName", e.target.value)} placeholder="АКБ «Капиталбанк»" />
          </div>
          <div>
            <label className={labelCls}>МФО</label>
            <input className={inputCls} value={value.bankMfo} onChange={onlyDigits("bankMfo", 5)} placeholder="01088" inputMode="numeric" />
          </div>
          <div>
            <label className={labelCls}>Расчётный счёт</label>
            <input className={inputCls} value={value.bankAccount} onChange={onlyDigits("bankAccount", 20)} placeholder="20208000…" inputMode="numeric" />
          </div>
        </>
      ) : (
        <>
          <div>
            <label className={labelCls}>ПИНФЛ</label>
            <input className={inputCls} value={value.pinfl} onChange={onlyDigits("pinfl", 14)} placeholder="12345678901234" inputMode="numeric" />
          </div>
          <div>
            <label className={labelCls}>Дата рождения</label>
            <input type="date" className={inputCls} value={value.birthDate} onChange={(e) => set("birthDate", e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>Серия паспорта</label>
            <input className={inputCls} value={value.passportSeries} onChange={(e) => set("passportSeries", e.target.value.toUpperCase().slice(0, 4))} placeholder="AD" />
          </div>
          <div>
            <label className={labelCls}>Номер паспорта</label>
            <input className={inputCls} value={value.passportNumber} onChange={(e) => set("passportNumber", e.target.value)} placeholder="1234567" />
          </div>
          <div className="col-span-2">
            <label className={labelCls}>Кем выдан</label>
            <input className={inputCls} value={value.passportIssuedBy} onChange={(e) => set("passportIssuedBy", e.target.value)} placeholder="ИИБ Самаркандского района" />
          </div>
          <div>
            <label className={labelCls}>Дата выдачи</label>
            <input type="date" className={inputCls} value={value.passportIssuedAt} onChange={(e) => set("passportIssuedAt", e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>Действителен до</label>
            <input type="date" className={inputCls} value={value.passportExpiresAt} onChange={(e) => set("passportExpiresAt", e.target.value)} />
          </div>
        </>
      )}

      <div className="col-span-2">
        <label className={labelCls}>{isLegal ? "Юридический адрес" : "Адрес"}</label>
        <input className={inputCls} value={value.address} onChange={(e) => set("address", e.target.value)} placeholder="ул. Навои, д. 1" />
      </div>
      <div>
        <label className={labelCls}>Регион</label>
        <input className={inputCls} value={value.region} onChange={(e) => set("region", e.target.value)} placeholder="Самаркандская обл." />
      </div>
      <div>
        <label className={labelCls}>Город</label>
        <input className={inputCls} value={value.city} onChange={(e) => set("city", e.target.value)} placeholder="Самарканд" />
      </div>
    </>
  );
}
