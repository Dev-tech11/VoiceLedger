import type {
  AppSettings,
  CustomerDetail,
  CustomerSummary,
  DashboardSummary,
  InputSource,
  Invoice,
  PartialSaleOut,
  ReportsResponse,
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

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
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

export const api = {
  health: () => request<{ status: string; database: string }>("/api/health"),

  getDashboard: () => request<DashboardSummary>("/api/reports/dashboard"),

  getReports: (startDate?: string, endDate?: string) => {
    const params = new URLSearchParams();
    if (startDate) params.set("start_date", startDate);
    if (endDate) params.set("end_date", endDate);
    const qs = params.toString();
    return request<ReportsResponse>(`/api/reports/summary${qs ? `?${qs}` : ""}`);
  },

  parseVoice: (transcript: string, language: string, inputSource: InputSource) =>
    request<VoiceParseResponse>("/api/voice/parse", {
      method: "POST",
      body: JSON.stringify({
        transcript,
        language,
        input_source: inputSource,
      }),
    }),

  askQuery: (question: string, language: string) =>
    request<VoiceAnswer>("/api/voice/query", {
      method: "POST",
      body: JSON.stringify({ question, language }),
    }),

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

  deleteTransaction: (id: number) =>
    request<{ status: string; id: number }>(`/api/transactions/${id}?confirm=true`, {
      method: "DELETE",
    }),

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

  listInvoices: (search?: string) => {
    const qs = search ? `?search=${encodeURIComponent(search)}` : "";
    return request<Invoice[]>(`/api/invoices${qs}`);
  },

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
