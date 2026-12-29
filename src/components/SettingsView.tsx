import React, { useState, useEffect } from 'react';
import {
  Server,
  Cloud,
  Database,
  Lock,
  Layers,
  ShieldCheck,
  Save,
  CheckCircle2,
  AlertCircle,
  Sliders,
} from 'lucide-react';
import { Language, translations } from '../i18n.js';
import { SystemSettings } from '../types.js';
import { api } from '../api.js';

interface SettingsViewProps {
  currentLang: Language;
  onSettingsSaved?: (settings: SystemSettings) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ currentLang, onSettingsSaved }) => {
  const t = translations[currentLang];
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [corsText, setCorsText] = useState<string>('*');
  const [storageBytes, setStorageBytes] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    api
      .getSettings()
      .then((res) => {
        setSettings(res.settings);
        setCorsText((res.settings.corsAllowedOrigins || ['*']).join('\n'));
        setStorageBytes(res.storage?.databaseBytes || 0);
      })
      .catch((err: any) => setErrorMsg(err.message || 'Failed to load settings.'))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const parsedOrigins = corsText
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const payload = {
        ...settings,
        corsAllowedOrigins: parsedOrigins.length > 0 ? parsedOrigins : ['*'],
      };
      const res = await api.updateSettings(payload);
      setSettings(res.settings);
      setCorsText((res.settings.corsAllowedOrigins || ['*']).join('\n'));
      setStatusMsg('Platform settings saved and persisted to central database.');
      if (onSettingsSaved) onSettingsSaved(res.settings);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to save system settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-extrabold text-white tracking-tight flex items-center gap-2.5">
          <Server className="w-6 h-6 text-emerald-400" />
          {t.systemSettings} & Platform Controls
        </h1>
        <p className="text-xs text-neutral-400">
          Persistent global configuration, rate limits, retention policies, maintenance mode, and cloud topology.
        </p>
      </div>

      {statusMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Persistent Settings Form */}
      <div className="bg-[#18261A] border border-[#2A3E2D] p-6 rounded-2xl space-y-4 text-xs">
        <div className="flex items-center justify-between border-b border-[#263A29] pb-3">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[#D4AF37]" />
            Global Platform Configuration
          </h2>
          <span className="text-[11px] font-mono text-neutral-400">
            DB File: {(storageBytes / 1024).toFixed(1)} KB
          </span>
        </div>

        {loading || !settings ? (
          <div className="py-6 text-center text-neutral-400">Loading platform configuration...</div>
        ) : (
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Platform Name</label>
                <input
                  type="text"
                  value={settings.platformName}
                  onChange={(e) => setSettings({ ...settings, platformName: e.target.value })}
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Owner / Super Admin Email</label>
                <input
                  type="email"
                  required
                  value={settings.ownerEmail}
                  onChange={(e) => setSettings({ ...settings, ownerEmail: e.target.value })}
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Default Currency</label>
                <select
                  value={settings.defaultCurrency}
                  onChange={(e) => setSettings({ ...settings, defaultCurrency: e.target.value })}
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                >
                  <option value="PKR">PKR (Pakistani Rupee)</option>
                  <option value="USD">USD (US Dollar)</option>
                  <option value="GBP">GBP (British Pound)</option>
                  <option value="AED">AED (UAE Dirham)</option>
                  <option value="SAR">SAR (Saudi Riyal)</option>
                </select>
              </div>

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Default Language</label>
                <select
                  value={settings.defaultLanguage}
                  onChange={(e) => setSettings({ ...settings, defaultLanguage: e.target.value as any })}
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                >
                  <option value="en">English (LTR)</option>
                  <option value="ur">Urdu (RTL)</option>
                  <option value="ar">Arabic (RTL)</option>
                </select>
              </div>

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">API Rate Limit (req/min)</label>
                <input
                  type="number"
                  min={60}
                  max={10000}
                  value={settings.rateLimitPerMinute}
                  onChange={(e) => setSettings({ ...settings, rateLimitPerMinute: Number(e.target.value) })}
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Audit Retention (days)</label>
                <input
                  type="number"
                  min={7}
                  max={3650}
                  value={settings.retentionDays}
                  onChange={(e) => setSettings({ ...settings, retentionDays: Number(e.target.value) })}
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Webhook Retries</label>
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={settings.webhookRetries}
                  onChange={(e) => setSettings({ ...settings, webhookRetries: Number(e.target.value) })}
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Auto-Backup Interval (hours)</label>
                <input
                  type="number"
                  min={1}
                  max={168}
                  value={settings.backupIntervalHours}
                  onChange={(e) => setSettings({ ...settings, backupIntervalHours: Number(e.target.value) })}
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Keep Automated Backups</label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={settings.backupRetentionCount}
                  onChange={(e) => setSettings({ ...settings, backupRetentionCount: Number(e.target.value) })}
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-neutral-300 font-semibold mb-1">
                Allowed CORS Origins (one per line or comma-separated; use <code className="text-[#D4AF37]">*</code> for all)
              </label>
              <textarea
                rows={2}
                value={corsText}
                onChange={(e) => setCorsText(e.target.value)}
                placeholder="https://my-site.vercel.app"
                className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white font-mono text-[11px]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-2">
              <label className="flex items-center gap-2 text-neutral-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.autoBackupEnabled}
                  onChange={(e) => setSettings({ ...settings, autoBackupEnabled: e.target.checked })}
                  className="accent-[#D4AF37]"
                />
                <span>Automated Scheduled Backups</span>
              </label>

              <label className="flex items-center gap-2 text-neutral-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.notificationsEnabled}
                  onChange={(e) => setSettings({ ...settings, notificationsEnabled: e.target.checked })}
                  className="accent-[#D4AF37]"
                />
                <span>System Alerts & Notifications</span>
              </label>

              <label className="flex items-center gap-2 text-amber-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.maintenanceMode}
                  onChange={(e) => setSettings({ ...settings, maintenanceMode: e.target.checked })}
                  className="accent-amber-400"
                />
                <span>Maintenance Mode</span>
              </label>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-[#263A29]">
              <span className="text-[11px] text-neutral-400">
                Last saved: {new Date(settings.updatedAt).toLocaleString()}
              </span>
              <button
                type="submit"
                disabled={saving}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-neutral-950 font-bold cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Saving...' : 'Save Settings'}</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Cloud Architecture Overview */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
        <div className="bg-[#18261A] border border-[#2A3E2D] p-5 rounded-2xl space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-bold text-white flex items-center gap-2">
              <Cloud className="w-4 h-4 text-cyan-400" />
              Zaitoon Core API (REST v1)
            </span>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-400">
              OPERATIONAL
            </span>
          </div>
          <p className="text-neutral-300 leading-relaxed">
            Unified backend serving all registered websites with rate limiting, strict validation, webhook testing, and automated backups.
          </p>
        </div>

        <div className="bg-[#18261A] border border-[#2A3E2D] p-5 rounded-2xl space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-bold text-white flex items-center gap-2">
              <Database className="w-4 h-4 text-emerald-400" />
              Atomic Persistence & Backup Storage
            </span>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-400">
              ACTIVE
            </span>
          </div>
          <p className="text-neutral-300 leading-relaxed">
            All writes use atomic temporary-file swap to prevent corruption, paired with SHA-256 verified disk archives in <code className="text-[#D4AF37]">/data/backups/</code>.
          </p>
        </div>

        <div className="bg-[#18261A] border border-[#2A3E2D] p-5 rounded-2xl space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-bold text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-400" />
              Sync Event Outbox
            </span>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-400">
              ENABLED
            </span>
          </div>
          <p className="text-neutral-300 leading-relaxed">
            Every mutation queues an outbox event for retryable downstream synchronization and auditability.
          </p>
        </div>

        <div className="bg-[#18261A] border border-[#2A3E2D] p-5 rounded-2xl space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-bold text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-rose-400" />
              Security Safeguards
            </span>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-400">
              ENFORCED
            </span>
          </div>
          <p className="text-neutral-300 leading-relaxed">
            Cryptographic API tokens, outbound URL validation, rate limiting, read-only SQL console guardrails, and pre-delete/pre-restore safety backups.
          </p>
        </div>
      </div>

      {/* Vercel 404 Quick Fix Guide */}
      <div className="bg-[#18261A] border border-amber-500/40 p-6 rounded-2xl space-y-4 text-xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-amber-500/20 text-amber-300 font-bold">
              404
            </span>
            <h2 className="text-base font-bold text-white">
              Vercel 404 DEPLOYMENT_NOT_FOUND — حل اور تفصیلی رہنمائی
            </h2>
          </div>
          <span className="px-2.5 py-1 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 uppercase">
            Resolved in Repo
          </span>
        </div>

        <div className="p-3.5 bg-[#142016] border border-[#263A29] rounded-xl text-[11px] text-neutral-300 space-y-1.5">
          <span className="font-bold text-white block">ورسل ڈیش بورڈ میں 1 منٹ میں ٹھیک کرنے کا طریقہ:</span>
          <ol className="list-decimal list-inside space-y-1 text-neutral-400">
            <li>اپنے <strong>Vercel Dashboard</strong> میں جائیں اور اپنا پروجیکٹ کھولیں۔</li>
            <li><strong>Deployments</strong> ٹیب میں جا کر <strong>Redeploy</strong> دبائیں۔</li>
            <li><strong>Settings → Domains</strong> میں ڈومین کو <strong>main</strong> برانچ کے ساتھ لنک کریں۔</li>
          </ol>
        </div>
      </div>

      {/* Direct HTTPS Discovery Links */}
      <div className="bg-[#18261A] border border-[#2A3E2D] p-5 rounded-2xl text-xs space-y-3">
        <div className="font-bold text-white flex items-center gap-2">
          <Cloud className="w-4 h-4 text-[#D4AF37]" />
          Live HTTPS APIs & Platform Links
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="/api/v1" target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-xl bg-[#121C14] border border-[#2A3E2D] hover:border-[#D4AF37]/60 text-[#D4AF37] font-semibold">
            API Root (/api/v1)
          </a>
          <a href="/api/v1/endpoints" target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-xl bg-[#121C14] border border-[#2A3E2D] hover:border-[#D4AF37]/60 text-emerald-300 font-semibold">
            Endpoints Catalog
          </a>
          <a href="/api/v1/links" target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-xl bg-[#121C14] border border-[#2A3E2D] hover:border-[#D4AF37]/60 text-cyan-300 font-semibold">
            All Website Links
          </a>
          <a href="/api/v1/openapi.json" target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-xl bg-[#121C14] border border-[#2A3E2D] hover:border-[#D4AF37]/60 text-neutral-200 font-semibold">
            OpenAPI 3.1.0 Spec
          </a>
        </div>
      </div>

      {/* Production note */}
      <div className="bg-[#18261A] border border-[#2A3E2D] p-4 rounded-2xl text-xs text-neutral-400 flex items-center gap-2">
        <ShieldCheck className="w-4 h-4 text-[#D4AF37] shrink-0" />
        <span>Use the Backups tab anytime to download full JSON archives or PostgreSQL-compatible SQL dumps for offsite disaster recovery.</span>
      </div>
    </div>
  );
};
