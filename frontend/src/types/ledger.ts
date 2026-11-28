export type TransactionType = "sale" | "expense" | "credit_given" | "repayment";
export type InputSource = "wispr_flow" | "browser_mic" | "manual" | "demo";
export type LanguagePreference = "en" | "ta" | "bilingual";

export interface Transaction {
  id: number;
  transaction_type: TransactionType;
  amount: number;
  description: string;
  customer_id: number | null;
  customer_name: string | null;
  transaction_date: string;
  raw_transcript: string | null;
  input_source: string;
  language: string;
  is_demo: boolean;
  is_deleted: boolean;
  created_at: string;
  updated_at: string;
}

export interface CustomerSummary {
  id: number;
  name: string;
  phone: string | null;
  notes: string | null;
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

export interface ParsedTransactionDraft {
  transaction_type: TransactionType | null;
  amount: number | null;
  description: string;
  customer_name: string | null;
  matched_customer_id: number | null;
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

export type AppPage =
  | "dashboard"
  | "voice"
  | "review"
  | "saved"
  | "ledger"
  | "history"
  | "reports"
  | "settings";

export interface ReviewSessionState {
  transcript: string;
  inputSource: InputSource;
  language: string;
  draft: ParsedTransactionDraft;
  clientRequestId: string;
}
