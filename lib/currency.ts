export const formatMoneyInput = (raw: string) => {
  const digits = raw.replace(/\D/g, "");
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
};

export const parseMoneyInput = (masked: string) =>
  Number(masked.replace(/\s/g, "")) || 0;

export const formatUzs = (value: number) =>
  `${Math.round(value).toLocaleString("ru-RU")} сум`;

export const formatUzsPerM2 = (value: number) =>
  `${Math.round(value).toLocaleString("ru-RU")} сум/м²`;

/** Default label shown when a developer hasn't set a price. */
export const NEGOTIABLE_PRICE_LABEL = "Цена договорная";

/** Price per m² or a "negotiable" label when the price is not set (null/0). */
export const formatUzsPerM2OrNegotiable = (
  value: number | null | undefined,
  negotiableLabel: string = NEGOTIABLE_PRICE_LABEL,
) => (value && value > 0 ? formatUzsPerM2(value) : negotiableLabel);

/** Total price or a "negotiable" label when the price is not set (null/0). */
export const formatUzsOrNegotiable = (
  value: number | null | undefined,
  negotiableLabel: string = NEGOTIABLE_PRICE_LABEL,
) => (value && value > 0 ? formatUzs(value) : negotiableLabel);

// ── Суммы в валюте договора (UZS / USD) ──────────────────────────────────────

export type MoneyCurrency = "UZS" | "USD";

/** Знаков после запятой для валюты: сумы целые, доллары до центов. */
export const currencyDecimals = (currency: MoneyCurrency) =>
  currency === "USD" ? 2 : 0;

export const CURRENCY_SHORT: Record<MoneyCurrency, string> = {
  UZS: "сум",
  USD: "$",
};

/**
 * Маска ввода суммы: пробелы между тысячами и, если decimals > 0,
 * дробная часть через запятую (принимает и точку).
 */
export function formatAmountInput(raw: string, decimals = 0): string {
  const cleaned = raw.replace(/[^\d.,]/g, "").replace(/,/g, ".");
  const [intRaw = "", ...rest] = cleaned.split(".");
  const intDigits = intRaw.replace(/^0+(?=\d)/, "");
  const int = intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  if (decimals === 0 || rest.length === 0) return int;
  const frac = rest.join("").slice(0, decimals);
  return `${int || "0"},${frac}`;
}

/** Обратное к formatAmountInput: "12 345,67" → 12345.67. */
export function parseAmountInput(masked: string): number {
  const n = Number(masked.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

/** Округление до знаков валюты. */
export function roundTo(value: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

/** "1 250 000 сум" или "12 500,5 $". */
export function formatMoney(
  value: number,
  currency: MoneyCurrency = "UZS",
): string {
  if (currency === "USD") {
    return `${value.toLocaleString("ru-RU", { maximumFractionDigits: 2 })} $`;
  }
  return formatUzs(value);
}

/**
 * Раскладка остатка на равные платежи, как на сервере (splitEven):
 * все месяцы одинаковые, копейки/сумы от округления — в последний.
 */
export function splitEvenPreview(
  remainder: number,
  months: number,
  decimals: number,
): { regular: number; last: number } {
  const f = 10 ** decimals;
  const total = Math.round(remainder * f);
  const n = Math.max(1, months);
  const base = Math.floor(total / n);
  return { regular: base / f, last: (total - base * (n - 1)) / f };
}
