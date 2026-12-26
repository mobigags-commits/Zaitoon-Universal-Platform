import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  Search,
  AlertTriangle,
  Lock,
  RotateCw,
  Download,
  FileSpreadsheet,
} from 'lucide-react';
import { Language, translations } from '../i18n.js';
import { AuditLog } from '../types.js';
import { api } from '../api.js';

interface SecurityAuditViewProps {
  currentLang: Language;
}

interface SecurityStats {
  totalEvents: number;
  securityEvents: number;
  warningEvents: number;
  activeApiKeys: number;
  rateLimitPerMinute: number;
  mfaEnforcedUsers: number;
  totalUsers: number;
  verifiedBackupsOnDisk: number;
}

export const SecurityAuditView: React.FC<SecurityAuditViewProps> = ({ currentLang }) => {
  const t = translations[currentLang];
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [stats, setStats] = useState<SecurityStats | null>(null);
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [search, setSearch] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [res, secStats] = await Promise.all([
        api.getAuditLogs({ severity: severityFilter }),
        api.getSecurityStats(),
      ]);
      setLogs(res.logs);
      setStats(secStats);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to load audit logs');
    } finally {
      setLoading(false);
    }
  }, [severityFilter]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const filtered = logs.filter((log) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      log.action.toLowerCase().includes(q) ||
      log.actorEmail.toLowerCase().includes(q) ||
      log.details.toLowerCase().includes(q) ||
      log.resource.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight flex items-center gap-2.5">
            <ShieldAlert className="w-6 h-6 text-rose-400" />
            {t.auditLogs} & Cybersecurity Telemetry
          </h1>
          <p className="text-xs text-neutral-400">
            Append-only security ledger tracking administrative actions, backups, and API interactions.
          </p>
        </div>

        {/* Severity filter, export & refresh */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-[#18261A] border border-[#2A3E2D] p-1 rounded-xl text-xs">
            {['all', 'info', 'warn', 'security'].map((sev) => (
              <button
                key={sev}
                onClick={() => setSeverityFilter(sev)}
                className={`px-3 py-1.5 rounded-lg font-semibold uppercase text-[11px] transition-all cursor-pointer ${
                  severityFilter === sev
                    ? 'bg-[#283E2D] text-white shadow'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                {sev}
              </button>
            ))}
          </div>

          <a
            href="/api/v1/security/audit-logs/export?format=csv"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#223625] hover:bg-[#2C4530] border border-[#335338] text-neutral-200 text-xs font-semibold"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            <span>CSV</span>
          </a>

          <a
            href="/api/v1/security/audit-logs/export?format=json"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#223625] hover:bg-[#2C4530] border border-[#335338] text-neutral-200 text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            <span>JSON</span>
          </a>

          <button
            onClick={fetchLogs}
            disabled={loading}
            className="p-2 rounded-xl bg-[#18261A] border border-[#2A3E2D] hover:bg-[#223625] text-neutral-300 hover:text-white cursor-pointer disabled:opacity-50"
            title="Refresh Audit Logs"
          >
            <RotateCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Live Security Highlights Banner */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#18261A] border border-[#2A3E2D] p-4 rounded-xl space-y-1">
          <span className="text-[10px] text-neutral-400 uppercase font-bold">Total / Security Events</span>
          <div className="text-emerald-400 font-bold text-sm flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            {stats ? `${stats.totalEvents} total / ${stats.securityEvents} security` : 'Loading...'}
          </div>
        </div>

        <div className="bg-[#18261A] border border-[#2A3E2D] p-4 rounded-xl space-y-1">
          <span className="text-[10px] text-neutral-400 uppercase font-bold">Live API Rate Limit</span>
          <div className="text-[#D4AF37] font-bold text-sm flex items-center gap-1.5">
            <Lock className="w-4 h-4" />
            {stats ? `${stats.rateLimitPerMinute.toLocaleString()} req/min active` : 'Loading...'}
          </div>
        </div>

        <div className="bg-[#18261A] border border-[#2A3E2D] p-4 rounded-xl space-y-1">
          <span className="text-[10px] text-neutral-400 uppercase font-bold">MFA Coverage</span>
          <div className="text-cyan-400 font-bold text-sm flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            {stats ? `${stats.mfaEnforcedUsers} / ${stats.totalUsers} users enforced` : 'Loading...'}
          </div>
        </div>

        <div className="bg-[#18261A] border border-[#2A3E2D] p-4 rounded-xl space-y-1">
          <span className="text-[10px] text-neutral-400 uppercase font-bold">Verified Disk Backups</span>
          <div className="text-white font-bold text-sm flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            {stats ? `${stats.verifiedBackupsOnDisk} snapshot(s) verified` : 'Loading...'}
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Search bar */}
      <div className="bg-[#18261A] border border-[#2A3E2D] p-3 rounded-2xl flex items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search action, actor email, resource, or details..."
            className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl pl-9 pr-3 py-1.5 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-[#D4AF37]"
          />
        </div>
        <span className="text-xs text-neutral-400 font-mono">
          {filtered.length} events
        </span>
      </div>

      {/* Log Feed Table */}
      <div className="bg-[#18261A] border border-[#2A3E2D] rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#142016] text-[#A0B0A2] uppercase tracking-wider font-semibold border-b border-[#2A3E2D] text-[10px]">
              <tr>
                <th className="py-3 px-4">Severity</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Resource Target</th>
                <th className="py-3 px-4">Details</th>
                <th className="py-3 px-4">IP / Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#243526]">
              {loading && logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-neutral-400">
                    Loading audit logs...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-neutral-400">
                    No audit events match your current filters.
                  </td>
                </tr>
              ) : (
                filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-[#1E2E21]/60 transition-colors">
                    <td className="py-3 px-4">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                          log.severity === 'security'
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                            : log.severity === 'warn'
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                            : 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20'
                        }`}
                      >
                        {log.severity}
                      </span>
                    </td>

                    <td className="py-3 px-4 font-mono font-bold text-white">
                      {log.action}
                    </td>

                    <td className="py-3 px-4">
                      <div className="font-semibold text-neutral-200">{log.actorEmail}</div>
                      <div className="text-[10px] text-[#D4AF37] uppercase">{log.actorRole}</div>
                    </td>

                    <td className="py-3 px-4 font-mono text-[11px] text-cyan-300">
                      {log.resource}
                    </td>

                    <td className="py-3 px-4 text-neutral-300 max-w-sm truncate">
                      {log.details}
                    </td>

                    <td className="py-3 px-4 text-neutral-400 font-mono text-[11px]">
                      <div>{new Date(log.timestamp).toLocaleTimeString()}</div>
                      <div className="text-[10px] text-neutral-500">{log.ipAddress}</div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
