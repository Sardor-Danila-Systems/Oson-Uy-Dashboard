"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, RefreshCw, X } from "lucide-react";
import {
  crmSettingsApi,
  CrmSettings,
  CrmSettingsUpdate,
  Currency,
} from "@/lib/crm-api";
import { formatAmountInput, parseAmountInput } from "@/lib/currency";

interface Props {
  projectId: number;
  onClose: () => void;
  onSaved?: (s: CrmSettings) => void;
}

const inputCls =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-bold text-slate-900 placeholder:text-slate-400 placeholder:font-medium outline-none focus:border-[#1E3A8A] focus:ring-2 focus:ring-[#1E3A8A]/15 transition";
const labelCls =
  "block text-[10px] font-black uppercase tracking-widest text-slate-500 mb-1.5";
const hintCls = "mt-1 text-[10px] font-medium text-slate-400";

const str = (v: number | null | undefined) => (v == null ? "" : String(v));
const num = (v: string): number | null => {
  const t = v.trim().replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

/** Как на сервере: «AVE-007». */
function previewNumber(prefix: string, n: number, pad: number) {
  const digits = pad > 0 ? String(n).padStart(pad, "0") : String(n);
  return prefix ? `${prefix}-${digits}` : digits;
}

/** Настройки учёта продаж проекта: нумерация договоров, валюта и курс, пени. */
export default function CrmSettingsModal({ projectId, onClose, onSaved }: Props) {
  const [loaded, setLoaded] = useState<CrmSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [prefix, setPrefix] = useState("");
  const [next, setNext] = useState("1");
  const [pad, setPad] = useState("0");
  const [currency, setCurrency] = useState<Currency>("UZS");
  const [usdRate, setUsdRate] = useState("");
  const [penaltyRate, setPenaltyRate] = useState("");
  const [penaltyGrace, setPenaltyGrace] = useState("0");
  const [penaltyMax, setPenaltyMax] = useState("");
  const [bookingDays, setBookingDays] = useState("3");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [rateLoading, setRateLoading] = useState(false);

  useEffect(() => {
    let alive = true;
    crmSettingsApi
      .get(projectId)
      .then((s) => {
        if (!alive) return;
        setLoaded(s);
        setPrefix(s.contractNumberPrefix ?? "");
        setNext(String(s.contractNumberNext));
        setPad(String(s.contractNumberPad));
        setCurrency(s.defaultCurrency);
        setUsdRate(s.usdRate ? formatAmountInput(String(s.usdRate), 2) : "");
        setPenaltyRate(str(s.penaltyRatePerDay));
        setPenaltyGrace(String(s.penaltyGraceDays));
        setPenaltyMax(str(s.penaltyMaxPercent));
        setBookingDays(String(s.bookingDefaultDays));
      })
      .catch((e: unknown) => {
        if (alive) {
          setLoadError(e instanceof Error ? e.message : "Не удалось загрузить настройки");
        }
      });
    return () => {
      alive = false;
    };
  }, [projectId]);

  const effectivePrefix = prefix.trim().toUpperCase() || loaded?.effectivePrefix || "";
  const nextInt = Math.max(1, parseInt(next || "1", 10) || 1);
  const padInt = Math.min(8, Math.max(0, parseInt(pad || "0", 10) || 0));

  const fetchCbu = async () => {
    setRateLoading(true);
    try {
      const r = await crmSettingsApi.usdRate(projectId);
      if (r.rate) setUsdRate(formatAmountInput(String(r.rate), 2));
      else setError("ЦБ не ответил — введите курс вручную");
    } catch {
      setError("ЦБ не ответил — введите курс вручную");
    } finally {
      setRateLoading(false);
    }
  };

  const save = async () => {
    setError(null);
    setSaved(false);
    const rate = usdRate.trim() ? parseAmountInput(usdRate) : null;
    const body: CrmSettingsUpdate = {
      contractNumberPrefix: prefix.trim() || null,
      contractNumberNext: nextInt,
      contractNumberPad: padInt,
      defaultCurrency: currency,
      usdRate: rate,
      penaltyRatePerDay: num(penaltyRate),
      penaltyGraceDays: Math.max(0, parseInt(penaltyGrace || "0", 10) || 0),
      penaltyMaxPercent: num(penaltyMax),
      bookingDefaultDays: Math.min(90, Math.max(1, parseInt(bookingDays || "3", 10) || 3)),
    };
    setSaving(true);
    try {
      const s = await crmSettingsApi.update(projectId, body);
      setLoaded(s);
      setNext(String(s.contractNumberNext));
      setSaved(true);
      onSaved?.(s);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить настройки");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-[2rem] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-lg font-black text-slate-900">Настройки договоров</h2>
            <p className="text-xs font-bold text-slate-400">
              Нумерация, валюта и пени для этого проекта
            </p>
          </div>
          <button onClick={onClose} className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 transition">
            <X className="h-5 w-5" />
          </button>
        </div>

        {!loaded && !loadError ? (
          <div className="flex h-48 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-[#1E3A8A]" />
          </div>
        ) : loadError ? (
          <p className="m-6 rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-bold text-red-600">
            {loadError}
          </p>
        ) : (
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5">
            {error && (
              <p className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-bold text-red-600">
                {error}
              </p>
            )}

            <section className="space-y-3">
              <p className="text-[11px] font-black uppercase tracking-widest text-[#1E3A8A]">
                Нумерация договоров
              </p>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className={labelCls}>Префикс</label>
                  <input
                    className={inputCls}
                    value={prefix}
                    onChange={(e) => setPrefix(e.target.value.toUpperCase().replace(/[^\p{L}\p{N}/_.-]/gu, "").slice(0, 20))}
                    placeholder={loaded?.effectivePrefix}
                  />
                  <p className={hintCls}>Пусто — первые буквы названия проекта</p>
                </div>
                <div>
                  <label className={labelCls}>Следующий номер</label>
                  <input
                    className={inputCls}
                    value={next}
                    onChange={(e) => setNext(e.target.value.replace(/\D/g, ""))}
                    inputMode="numeric"
                  />
                  <p className={hintCls}>Продолжите нумерацию из Uysot</p>
                </div>
                <div>
                  <label className={labelCls}>Цифр в номере</label>
                  <input
                    className={inputCls}
                    value={pad}
                    onChange={(e) => setPad(e.target.value.replace(/\D/g, "").slice(0, 1))}
                    inputMode="numeric"
                  />
                  <p className={hintCls}>0 — без ведущих нулей</p>
                </div>
              </div>
              <p className="rounded-2xl bg-slate-50 px-4 py-2.5 text-sm font-bold text-slate-600">
                Следующий договор получит номер{" "}
                <span className="font-black text-[#1E3A8A]">
                  {previewNumber(effectivePrefix, nextInt, padInt)}
                </span>
                . Занятые номера пропускаются автоматически.
              </p>
            </section>

            <section className="space-y-3">
              <p className="text-[11px] font-black uppercase tracking-widest text-[#1E3A8A]">
                Валюта
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Валюта новых договоров</label>
                  <div className="flex w-full rounded-xl bg-slate-100 p-1">
                    {(["UZS", "USD"] as const).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCurrency(c)}
                        className={`flex-1 rounded-lg py-1.5 text-xs font-black transition ${
                          currency === c ? "bg-white text-[#1E3A8A] shadow-sm" : "text-slate-500"
                        }`}
                      >
                        {c === "UZS" ? "Сум" : "Доллар"}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className={labelCls}>Курс компании, сум за 1 $</label>
                  <div className="flex gap-2">
                    <input
                      className={inputCls}
                      value={usdRate}
                      onChange={(e) => setUsdRate(formatAmountInput(e.target.value, 2))}
                      placeholder="курс ЦБ"
                      inputMode="decimal"
                    />
                    <button
                      type="button"
                      onClick={() => void fetchCbu()}
                      disabled={rateLoading}
                      title="Подставить курс ЦБ на сегодня"
                      className="shrink-0 rounded-xl border border-slate-200 px-3 text-slate-500 hover:bg-slate-50 disabled:opacity-50"
                    >
                      {rateLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                    </button>
                  </div>
                  <p className={hintCls}>Пусто — в договоре подставляется курс ЦБ на дату договора</p>
                </div>
              </div>
            </section>

            <section className="space-y-3">
              <p className="text-[11px] font-black uppercase tracking-widest text-[#1E3A8A]">
                Пени за просрочку
              </p>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className={labelCls}>% от долга в день</label>
                  <input className={inputCls} value={penaltyRate} onChange={(e) => setPenaltyRate(e.target.value.replace(/[^\d.,]/g, ""))} placeholder="без пени" inputMode="decimal" />
                </div>
                <div>
                  <label className={labelCls}>Льгота, дней</label>
                  <input className={inputCls} value={penaltyGrace} onChange={(e) => setPenaltyGrace(e.target.value.replace(/\D/g, ""))} inputMode="numeric" />
                </div>
                <div>
                  <label className={labelCls}>Не более, % долга</label>
                  <input className={inputCls} value={penaltyMax} onChange={(e) => setPenaltyMax(e.target.value.replace(/[^\d.,]/g, ""))} placeholder="без потолка" inputMode="decimal" />
                </div>
              </div>
              <p className={hintCls}>
                Применяются ко всем договорам проекта, если в самом договоре не указано иное.
              </p>
            </section>

            <section className="space-y-3">
              <p className="text-[11px] font-black uppercase tracking-widest text-[#1E3A8A]">
                Бронирование
              </p>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className={labelCls}>Срок брони, дней</label>
                  <input className={inputCls} value={bookingDays} onChange={(e) => setBookingDays(e.target.value.replace(/\D/g, "").slice(0, 2))} inputMode="numeric" />
                </div>
              </div>
              <p className={hintCls}>
                Срок по умолчанию для новой брони (1–90 дней). Когда он истекает, бронь снимается сама и квартира возвращается в продажу.
              </p>
            </section>

          </div>
        )}

        <div className="flex items-center gap-3 border-t border-slate-100 px-6 py-4">
          {saved && (
            <span className="flex items-center gap-1.5 text-sm font-bold text-emerald-600">
              <CheckCircle2 className="h-4 w-4" /> Сохранено
            </span>
          )}
          <div className="flex-1" />
          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl border border-slate-200 px-5 py-3 text-sm font-black text-slate-600 hover:bg-slate-50 transition"
          >
            Закрыть
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving || !loaded}
            className="flex items-center gap-2 rounded-2xl bg-[#F97316] px-6 py-3 text-sm font-black text-white shadow-lg shadow-orange-900/20 hover:bg-orange-600 disabled:opacity-50 transition"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Сохранить
          </button>
        </div>
      </div>
    </div>
  );
}
