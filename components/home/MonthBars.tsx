"use client";

export interface MonthBar {
  key: string;
  label: string;
  /** Пояснение под месяцем: «по 21-е» у неполного месяца. */
  note?: string;
  value: number;
  /** Подпись над столбцом: «4,1 млрд». */
  short: string;
  /** Точная сумма и подробности в подсказке. */
  full: string;
  hint: string;
}

/** Столбцы по месяцам с подписями над ними; точные суммы при наведении. */
export function MonthBars({ items }: { items: MonthBar[] }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="flex h-64 px-4 pb-3 pt-4">
      {items.map((i) => (
        <li
          key={i.key}
          tabIndex={0}
          aria-label={`${i.hint}: ${i.full}`}
          className="group relative flex min-w-0 flex-1 flex-col items-center rounded-lg outline-none hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-[#1E3A8A]/30"
        >
          <div className="flex w-full flex-1 flex-col items-center justify-end border-b border-slate-200">
            <span className="mb-1 whitespace-nowrap text-[11px] font-semibold text-slate-700 sm:text-xs">
              {i.short}
            </span>
            {/* 85% высоты: сверху остаётся место для подписи */}
            <div
              className="w-6 rounded-t bg-[#1E3A8A] group-hover:bg-[#2563EB]"
              style={{ height: `${Math.max(0, i.value / max) * 85}%` }}
            />
          </div>
          <div className="h-9 pt-1 text-center text-xs leading-tight text-slate-500">
            {i.label}
            {i.note && <span className="block text-[11px] text-slate-400">{i.note}</span>}
          </div>
          <div
            role="tooltip"
            className="pointer-events-none absolute left-1/2 top-0 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg group-first:left-0 group-first:translate-x-0 group-last:left-auto group-last:right-0 group-last:translate-x-0 group-hover:block group-focus-visible:block"
          >
            <p className="font-bold text-slate-900">{i.full}</p>
            <p className="text-slate-500">{i.hint}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
