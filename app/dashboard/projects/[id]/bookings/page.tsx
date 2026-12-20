"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CalendarClock, Download, Grid3x3, Loader2 } from "lucide-react";
import * as XLSX from "xlsx";
import {
  Booking,
  BOOKING_STATUS_LABEL,
  BOOKING_STATUS_STYLE,
  bookingsApi,
  bookingTimeLeft,
} from "@/lib/crm-api";
import { formatPhoneNumber } from "@/lib/format";
import { SearchBox, plural, useNow } from "@/components/crm/crm-shared";

type Tab = "ACTIVE" | "HISTORY";

const BOOKING_FORMS: [string, string, string] = ["бронь", "брони", "броней"];

const fmtDateTime = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("ru-RU", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";

const aptLabel = (b: Booking) =>
  b.apartment
    ? `${b.apartment.sectionKey ? `${b.apartment.sectionKey} · ` : ""}№${b.apartment.number}`
    : "—";

export default function BookingsPage() {
  const params = useParams();
  const projectId = Number(params.id);
  const [tab, setTab] = useState<Tab>("ACTIVE");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const now = useNow();

  // Ключ запроса: вкладка + перезагрузка. При перезагрузке той же вкладки
  // таблица остаётся на месте, при смене вкладки показываем загрузку.
  const key = `${projectId}:${tab}:${reload}`;
  const [state, setState] = useState<{ key: string; items?: Booking[]; error?: string }>({
    key: "",
  });
  useEffect(() => {
    let alive = true;
    const [pid, t] = key.split(":");
    bookingsApi.list(Number(pid), t as Tab).then(
      (r) => {
        if (alive) setState({ key, items: r.items });
      },
      (e: unknown) => {
        if (alive)
          setState({ key, error: e instanceof Error ? e.message : "Не удалось загрузить брони" });
      },
    );
    return () => {
      alive = false;
    };
  }, [key]);
  const sameTab = state.key.split(":").slice(0, 2).join(":") === `${projectId}:${tab}`;
  const items = sameTab ? (state.items ?? null) : null;
  const error = state.key === key ? (state.error ?? null) : null;

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    if (!items) return [];
    if (!q) return items;
    return items.filter(
      (b) =>
        b.customer.name.toLowerCase().includes(q) ||
        (digits.length >= 3 && b.customer.phone.includes(digits)) ||
        (b.apartment?.number ?? "").toLowerCase() === q.replace(/^№/, ""),
    );
  }, [items, search]);

  const act = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setActionError(null);
    try {
      await fn();
      setReload((n) => n + 1);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Не получилось");
    } finally {
      setBusy(null);
    }
  };

  const exportExcel = () => {
    const data = rows.map((b) => ({
      Квартира: aptLabel(b),
      Этаж: b.apartment?.floor ?? "",
      Клиент: b.customer.name,
      Телефон: formatPhoneNumber(b.customer.phone),
      Менеджер: b.manager?.name ?? "",
      Создана: fmtDateTime(b.createdAt),
      "Действует до": fmtDateTime(b.expiresAt),
      "Срок, дней": b.days,
      Статус: BOOKING_STATUS_LABEL[b.status],
      Договор: b.contract?.number ?? "",
      "Причина снятия": b.releaseReason ?? "",
      Комментарий: b.comment ?? "",
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, tab === "ACTIVE" ? "Брони" : "История броней");
    XLSX.writeFile(
      wb,
      `bookings-${tab === "ACTIVE" ? "active" : "history"}-${new Date().toISOString().slice(0, 10)}.xlsx`,
    );
  };

  const urgentCount =
    tab === "ACTIVE"
      ? (items ?? []).filter((b) => new Date(b.expiresAt).getTime() - now < 86_400_000).length
      : 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-24">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-black text-[#1E3A8A]">
            <CalendarClock className="h-6 w-6 text-amber-500" /> Брони
          </h1>
          <p className="mt-1 text-sm font-medium text-slate-500">
            Квартира держится за клиентом указанное число дней. Когда срок истекает, бронь
            снимается сама и квартира возвращается в продажу. Забронировать можно в шахматке.
          </p>
        </div>
        <Link
          href={`/dashboard/projects/${projectId}/chessboard`}
          className="inline-flex shrink-0 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-black uppercase tracking-widest text-slate-700 hover:bg-slate-50"
        >
          <Grid3x3 className="h-4 w-4" /> В шахматку
        </Link>
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-black">
          {(
            [
              ["ACTIVE", "Действующие"],
              ["HISTORY", "История"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`rounded-lg px-4 py-2 transition ${tab === k ? "bg-white text-[#1E3A8A] shadow-sm" : "text-slate-500"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex-1">
          <SearchBox onSearch={setSearch} placeholder="Клиент, телефон или № квартиры" />
        </div>
        <button
          type="button"
          onClick={exportExcel}
          disabled={!rows.length}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-black text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          <Download className="h-4 w-4" /> Excel
        </button>
      </div>

      {items && tab === "ACTIVE" && items.length > 0 && (
        <p className="text-sm font-bold text-slate-600">
          {plural(items.length, BOOKING_FORMS)}
          {urgentCount > 0 && (
            <span className="text-red-600">
              {" "}
              · {urgentCount} {urgentCount === 1 ? "истекает" : "истекают"} в ближайшие сутки
            </span>
          )}
        </p>
      )}

      {actionError && (
        <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-bold text-red-600">
          {actionError}
        </div>
      )}

      {error ? (
        <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-6 text-center text-sm font-bold text-red-600">
          {error}
        </div>
      ) : items === null ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-8 w-8 animate-spin text-[#1E3A8A]" />
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-200 bg-white px-6 py-14 text-center text-sm font-bold text-slate-400">
          {search
            ? "Ничего не нашли"
            : tab === "ACTIVE"
              ? "Действующих броней нет"
              : "Истории пока нет"}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-slate-100 bg-white shadow-sm">
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-[10px] font-black uppercase tracking-widest text-slate-400">
                <th className="px-4 py-3">Квартира</th>
                <th className="px-4 py-3">Клиент</th>
                <th className="px-4 py-3">Менеджер</th>
                <th className="px-4 py-3">{tab === "ACTIVE" ? "До" : "Срок был до"}</th>
                <th className="px-4 py-3">{tab === "ACTIVE" ? "Осталось" : "Итог"}</th>
                <th className="px-4 py-3 text-right">{tab === "ACTIVE" ? "Действия" : ""}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {rows.map((b) => {
                const urgent = new Date(b.expiresAt).getTime() - now < 86_400_000;
                return (
                  <tr key={b.id} className="align-top hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <p className="whitespace-nowrap font-black text-slate-900">{aptLabel(b)}</p>
                      {b.apartment && (
                        <p className="text-xs font-bold text-slate-400">{b.apartment.floor} этаж</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-black text-slate-900">{b.customer.name}</p>
                      <p className="whitespace-nowrap text-xs font-bold text-slate-500">
                        {formatPhoneNumber(b.customer.phone)}
                      </p>
                      {b.comment && (
                        <p className="mt-1 max-w-[260px] text-xs font-medium text-slate-500">{b.comment}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs font-bold text-slate-600">
                      {b.manager?.name ?? "—"}
                      <p className="whitespace-nowrap font-medium text-slate-400">
                        с {fmtDateTime(b.createdAt)}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs font-bold text-slate-700">
                      {fmtDateTime(b.expiresAt)}
                      <p className="font-medium text-slate-400">
                        {plural(b.days, ["день", "дня", "дней"])}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      {tab === "ACTIVE" ? (
                        <span
                          className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-black ${urgent ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}`}
                        >
                          {bookingTimeLeft(b.expiresAt, now)}
                        </span>
                      ) : (
                        <div className="space-y-1">
                          <span
                            className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-black ${BOOKING_STATUS_STYLE[b.status]}`}
                          >
                            {BOOKING_STATUS_LABEL[b.status]}
                          </span>
                          {b.contract ? (
                            <Link
                              href={`/dashboard/projects/${projectId}/contracts/${b.contract.id}`}
                              className="block text-xs font-black text-[#1E3A8A] hover:underline"
                            >
                              Договор №{b.contract.number}
                            </Link>
                          ) : b.releaseReason ? (
                            <p className="max-w-[220px] text-xs font-medium text-slate-500">
                              {b.releaseReason}
                              {b.releasedAt ? `, ${fmtDateTime(b.releasedAt)}` : ""}
                            </p>
                          ) : null}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {tab === "ACTIVE" && (
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {[1, 3, 7].map((d) => (
                            <button
                              key={d}
                              type="button"
                              disabled={busy != null}
                              onClick={() =>
                                void act(`${b.id}+${d}`, () => bookingsApi.extend(projectId, b.id, d))
                              }
                              className="flex items-center gap-1 whitespace-nowrap rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs font-black text-amber-700 hover:bg-amber-50 disabled:opacity-50"
                            >
                              {busy === `${b.id}+${d}` && <Loader2 className="h-3 w-3 animate-spin" />}+{d} дн.
                            </button>
                          ))}
                          <button
                            type="button"
                            disabled={busy != null}
                            onClick={() =>
                              void act(`${b.id}-rel`, () => bookingsApi.release(projectId, b.id))
                            }
                            className="flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-black text-red-600 hover:bg-red-50 disabled:opacity-50"
                          >
                            {busy === `${b.id}-rel` && <Loader2 className="h-3 w-3 animate-spin" />}
                            Снять
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
