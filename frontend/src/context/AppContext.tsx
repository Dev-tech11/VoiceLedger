import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "../api/client";
import type {
  AppPage,
  AppSettings,
  CustomerSummary,
  PartialSaleOut,
  ReviewSessionState,
  SessionInfo,
  Transaction,
  VoiceAnswer,
} from "../types/ledger";

interface AppContextValue {
  page: AppPage;
  navigate: (next: AppPage) => void;
  settings: AppSettings;
  sessionInfo: SessionInfo | null;
  refreshSettings: () => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  customers: CustomerSummary[];
  refreshCustomers: () => Promise<void>;
  voiceTranscript: string;
  setVoiceTranscript: (text: string) => void;
  voiceInputSource: "wispr_flow" | "browser_mic" | "manual";
  setVoiceInputSource: (src: "wispr_flow" | "browser_mic" | "manual") => void;
  voiceAnswer: VoiceAnswer | null;
  setVoiceAnswer: (ans: VoiceAnswer | null) => void;
  reviewSession: ReviewSessionState | null;
  setReviewSession: (session: ReviewSessionState | null) => void;
  savedTransaction: Transaction | null;
  setSavedTransaction: (tx: Transaction | null) => void;
  savedPartialSale: PartialSaleOut | null;
  setSavedPartialSale: (ps: PartialSaleOut | null) => void;
  autoGenerateInvoiceOnSave: boolean;
  setAutoGenerateInvoiceOnSave: (flag: boolean) => void;
  selectedCustomerId: number | null;
  setSelectedCustomerId: (id: number | null) => void;
  quickMicOpen: boolean;
  setQuickMicOpen: (open: boolean) => void;
  dataVersion: number;
  bumpDataVersion: () => void;
}

const DEFAULT_SETTINGS: AppSettings = {
  business_name: "Sri Lakshmi Kirana Store",
  owner_name: "Shopkeeper",
  preferred_language: "bilingual",
  currency_symbol: "₹",
};

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [page, setPage] = useState<AppPage>("dashboard");
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [sessionInfo, setSessionInfo] = useState<SessionInfo | null>(null);
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [voiceTranscript, setVoiceTranscript] = useState<string>("");
  const [voiceInputSource, setVoiceInputSource] = useState<
    "wispr_flow" | "browser_mic" | "manual"
  >("wispr_flow");
  const [voiceAnswer, setVoiceAnswer] = useState<VoiceAnswer | null>(null);
  const [reviewSession, setReviewSession] = useState<ReviewSessionState | null>(null);
  const [savedTransaction, setSavedTransaction] = useState<Transaction | null>(null);
  const [savedPartialSale, setSavedPartialSale] = useState<PartialSaleOut | null>(null);
  const [autoGenerateInvoiceOnSave, setAutoGenerateInvoiceOnSave] = useState<boolean>(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(null);
  const [quickMicOpen, setQuickMicOpen] = useState<boolean>(false);
  const [dataVersion, setDataVersion] = useState<number>(0);

  const navigate = useCallback((next: AppPage) => {
    setPage(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const refreshSettings = useCallback(async () => {
    try {
      const data = await api.getSettings();
      setSettings(data);
    } catch {
      // Keep defaults during startup
    }
  }, []);

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    const updated = await api.updateSettings(patch);
    setSettings(updated);
  }, []);

  const refreshCustomers = useCallback(async () => {
    try {
      const list = await api.listCustomers();
      setCustomers(list);
    } catch {
      // Handled per screen
    }
  }, []);

  const bumpDataVersion = useCallback(() => {
    setDataVersion((v) => v + 1);
    void refreshCustomers();
  }, [refreshCustomers]);

  useEffect(() => {
    void (async () => {
      const info = await api.initSession();
      if (info) {
        setSessionInfo(info);
      }
      await Promise.all([refreshSettings(), refreshCustomers()]);
    })();
  }, [refreshSettings, refreshCustomers]);

  return (
    <AppContext.Provider
      value={{
        page,
        navigate,
        settings,
        sessionInfo,
        refreshSettings,
        updateSettings,
        customers,
        refreshCustomers,
        voiceTranscript,
        setVoiceTranscript,
        voiceInputSource,
        setVoiceInputSource,
        voiceAnswer,
        setVoiceAnswer,
        reviewSession,
        setReviewSession,
        savedTransaction,
        setSavedTransaction,
        savedPartialSale,
        setSavedPartialSale,
        autoGenerateInvoiceOnSave,
        setAutoGenerateInvoiceOnSave,
        selectedCustomerId,
        setSelectedCustomerId,
        quickMicOpen,
        setQuickMicOpen,
        dataVersion,
        bumpDataVersion,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
