export type TransactionType = "sale" | "expense" | "credit_given" | "repayment";
export type DraftType = TransactionType | "partial_sale";
export type InputSource = "wispr_flow" | "browser_mic" | "manual" | "demo";
export type LanguagePreference = "en" | "ta" | "bilingual";

export interface Transaction {
  id: number;
  transaction_type: TransactionType;
  amount: number;
  description: string;
  customer_id: number | null;
  customer_name: string | null;
  customer_phone: string | null;
  transaction_date: string;
  raw_transcript: string | null;
  input_source: string;
  language: string;
  batch_id: string | null;
  sale_total_amount: number | null;
  sale_received_amount: number | null;
  sale_balance_due: number | null;
  is_demo: boolean;
  is_deleted: boolean;
  created_at: string;
  updated_at: string;
}

export interface PartialSaleOut {
  batch_id: string;
  total_amount: number;
  received_amount: number;
  balance_due: number;
  primary_transaction: Transaction;
  created_transactions: Transaction[];
}

export interface CustomerSummary {
  id: number;
  name: string;
  phone: string | null;
  notes: string | null;
  aliases: string[];
  is_demo: boolean;
  total_credit_given: number;
  total_repaid: number;
  outstanding_balance: number;
  transaction_count: number;
  last_transaction_date: string | null;
}

export interface CustomerDetail extends CustomerSummary {
  transactions: Transaction[];
}

export interface CustomerSuggestion {
  id: number;
  name: string;
  phone: string | null;
  similarity: number;
  match_reason: string;
}

export interface CorrectionSuggestion {
  original_text: string;
  suggested_text: string;
  category: "customer" | "product" | "business_term";
  reason: string;
  customer_id?: number | null;
  customer_phone?: string | null;
}

export interface Invoice {
  id: number;
  invoice_number: string;
  transaction_id: number | null;
  batch_id: string | null;
  business_name: string;
  customer_id: number | null;
  customer_name: string;
  customer_phone: string | null;
  description: string;
  invoice_date: string;
  total_amount: number;
  received_amount: number;
  balance_due: number;
  raw_transcript: string | null;
  status: string;
  sync_note: string | null;
  is_demo: boolean;
  created_at: string;
  updated_at?: string | null;
}

export interface InvoiceSummary {
  active_count: number;
  voided_count: number;
  archived_count: number;
  active_total_amount: number;
  active_received_amount: number;
  active_balance_due: number;
}

export type InvoiceStatusFilter = "active" | "voided" | "archived" | "all";

export interface ParsedTransactionDraft {
  transaction_type: DraftType | null;
  amount: number | null;
  total_amount: number | null;
  received_amount: number | null;
  balance_due: number | null;
  description: string;
  customer_name: string | null;
  customer_phone: string | null;
  matched_customer_id: number | null;
  matched_alias: string | null;
  suggested_customers: CustomerSuggestion[];
  possible_corrections: CorrectionSuggestion[];
  suggest_invoice: boolean;
  transaction_date: string;
  confidence: "high" | "medium" | "low";
  missing_fields: string[];
  uncertain_fields: string[];
  warnings: string[];
  matched_clues: Record<string, string[]>;
}

export interface VoiceAnswer {
  query_type: string;
  date_scope: string;
  customer_name: string | null;
  matched_customer_id: number | null;
  answer_en: string;
  answer_ta: string;
  metrics: Record<string, number | string | null>;
  records_count: number;
}

export interface VoiceParseResponse {
  intent: "transaction" | "query" | "uncertain";
  transcript: string;
  corrected_transcript: string;
  detected_language: "en" | "ta" | "mixed";
  input_source: string;
  draft: ParsedTransactionDraft | null;
  answer: VoiceAnswer | null;
  message: string;
}

export interface DashboardSummary {
  as_of_date: string;
  today_sales: number;
  today_expenses: number;
  today_repayments: number;
  today_credit_given: number;
  today_net_cash_movement: number;
  total_outstanding_credit: number;
  total_sales_all_time: number;
  total_expenses_all_time: number;
  total_repayments_all_time: number;
  net_cash_movement_all_time: number;
  total_transactions_count: number;
  demo_transactions_count: number;
  recent_transactions: Transaction[];
  top_credit_customers: CustomerSummary[];
}

export interface DailyBreakdownPoint {
  date: string;
  sales: number;
  expenses: number;
  credit_given: number;
  repayments: number;
  net_cash_movement: number;
}

export interface ReportsResponse {
  start_date: string;
  end_date: string;
  total_sales: number;
  total_expenses: number;
  total_credit_given: number;
  total_repayments: number;
  net_recorded_cash_movement: number;
  current_outstanding_credit: number;
  transaction_count: number;
  daily_breakdown: DailyBreakdownPoint[];
  customer_balances: CustomerSummary[];
}

export interface AppSettings {
  business_name: string;
  owner_name: string;
  preferred_language: LanguagePreference;
  currency_symbol: string;
}

export interface SessionInfo {
  session_active: boolean;
  public_demo_mode: boolean;
  storage_backend: "sqlite" | "postgresql";
  synthetic_demo_only: boolean;
}

export type AppPage =
  | "dashboard"
  | "voice"
  | "review"
  | "saved"
  | "ledger"
  | "invoices"
  | "history"
  | "reports"
  | "settings";

export interface ReviewSessionState {
  transcript: string;
  correctedTranscript: string;
  alternatives: string[];
  inputSource: InputSource;
  language: string;
  draft: ParsedTransactionDraft;
  clientRequestId: string;
}
