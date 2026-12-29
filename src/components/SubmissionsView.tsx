import React, { useState, useEffect } from 'react';
import {
  FileText,
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  Clock,
  Eye,
  Trash2,
  Download,
  PlusCircle,
  ExternalLink,
  ShieldCheck,
  Calendar,
  User,
  Mail,
  Phone,
  FileSpreadsheet,
} from 'lucide-react';
import { Language, translations } from '../i18n.js';
import { FormSubmission, Website } from '../types.js';

interface SubmissionsViewProps {
  currentLang: Language;
  submissions: FormSubmission[];
  websites: Website[];
  selectedWebsiteId: string;
  onUpdateStatus: (id: string, status: string, notes?: string) => Promise<void>;
  onUpdateSubmission?: (
    id: string,
    data: Partial<Pick<FormSubmission, 'notes' | 'status' | 'customerName' | 'customerEmail' | 'customerPhone'>>
  ) => Promise<void>;
  onBulkUpdateSubmissions?: (ids: string[], status: string) => Promise<void>;
  onDeleteSubmission: (id: string) => Promise<void>;
  onCreateSubmission: (data: any) => Promise<void>;
}

export const SubmissionsView: React.FC<SubmissionsViewProps> = ({
  currentLang,
  submissions,
  websites,
  selectedWebsiteId,
  onUpdateStatus,
  onUpdateSubmission,
  onBulkUpdateSubmissions,
  onDeleteSubmission,
  onCreateSubmission,
}) => {
  const t = translations[currentLang];
  const [siteFilter, setSiteFilter] = useState<string>(selectedWebsiteId);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [search, setSearch] = useState<string>('');
  const [inspectSubmission, setInspectSubmission] = useState<FormSubmission | null>(null);
  const [editCustomerName, setEditCustomerName] = useState<string>('');
  const [editCustomerEmail, setEditCustomerEmail] = useState<string>('');
  const [editCustomerPhone, setEditCustomerPhone] = useState<string>('');
  const [editNotes, setEditNotes] = useState<string>('');
  const [isSavingNotes, setIsSavingNotes] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isBulkUpdating, setIsBulkUpdating] = useState(false);
  const [pendingDeleteSub, setPendingDeleteSub] = useState<FormSubmission | null>(null);
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);

  // New submission state
  const [newTargetSite, setNewTargetSite] = useState(websites[0]?.id || '');
  const [newFormKey, setNewFormKey] = useState('contact_or_application');
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerEmail, setNewCustomerEmail] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');
  const [newPayloadNotes, setNewPayloadNotes] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  useEffect(() => {
    setSiteFilter(selectedWebsiteId);
  }, [selectedWebsiteId]);

  useEffect(() => {
    if (!newTargetSite && websites.length > 0) {
      setNewTargetSite(websites[0].id);
    }
  }, [websites, newTargetSite]);

  const filtered = submissions.filter((sub) => {
    const matchSite = siteFilter === 'all' || sub.website_id === siteFilter;
    const matchStatus = statusFilter === 'all' || sub.status === statusFilter;
    const q = search.toLowerCase();
    const matchSearch =
      (sub.customerName && sub.customerName.toLowerCase().includes(q)) ||
      (sub.customerEmail && sub.customerEmail.toLowerCase().includes(q)) ||
      sub.formName.toLowerCase().includes(q) ||
      sub.id.toLowerCase().includes(q) ||
      JSON.stringify(sub.data).toLowerCase().includes(q);
    return matchSite && matchStatus && matchSearch;
  });

  const handleCreateTestSubmission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTargetSite || !newCustomerName.trim()) return;

    setSubmitError(null);
    setIsCreating(true);
    try {
      await onCreateSubmission({
        website_id: newTargetSite,
        formKey: newFormKey.trim() || 'contact_or_application',
        formName: (newFormKey.trim() || 'contact_or_application').replace(/_/g, ' ').toUpperCase(),
        customerName: newCustomerName.trim(),
        customerEmail: newCustomerEmail.trim() || undefined,
        customerPhone: newCustomerPhone.trim() || undefined,
        data: {
          customerName: newCustomerName.trim(),
          customerEmail: newCustomerEmail.trim(),
          customerPhone: newCustomerPhone.trim(),
          notes: newPayloadNotes.trim(),
          source: 'Master Admin Manual / Client Emulation',
          verified: true,
        },
      });

      setIsNewModalOpen(false);
      setNewCustomerName('');
      setNewCustomerEmail('');
      setNewCustomerPhone('');
      setNewPayloadNotes('');
    } catch (err: any) {
      setSubmitError(err?.message || 'Failed to save submission.');
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight flex items-center gap-2.5">
            <FileText className="w-6 h-6 text-emerald-400" />
            {t.submissions} & Central Data Hub
          </h1>
          <p className="text-xs text-neutral-400">
            Authoritative, tamper-evident PostgreSQL records with multi-tenant row isolation.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <a
            href={`/api/v1/submissions/export?format=csv${siteFilter !== 'all' ? `&website_id=${encodeURIComponent(siteFilter)}` : ''}${statusFilter !== 'all' ? `&status=${encodeURIComponent(statusFilter)}` : ''}`}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#223625] hover:bg-[#2B4530] border border-[#335338] text-neutral-200 text-xs font-semibold transition-all cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            <span>CSV</span>
          </a>
          <a
            href={`/api/v1/submissions/export?format=json${siteFilter !== 'all' ? `&website_id=${encodeURIComponent(siteFilter)}` : ''}${statusFilter !== 'all' ? `&status=${encodeURIComponent(statusFilter)}` : ''}`}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#223625] hover:bg-[#2B4530] border border-[#335338] text-neutral-200 text-xs font-semibold transition-all cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            <span>JSON</span>
          </a>
          <button
            onClick={() => setIsNewModalOpen(true)}
            className="flex items-center gap-2 bg-gradient-to-r from-[#D4AF37] to-[#B8972E] hover:from-[#E5C158] hover:to-[#C5A059] text-neutral-950 font-bold px-3.5 py-2 rounded-xl text-xs shadow-md shadow-[#D4AF37]/20 transition-all cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            <span>New Submission</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-[#18261A] border border-[#2A3E2D] p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2 flex-1 min-w-[260px] bg-[#1E2E21] border border-[#2D4532] px-3 py-2 rounded-xl text-xs">
          <Search className="w-4 h-4 text-neutral-400 shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by customer, email, form type, or data payload..."
            className="bg-transparent text-white placeholder-neutral-500 focus:outline-none w-full"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {/* Website Filter */}
          <select
            value={siteFilter}
            onChange={(e) => setSiteFilter(e.target.value)}
            className="bg-[#1E2E21] border border-[#2D4532] text-neutral-300 rounded-xl px-3 py-2 focus:outline-none cursor-pointer max-w-[200px]"
          >
            <option value="all" className="bg-[#18261A] text-white">
              All Websites ({websites.length})
            </option>
            {websites.map((w) => (
              <option key={w.id} value={w.id} className="bg-[#18261A] text-white">
                {w.name}
              </option>
            ))}
          </select>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-[#1E2E21] border border-[#2D4532] text-neutral-300 rounded-xl px-3 py-2 focus:outline-none cursor-pointer"
          >
            <option value="all" className="bg-[#18261A] text-white">All Statuses</option>
            <option value="pending" className="bg-[#18261A] text-white">Pending Approval</option>
            <option value="in_review" className="bg-[#18261A] text-white">In Review</option>
            <option value="approved" className="bg-[#18261A] text-white">Approved</option>
            <option value="rejected" className="bg-[#18261A] text-white">Rejected</option>
          </select>
        </div>
      </div>

      {/* Bulk Action Toolbar */}
      {selectedIds.length > 0 && onBulkUpdateSubmissions && (
        <div className="bg-[#1E2E21] border border-[#D4AF37]/50 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="font-semibold text-white">
            {selectedIds.length} submission(s) selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              disabled={isBulkUpdating}
              onClick={async () => {
                setIsBulkUpdating(true);
                try {
                  await onBulkUpdateSubmissions(selectedIds, 'approved');
                  setSelectedIds([]);
                } finally {
                  setIsBulkUpdating(false);
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              Bulk Approve
            </button>
            <button
              disabled={isBulkUpdating}
              onClick={async () => {
                setIsBulkUpdating(true);
                try {
                  await onBulkUpdateSubmissions(selectedIds, 'in_review');
                  setSelectedIds([]);
                } finally {
                  setIsBulkUpdating(false);
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              Mark In Review
            </button>
            <button
              disabled={isBulkUpdating}
              onClick={async () => {
                setIsBulkUpdating(true);
                try {
                  await onBulkUpdateSubmissions(selectedIds, 'rejected');
                  setSelectedIds([]);
                } finally {
                  setIsBulkUpdating(false);
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              Bulk Reject
            </button>
            <button
              onClick={() => setSelectedIds([])}
              className="px-2 py-1 text-neutral-400 hover:text-white cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Submissions Table */}
      <div className="bg-[#18261A] border border-[#2A3E2D] rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#142016] text-[#A0B0A2] uppercase tracking-wider font-semibold border-b border-[#2A3E2D] text-[10px]">
              <tr>
                <th className="py-3 px-4 w-8">
                  <input
                    type="checkbox"
                    checked={filtered.length > 0 && selectedIds.length === filtered.length}
                    onChange={(e) =>
                      setSelectedIds(e.target.checked ? filtered.map((s) => s.id) : [])
                    }
                    className="accent-[#D4AF37] cursor-pointer"
                    aria-label="Select all submissions"
                  />
                </th>
                <th className="py-3 px-4">Customer / Applicant</th>
                <th className="py-3 px-4">Origin Website</th>
                <th className="py-3 px-4">Form Purpose</th>
                <th className="py-3 px-4">Submitted Date</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#243526]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-neutral-400">
                    No submissions found matching the criteria.
                  </td>
                </tr>
              ) : (
                filtered.map((sub) => {
                  const site = websites.find((w) => w.id === sub.website_id);
                  const isChecked = selectedIds.includes(sub.id);
                  return (
                    <tr key={sub.id} className="hover:bg-[#1E2E21]/60 transition-colors">
                      <td className="py-3.5 px-4">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked
                                ? [...prev, sub.id]
                                : prev.filter((id) => id !== sub.id)
                            )
                          }
                          className="accent-[#D4AF37] cursor-pointer"
                          aria-label={`Select submission ${sub.id}`}
                        />
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-white">
                          {sub.customerName || 'Anonymous Customer'}
                        </div>
                        <div className="text-[11px] text-neutral-400 flex items-center gap-2 mt-0.5">
                          {sub.customerEmail && <span>{sub.customerEmail}</span>}
                          {sub.customerPhone && <span>• {sub.customerPhone}</span>}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span className="font-semibold text-neutral-200 block truncate max-w-[180px]">
                          {site ? site.name : sub.website_id}
                        </span>
                        <span className="text-[10px] text-neutral-400 font-mono">
                          {sub.website_id}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <span className="px-2 py-0.5 rounded-full bg-[#223625] text-neutral-200 border border-[#2D4532] text-[11px] font-medium">
                          {sub.formName}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-neutral-400 font-mono text-[11px]">
                        {new Date(sub.submittedAt).toLocaleDateString()} {new Date(sub.submittedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider inline-flex items-center gap-1 ${
                            sub.status === 'approved'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              : sub.status === 'in_review'
                              ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                              : sub.status === 'rejected'
                              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                              : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              sub.status === 'approved'
                                ? 'bg-emerald-400'
                                : sub.status === 'in_review'
                                ? 'bg-sky-400'
                                : sub.status === 'rejected'
                                ? 'bg-rose-400'
                                : 'bg-amber-400'
                            }`}
                          ></span>
                          {sub.status.replace(/_/g, ' ')}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => {
                              setEditCustomerName(sub.customerName || '');
                              setEditCustomerEmail(sub.customerEmail || '');
                              setEditCustomerPhone(sub.customerPhone || '');
                              setEditNotes(sub.notes || '');
                              setInspectSubmission(sub);
                            }}
                            className="p-1.5 rounded-lg bg-[#223625] hover:bg-[#2C4530] text-[#D4AF37] transition-colors cursor-pointer"
                            title="Inspect Payload"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          {sub.status !== 'approved' && (
                            <button
                              onClick={() => onUpdateStatus(sub.id, 'approved')}
                              className="p-1.5 rounded-lg bg-[#223625] hover:bg-[#2C4530] text-emerald-400 transition-colors"
                              title="Approve Submission"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <button
                            onClick={() => setPendingDeleteSub(sub)}
                            className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inspect Submission Modal */}
      {inspectSubmission && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#18261A] border border-[#2D4532] rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#2C412F]">
              <div>
                <h3 className="text-base font-bold text-white">
                  Submission Payload: {inspectSubmission.formName}
                </h3>
                <span className="text-[11px] text-neutral-400 font-mono">
                  ID: {inspectSubmission.id} • IP: {inspectSubmission.ipAddress}
                </span>
              </div>
              <button
                onClick={() => setInspectSubmission(null)}
                className="text-neutral-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            {/* Customer Details (Editable when update handler is provided) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#121C14] border border-[#243526] p-3 rounded-xl text-xs">
              <div>
                <label className="text-[10px] text-neutral-400 uppercase block mb-1">Customer Name</label>
                {onUpdateSubmission ? (
                  <input
                    type="text"
                    value={editCustomerName}
                    onChange={(e) => setEditCustomerName(e.target.value)}
                    className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-lg px-2.5 py-1.5 text-white text-xs"
                  />
                ) : (
                  <span className="font-semibold text-white">{inspectSubmission.customerName || 'N/A'}</span>
                )}
              </div>
              <div>
                <label className="text-[10px] text-neutral-400 uppercase block mb-1">Email Address</label>
                {onUpdateSubmission ? (
                  <input
                    type="email"
                    value={editCustomerEmail}
                    onChange={(e) => setEditCustomerEmail(e.target.value)}
                    className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-lg px-2.5 py-1.5 text-white text-xs"
                  />
                ) : (
                  <span className="font-semibold text-white truncate block">{inspectSubmission.customerEmail || 'N/A'}</span>
                )}
              </div>
              <div>
                <label className="text-[10px] text-neutral-400 uppercase block mb-1">Phone / Mobile</label>
                {onUpdateSubmission ? (
                  <input
                    type="text"
                    value={editCustomerPhone}
                    onChange={(e) => setEditCustomerPhone(e.target.value)}
                    className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-lg px-2.5 py-1.5 text-white text-xs"
                  />
                ) : (
                  <span className="font-semibold text-white">{inspectSubmission.customerPhone || 'N/A'}</span>
                )}
              </div>
            </div>

            {/* JSON Payload viewer */}
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-neutral-300 block">
                Structured Field Data (Stored in Central Atomic Store)
              </span>
              <pre className="bg-[#0E150F] border border-[#243526] p-3.5 rounded-xl text-[11px] font-mono text-emerald-300 overflow-x-auto">
                {JSON.stringify(inspectSubmission.data, null, 2)}
              </pre>
            </div>

            {/* Reviewer Notes & Details Save */}
            {onUpdateSubmission && (
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-neutral-300 block">
                  Internal Reviewer Notes
                </span>
                <div className="flex flex-col sm:flex-row gap-2">
                  <textarea
                    rows={2}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Add review notes, follow-up details, or approval remarks..."
                    className="flex-1 bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                  <button
                    disabled={isSavingNotes}
                    onClick={async () => {
                      setIsSavingNotes(true);
                      try {
                        const patch = {
                          customerName: editCustomerName.trim() || inspectSubmission.customerName,
                          customerEmail: editCustomerEmail.trim() || undefined,
                          customerPhone: editCustomerPhone.trim() || undefined,
                          notes: editNotes,
                        };
                        await onUpdateSubmission(inspectSubmission.id, patch);
                        setInspectSubmission({ ...inspectSubmission, ...patch });
                      } finally {
                        setIsSavingNotes(false);
                      }
                    }}
                    className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-neutral-950 font-bold text-xs cursor-pointer disabled:opacity-50 self-end sm:self-stretch"
                  >
                    {isSavingNotes ? 'Saving...' : 'Save Details'}
                  </button>
                </div>
              </div>
            )}

            {/* Audit Trail */}
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-neutral-300 block">Audit Trail</span>
              <div className="space-y-1">
                {inspectSubmission.auditTrail.map((log, idx) => (
                  <div key={idx} className="text-[11px] text-neutral-400 flex items-center justify-between bg-[#1E2E21] px-3 py-1.5 rounded-lg">
                    <span className="text-white font-medium">{log.action}</span>
                    <span>by {log.by} at {new Date(log.at).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between pt-4 border-t border-[#2C412F] text-xs">
              <div className="flex items-center gap-2">
                <button
                  onClick={async () => {
                    await onUpdateStatus(inspectSubmission.id, 'approved');
                    setInspectSubmission({ ...inspectSubmission, status: 'approved' });
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                >
                  Approve
                </button>
                <button
                  onClick={async () => {
                    await onUpdateStatus(inspectSubmission.id, 'in_review');
                    setInspectSubmission({ ...inspectSubmission, status: 'in_review' });
                  }}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold cursor-pointer"
                >
                  Mark In Review
                </button>
                <button
                  onClick={async () => {
                    await onUpdateStatus(inspectSubmission.id, 'rejected');
                    setInspectSubmission({ ...inspectSubmission, status: 'rejected' });
                  }}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold cursor-pointer"
                >
                  Reject
                </button>
              </div>

              <button
                onClick={() => setInspectSubmission(null)}
                className="px-4 py-1.5 rounded-lg text-neutral-400 hover:text-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Test Submission Modal */}
      {isNewModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#18261A] border border-[#2D4532] rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-[#2C412F]">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <PlusCircle className="w-5 h-5 text-[#D4AF37]" />
                Emulate Live Form Submission
              </h3>
              <button onClick={() => setIsNewModalOpen(false)} className="text-neutral-400 hover:text-white">✕</button>
            </div>

            <form onSubmit={handleCreateTestSubmission} className="space-y-3">
              {submitError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200">
                  {submitError}
                </div>
              )}
              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Target Website *</label>
                <select
                  value={newTargetSite}
                  onChange={(e) => setNewTargetSite(e.target.value)}
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white focus:outline-none"
                >
                  {websites.map((w) => (
                    <option key={w.id} value={w.id} className="bg-[#18261A] text-white">
                      {w.name} ({w.id})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Form Key</label>
                  <input
                    type="text"
                    value={newFormKey}
                    onChange={(e) => setNewFormKey(e.target.value)}
                    className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Customer Name *</label>
                  <input
                    type="text"
                    required
                    value={newCustomerName}
                    onChange={(e) => setNewCustomerName(e.target.value)}
                    placeholder="Full Name"
                    className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Email Address</label>
                  <input
                    type="email"
                    value={newCustomerEmail}
                    onChange={(e) => setNewCustomerEmail(e.target.value)}
                    placeholder="email@example.com"
                    className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Phone</label>
                  <input
                    type="text"
                    value={newCustomerPhone}
                    onChange={(e) => setNewCustomerPhone(e.target.value)}
                    placeholder="+92 300 1234567"
                    className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Additional Payload Details / Notes</label>
                <textarea
                  rows={3}
                  value={newPayloadNotes}
                  onChange={(e) => setNewPayloadNotes(e.target.value)}
                  placeholder="e.g. Requested evening slot, 3-day trial booking..."
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#2C412F]">
                <button
                  type="button"
                  onClick={() => setIsNewModalOpen(false)}
                  className="px-4 py-2 text-neutral-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-neutral-950 font-bold shadow-md cursor-pointer disabled:opacity-50"
                >
                  {isCreating ? 'Saving...' : 'Save Submission'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {pendingDeleteSub && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#18261A] border border-rose-500/40 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 text-xs">
            <h3 className="text-base font-bold text-rose-300">
              Delete Submission Permanently?
            </h3>
            <p className="text-neutral-300">
              Are you sure you want to remove submission <strong className="text-white">{pendingDeleteSub.id}</strong> ({pendingDeleteSub.formName})?
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setPendingDeleteSub(null)}
                className="px-4 py-2 rounded-xl text-neutral-400 hover:text-white font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  const id = pendingDeleteSub.id;
                  setPendingDeleteSub(null);
                  await onDeleteSubmission(id);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
