import type {
  AppSettings,
  CustomerDetail,
  CustomerSummary,
  DashboardSummary,
  InputSource,
  Invoice,
  InvoiceStatusFilter,
  InvoiceSummary,
  PartialSaleOut,
  ReportsResponse,
  SessionInfo,
  Transaction,
  TransactionType,
  VoiceAnswer,
  VoiceParseResponse,
} from "../types/ledger";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

let sessionBootstrapPromise: Promise<SessionInfo | null> | null = null;

async function rawRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    ...init,
  });

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const payload = await response.json();
      if (typeof payload?.detail === "string") {
        detail = payload.detail;
      } else if (Array.isArray(payload?.detail)) {
        detail = payload.detail
          .map((item: { msg?: string }) => item.msg || "")
          .filter(Boolean)
          .join("; ");
      }
    } catch {
      // Keep fallback message
    }
    throw new ApiError(detail, response.status);
  }

  return (await response.json()) as T;
}

export function initSessionOnce(): Promise<SessionInfo | null> {
  if (!sessionBootstrapPromise) {
    sessionBootstrapPromise = rawRequest<SessionInfo>("/api/session").catch(() => null);
  }
  return sessionBootstrapPromise;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (path !== "/api/session" && path !== "/api/health") {
    await initSessionOnce();
  }
  return rawRequest<T>(path, init);
}

