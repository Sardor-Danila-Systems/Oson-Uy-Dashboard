import { apiFetch, API_URL, getToken } from "./api";

// ── Types ─────────────────────────────────────────────────────────────────────

export type ApartmentStatus =
  | "AVAILABLE"
  | "RESERVED"
  | "SOLD"
  | "INSTALLMENT"
  | "MORTGAGE"
  | "UNAVAILABLE";

export type ContractStatus = "ACTIVE" | "BOOKED" | "COMPLETED" | "CANCELED";
export type PaymentMethod = "CASH" | "INSTALLMENT" | "MORTGAGE" | "FULL";
export type RenovationState =
  | "WITHOUT_RENOVATION"
  | "WITH_RENOVATION"
  | "DESIGNER_RENOVATION";
export type ApartmentClass = "ECONOMY" | "COMFORT" | "BUSINESS" | "PREMIUM";
export type CustomerPaymentType =
  | "DEPOSIT"
  | "INSTALLMENT"
  | "FULL"
  | "OTHER"
  /** Пополнение баланса клиента (аванс или переплата). */
  | "BALANCE";
export type Currency = "UZS" | "USD";
export type CustomerType = "INDIVIDUAL" | "LEGAL";
/** Кассы, куда приходят деньги. */
export type PayMethod = "CASH" | "TERMINAL" | "P2P" | "BANK";
/** Способ оплаты по договору: касса или списание с баланса клиента. */
export type PaymentChannel = PayMethod | "BALANCE";
/** Остаток на балансе клиента по валютам. */
export type CurrencyBalance = Record<Currency, number>;

export const PAY_METHOD_LABEL: Record<PaymentChannel, string> = {
  CASH: "Наличные",
  TERMINAL: "Терминал",
  P2P: "Карта / P2P",
  BANK: "Банк",
  BALANCE: "С баланса",
};
export const PAY_METHOD_STYLE: Record<PaymentChannel, string> = {
  CASH: "bg-emerald-600",
  TERMINAL: "bg-violet-600",
  P2P: "bg-blue-600",
  BANK: "bg-orange-500",
  BALANCE: "bg-slate-500",
};

export interface Apartment {
  id: number;
  number: string;
  floor: number;
  sectionKey: string;
  rooms: number;
  areaSqm: number;
  priceUzs: number | null;
  pricePerM2Uzs: number | null;
  status: ApartmentStatus;
  renovationState: RenovationState;
  apartmentClass: ApartmentClass;
  layoutImageUrl: string | null;
  model3dUrl: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: number;
  type?: CustomerType;
  name: string;
  phone: string;
  /** Дополнительные телефоны (только цифры, 998XXXXXXXXX). */
  extraPhones?: string[];
  passportSeries: string | null;
  passportNumber: string | null;
  passportIssuedBy: string | null;
  passportIssuedAt: string | null;
  passportExpiresAt?: string | null;
  pinfl: string | null;
  birthDate: string | null;
  address: string | null;
  city: string | null;
  region: string | null;
  email: string | null;
  /** Юр. лицо: ИНН, директор, банковские реквизиты. */
  inn?: string | null;
  directorName?: string | null;
  bankName?: string | null;
  bankMfo?: string | null;
  bankAccount?: string | null;
  accessCode: string;
  /** Квартира, к которой привязан покупатель (если есть). */
  apartmentId?: number | null;
}

/** Поля карточки клиента, которые принимает API (create/update). */
export interface CustomerProfileInput {
  type?: CustomerType;
  extraPhones?: string[];
  passportSeries?: string | null;
  passportNumber?: string | null;
  passportIssuedBy?: string | null;
  passportIssuedAt?: string | null;
  passportExpiresAt?: string | null;
  pinfl?: string | null;
  birthDate?: string | null;
  address?: string | null;
  city?: string | null;
  region?: string | null;
  email?: string | null;
  inn?: string | null;
  directorName?: string | null;
  bankName?: string | null;
  bankMfo?: string | null;
  bankAccount?: string | null;
}

export interface PaymentScheduleItem {
  id: number;
  dueDate: string;
  amountUzs: string;
  /** Сумма в валюте договора. */
  amount?: number;
  /** Сколько уже покрыто платежами (FIFO), в валюте договора. */
  paidAmount?: number;
  isPaid: boolean;
  paidAt: string | null;
  sortOrder: number;
}

