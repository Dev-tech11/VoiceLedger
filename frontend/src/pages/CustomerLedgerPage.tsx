import React, { useEffect, useState } from "react";
import { Contact, Edit2, Mic, Phone, Plus, Search, UserPlus, Users } from "lucide-react";
import { api } from "../api/client";
import { EmptyState } from "../components/EmptyState";
import { DemoBadge, TransactionTypeBadge } from "../components/StatusBadge";
import { useApp } from "../context/AppContext";
import type { CustomerDetail, CustomerSummary } from "../types/ledger";
import { isContactPickerSupported, pickSinglePhoneContact } from "../utils/contactsAndShare";
import { formatDateShort, formatINR } from "../utils/format";

export const CustomerLedgerPage: React.FC = () => {
  const {
    navigate,
    selectedCustomerId,
    setSelectedCustomerId,
    setVoiceTranscript,
    dataVersion,
    bumpDataVersion,
  } = useApp();

  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [search, setSearch] = useState("");
  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const [creating, setCreating] = useState(false);

  const [editingPhone, setEditingPhone] = useState(false);
  const [phoneInput, setPhoneInput] = useState("");
  const [savingPhone, setSavingPhone] = useState(false);
  const [aliasInput, setAliasInput] = useState("");
  const [savingAlias, setSavingAlias] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .listCustomers(search.trim() || undefined)
      .then((list) => {
        if (!active) return;
        setCustomers(list);
        if (list.length > 0 && (!selectedCustomerId || !list.some((c) => c.id === selectedCustomerId))) {
          setSelectedCustomerId(list[0].id);
        } else if (list.length === 0) {
          setDetail(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load customers.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [search, dataVersion, selectedCustomerId, setSelectedCustomerId]);

  useEffect(() => {
    if (!selectedCustomerId) {
      setDetail(null);
      return;
    }
    let active = true;
    setDetailLoading(true);
    setEditingPhone(false);
    api
      .getCustomerDetail(selectedCustomerId)
      .then((d) => {
        if (active) {
          setDetail(d);
          setPhoneInput(d.phone || "");
        }
      })
      .catch(() => {
        if (active) setDetail(null);
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedCustomerId, dataVersion]);

  const handlePickForNewCustomer = async () => {
    try {
      const picked = await pickSinglePhoneContact();
      if (picked) {
        if (picked.name) setNewName(picked.name);
        if (picked.phone) setNewPhone(picked.phone);
      }
    } catch {
      // Ignore if cancelled
    }
  };

  const handlePickForExisting = async () => {
    try {
      const picked = await pickSinglePhoneContact();
      if (picked?.phone) {
        setPhoneInput(picked.phone);
        setEditingPhone(true);
      }
    } catch {
      // Ignore
    }
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const created = await api.createCustomer({
        name: newName.trim(),
        phone: newPhone.trim() || undefined,
        notes: newNotes.trim() || undefined,
      });
      setNewName("");
      setNewPhone("");
      setNewNotes("");
      setShowAddForm(false);
      setSelectedCustomerId(created.id);
      bumpDataVersion();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add customer.");
    } finally {
      setCreating(false);
    }
  };

  const handleSavePhone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSavingPhone(true);
    try {
      await api.updateCustomer(detail.id, { phone: phoneInput.trim() });
      setEditingPhone(false);
      bumpDataVersion();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update phone.");
    } finally {
      setSavingPhone(false);
    }
  };

  const handleAddAlias = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !aliasInput.trim()) return;
    setSavingAlias(true);
    setError(null);
    try {
      await api.addCustomerAlias(detail.id, aliasInput.trim());
      setAliasInput("");
      bumpDataVersion();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add alias.");
    } finally {
      setSavingAlias(false);
    }
  };

  const totalOutstanding = customers.reduce(
    (sum, c) => sum + Math.max(c.outstanding_balance, 0),
    0
  );
  const totalCreditGiven = customers.reduce((sum, c) => sum + c.total_credit_given, 0);
  const totalRepaid = customers.reduce((sum, c) => sum + c.total_repaid, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-forest">
            Receivables, Repayments &amp; Contacts
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink">
            Customer Credit Ledger · வாடிக்கையாளர் கடன்
          </h1>
          <p className="text-sm text-ink-muted">
            Credit given is tracked separately from cash sales; repayments reduce customer balance.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className="btn-primary self-start sm:self-auto shrink-0 whitespace-nowrap"
        >
          <UserPlus className="w-4 h-4" />
          <span>Add Customer</span>
        </button>
      </div>

      {/* Totals Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="card-surface p-4 border-amber-200 bg-amber-50/50">
          <div className="text-xs font-semibold text-ink-muted uppercase">
            Outstanding Receivable
          </div>
          <div className="mt-1 text-2xl font-bold text-amber-900">
            {formatINR(totalOutstanding)}
          </div>
        </div>
        <div className="card-surface p-4">
          <div className="text-xs font-semibold text-ink-muted uppercase">
            Total Credit Given
          </div>
          <div className="mt-1 text-2xl font-bold text-ink">
            {formatINR(totalCreditGiven)}
          </div>
        </div>
        <div className="card-surface p-4 border-mint-border bg-mint/50">
          <div className="text-xs font-semibold text-ink-muted uppercase">
            Repayments Collected
          </div>
          <div className="mt-1 text-2xl font-bold text-forest">
            {formatINR(totalRepaid)}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Add Customer Drawer */}
      {showAddForm && (
        <form onSubmit={handleCreateCustomer} className="card-surface p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-ink">Add New Customer</h2>
            {isContactPickerSupported() && (
              <button
                type="button"
                onClick={handlePickForNewCustomer}
                className="btn-mint py-1.5 px-3 text-xs min-h-[34px]"
              >
                <Contact className="w-3.5 h-3.5" />
                <span>Pick One Contact from Phone</span>
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Customer name (English or தமிழ்)"
              className="input-field"
              required
            />
            <input
              type="tel"
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              placeholder="Phone (optional, for WhatsApp)"
              className="input-field"
            />
            <input
              type="text"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="Notes (optional)"
              className="input-field"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" disabled={creating} className="btn-primary">
              <Plus className="w-4 h-4" />
              <span>{creating ? "Adding..." : "Save Customer"}</span>
            </button>
          </div>
        </form>
      )}

      {/* Search */}
      <div className="relative w-full">
        <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search customers (Ravi / ரவி / phone)..."
          className="input-field pl-11 pr-4"
        />
      </div>

      {loading && customers.length === 0 ? (
        <div className="card-surface p-8 text-center text-sm text-ink-muted">
          Loading customer ledger...
        </div>
      ) : customers.length === 0 ? (
        <EmptyState
          icon={<Users className="w-6 h-6" />}
          title="No customers recorded yet"
          description="When you dictate customer credit or repayment (for example: 'ரவி 500 ரூபாய் கடன் வாங்கினார்.'), customers appear here automatically."
          action={
            <button type="button" onClick={() => navigate("voice")} className="btn-primary">
              <Mic className="w-4 h-4" />
              <span>Record Credit by Voice</span>
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          {/* Customer List */}
          <div className="lg:col-span-2 space-y-2.5">
            {customers.map((c) => {
              const selected = c.id === selectedCustomerId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCustomerId(c.id)}
                  className={`w-full text-left rounded-2xl border p-4 transition-colors ${
                    selected
                      ? "bg-mint border-forest shadow-sm"
                      : "bg-white border-[#E4E7E1] hover:border-forest/40"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-sm text-ink truncate">{c.name}</span>
                        {c.is_demo && <DemoBadge />}
                      </div>
                      <p className="text-xs text-ink-muted mt-0.5">
                        {c.phone ? `${c.phone} · ` : ""}
                        {c.transaction_count} entry(s)
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className={`text-sm font-bold ${
                          c.outstanding_balance > 0 ? "text-amber-900" : "text-forest"
                        }`}
                      >
                        {formatINR(c.outstanding_balance)}
                      </div>
                      <div className="text-[11px] text-ink-muted">
                        {c.outstanding_balance > 0 ? "Balance due" : "Settled"}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Customer Detail */}
          <div className="lg:col-span-3">
            {detailLoading ? (
              <div className="card-surface p-8 text-center text-sm text-ink-muted">
                Loading customer history...
              </div>
            ) : detail ? (
              <div className="card-surface p-5 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-[#ECEEE9] pb-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h2 className="text-xl font-bold text-ink">{detail.name}</h2>
                      {detail.is_demo && <DemoBadge />}
                    </div>

                    {editingPhone ? (
                      <form onSubmit={handleSavePhone} className="flex flex-wrap items-center gap-2 pt-1">
                        <input
                          type="tel"
                          value={phoneInput}
                          onChange={(e) => setPhoneInput(e.target.value)}
                          placeholder="10-digit WhatsApp number"
                          className="input-field py-1.5 text-xs w-full sm:w-48 min-w-0 min-h-[36px]"
                        />
                        <button
                          type="submit"
                          disabled={savingPhone}
                          className="btn-primary py-1.5 px-3 text-xs min-h-[36px]"
                        >
                          {savingPhone ? "..." : "Save"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingPhone(false)}
                          className="btn-secondary py-1.5 px-2.5 text-xs min-h-[36px]"
                        >
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                        <Phone className="w-3.5 h-3.5" />
                        <span>{detail.phone || "No phone saved"}</span>
                        <button
                          type="button"
                          onClick={() => setEditingPhone(true)}
                          className="text-forest font-semibold hover:underline inline-flex items-center gap-1"
                        >
                          <Edit2 className="w-3 h-3" />
                          <span>{detail.phone ? "Edit" : "Add Phone"}</span>
                        </button>
                        {isContactPickerSupported() && (
                          <button
                            type="button"
                            onClick={handlePickForExisting}
                            className="text-forest font-semibold hover:underline inline-flex items-center gap-1"
                          >
                            <Contact className="w-3 h-3" />
                            <span>Pick Contact</span>
                          </button>
                        )}
                      </div>
                    )}

                    {detail.notes && (
                      <p className="text-xs text-ink-muted">{detail.notes}</p>
                    )}

                    {/* Confirmed Tamil / English Voice Aliases */}
                    <div className="pt-2 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-ink-muted">
                          Voice Aliases:
                        </span>
                        {detail.aliases.length === 0 ? (
                          <span className="text-[11px] text-ink-muted">None</span>
                        ) : (
                          detail.aliases.map((al) => (
                            <span
                              key={al}
                              className="rounded-full bg-mint border border-mint-border px-2 py-0.5 text-[11px] font-semibold text-forest"
                            >
                              {al}
                            </span>
                          ))
                        )}
                      </div>
                      <form onSubmit={handleAddAlias} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                        <input
                          type="text"
                          value={aliasInput}
                          onChange={(e) => setAliasInput(e.target.value)}
                          placeholder="Add alias (e.g., ராகுல்)"
                          className="input-field py-1.5 text-xs flex-1 min-w-0 sm:max-w-[270px] min-h-[36px]"
                        />
                        <button
                          type="submit"
                          disabled={savingAlias || !aliasInput.trim()}
                          className="btn-secondary py-1.5 px-3 text-xs min-h-[36px] shrink-0"
                        >
                          {savingAlias ? "..." : "Add Alias"}
                        </button>
                      </form>
                    </div>
                  </div>

                  <div className="sm:text-right">
                    <div className="text-xs font-semibold uppercase text-ink-muted">
                      Outstanding Balance
                    </div>
                    <div
                      className={`text-2xl font-bold ${
                        detail.outstanding_balance > 0 ? "text-amber-900" : "text-forest"
                      }`}
                    >
                      {formatINR(detail.outstanding_balance)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3">
                    <div className="text-[11px] font-semibold text-amber-900 uppercase">
                      Credit Given
                    </div>
                    <div className="text-lg font-bold text-amber-900 mt-0.5">
                      {formatINR(detail.total_credit_given)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-mint/70 border border-mint-border p-3">
                    <div className="text-[11px] font-semibold text-forest uppercase">
                      Repaid
                    </div>
                    <div className="text-lg font-bold text-forest mt-0.5">
                      {formatINR(detail.total_repaid)}
                    </div>
                  </div>
                </div>

                {/* Voice Quick Actions */}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setVoiceTranscript(`${detail.name} 500 rupees credit.`);
                      navigate("voice");
                    }}
                    className="btn-secondary text-xs py-2"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    <span>Add Credit via Voice</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVoiceTranscript(`${detail.name} paid back 200 rupees.`);
                      navigate("voice");
                    }}
                    className="btn-mint text-xs py-2"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    <span>Record Repayment via Voice</span>
                  </button>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-ink mb-2">Customer History</h3>
                  {detail.transactions.length === 0 ? (
                    <p className="text-sm text-ink-muted">No transactions for this customer yet.</p>
                  ) : (
                    <div className="divide-y divide-[#ECEEE9]">
                      {detail.transactions.map((tx) => (
                        <div
                          key={tx.id}
                          className="py-3 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <TransactionTypeBadge type={tx.transaction_type} />
                              <span className="text-xs text-ink-muted">
                                {formatDateShort(tx.transaction_date)}
                              </span>
                            </div>
                            <p className="text-sm font-medium text-ink mt-1 truncate">
                              {tx.description}
                            </p>
                          </div>
                          <div
                            className={`text-sm font-bold shrink-0 ${
                              tx.transaction_type === "repayment"
                                ? "text-forest"
                                : "text-amber-900"
                            }`}
                          >
                            {formatINR(tx.amount)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};