export const api = {
  initSession: () => initSessionOnce(),
  health: () =>
    request<{
      status: string;
      database: string;
      storage_backend?: string;
      public_demo_mode?: boolean;
    }>("/api/health"),

  getDashboard: () => request<DashboardSummary>("/api/reports/dashboard"),

  getReports: (startDate?: string, endDate?: string) => {
    const params = new URLSearchParams();
    if (startDate) params.set("start_date", startDate);
    if (endDate) params.set("end_date", endDate);
    const qs = params.toString();
    return request<ReportsResponse>(`/api/reports/summary${qs ? `?${qs}` : ""}`);
  },

  parseVoice: (
    transcript: string,
    language: string,
    inputSource: InputSource,
    options?: { alternatives?: string[]; recognitionConfidence?: number | null }
  ) =>
    request<VoiceParseResponse>("/api/voice/parse", {
      method: "POST",
      body: JSON.stringify({
        transcript,
        language,
        input_source: inputSource,
        alternatives: options?.alternatives || [],
        recognition_confidence: options?.recognitionConfidence ?? null,
      }),
    }),

  askQuery: (question: string, language: string) =>
    request<VoiceAnswer>("/api/voice/query", {
      method: "POST",
      body: JSON.stringify({ question, language }),
    }),

  saveVocabularyCorrection: (
    spokenPhrase: string,
    correctedPhrase: string,
    category: "customer" | "product" | "business_term"
  ) =>
    request<{ id: number; spoken_phrase: string; corrected_phrase: string }>(
      "/api/voice/vocabulary",
      {
        method: "POST",
        body: JSON.stringify({
          spoken_phrase: spokenPhrase,
          corrected_phrase: correctedPhrase,
          category,
        }),
      }
    ),

  listTransactions: (filters?: {
    transaction_type?: string;
    search?: string;
    start_date?: string;
    end_date?: string;
  }) => {
    const params = new URLSearchParams();
    if (filters?.transaction_type && filters.transaction_type !== "all") {
      params.set("transaction_type", filters.transaction_type);
    }
    if (filters?.search) params.set("search", filters.search);
    if (filters?.start_date) params.set("start_date", filters.start_date);
    if (filters?.end_date) params.set("end_date", filters.end_date);
    const qs = params.toString();
    return request<Transaction[]>(`/api/transactions${qs ? `?${qs}` : ""}`);
  },

  createTransaction: (payload: {
    transaction_type: TransactionType;
    amount: number;
    description: string;
    customer_name?: string | null;
    customer_id?: number | null;
    customer_phone?: string | null;
    transaction_date: string;
    raw_transcript?: string | null;
    input_source: InputSource;
    language: string;
    client_request_id: string;
  }) =>
    request<Transaction>("/api/transactions", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  createPartialSale: (payload: {
    total_amount: number;
    received_amount: number;
    description: string;
    customer_name?: string | null;
    customer_id?: number | null;
    customer_phone?: string | null;
    transaction_date: string;
    raw_transcript?: string | null;
    input_source: InputSource;
    language: string;
    client_request_id: string;
  }) =>
    request<PartialSaleOut>("/api/transactions/partial-sale", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updatePartialSaleBatch: (
    batchId: string,
    payload: {
      total_amount: number;
      received_amount: number;
      description: string;
      customer_name?: string | null;
      customer_phone?: string | null;
      transaction_date: string;
    }
  ) =>
    request<PartialSaleOut>(`/api/transactions/partial-sale/${encodeURIComponent(batchId)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  updateTransaction: (
    id: number,
    payload: {
      transaction_type?: TransactionType;
      amount?: number;
      description?: string;
      customer_name?: string | null;
      customer_phone?: string | null;
      clear_customer?: boolean;
      transaction_date?: string;
    }
  ) =>
    request<Transaction>(`/api/transactions/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  deleteTransaction: (id: number, deleteBatch = false) =>
    request<{ status: string; id: number }>(
      `/api/transactions/${id}?confirm=true${deleteBatch ? "&delete_batch=true" : ""}`,
      {
        method: "DELETE",
      }
    ),

  listCustomers: (search?: string) => {
    const qs = search ? `?search=${encodeURIComponent(search)}` : "";
    return request<CustomerSummary[]>(`/api/customers${qs}`);
  },

  getCustomerDetail: (id: number) => request<CustomerDetail>(`/api/customers/${id}`),

  createCustomer: (payload: { name: string; phone?: string; notes?: string }) =>
    request<CustomerSummary>("/api/customers", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateCustomer: (id: number, payload: { name?: string; phone?: string; notes?: string }) =>
    request<CustomerSummary>(`/api/customers/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  addCustomerAlias: (customerId: number, alias: string) =>
    request<{ id: number; customer_id: number; alias: string }>(
      `/api/customers/${customerId}/aliases`,
      {
        method: "POST",
        body: JSON.stringify({ alias }),
      }
    ),

  listInvoices: (search?: string, statusFilter?: InvoiceStatusFilter) => {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (statusFilter) params.set("status", statusFilter);
    const qs = params.toString();
    return request<Invoice[]>(`/api/invoices${qs ? `?${qs}` : ""}`);
  },

  getInvoiceSummary: () => request<InvoiceSummary>("/api/invoices/summary"),

  archiveInvoice: (id: number) =>
    request<Invoice>(`/api/invoices/${id}/archive`, { method: "POST" }),

  restoreInvoice: (id: number) =>
    request<Invoice>(`/api/invoices/${id}/restore`, { method: "POST" }),

  deleteDemoInvoice: (id: number) =>
    request<{ status: string; id: number }>(`/api/invoices/${id}?confirm=true`, {
      method: "DELETE",
    }),

  getInvoiceByTransaction: (txId: number) =>
    request<Invoice>(`/api/invoices/by-transaction/${txId}`),

  createOrGetInvoice: (payload: {
    transaction_id?: number;
    customer_name?: string | null;
    customer_phone?: string | null;
    description?: string;
    invoice_date?: string;
    total_amount?: number;
    received_amount?: number;
  }) =>
    request<Invoice>("/api/invoices", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getSettings: () => request<AppSettings>("/api/settings"),

  updateSettings: (payload: Partial<AppSettings>) =>
    request<AppSettings>("/api/settings", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  loadDemoData: () =>
    request<{ inserted_transactions: number; already_loaded: number }>("/api/demo/load", {
      method: "POST",
    }),

  clearDemoData: () =>
    request<{ deleted_transactions: number; deleted_customers: number }>("/api/demo/clear", {
      method: "POST",
    }),
};