export interface ContractPayment {
  id: number;
  amountUzs: string;
  /** Сумма и валюта, в которых клиент платил. */
  currency?: Currency;
  amount?: number;
  exchangeRate?: number | null;
  /** Сколько зачтено в договор (в валюте договора). */
  contractAmount?: number;
  /** Часть платежа сверх остатка, ушедшая на баланс клиента. */
  overpayments?: { id: number; amount: number; currency: Currency }[];
  paidAt: string;
  type: CustomerPaymentType;
  method?: PaymentChannel;
  comment: string | null;
  receiptUrl: string | null;
  createdAt: string;
}

export interface ContractApartment {
  id: number;
  number: string;
  floor: number;
  sectionKey: string;
  rooms: number;
  areaSqm: number;
  priceUzs: number | null;
  pricePerM2Uzs: number | null;
  renovationState: RenovationState;
  layoutImageUrl: string | null;
  status: ApartmentStatus;
  project: { id: number; name: string };
}

export interface Contract {
  id: number;
  number: string;
  status: ContractStatus;
  paymentMethod: PaymentMethod;
  totalPriceUzs: string;
  discountPercent: number;
  firstPaymentUzs: string;
  termMonths: number;
  paymentDay: number | null;
  monthlyAmountUzs: string | null;
  /** Валюта договора и суммы в ней (для UZS совпадают с *Uzs). */
  currency?: Currency;
  exchangeRate?: number | null;
  totalAmount?: number;
  firstPaymentAmount?: number;
  monthlyAmount?: number | null;
  discountAmount?: number;
  pricePerM2?: number | null;
  /** Пени по договору; null — берутся настройки проекта. */
  penaltyRatePerDay?: number | null;
  penaltyGraceDays?: number | null;
  penaltyMaxPercent?: number | null;
  contractDate: string;
  notes: string | null;
  paidUzs: string;
  remainingUzs: string;
  debtUzs?: string;
  /** Оплачено / остаток / просрочка в валюте договора. */
  paidAmount?: number;
  remainingAmount?: number;
  overdueAmount?: number;
  overdueUzs?: string;
  overdueDays?: number;
  overdueSince?: string | null;
  /** Баланс клиента (только в карточке договора). */
  customerBalance?: CurrencyBalance;
  apartment: ContractApartment;
  customer: Customer;
  manager: { id: number; name: string; phone: string | null } | null;
  broker: { id: number; name: string; phone: string | null } | null;
  payments: ContractPayment[];
  paymentSchedule: PaymentScheduleItem[];
}

export type ContractListItem = Omit<
  Contract,
  "paymentSchedule" | "debtUzs" | "customerBalance"
>;

export interface AddPaymentBody {
  /** Сумма в валюте платежа. */
  amount: number;
  currency?: Currency;
  /** Сумов за 1 USD; по умолчанию — курс компании или ЦБ. */
  exchangeRate?: number;
  paidAt: string;
  type?: CustomerPaymentType;
  method?: PaymentChannel;
  /** Сумма сверх остатка: на баланс клиента (по умолчанию) или ошибка. */
  overpayment?: "BALANCE" | "REJECT";
  comment?: string;
  receiptUrl?: string;
}

export interface ContractListResponse {
  items: ContractListItem[];
  total: number;
  page: number;
  limit: number;
}

export interface ProjectStats {
  totalSalesUzs: string;
  totalCollectedUzs: string;
  totalDebtUzs: string;
  /** Просрочено по графику (в сумах). */
  totalOverdueUzs?: string;
  contractsCount: number;
  apartmentsByStatus: Partial<Record<ApartmentStatus, number>>;
  salesByManager: {
    managerId: number;
    name: string;
    count: number;
    totalUzs: string;
  }[];
  monthlySales?: { month: string; count: number; sumUzs: string }[];
  paymentMethods?: Record<string, string>;
}

export interface ForecastItem {
  month: string;
  amountUzs: string;
}

// ── Contracts ─────────────────────────────────────────────────────────────────

