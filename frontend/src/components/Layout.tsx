import React from "react";
import {
  BarChart3,
  BookOpen,
  Clock,
  LayoutDashboard,
  Mic,
  Settings,
  Users,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import type { AppPage } from "../types/ledger";

interface NavItem {
  id: AppPage;
  labelEn: string;
  labelTa: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: "dashboard", labelEn: "Dashboard", labelTa: "முகப்பு", icon: LayoutDashboard },
  { id: "voice", labelEn: "Voice Assistant", labelTa: "குரல் பதிவு", icon: Mic },
  { id: "ledger", labelEn: "Customer Ledger", labelTa: "கடன் கணக்கு", icon: Users },
  { id: "history", labelEn: "History", labelTa: "வரலாறு", icon: Clock },
  { id: "reports", labelEn: "Reports", labelTa: "அறிக்கை", icon: BarChart3 },
  { id: "settings", labelEn: "Settings", labelTa: "அமைப்புகள்", icon: Settings },
];

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { page, navigate, settings } = useApp();

  const activeNavId: AppPage =
    page === "review" || page === "saved" ? "voice" : page;

  return (
    <div className="min-h-screen bg-ivory text-ink flex flex-col lg:flex-row">
      {/* Desktop / Tablet Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-[#E4E7E1] z-30">
        <div className="p-5 border-b border-[#ECEEE9]">
          <button
            type="button"
            onClick={() => navigate("dashboard")}
            className="flex items-center gap-3 text-left w-full"
          >
            <div className="w-10 h-10 rounded-xl bg-forest text-white flex items-center justify-center shrink-0 shadow-sm">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-base tracking-tight text-ink">VoiceLedger</div>
              <div className="text-[11px] font-medium text-ink-muted">
                Speak. Record. Understand.
              </div>
            </div>
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeNavId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-forest text-white shadow-sm"
                    : "text-ink-muted hover:bg-mint/70 hover:text-forest"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {settings.preferred_language === "ta" ? item.labelTa : item.labelEn}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#ECEEE9]">
          <div className="rounded-xl bg-mint border border-mint-border p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-forest">Wispr Flow Ready</span>
              <span className="inline-block w-2 h-2 rounded-full bg-emerald-600" />
            </div>
            <p className="mt-1 text-xs text-ink-muted leading-relaxed">
              Focus the Voice Assistant box and dictate in Tamil or English.
            </p>
            <div className="mt-2.5 text-[11px] font-medium text-forest truncate">
              {settings.business_name}
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile & Tablet Top Header */}
      <header className="lg:hidden sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#E4E7E1] px-4 py-3 flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate("dashboard")}
          className="flex items-center gap-2.5 text-left"
        >
          <div className="w-9 h-9 rounded-xl bg-forest text-white flex items-center justify-center shrink-0">
            <BookOpen className="w-4 h-4" />
          </div>
          <div>
            <div className="font-bold text-sm text-ink leading-tight">VoiceLedger</div>
            <div className="text-[11px] text-ink-muted truncate max-w-[170px]">
              {settings.business_name}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate("voice")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-forest text-white px-3 py-2 text-xs font-semibold min-h-[38px]"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>Speak</span>
          </button>
          <button
            type="button"
            onClick={() => navigate("settings")}
            aria-label="Settings"
            className={`p-2 rounded-xl border min-h-[38px] min-w-[38px] flex items-center justify-center ${
              activeNavId === "settings"
                ? "bg-mint border-mint-border text-forest"
                : "bg-white border-[#D4DBD6] text-ink-muted"
            }`}
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 lg:pl-64 pb-24 lg:pb-10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7">
          {children}
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#E4E7E1] px-1 py-1.5 flex items-center justify-around shadow-[0_-2px_10px_rgba(0,0,0,0.04)]"
        aria-label="Mobile Navigation"
      >
        {NAV_ITEMS.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const isActive = activeNavId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 px-2 py-1.5 rounded-xl min-w-[60px] min-h-[48px] transition-colors ${
                isActive ? "text-forest bg-mint/80 font-semibold" : "text-ink-muted"
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] leading-none">
                {item.id === "voice"
                  ? "Voice"
                  : item.id === "ledger"
                    ? "Credit"
                    : item.labelEn}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
