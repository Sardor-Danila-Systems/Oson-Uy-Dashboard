"use client";

import { useEffect, useState } from "react";
import { CalendarClock, Loader2, Search, UserPlus, Users, X } from "lucide-react";
import {
  Booking,
  bookingsApi,
  crmSettingsApi,
  Customer,
  customersApi,
} from "@/lib/crm-api";
import { formatPhoneInput, formatPhoneNumber, phoneDigitsOnly } from "@/lib/format";
import { useNow } from "@/components/crm/crm-shared";

interface Props {
  projectId: number;
  apartment: { id: number; number: string; sectionKey?: string | null; floor: number };
  onClose: () => void;
  onCreated: (booking: Booking) => void;
}

const inputCls =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-bold text-slate-900 placeholder:text-slate-400 placeholder:font-medium outline-none focus:border-[#1E3A8A] focus:ring-2 focus:ring-[#1E3A8A]/15 transition";
const labelCls = "block text-[10px] font-black uppercase tracking-widest text-slate-500 mb-1.5";

const DAY_MS = 86_400_000;

/** Бронь квартиры за клиентом на N дней: существующий клиент или новый (ФИО + телефон). */
export default function BookingModal({ projectId, apartment, onClose, onCreated }: Props) {
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Customer[]>([]);
  const [searching, setSearching] = useState(false);
  const [picked, setPicked] = useState<Customer | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("+998 ");
  const [days, setDays] = useState("");
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const now = useNow();

  useEffect(() => {
    let alive = true;
    crmSettingsApi
      .get(projectId)
      .then((s) => {
        if (alive) setDays((d) => d || String(s.bookingDefaultDays));
      })
      .catch(() => {
        if (alive) setDays((d) => d || "3");
      });
    return () => {
      alive = false;
    };
  }, [projectId]);

  // Поиск клиента по ФИО или телефону (с задержкой, пока печатают)
  useEffect(() => {
    if (mode !== "existing") return;
    const q = query.trim();
    let alive = true;
    const timer = setTimeout(() => {
      setSearching(true);
      customersApi
        .list(projectId, { limit: "8", ...(q ? { search: q } : {}) })
        .then((r) => {
          if (alive) setResults(r.items ?? []);
        })
        .catch(() => {
          if (alive) setResults([]);
        })
        .finally(() => {
          if (alive) setSearching(false);
        });
    }, 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [projectId, query, mode]);

  const daysNum = Math.min(90, Math.max(1, parseInt(days || "0", 10) || 0));
  const until = new Date(now + daysNum * DAY_MS);

  const submit = async () => {
    setError(null);
    if (!parseInt(days || "0", 10)) {
      setError("Укажите срок брони в днях");
      return;
    }
    if (mode === "existing" && !picked) {
      setError("Выберите клиента или добавьте нового");
      return;
    }
    if (mode === "new") {
      if (!name.trim()) {
        setError("Укажите ФИО клиента");
        return;
      }
      if (phoneDigitsOnly(phone).length < 12) {
        setError("Укажите телефон полностью: +998 XX XXX XX XX");
        return;
      }
    }
    setSaving(true);
    try {
      let customerId = picked?.id ?? null;
      if (mode === "new") {
        const c = await customersApi.create(projectId, {
          name: name.trim(),
          phone: phoneDigitsOnly(phone),
        });
        customerId = c.id;
        // Повторное нажатие после ошибки брони не создаст второго клиента
        setPicked(c);
        setMode("existing");
      }
      const b = await bookingsApi.create(projectId, {
        apartmentId: apartment.id,
        customerId: customerId as number,
        days: daysNum,
        comment: comment.trim() || undefined,
      });
      onCreated(b);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось забронировать");
    } finally {
      setSaving(false);
    }
  };

  const aptTitle = `${apartment.sectionKey ? `${apartment.sectionKey} · ` : ""}кв. ${apartment.number} · ${apartment.floor} этаж`;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-[2rem] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-black text-slate-900">
              <CalendarClock className="h-5 w-5 text-amber-500" /> Бронь квартиры
            </h2>
            <p className="text-xs font-bold text-slate-400">{aptTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-100"
            aria-label="Закрыть"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[70vh] space-y-5 overflow-y-auto px-6 py-5">
          {error && (
            <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-bold text-red-600">
              {error}
            </div>
          )}

          <section className="space-y-3">
            <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-black">
              <button
                type="button"
                onClick={() => setMode("existing")}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 transition ${mode === "existing" ? "bg-white text-[#1E3A8A] shadow-sm" : "text-slate-500"}`}
              >
                <Users className="h-3.5 w-3.5" /> Клиент из базы
              </button>
              <button
                type="button"
                onClick={() => setMode("new")}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 transition ${mode === "new" ? "bg-white text-[#1E3A8A] shadow-sm" : "text-slate-500"}`}
              >
                <UserPlus className="h-3.5 w-3.5" /> Новый клиент
              </button>
            </div>

            {mode === "existing" ? (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    className={`${inputCls} pl-9`}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="ФИО или телефон"
                    autoFocus
                  />
                </div>
                <div className="max-h-56 space-y-1 overflow-y-auto">
                  {searching && results.length === 0 ? (
                    <div className="flex justify-center py-4">
                      <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
                    </div>
                  ) : results.length === 0 ? (
                    <p className="py-3 text-center text-xs font-bold text-slate-400">
                      Никого не нашли. Добавьте нового клиента.
                    </p>
                  ) : (
                    results.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setPicked(c)}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition ${picked?.id === c.id ? "border-[#1E3A8A] bg-blue-50" : "border-slate-100 hover:bg-slate-50"}`}
                      >
                        <span className="truncate text-sm font-black text-slate-900">{c.name}</span>
                        <span className="shrink-0 whitespace-nowrap text-xs font-bold text-slate-500">
                          {formatPhoneNumber(c.phone)}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className={labelCls}>ФИО *</label>
                  <input
                    className={inputCls}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Иванов Иван Иванович"
                    autoFocus
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelCls}>Телефон *</label>
                  <input
                    className={inputCls}
                    value={phone}
                    onChange={(e) => setPhone(formatPhoneInput(e.target.value))}
                    placeholder="+998 __ ___ __ __"
                    autoComplete="tel"
                  />
                  <p className="mt-1 text-[10px] font-medium text-slate-400">
                    Паспорт и остальные данные можно заполнить при оформлении договора.
                  </p>
                </div>
              </div>
            )}
          </section>

          <section className="grid grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Срок, дней</label>
              <input
                className={inputCls}
                value={days}
                onChange={(e) => setDays(e.target.value.replace(/\D/g, "").slice(0, 2))}
                inputMode="numeric"
              />
            </div>
            <div className="col-span-2 flex items-end">
              <p className="pb-2.5 text-xs font-bold text-slate-500">
                {daysNum > 0 ? (
                  <>
                    До{" "}
                    <span className="text-slate-900">
                      {until.toLocaleString("ru-RU", {
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    , потом бронь снимется сама
                  </>
                ) : null}
              </p>
            </div>
            <div className="col-span-3">
              <label className={labelCls}>Комментарий</label>
              <input
                className={inputCls}
                value={comment}
                maxLength={500}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Например: ждём предоплату"
              />
            </div>
          </section>
        </div>

        <div className="flex items-center gap-3 border-t border-slate-100 px-6 py-4">
          <div className="flex-1" />
          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl border border-slate-200 px-5 py-3 text-sm font-black text-slate-600 transition hover:bg-slate-50"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={saving}
            className="flex items-center gap-2 rounded-2xl bg-amber-500 px-6 py-3 text-sm font-black text-white shadow-lg shadow-amber-900/20 transition hover:bg-amber-600 disabled:opacity-50"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Забронировать
          </button>
        </div>
      </div>
    </div>
  );
}