export const contractsApi = {
  list: (projectId: number, params?: Record<string, string>) => {
    const qs = params ? "?" + new URLSearchParams(params).toString() : "";
    return apiFetch<ContractListResponse>(
      `/projects/${projectId}/contracts${qs}`,
    );
  },

  findOne: (projectId: number, id: number) =>
    apiFetch<Contract>(`/projects/${projectId}/contracts/${id}`),

  create: (projectId: number, body: object) =>
    apiFetch<Contract>(`/projects/${projectId}/contracts`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  update: (projectId: number, id: number, body: object) =>
    apiFetch<Contract>(`/projects/${projectId}/contracts/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  remove: (projectId: number, id: number) =>
    apiFetch<void>(`/projects/${projectId}/contracts/${id}`, {
      method: "DELETE",
    }),

  addPayment: (projectId: number, contractId: number, body: AddPaymentBody | object) =>
    apiFetch<Contract>(
      `/projects/${projectId}/contracts/${contractId}/payments`,
      { method: "POST", body: JSON.stringify(body) },
    ),

  updatePayment: (
    projectId: number,
    contractId: number,
    paymentId: number,
    /** amount — в валюте платежа; amountUzs — устаревшее поле (для платежей в сумах). */
    body: {
      amount?: number;
      exchangeRate?: number;
      amountUzs?: number;
      paidAt?: string;
      method?: PaymentChannel;
      comment?: string | null;
    },
  ) =>
    apiFetch<Contract>(
      `/projects/${projectId}/contracts/${contractId}/payments/${paymentId}`,
      { method: "PATCH", body: JSON.stringify(body) },
    ),

  updateScheduleItem: (
    projectId: number,
    contractId: number,
    itemId: number,
    /** amount — в валюте договора; amountUzs — устаревшее поле. */
    body: { amount?: number; amountUzs?: number; dueDate?: string },
  ) =>
    apiFetch<Contract>(
      `/projects/${projectId}/contracts/${contractId}/schedule/${itemId}`,
      { method: "PATCH", body: JSON.stringify(body) },
    ),

  removePayment: (
    projectId: number,
    contractId: number,
    paymentId: number,
  ) =>
    apiFetch<Contract>(
      `/projects/${projectId}/contracts/${contractId}/payments/${paymentId}`,
      { method: "DELETE" },
    ),

  cancelWithRefund: (
    projectId: number,
    contractId: number,
    /** refund — в валюте currency; method BALANCE — вернуть на баланс клиента. */
    body: {
      refund?: number;
      currency?: Currency;
      exchangeRate?: number;
      refundUzs?: number;
      method?: PaymentChannel;
      reason?: string;
    },
  ) =>
    apiFetch<Contract>(
      `/projects/${projectId}/contracts/${contractId}/cancel`,
      { method: "POST", body: JSON.stringify(body) },
    ),

  stats: (projectId: number) =>
    apiFetch<ProjectStats>(`/projects/${projectId}/contracts/stats`),

  forecast: (projectId: number, months = 6) =>
    apiFetch<ForecastItem[]>(
      `/projects/${projectId}/contracts/forecast?months=${months}`,
    ),

  downloadUrl: (
    projectId: number,
    contractId: number,
    type: "contract" | "guarantee-letter" | "payment-schedule",
    lang: "uz" | "uz_cyrillic" | "ru" = "uz",
  ) => {
    const base =
      process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002";
    return `${base}/projects/${projectId}/contracts/${contractId}/documents/${type}?lang=${lang}`;
  },
};

// ── CRM settings (нумерация договоров, валюта, пени, бронь) ─────────────────────

export interface CrmSettings {
  projectId: number;
  contractNumberPrefix: string | null;
  contractNumberNext: number;
  contractNumberPad: number;
  defaultCurrency: Currency;
  usdRate: number | null;
  penaltyRatePerDay: number | null;
  penaltyGraceDays: number;
  penaltyMaxPercent: number | null;
  bookingDefaultDays: number;
  /** Префикс с учётом значения по умолчанию (первые буквы названия проекта). */
  effectivePrefix: string;
  /** Номер, который получит следующий договор. */
  nextContractNumber: string;
}

export type CrmSettingsUpdate = Partial<
  Pick<
    CrmSettings,
    | "contractNumberPrefix"
    | "contractNumberNext"
    | "contractNumberPad"
    | "defaultCurrency"
    | "usdRate"
    | "penaltyRatePerDay"
    | "penaltyGraceDays"
    | "penaltyMaxPercent"
    | "bookingDefaultDays"
  >
>;

export const crmSettingsApi = {
  get: (projectId: number) =>
    apiFetch<CrmSettings>(`/projects/${projectId}/crm-settings`),

  update: (projectId: number, body: CrmSettingsUpdate) =>
    apiFetch<CrmSettings>(`/projects/${projectId}/crm-settings`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  /** Курс ЦБ Узбекистана (сумов за 1 USD) на дату; rate=null, если ЦБ недоступен. */
  usdRate: (projectId: number, date?: string) =>
    apiFetch<{ rate: number | null; date: string | null; source: string | null }>(
      `/projects/${projectId}/crm-settings/usd-rate${date ? `?date=${encodeURIComponent(date)}` : ""}`,
    ),
};

// ── Document download (authenticated) ───────────────────────────────────────────

export type DocType = "contract" | "guarantee-letter" | "payment-schedule";
export type DocLang = "uz" | "uz_cyrillic" | "ru";

/**
 * Downloads a generated contract document with the auth header and triggers
 * a browser download. Throws a readable error if the template is missing.
 */
export async function downloadContractDocument(
  projectId: number,
  contractId: number,
  type: DocType,
  lang: DocLang = "uz",
  fileLabel?: string,
): Promise<void> {
  const url = contractsApi.downloadUrl(projectId, contractId, type, lang);
  const token = getToken();
  const res = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    let msg = `Ошибка загрузки документа (${res.status})`;
    try {
      const j = (await res.json()) as { message?: string };
      if (j?.message) msg = j.message;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  const blob = await res.blob();
  const contentType = res.headers.get("content-type") ?? "";
  const ext = contentType.includes("pdf")
    ? ".pdf"
    : contentType.includes("word") || contentType.includes("openxmlformats")
      ? ".docx"
      : ".docx";
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = blobUrl;
  a.download = `${fileLabel ?? type}_${contractId}${ext}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
}

// ── Contract document templates ─────────────────────────────────────────────────

export type TemplateType = "CONTRACT" | "GUARANTEE_LETTER" | "PAYMENT_SCHEDULE";

export interface ContractTemplate {
  id: number;
  projectId: number | null;
  name: string;
  type: TemplateType;
  language: string;
  templateUrl: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TemplateVariable {
  key: string;
  label: string;
}

export const templatesApi = {
  list: (projectId: number) =>
    apiFetch<ContractTemplate[]>(`/projects/${projectId}/contract-templates`),

  variables: (projectId: number) =>
    apiFetch<TemplateVariable[]>(
      `/projects/${projectId}/contract-templates/variables`,
    ),

  upload: async (
    projectId: number,
    file: File,
    meta: { name?: string; type: TemplateType; language: string; isDefault?: boolean },
  ): Promise<ContractTemplate> => {
    const form = new FormData();
    form.append("file", file);
    if (meta.name) form.append("name", meta.name);
    form.append("type", meta.type);
    form.append("language", meta.language);
    form.append("isDefault", String(meta.isDefault ?? false));
    const token = getToken();
    const res = await fetch(
      `${API_URL}/projects/${projectId}/contract-templates`,
      {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      },
    );
    if (!res.ok) {
      let msg = `Ошибка загрузки шаблона (${res.status})`;
      try {
        const j = (await res.json()) as { message?: string | string[] };
        if (typeof j.message === "string") msg = j.message;
        else if (Array.isArray(j.message)) msg = j.message.join(", ");
      } catch {
        /* ignore */
      }
      throw new Error(msg);
    }
    return (await res.json()) as ContractTemplate;
  },

  remove: (projectId: number, id: number) =>
    apiFetch<{ ok: boolean }>(
      `/projects/${projectId}/contract-templates/${id}`,
      { method: "DELETE" },
    ),
};

// ── 3D scenes (Osonly 3D) ───────────────────────────────────────────────────────

export type Asset3DStatus = "UPLOADED" | "PROCESSING" | "READY" | "FAILED";
export type Asset3DKind = "EXTERIOR" | "INTERIOR" | "SITE" | "TILESET";

export interface Scene3DAsset {
  id: number;
  kind: Asset3DKind;
  format: string;
  status: Asset3DStatus;
  rawUrl: string;
  optimizedUrl: string | null;
  manifestUrl: string | null;
  sizeBytes: number | null;
  triangles: number | null;
  lodLevels: number;
  error: string | null;
  buildingId: number | null;
  createdAt: string;
}

export interface Scene3DInfo {
  scene: {
    id: number;
    status: "DRAFT" | "PROCESSING" | "READY" | "FAILED";
    version: number;
    publishedAssetId: number | null;
    manifestUrl: string | null;
  } | null;
  assets: Scene3DAsset[];
  mappedCount: number;
  totalApartments: number;
}

export interface Scene3DMappingApt {
  id: number;
  number: string;
  sectionKey: string;
  floor: number;
  rooms: number;
  status: string;
  meshNode: string | null;
  meshMapped: boolean;
}

export interface Scene3DMapping {
  nodes: { node: string; kind: string; ref?: string }[];
  unmappedNodes: { node: string; kind: string; ref?: string }[];
  apartments: Scene3DMappingApt[];
}

export const scenes3dApi = {
  info: (projectId: number) =>
    apiFetch<Scene3DInfo>(`/projects/${projectId}/scene/assets`),

  upload: async (
    projectId: number,
    file: File,
    meta: { kind?: Asset3DKind; buildingKey?: string; format?: string },
  ): Promise<Scene3DAsset> => {
    const form = new FormData();
    form.append("file", file);
    if (meta.kind) form.append("kind", meta.kind);
    if (meta.buildingKey) form.append("buildingKey", meta.buildingKey);
    if (meta.format) form.append("format", meta.format);
    const token = getToken();
    const res = await fetch(`${API_URL}/projects/${projectId}/scene/assets`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: form,
    });
    if (!res.ok) {
      let msg = `Ошибка загрузки модели (${res.status})`;
      try {
        const j = (await res.json()) as { message?: string | string[] };
        if (typeof j.message === "string") msg = j.message;
        else if (Array.isArray(j.message)) msg = j.message.join(", ");
      } catch {
        /* ignore */
      }
      throw new Error(msg);
    }
    return (await res.json()) as Scene3DAsset;
  },

  process: (projectId: number, assetId: number) =>
    apiFetch<{ ok: boolean; status: string }>(
      `/projects/${projectId}/scene/assets/${assetId}/process`,
      { method: "POST", body: "{}" },
    ),

  removeAsset: (projectId: number, assetId: number) =>
    apiFetch<{ ok: boolean }>(
      `/projects/${projectId}/scene/assets/${assetId}`,
      { method: "DELETE" },
    ),

  mapping: (projectId: number) =>
    apiFetch<Scene3DMapping>(`/projects/${projectId}/scene/mapping`),

  map: (projectId: number, apartmentId: number, meshNode: string | null) =>
    apiFetch<{ id: number; meshNode: string | null; meshMapped: boolean }>(
      `/projects/${projectId}/scene/map`,
      { method: "POST", body: JSON.stringify({ apartmentId, meshNode }) },
    ),

  autoMap: (projectId: number) =>
    apiFetch<{ mapped: number; total: number }>(
      `/projects/${projectId}/scene/auto-map`,
      { method: "POST", body: "{}" },
    ),

  publish: (projectId: number, assetId: number) =>
    apiFetch<{ id: number; status: string; version: number }>(
      `/projects/${projectId}/scene/publish`,
      { method: "POST", body: JSON.stringify({ assetId }) },
    ),
};

// ── Finance (кассы, расходы, должники, аудит) ──────────────────────────────────

export interface KassaSummary {
  kassa: Record<PayMethod, { income: string; expense: string; balance: string }>;
  totalIncome: string;
  totalExpense: string;
  profit: string;
}

export interface ExpenseRow {
  id: number;
  title: string;
  category: string;
  amountUzs: number;
  method: PayMethod;
  spentAt: string;
  comment: string | null;
}

export interface IncomeRow {
  id: number;
  amountUzs: number;
  currency?: Currency;
  amount?: number;
  exchangeRate?: number | null;
  paidAt: string;
  /** BALANCE — оплата с баланса клиента (в кассу не поступала). */
  method: PaymentChannel;
  type: string;
  comment: string | null;
  customer: { id: number; name: string } | null;
  contract: { id: number; number: string } | null;
}

export interface DebtorsResponse {
  buckets: { d30: string; d60: string; d90: string; d90p: string };
  totalDebt: string;
  count: number;
  rows: {
    contractId: number;
    number: string;
    customer: { id: number; name: string; phone: string };
    apartment: string;
    debtUzs: string;
    overdueDays: number;
    paidUzs: string;
    totalUzs: string;
    /** Валюта договора и суммы в ней. */
    currency?: Currency;
    overdueAmount?: number;
    remainingAmount?: number;
  }[];
}

export interface AuditRow {
  id: number;
  entity: string;
  entityId: number;
  action: string;
  summary: string;
  createdAt: string;
  developer: { id: number; name: string } | null;
}

export const financeApi = {
  summary: (projectId: number) =>
    apiFetch<KassaSummary>(`/projects/${projectId}/finance/summary`),
  income: (projectId: number) =>
    apiFetch<IncomeRow[]>(`/projects/${projectId}/finance/income`),
  expenses: (projectId: number) =>
    apiFetch<ExpenseRow[]>(`/projects/${projectId}/finance/expenses`),
  addExpense: (projectId: number, body: object) =>
    apiFetch<ExpenseRow>(`/projects/${projectId}/finance/expenses`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  removeExpense: (projectId: number, id: number) =>
    apiFetch<{ ok: boolean }>(`/projects/${projectId}/finance/expenses/${id}`, {
      method: "DELETE",
    }),
  transfer: (projectId: number, body: object) =>
    apiFetch<object>(`/projects/${projectId}/finance/transfers`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  debtors: (projectId: number) =>
    apiFetch<DebtorsResponse>(`/projects/${projectId}/finance/debtors`),
  audit: (projectId: number) =>
    apiFetch<AuditRow[]>(`/projects/${projectId}/finance/audit`),
};

// ── Members (роли, команда, права) ─────────────────────────────────────────────

export type MemberRole = "OWNER" | "ADMIN" | "MANAGER" | "SALES";
export type PermKey =
  | "chessboard"
  | "customers"
  | "contracts"
  | "payments"
  | "finance"
  | "reports"
  | "scene3d"
  | "team";
export type PermMap = Record<PermKey, boolean>;

export interface MemberMe {
  memberId: number;
  role: MemberRole;
  roleLabel: string;
  permissions: PermMap;
}
export interface TeamMember {
  id: number;
  role: MemberRole;
  roleLabel: string;
  permissions: PermMap;
  hasOverrides: boolean;
  isYou: boolean;
  createdAt: string;
  developer: { id: number; name: string; email: string | null; phone: string | null };
}
export interface MembersCatalog {
  permissions: { key: PermKey; label: string }[];
  roles: { role: MemberRole; label: string; defaults: PermMap }[];
}

export const membersApi = {
  me: (projectId: number) =>
    apiFetch<MemberMe>(`/projects/${projectId}/members/me`),
  catalog: (projectId: number) =>
    apiFetch<MembersCatalog>(`/projects/${projectId}/members/catalog`),
  list: (projectId: number) =>
    apiFetch<TeamMember[]>(`/projects/${projectId}/members`),
  invite: (
    projectId: number,
    body: { name?: string; email: string; role: MemberRole; password?: string },
  ) =>
    apiFetch<{
      id: number;
      role: MemberRole;
      roleLabel: string;
      developer: { id: number; name: string; email: string | null };
      tempPassword: string | null;
    }>(`/projects/${projectId}/members`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateRole: (projectId: number, memberId: number, role: MemberRole) =>
    apiFetch<{ ok: boolean }>(
      `/projects/${projectId}/members/${memberId}/role`,
      { method: "PATCH", body: JSON.stringify({ role }) },
    ),
  updatePermissions: (projectId: number, memberId: number, permissions: PermMap) =>
    apiFetch<{ ok: boolean }>(
      `/projects/${projectId}/members/${memberId}/permissions`,
      { method: "PATCH", body: JSON.stringify({ permissions }) },
    ),
  remove: (projectId: number, memberId: number) =>
    apiFetch<{ ok: boolean }>(`/projects/${projectId}/members/${memberId}`, {
      method: "DELETE",
    }),
};

// ── Apartments ────────────────────────────────────────────────────────────────

export const apartmentsApi = {
  list: (projectId: number, params?: Record<string, string>) => {
    const qs = params ? "?" + new URLSearchParams(params).toString() : "";
    return apiFetch<{ items: Apartment[]; total: number }>(
      `/projects/${projectId}/apartments${qs}`,
    );
  },

  findOne: (projectId: number, id: number) =>
    apiFetch<Apartment>(`/projects/${projectId}/apartments/${id}`),

  update: (projectId: number, id: number, body: object) =>
    apiFetch<Apartment>(`/projects/${projectId}/apartments/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
};

// ── Customers ─────────────────────────────────────────────────────────────────

export const customersApi = {
  list: (projectId: number, params?: Record<string, string>) => {
    const qs = params ? "?" + new URLSearchParams(params).toString() : "";
    return apiFetch<{ items: Customer[]; total: number }>(
      `/projects/${projectId}/customers${qs}`,
    );
  },

  create: (projectId: number, body: object) =>
    apiFetch<Customer>(`/projects/${projectId}/customers`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  get: (projectId: number, id: number) =>
    apiFetch<Customer>(`/projects/${projectId}/customers/${id}`),

  update: (projectId: number, id: number, body: object) =>
    apiFetch<Customer>(`/projects/${projectId}/customers/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  balance: (projectId: number, id: number) =>
    apiFetch<CustomerBalanceResponse>(
      `/projects/${projectId}/customers/${id}/balance`,
    ),

  topUpBalance: (projectId: number, id: number, body: BalanceTopUpBody) =>
    apiFetch<CustomerBalanceResponse>(
      `/projects/${projectId}/customers/${id}/balance`,
      { method: "POST", body: JSON.stringify(body) },
    ),
};

export interface CustomerBalanceEntry {
  id: number;
  type: CustomerPaymentType;
  method: PaymentChannel;
  currency: Currency;
  amount: number;
  amountUzs: number;
  exchangeRate: number | null;
  paidAt: string;
  comment: string | null;
  /** Платёж по договору, переплата которого ушла на баланс. */
  balanceSourceId: number | null;
  contract: { id: number; number: string } | null;
  /** Изменение баланса: + пополнение, − списание. */
  delta: number;
}

export interface CustomerBalanceResponse {
  balance: CurrencyBalance;
  entries: CustomerBalanceEntry[];
}

export interface BalanceTopUpBody {
  amount: number;
  currency: Currency;
  exchangeRate?: number;
  method: PayMethod;
  paidAt: string;
  comment?: string;
}

// ── Сквозные разделы по всем проектам (/crm/...) ─────────────────────────────

export interface CrmProject {
  id: number;
  name: string;
  permissions: PermMap;
}

export interface CrmContractRow {
  id: number;
  projectId: number;
  project: { id: number; name: string };
  number: string;
  status: ContractStatus;
  paymentMethod: PaymentMethod;
  currency: Currency;
  exchangeRate: number | null;
  totalAmount: number;
  totalPriceUzs: number;
  firstPaymentAmount: number;
  monthlyAmount: number | null;
  termMonths: number;
  contractDate: string;
  customer: { id: number; name: string; phone: string; type?: CustomerType };
  apartment: { id: number; number: string; floor: number; sectionKey: string | null };
  manager: { id: number; name: string } | null;
  paidAmount: number;
  remainingAmount: number;
  overdueAmount: number;
  overdueSince: string | null;
  overdueDays: number;
  paidUzs: number;
  remainingUzs: number;
  overdueUzs: number;
}

interface CurrencyTotals {
  count: number;
  total: number;
  paid: number;
  remaining: number;
  overdue: number;
}

export interface CrmContractsResponse {
  items: CrmContractRow[];
  total: number;
  page: number;
  limit: number;
  summary: {
    count: number;
    overdueCount: number;
    totalUzs: number;
    paidUzs: number;
    remainingUzs: number;
    overdueUzs: number;
    byCurrency: Record<Currency, CurrencyTotals>;
  };
}

export interface CrmPaymentRow {
  id: number;
  paidAt: string;
  currency: Currency;
  amount: number;
  exchangeRate: number | null;
  amountUzs: number;
  contractAmount: number;
  method: PaymentChannel;
  type: CustomerPaymentType;
  comment: string | null;
  balanceSourceId: number | null;
  customer: { id: number; name: string; phone: string; projectId: number };
  contract: { id: number; number: string; currency: Currency } | null;
  project: { id: number; name: string };
}

export interface CrmPaymentsResponse {
  items: CrmPaymentRow[];
  total: number;
  page: number;
  limit: number;
  summary: {
    count: number;
    receivedUzs: number;
    receivedByCurrency: CurrencyBalance;
    byMethod: Record<PaymentChannel, { sumUzs: number; count: number }>;
  };
}

export interface CrmOverdueItem {
  /** null — недоплата первоначального взноса. */
  id: number | null;
  dueDate: string;
  amount: number;
  paidAmount: number;
  left: number;
  leftUzs: number;
  days: number;
}

export interface CrmDebtorRow {
  contractId: number;
  number: string;
  project: { id: number; name: string };
  customer: { id: number; name: string; phone: string; extraPhones?: string[] };
  apartment: { number: string; sectionKey: string | null; floor: number };
  manager: { id: number; name: string } | null;
  currency: Currency;
  exchangeRate: number | null;
  totalAmount: number;
  totalUzs: number;
  paidAmount: number;
  paidUzs: number;
  remainingAmount: number;
  overdueAmount: number;
  overdueUzs: number;
  overdueDays: number;
  overdueSince: string | null;
  lastPaymentAt: string | null;
  nextDue: { dueDate: string; left: number } | null;
  overdueItems: CrmOverdueItem[];
}

export interface CrmDebtorsResponse {
  buckets: { d30: number; d60: number; d90: number; d90p: number };
  totalUzs: number;
  byCurrency: CurrencyBalance;
  count: number;
  rows: CrmDebtorRow[];
}

const qs = (params: Record<string, string | number | boolean | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === "" || v === false) continue;
    p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : "";
};

export type CrmQuery = Record<string, string | number | boolean | undefined>;

export const crmApi = {
  projects: () => apiFetch<CrmProject[]>("/crm/projects"),
  contracts: (q: CrmQuery) =>
    apiFetch<CrmContractsResponse>(`/crm/contracts${qs(q)}`),
  payments: (q: CrmQuery) =>
    apiFetch<CrmPaymentsResponse>(`/crm/payments${qs(q)}`),
  debtors: (q: CrmQuery) =>
    apiFetch<CrmDebtorsResponse>(`/crm/debtors${qs(q)}`),
};

// ── Bookings (бронь со сроком) ───────────────────────────────────────────────

export type BookingStatus = "ACTIVE" | "RELEASED" | "EXPIRED" | "CONVERTED";

export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
  ACTIVE: "Действует",
  RELEASED: "Снята",
  EXPIRED: "Истекла",
  CONVERTED: "Оформлен договор",
};

export const BOOKING_STATUS_STYLE: Record<BookingStatus, string> = {
  ACTIVE: "bg-amber-50 text-amber-700 border-amber-200",
  RELEASED: "bg-slate-100 text-slate-600 border-slate-200",
  EXPIRED: "bg-red-50 text-red-600 border-red-200",
  CONVERTED: "bg-emerald-50 text-emerald-700 border-emerald-200",
};

export interface Booking {
  id: number;
  status: BookingStatus;
  days: number;
  expiresAt: string;
  comment: string | null;
  releasedAt: string | null;
  releaseReason: string | null;
  createdAt: string;
  apartment?: {
    id: number;
    number: string;
    sectionKey: string | null;
    floor: number;
    status: string;
  };
  customer: { id: number; name: string; phone: string };
  manager: { id: number; name: string } | null;
  contract: { id: number; number: string } | null;
}

export const bookingsApi = {
  list: (projectId: number, status: "ACTIVE" | "HISTORY" | "ALL" = "ACTIVE") =>
    apiFetch<{ items: Booking[] }>(
      `/projects/${projectId}/bookings?status=${status}`,
    ),

  create: (
    projectId: number,
    body: { apartmentId: number; customerId: number; days?: number; comment?: string },
  ) =>
    apiFetch<Booking>(`/projects/${projectId}/bookings`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  extend: (projectId: number, id: number, days: number) =>
    apiFetch<Booking>(`/projects/${projectId}/bookings/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ days }),
    }),

  release: (projectId: number, id: number, reason?: string) =>
    apiFetch<Booking>(`/projects/${projectId}/bookings/${id}/release`, {
      method: "POST",
      body: JSON.stringify(reason ? { reason } : {}),
    }),
};

/** Сколько осталось до конца брони: «2 дн. 5 ч», «5 ч», «40 мин». */
export function bookingTimeLeft(expiresAt: string, now = Date.now()): string {
  const ms = new Date(expiresAt).getTime() - now;
  if (ms <= 0) return "истекает";
  const h = Math.floor(ms / 3_600_000);
  const d = Math.floor(h / 24);
  if (d > 0) return h % 24 ? `${d} дн. ${h % 24} ч` : `${d} дн.`;
  if (h > 0) return `${h} ч`;
  return `${Math.max(1, Math.floor(ms / 60_000))} мин`;
}
