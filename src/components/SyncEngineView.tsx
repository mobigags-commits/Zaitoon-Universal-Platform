import React, { useState, useEffect } from 'react';
import {
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  RotateCw,
  Layers,
  Trash2,
} from 'lucide-react';
import { Language, translations } from '../i18n.js';
import { SyncOutbox } from '../types.js';
import { api } from '../api.js';

interface SyncEngineViewProps {
  currentLang: Language;
}

export const SyncEngineView: React.FC<SyncEngineViewProps> = ({ currentLang }) => {
  const t = translations[currentLang];
  const [queue, setQueue] = useState<SyncOutbox[]>([]);
  const [status, setStatus] = useState<{ isSyncing: boolean; lastSyncTimestamp: string; pendingItems: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [isFetching, setIsFetching] = useState(true);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchSyncStatus = async () => {
    setIsFetching(true);
    setErrorMsg(null);
    try {
      const data = await api.getSyncOutbox();
      setQueue(data.queue);
      setStatus(data.status);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to load outbox sync status');
    } finally {
      setIsFetching(false);
    }
  };

  useEffect(() => {
    fetchSyncStatus();
  }, []);

  const handleTriggerSync = async () => {
    setLoading(true);
    setSuccessMsg(null);
    setErrorMsg(null);
    try {
      const res = await api.triggerSync();
      setSuccessMsg(res.message);
      await fetchSyncStatus();
    } catch (err: any) {
      setErrorMsg(err.message || 'Outbox synchronization failed');
    } finally {
      setLoading(false);
    }
  };

  const handleRetryItem = async (id: string) => {
    setRetryingId(id);
    setSuccessMsg(null);
    setErrorMsg(null);
    try {
      const res = await api.retrySyncItem(id);
      setSuccessMsg(res.message);
      await fetchSyncStatus();
    } catch (err: any) {
      setErrorMsg(err.message || 'Retry failed');
    } finally {
      setRetryingId(null);
    }
  };

  const handleDeleteItem = async (id: string) => {
    setSuccessMsg(null);
    setErrorMsg(null);
    try {
      const res = await api.deleteSyncItem(id);
      setSuccessMsg(res.message);
      await fetchSyncStatus();
    } catch (err: any) {
      setErrorMsg(err.message || 'Delete failed');
    }
  };

  const handleClearSynced = async () => {
    setClearing(true);
    setSuccessMsg(null);
    setErrorMsg(null);
    try {
      const res = await api.clearSyncedOutbox();
      setSuccessMsg(res.message);
      await fetchSyncStatus();
    } catch (err: any) {
      setErrorMsg(err.message || 'Clear history failed');
    } finally {
      setClearing(false);
    }
  };

  const syncedCount = queue.filter((q) => q.status === 'synced').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight flex items-center gap-2.5">
            <RefreshCw className="w-6 h-6 text-amber-400" />
            {t.dataSync} (Cloud SQL ⇄ Firestore)
          </h1>
          <p className="text-xs text-neutral-400">
            Event outbox synchronization engine maintaining real-time dashboard projections.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {syncedCount > 0 && (
            <button
              onClick={handleClearSynced}
              disabled={clearing}
              className="flex items-center gap-1.5 bg-[#223625] hover:bg-[#2C4530] border border-[#335338] text-neutral-200 font-semibold px-3.5 py-2 rounded-xl text-xs transition-all cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-400" />
              <span>{clearing ? 'Clearing...' : `Clear Synced (${syncedCount})`}</span>
            </button>
          )}
          <button
            onClick={handleTriggerSync}
            disabled={loading}
            className="flex items-center gap-2 bg-[#D4AF37] hover:bg-[#E5C158] text-neutral-950 font-bold px-4 py-2 rounded-xl text-xs shadow-md shadow-[#D4AF37]/20 transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Synchronizing...' : 'Trigger Immediate Sync'}</span>
          </button>
        </div>
      </div>

      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Sync Status Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[#18261A] border border-[#2A3E2D] p-5 rounded-2xl">
          <span className="text-xs text-neutral-400 font-semibold uppercase block mb-1">
            Sync Pipeline Status
          </span>
          <div className="text-xl font-bold text-emerald-400 flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5" />
            {(status?.pendingItems || 0) > 0 ? 'Pending Queue Items' : 'Active & Reconciled'}
          </div>
          <span className="text-[11px] text-neutral-400 mt-1 block">
            Persistent Write-Ahead Outbox
          </span>
        </div>

        <div className="bg-[#18261A] border border-[#2A3E2D] p-5 rounded-2xl">
          <span className="text-xs text-neutral-400 font-semibold uppercase block mb-1">
            Last Successful Sync
          </span>
          <div className="text-sm font-mono font-bold text-white">
            {status?.lastSyncTimestamp ? new Date(status.lastSyncTimestamp).toLocaleString() : 'Just now'}
          </div>
          <span className="text-[11px] text-neutral-400 mt-1 block">
            Real-Time Event Projection
          </span>
        </div>

        <div className="bg-[#18261A] border border-[#2A3E2D] p-5 rounded-2xl">
          <span className="text-xs text-neutral-400 font-semibold uppercase block mb-1">
            Pending Outbox Items
          </span>
          <div className="text-2xl font-extrabold text-[#D4AF37]">
            {status ? status.pendingItems : 0}
          </div>
          <span className="text-[11px] text-neutral-400 mt-1 block">
            {syncedCount} reconciled in log
          </span>
        </div>
      </div>

      {/* Outbox Queue Table */}
      <div className="bg-[#18261A] border border-[#2A3E2D] rounded-2xl overflow-hidden shadow-sm">
        <div className="px-5 py-3.5 bg-[#142016] border-b border-[#2A3E2D] flex items-center justify-between text-xs">
          <span className="font-bold text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#D4AF37]" />
            Transactional Event Outbox Queue
          </span>
          <span className="text-[11px] text-neutral-400">
            Total Queue Depth: {queue.length}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#101911] text-[#A0B0A2] uppercase font-mono text-[10px] border-b border-[#243526]">
              <tr>
                <th className="py-2.5 px-4">Event ID</th>
                <th className="py-2.5 px-4">Entity Type</th>
                <th className="py-2.5 px-4">Website ID</th>
                <th className="py-2.5 px-4">Operation</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Timestamp</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#243526]">
              {isFetching && queue.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-neutral-400">
                    Loading synchronization outbox queue...
                  </td>
                </tr>
              ) : queue.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-neutral-400">
                    Outbox queue is empty. All changes are reconciled.
                  </td>
                </tr>
              ) : (
                queue.map((item) => (
                  <tr key={item.id} className="hover:bg-[#1E2E21] font-mono text-[11px]">
                    <td className="py-2.5 px-4 text-[#D4AF37]">{item.id}</td>
                    <td className="py-2.5 px-4 text-white uppercase">{item.entityType}</td>
                    <td className="py-2.5 px-4 text-neutral-400">{item.website_id}</td>
                    <td className="py-2.5 px-4 text-cyan-300 font-bold">{item.operation}</td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          item.status === 'synced'
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : item.status === 'failed'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-neutral-400">
                      {new Date(item.lastAttempt).toLocaleTimeString()}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => handleRetryItem(item.id)}
                          disabled={retryingId === item.id}
                          className="p-1.5 rounded-lg bg-[#223625] hover:bg-[#2C4530] text-[#D4AF37] cursor-pointer disabled:opacity-50"
                          title="Retry / Re-sync Item"
                        >
                          <RotateCw className={`w-3.5 h-3.5 ${retryingId === item.id ? 'animate-spin' : ''}`} />
                        </button>
                        <button
                          onClick={() => handleDeleteItem(item.id)}
                          className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                          title="Delete Outbox Entry"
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
    </div>
  );
};
