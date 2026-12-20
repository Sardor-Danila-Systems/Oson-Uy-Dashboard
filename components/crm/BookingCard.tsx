"use client";

import { useState } from "react";
import { CalendarClock, CreditCard, Loader2, Phone, User, XCircle } from "lucide-react";
import { Booking, bookingsApi, bookingTimeLeft } from "@/lib/crm-api";
import { formatPhoneNumber } from "@/lib/format";
import { useNow } from "@/components/crm/crm-shared";

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

interface Props {
  projectId: number;
  booking: Booking;
  /** Бронь продлили или сняли — перечитать данные. */
  onChanged: () => void;
  /** Показать кнопку «Оформить договор» на клиента брони. */
  onConvert?: () => void;
}

/** Карточка действующей брони: клиент, срок, продление, снятие. */
export default function BookingCard({ projectId, booking, onChanged, onConvert }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [releasing, setReleasing] = useState(false);
  const [reason, setReason] = useState("");

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не получилось");
    } finally {
      setBusy(null);
    }
  };

  const now = useNow();
  const msLeft = new Date(booking.expiresAt).getTime() - now;
  const urgent = msLeft < 86_400_000;

  return (
    <div className="space-y-3 rounded-2xl border-2 border-amber-200 bg-amber-50 px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-amber-700">
            <CalendarClock className="h-3.5 w-3.5" /> Бронь до {fmtDateTime(booking.expiresAt)}
          </p>
          <p className="mt-1 flex items-center gap-1.5 truncate text-sm font-black text-slate-900">
            <User className="h-3.5 w-3.5 shrink-0 text-slate-400" /> {booking.customer.name}
          </p>
          <p className="flex items-center gap-1.5 whitespace-nowrap text-xs font-bold text-slate-600">
            <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            {formatPhoneNumber(booking.customer.phone)}
          </p>
        </div>
        <span
          className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-black ${urgent ? "bg-red-100 text-red-700" : "bg-white text-amber-700"}`}
        >
          осталось {bookingTimeLeft(booking.expiresAt, now)}
        </span>
      </div>

      {(booking.comment || booking.manager) && (
        <p className="text-xs font-medium text-slate-600">
          {booking.comment}
          {booking.comment && booking.manager ? " · " : ""}
          {booking.manager ? `менеджер ${booking.manager.name}` : ""}
        </p>
      )}

      {error && <p className="text-xs font-bold text-red-600">{error}</p>}

      {onConvert && (
        <button
          type="button"
          onClick={onConvert}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#F97316] py-2.5 text-xs font-black uppercase tracking-widest text-white shadow-md shadow-orange-900/20 transition hover:bg-orange-600"
        >
          <CreditCard className="h-4 w-4" /> Оформить договор на клиента
        </button>
      )}

      {releasing ? (
        <div className="space-y-2">
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={300}
            placeholder="Причина (необязательно): клиент передумал…"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:border-red-400"
            autoFocus
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setReleasing(false)}
              className="flex-1 rounded-xl border border-slate-200 bg-white py-2 text-xs font-black text-slate-600 hover:bg-slate-50"
            >
              Не снимать
            </button>
            <button
              type="button"
              disabled={busy != null}
              onClick={() =>
                void run("release", () =>
                  bookingsApi.release(projectId, booking.id, reason.trim() || undefined),
                )
              }
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-red-600 py-2 text-xs font-black text-white hover:bg-red-700 disabled:opacity-50"
            >
              {busy === "release" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Снять бронь
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
            Продлить:
          </span>
          {[1, 3, 7].map((d) => (
            <button
              key={d}
              type="button"
              disabled={busy != null}
              onClick={() => void run(`+${d}`, () => bookingsApi.extend(projectId, booking.id, d))}
              className="flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-black text-amber-700 hover:bg-amber-100 disabled:opacity-50"
            >
              {busy === `+${d}` && <Loader2 className="h-3 w-3 animate-spin" />}+{d} дн.
            </button>
          ))}
          <div className="flex-1" />
          <button
            type="button"
            disabled={busy != null}
            onClick={() => setReleasing(true)}
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-black text-red-600 hover:bg-red-50 disabled:opacity-50"
          >
            <XCircle className="h-3.5 w-3.5" /> Снять
          </button>
        </div>
      )}
    </div>
  );
}
