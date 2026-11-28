import React from "react";
import { Layout } from "./components/Layout";
import { AppProvider, useApp } from "./context/AppContext";
import { CustomerLedgerPage } from "./pages/CustomerLedgerPage";
import { DashboardPage } from "./pages/DashboardPage";
import { InvoicesPage } from "./pages/InvoicesPage";
import { ReportsPage } from "./pages/ReportsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { TransactionHistoryPage } from "./pages/TransactionHistoryPage";
import { TransactionReviewPage } from "./pages/TransactionReviewPage";
import { TransactionSavedPage } from "./pages/TransactionSavedPage";
import { VoiceAssistantPage } from "./pages/VoiceAssistantPage";

const PageRouter: React.FC = () => {
  const { page } = useApp();

  switch (page) {
    case "dashboard":
      return <DashboardPage />;
    case "voice":
      return <VoiceAssistantPage />;
    case "review":
      return <TransactionReviewPage />;
    case "saved":
      return <TransactionSavedPage />;
    case "ledger":
      return <CustomerLedgerPage />;
    case "invoices":
      return <InvoicesPage />;
    case "history":
      return <TransactionHistoryPage />;
    case "reports":
      return <ReportsPage />;
    case "settings":
      return <SettingsPage />;
    default:
      return <DashboardPage />;
  }
};

export const App: React.FC = () => (
  <AppProvider>
    <Layout>
      <PageRouter />
    </Layout>
  </AppProvider>
);

export default App;
