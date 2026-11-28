import React, { useEffect, useState } from "react";
import { CheckCircle2, Database, Sparkles, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { LanguagePreference } from "../types/ledger";

export const SettingsPage: React.FC = () => {
  const { settings, updateSettings, bumpDataVersion } = useApp();

  const [businessName, setBusinessName] = useState(settings.business_name);
  const [ownerName, setOwnerName] = useState(settings.owner_name);
  const [preferredLang, setPreferredLang] = useState<LanguagePreference>(
    settings.preferred_language
  );
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [demoMsg, setDemoMsg] = useState<string | null>(null);
  const [demoBusy, setDemoBusy] = useState(false);

  useEffect(() => {
    setBusinessName(settings.business_name);
    setOwnerName(settings.owner_name);
    setPreferredLang(settings.preferred_language);
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      await updateSettings({
        business_name: businessName.trim() || "Sri Lakshmi Kirana Store",
        owner_name: ownerName.trim() || "Shopkeeper",
        preferred_language: preferredLang,
      });
      setStatusMsg("Settings saved to SQLite.");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  const handleLoadDemo = async () => {
    setDemoBusy(true);
    setDemoMsg(null);
    try {
      const res = await api.loadDemoData();
      bumpDataVersion();
      setDemoMsg(
        res.already_loaded
          ? "Sample demo records are already loaded."
          : `Loaded ${res.inserted_transactions} clearly labelled [DEMO] transactions.`
      );
    } catch (err) {
      setDemoMsg(err instanceof Error ? err.message : "Could not load demo data.");
    } finally {
      setDemoBusy(false);
    }
  };

  const handleClearDemo = async () => {
    setDemoBusy(true);
    setDemoMsg(null);
    try {
      const res = await api.clearDemoData();
      bumpDataVersion();
      setDemoMsg(
        `Removed ${res.deleted_transactions} [DEMO] transaction(s). Your real entries are untouched.`
      );
    } catch (err) {
      setDemoMsg(err instanceof Error ? err.message : "Could not clear demo data.");
    } finally {
      setDemoBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-forest">
          Shop Profile &amp; Language
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink">
          Settings · அமைப்புகள்
        </h1>
        <p className="text-sm text-ink-muted">
          Lightweight preferences for your business name and Tamil/English interface.
        </p>
      </div>

      <form onSubmit={handleSave} className="card-surface p-5 sm:p-6 space-y-5">
        <div>
          <label htmlFor="shop-name" className="block text-xs font-bold text-ink mb-1.5">
            Business / Shop Name
          </label>
          <input
            id="shop-name"
            type="text"
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            className="input-field"
            required
          />
        </div>

        <div>
          <label htmlFor="owner-name" className="block text-xs font-bold text-ink mb-1.5">
            Owner / Greeting Name
          </label>
          <input
            id="owner-name"
            type="text"
            value={ownerName}
            onChange={(e) => setOwnerName(e.target.value)}
            className="input-field"
            required
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-ink mb-2">
            Preferred Display Language
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {(
              [
                ["bilingual", "Bilingual (EN + தமிழ்)"],
                ["en", "English"],
                ["ta", "தமிழ் (Tamil)"],
              ] as const
            ).map(([code, text]) => (
              <button
                key={code}
                type="button"
                onClick={() => setPreferredLang(code)}
                className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold min-h-[44px] ${
                  preferredLang === code
                    ? "bg-forest text-white border-forest"
                    : "bg-white text-ink border-[#D4DBD6] hover:bg-ivory"
                }`}
              >
                {text}
              </button>
            ))}
          </div>
        </div>

        {statusMsg && (
          <div className="rounded-xl bg-mint border border-mint-border px-4 py-3 text-xs font-semibold text-forest flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{statusMsg}</span>
          </div>
        )}

        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? "Saving..." : "Save Settings"}
          </button>
        </div>
      </form>

      {/* Demo Data Controls */}
      <div className="card-surface p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-mint text-forest flex items-center justify-center shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-ink">
              Demonstration Sample Data
            </h2>
            <p className="text-xs text-ink-muted mt-0.5 leading-relaxed">
              Sample records are always tagged <strong>[DEMO]</strong> in SQLite and never mixed
              silently with your real shopkeeper transactions.
            </p>
          </div>
        </div>

        {demoMsg && (
          <div className="rounded-xl bg-ivory border border-[#E4E7E1] px-4 py-3 text-xs font-medium text-ink">
            {demoMsg}
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleLoadDemo}
            disabled={demoBusy}
            className="btn-mint"
          >
            <Sparkles className="w-4 h-4" />
            <span>Load Sample Demo Data</span>
          </button>
          <button
            type="button"
            onClick={handleClearDemo}
            disabled={demoBusy}
            className="btn-secondary text-red-700 border-red-200 hover:bg-red-50"
          >
            <Trash2 className="w-4 h-4" />
            <span>Clear Demo Data Only</span>
          </button>
        </div>
      </div>
    </div>
  );
};
