import React, { useState, useEffect, useRef } from 'react';
import {
  HardDriveDownload,
  ShieldCheck,
  CheckCircle2,
  Clock,
  PlusCircle,
  FileCheck,
  AlertCircle,
  Download,
  Upload,
  RotateCcw,
  Trash2,
  FileCode,
  Save,
  Database,
} from 'lucide-react';
import { Language, translations } from '../i18n.js';
import { Backup, BackupSchedulerStatus } from '../types.js';
import { api } from '../api.js';

interface BackupsViewProps {
  currentLang: Language;
  onDataRestored?: () => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const BackupsView: React.FC<BackupsViewProps> = ({ currentLang, onDataRestored }) => {
  const t = translations[currentLang];
  const [backups, setBackups] = useState<Backup[]>([]);
  const [scheduler, setScheduler] = useState<BackupSchedulerStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [isFetching, setIsFetching] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [snapshotNote, setSnapshotNote] = useState('');

  // Scheduler form state
  const [schedEnabled, setSchedEnabled] = useState(true);
  const [schedInterval, setSchedInterval] = useState(24);
  const [schedRetention, setSchedRetention] = useState(15);
  const [savingSchedule, setSavingSchedule] = useState(false);

  // Confirm modals
  const [pendingRestore, setPendingRestore] = useState<Backup | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Backup | null>(null);

  // Import state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [restoreOnImport, setRestoreOnImport] = useState(false);

  const fetchBackups = async () => {
    setIsFetching(true);
    setErrorMessage(null);
    try {
      const res = await api.getBackups();
      setBackups(res.backups);
      if (res.scheduler) {
        setScheduler(res.scheduler);
        setSchedEnabled(res.scheduler.enabled);
        setSchedInterval(res.scheduler.intervalHours);
        setSchedRetention(res.scheduler.retentionCount);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to load backup ledger');
    } finally {
      setIsFetching(false);
    }
  };

  useEffect(() => {
    fetchBackups();
  }, []);

  const handleCreateSnapshot = async () => {
    setLoading(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const res = await api.createBackup('manual_snapshot', snapshotNote.trim() || undefined);
      setStatusMessage(res.message || `Verified snapshot created: ${res.backup.fileName}`);
      setSnapshotNote('');
      await fetchBackups();
    } catch (err: any) {
      setErrorMessage(`Backup error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (backup: Backup) => {
    setLoading(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const res = await api.verifyBackup(backup.id);
      if (res.verified) {
        setStatusMessage(res.message);
      } else {
        setErrorMessage(res.message);
      }
      await fetchBackups();
    } catch (err: any) {
      setErrorMessage(`Verification failed: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleRestoreConfirmed = async () => {
    if (!pendingRestore) return;
    const target = pendingRestore;
    setPendingRestore(null);
    setLoading(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const res = await api.restoreBackup(target.id);
      setStatusMessage(res.message);
      await fetchBackups();
      if (onDataRestored) await onDataRestored();
    } catch (err: any) {
      setErrorMessage(`Restore failed: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);
    setLoading(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const res = await api.deleteBackup(target.id);
      setStatusMessage(res.message);
      await fetchBackups();
    } catch (err: any) {
      setErrorMessage(`Delete failed: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveSchedule = async () => {
    setSavingSchedule(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const res = await api.updateBackupSchedule({
        enabled: schedEnabled,
        intervalHours: schedInterval,
        retentionCount: schedRetention,
      });
      setScheduler(res.scheduler);
      setStatusMessage(
        res.scheduler.enabled
          ? `Automated backup schedule saved (every ${res.scheduler.intervalHours}h, keep last ${res.scheduler.retentionCount}).`
          : 'Automated backup scheduler paused (manual snapshots remain active).'
      );
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to update backup schedule.');
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setLoading(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await api.importBackup({
        data: parsed,
        fileName: file.name,
        restoreImmediately: restoreOnImport,
      });
      setStatusMessage(res.message);
      await fetchBackups();
      if (res.restored && onDataRestored) {
        await onDataRestored();
      }
    } catch (err: any) {
      setErrorMessage(`Import failed: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight flex items-center gap-2.5">
            <HardDriveDownload className="w-6 h-6 text-cyan-400" />
            {t.backupsAndDr}
          </h1>
          <p className="text-xs text-neutral-400">
            Real disk-backed JSON snapshots, SHA-256 verification, PostgreSQL SQL dumps, import/restore, and automated scheduling.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/v1/database/export?format=sql"
            className="flex items-center gap-1.5 bg-[#1E2E21] hover:bg-[#283E2D] border border-[#2D4532] text-emerald-300 font-semibold px-3 py-2 rounded-xl text-xs transition-all"
          >
            <FileCode className="w-3.5 h-3.5" />
            <span>Export SQL</span>
          </a>

          <a
            href="/api/v1/database/export?format=json"
            className="flex items-center gap-1.5 bg-[#1E2E21] hover:bg-[#283E2D] border border-[#2D4532] text-cyan-300 font-semibold px-3 py-2 rounded-xl text-xs transition-all"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </a>

          <button
            type="button"
            disabled={loading}
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 bg-[#1E2E21] hover:bg-[#283E2D] border border-[#2D4532] text-[#D4AF37] font-semibold px-3 py-2 rounded-xl text-xs transition-all cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import Backup</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={handleImportFile}
          />
        </div>
      </div>

      {statusMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[#18261A] border border-[#2A3E2D] p-5 rounded-2xl">
          <span className="text-xs text-neutral-400 font-semibold uppercase block mb-1">
            Automated Scheduler
          </span>
          <div className="text-base font-bold text-white flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#D4AF37]" />
            {scheduler?.enabled ? `Active • Every ${scheduler.intervalHours}h` : 'Paused (Manual Mode)'}
          </div>
          <span className="text-[11px] text-neutral-400 mt-1 block">
            {scheduler?.nextAutoBackupAt
              ? `Next run: ${new Date(scheduler.nextAutoBackupAt).toLocaleString()}`
              : 'Enable below for automated snapshots'}
          </span>
        </div>

        <div className="bg-[#18261A] border border-[#2A3E2D] p-5 rounded-2xl">
          <span className="text-xs text-neutral-400 font-semibold uppercase block mb-1">
            Verified Disk Archives
          </span>
          <div className="text-base font-bold text-cyan-300 flex items-center gap-2">
            <Database className="w-4 h-4" />
            {scheduler?.diskBackupCount ?? 0} Stored Locally
          </div>
          <span className="text-[11px] text-neutral-400 mt-1 block font-mono">
            /data/backups/ ({formatBytes(scheduler?.totalStorageBytes || 0)})
          </span>
        </div>

        <div className="bg-[#18261A] border border-[#2A3E2D] p-5 rounded-2xl">
          <span className="text-xs text-neutral-400 font-semibold uppercase block mb-1">
            Safety Net Protection
          </span>
          <div className="text-base font-bold text-emerald-400 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5" />
            SHA-256 + Pre-Restore Guard
          </div>
          <span className="text-[11px] text-neutral-400 mt-1 block">
            Auto-snapshots created before restore/delete
          </span>
        </div>
      </div>

      {/* Create Snapshot & Scheduler Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
        {/* Manual Snapshot */}
        <div className="bg-[#18261A] border border-[#2A3E2D] p-5 rounded-2xl space-y-3">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <PlusCircle className="w-4 h-4 text-[#D4AF37]" />
            Create Full Verified Snapshot
          </h2>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={snapshotNote}
              onChange={(e) => setSnapshotNote(e.target.value)}
              placeholder="Optional note (e.g. Before website update)"
              className="flex-1 bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white placeholder-neutral-500 focus:outline-none"
            />
            <button
              onClick={handleCreateSnapshot}
              disabled={loading}
              className="flex items-center justify-center gap-2 bg-[#D4AF37] hover:bg-[#E5C158] text-neutral-950 font-bold px-4 py-2 rounded-xl transition-all cursor-pointer disabled:opacity-50 shrink-0"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{loading ? 'Working...' : 'Create Snapshot'}</span>
            </button>
          </div>
          <label className="flex items-center gap-2 text-[11px] text-neutral-400 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={restoreOnImport}
              onChange={(e) => setRestoreOnImport(e.target.checked)}
              className="accent-[#D4AF37]"
            />
            <span>Automatically restore live database immediately when importing a backup file</span>
          </label>
        </div>

        {/* Auto-Backup Schedule Settings */}
        <div className="bg-[#18261A] border border-[#2A3E2D] p-5 rounded-2xl space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-cyan-400" />
              Automated Backup Schedule
            </h2>
            <label className="flex items-center gap-2 text-neutral-300 cursor-pointer">
              <input
                type="checkbox"
                checked={schedEnabled}
                onChange={(e) => setSchedEnabled(e.target.checked)}
                className="accent-[#D4AF37]"
              />
              <span>{schedEnabled ? 'Enabled' : 'Paused'}</span>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] text-neutral-400 uppercase mb-1">Interval</label>
              <select
                value={schedInterval}
                onChange={(e) => setSchedInterval(Number(e.target.value))}
                className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
              >
                <option value={1}>Every 1 Hour</option>
                <option value={6}>Every 6 Hours</option>
                <option value={12}>Every 12 Hours</option>
                <option value={24}>Every 24 Hours (Daily)</option>
                <option value={48}>Every 48 Hours</option>
                <option value={168}>Weekly (168 Hours)</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-neutral-400 uppercase mb-1">Keep Last (Auto)</label>
              <input
                type="number"
                min={1}
                max={200}
                value={schedRetention}
                onChange={(e) => setSchedRetention(Number(e.target.value))}
                className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={savingSchedule}
              onClick={handleSaveSchedule}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#223625] hover:bg-[#2C4530] border border-[#335338] text-[#D4AF37] font-semibold cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingSchedule ? 'Saving...' : 'Save Schedule'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Backups Ledger */}
      <div className="bg-[#18261A] border border-[#2A3E2D] rounded-2xl overflow-hidden shadow-sm">
        <div className="px-5 py-3.5 bg-[#142016] border-b border-[#2A3E2D] flex items-center justify-between text-xs">
          <span className="font-bold text-white flex items-center gap-2">
            <FileCheck className="w-4 h-4 text-cyan-400" />
            Verified Backup Ledger & Checksums
          </span>
          <span className="text-[11px] text-neutral-400">
            Total Records: {backups.length}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#101911] text-[#A0B0A2] uppercase font-mono text-[10px] border-b border-[#243526]">
              <tr>
                <th className="py-2.5 px-4">Snapshot File</th>
                <th className="py-2.5 px-4">Type & Storage</th>
                <th className="py-2.5 px-4">Size</th>
                <th className="py-2.5 px-4">SHA-256</th>
                <th className="py-2.5 px-4">Created</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#243526] font-mono text-[11px]">
              {isFetching && backups.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-neutral-400 font-sans">
                    Loading backup snapshots...
                  </td>
                </tr>
              ) : backups.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-neutral-400 font-sans">
                    No backup snapshots recorded yet. Click "Create Snapshot" to save a verified archive.
                  </td>
                </tr>
              ) : (
                backups.map((b) => (
                  <tr key={b.id} className="hover:bg-[#1E2E21]">
                    <td className="py-3 px-4">
                      <div className="text-white font-semibold truncate max-w-[230px]" title={b.fileName}>
                        {b.fileName}
                      </div>
                      {b.note && (
                        <div className="text-[10px] text-neutral-400 font-sans mt-0.5 truncate max-w-[230px]">
                          {b.note}
                        </div>
                      )}
                      {b.tableCounts && (
                        <div className="text-[10px] text-emerald-400/80 font-sans mt-0.5">
                          {b.tableCounts.websites} sites • {b.tableCounts.submissions} subs • {b.tableCounts.orders} orders
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-sans">
                      <span className="text-[10px] font-bold uppercase text-neutral-200 block">
                        {b.backupType.replace(/_/g, ' ')}
                      </span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded inline-block mt-0.5 ${
                          b.storedOnDisk
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : 'bg-neutral-800 text-neutral-400 border border-neutral-700'
                        }`}
                      >
                        {b.storedOnDisk ? 'Disk Archive' : 'Metadata Only'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-neutral-300 whitespace-nowrap">
                      {formatBytes(b.sizeBytes)}
                    </td>
                    <td className="py-3 px-4 text-neutral-400 truncate max-w-[140px] text-[10px]" title={b.checksum}>
                      {b.checksum}
                    </td>
                    <td className="py-3 px-4 text-neutral-400 whitespace-nowrap">
                      {new Date(b.createdAt).toLocaleDateString()} {new Date(b.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5 font-sans">
                        <button
                          onClick={() => handleVerify(b)}
                          disabled={loading}
                          className="px-2 py-1 rounded bg-[#223625] hover:bg-[#2C4530] text-emerald-300 font-semibold text-[10px] cursor-pointer disabled:opacity-50"
                          title="Verify SHA-256 & Schema"
                        >
                          Verify
                        </button>
                        {b.storedOnDisk && (
                          <>
                            <a
                              href={`/api/v1/backups/${b.id}/download`}
                              className="p-1.5 rounded bg-[#223625] hover:bg-[#2C4530] text-cyan-300"
                              title="Download JSON Archive"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </a>
                            <a
                              href={`/api/v1/backups/${b.id}/export-sql`}
                              className="p-1.5 rounded bg-[#223625] hover:bg-[#2C4530] text-emerald-300"
                              title="Download PostgreSQL SQL Dump"
                            >
                              <FileCode className="w-3.5 h-3.5" />
                            </a>
                            <button
                              onClick={() => setPendingRestore(b)}
                              disabled={loading}
                              className="px-2 py-1 rounded bg-[#D4AF37]/20 hover:bg-[#D4AF37]/30 border border-[#D4AF37]/40 text-[#D4AF37] font-semibold text-[10px] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              title="Restore Live Database from Snapshot"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Restore
                            </button>
                          </>
                        )}
                        <button
                          onClick={() => setPendingDelete(b)}
                          disabled={loading}
                          className="p-1.5 rounded text-neutral-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer disabled:opacity-50"
                          title="Delete Snapshot"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Restore Confirmation Modal */}
      {pendingRestore && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#18261A] border border-[#D4AF37]/50 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 text-xs">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <RotateCcw className="w-5 h-5 text-[#D4AF37]" />
              Confirm Full Database Restore
            </h3>
            <p className="text-neutral-300 leading-relaxed">
              This will restore the live central database to snapshot <strong className="text-white font-mono">{pendingRestore.fileName}</strong>.
              An automatic <strong className="text-emerald-300">pre-restore safety snapshot</strong> of your current data will be saved first so you can undo anytime.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setPendingRestore(null)}
                className="px-4 py-2 text-neutral-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleRestoreConfirmed}
                className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-neutral-950 font-bold cursor-pointer"
              >
                Restore Now
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {pendingDelete && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#18261A] border border-rose-500/40 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 text-xs">
            <h3 className="text-base font-bold text-rose-300">
              Delete Backup Snapshot?
            </h3>
            <p className="text-neutral-300">
              Permanently remove <strong className="text-white font-mono">{pendingDelete.fileName}</strong> from backup storage?
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setPendingDelete(null)}
                className="px-4 py-2 text-neutral-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteConfirmed}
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
