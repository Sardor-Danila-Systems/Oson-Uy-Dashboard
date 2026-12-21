/** Цифры телефона: 998 + 9 цифр (макс. 12). */
export function phoneDigitsOnly(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 12);
}

/**
 * Маска ввода под UZ: +998 XX XXX XX XX (для отправки в API — phoneDigitsOnly).
 */
export function formatPhoneInput(raw: string): string {
  let d = phoneDigitsOnly(raw);
  if (!d) return "";
  if (!d.startsWith("998")) {
    d = ("998" + d).slice(0, 12);
  } else {
    d = d.slice(0, 12);
  }
  const n = d.slice(3, 12);
  if (n.length === 0) return "+998 ";
  const a = n.slice(0, 2);
  const b = n.slice(2, 5);
  const c = n.slice(5, 7);
  const e = n.slice(7, 9);
  let out = `+998 ${a}`;
  if (b) out += ` ${b}`;
  if (c) out += ` ${c}`;
  if (e) out += ` ${e}`;
  return out;
}

export function formatPhoneNumber(phone: string): string {
  const cleaned = phone.replace(/\D/g, "");

  if (cleaned.length === 12 && cleaned.startsWith("998")) {
    return `+998 (${cleaned.slice(3, 5)}) ${cleaned.slice(5, 8)}-${cleaned.slice(8, 10)}-${cleaned.slice(10, 12)}`;
  }
  if (cleaned.length === 9) {
    return `+998 (${cleaned.slice(0, 2)}) ${cleaned.slice(2, 5)}-${cleaned.slice(5, 7)}-${cleaned.slice(7, 9)}`;
  }

  return phone;
}

// ── Даты и крупные суммы на языке кабинета ───────────────────────────────────
// В Chrome нет узбекских названий месяцев (Intl отдаёт «M12»), поэтому свои.

const UZ_MONTHS = [
  "yanvar", "fevral", "mart", "aprel", "may", "iyun",
  "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr",
];
const UZ_WEEKDAYS = [
  "yakshanba", "dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba",
];

type DateStyle = "month" | "monthShort" | "monthYear" | "dayMonth" | "weekday";

const RU_DATE: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  month: { month: "long" },
  monthShort: { month: "short" },
  monthYear: { month: "long", year: "numeric" },
  dayMonth: { day: "numeric", month: "long" },
  weekday: { weekday: "long", day: "numeric", month: "long" },
};

/** Дата YYYY-MM-DD словами: «декабрь», «21 декабря» / «dekabr», «21-dekabr». */
export function formatDateWords(isoDay: string, style: DateStyle, locale: string): string {
  const d = new Date(isoDay);
  if (locale !== "uz") {
    const text = d.toLocaleDateString("ru-RU", { timeZone: "UTC", ...RU_DATE[style] });
    return style === "monthShort" ? text.replace(".", "") : text;
  }
  const month = UZ_MONTHS[d.getUTCMonth()];
  const dayMonth = `${d.getUTCDate()}-${month}`;
  switch (style) {
    case "month":
      return month;
    case "monthShort":
      // iyun и iyul по трём буквам не различить
      return month.length <= 4 ? month : month.slice(0, 3);
    case "monthYear":
      return `${month} ${d.getUTCFullYear()}`;
    case "dayMonth":
      return dayMonth;
    case "weekday":
      return `${UZ_WEEKDAYS[d.getUTCDay()]}, ${dayMonth}`;
  }
}

/** Крупная сумма коротко: «4,1 млрд», «350 млн» / «4,1 mlrd», «350 mln». */
export function formatCompact(value: number, locale: string): string {
  const units: [number, string, string][] = [
    [1e9, "млрд", "mlrd"],
    [1e6, "млн", "mln"],
  ];
  // порог с запасом на округление: 999,96 млн показываем как 1 млрд
  const unit = units.find(([size]) => Math.abs(value) >= size * 0.99995);
  const num = (v: number) => v.toLocaleString("ru-RU", { maximumFractionDigits: 1 });
  return unit ? `${num(value / unit[0])} ${locale === "uz" ? unit[2] : unit[1]}` : num(value);
}

/** Сегодня по местному времени, YYYY-MM-DD. */
export function todayIso(): string {
  const d = new Date();
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())).toISOString().slice(0, 10);
}
