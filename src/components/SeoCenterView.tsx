import React, { useState, useEffect } from 'react';
import {
  Search,
  Globe,
  FileCode,
  CheckCircle2,
  ExternalLink,
  Sparkles,
  Copy,
  Check,
  Save,
  AlertTriangle,
} from 'lucide-react';
import { Language, translations } from '../i18n.js';
import { Website, WebsiteSeoConfig } from '../types.js';
import { api } from '../api.js';

interface SeoCenterViewProps {
  currentLang: Language;
  websites: Website[];
  onWebsiteUpdated?: () => Promise<void>;
}

export const SeoCenterView: React.FC<SeoCenterViewProps> = ({
  currentLang,
  websites,
  onWebsiteUpdated,
}) => {
  const t = translations[currentLang];
  const [selectedSiteId, setSelectedSiteId] = useState<string>(websites[0]?.id || '');
  const [copiedSchema, setCopiedSchema] = useState(false);
  const [seoForm, setSeoForm] = useState<WebsiteSeoConfig>({
    metaTitle: '',
    metaDescription: '',
    keywords: [],
    adsenseClientId: '',
    robotsAllow: true,
    canonicalUrl: '',
  });
  const [keywordsInput, setKeywordsInput] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (websites.length > 0 && !websites.some((w) => w.id === selectedSiteId)) {
      setSelectedSiteId(websites[0].id);
    }
  }, [websites, selectedSiteId]);

  const activeSite = websites.find((w) => w.id === selectedSiteId) || websites[0];

  useEffect(() => {
    if (activeSite) {
      const kws = Array.isArray(activeSite.seo?.keywords) ? activeSite.seo.keywords : [];
      setSeoForm({
        metaTitle: activeSite.seo?.metaTitle || activeSite.name,
        metaDescription: activeSite.seo?.metaDescription || activeSite.description,
        keywords: kws,
        adsenseClientId: activeSite.seo?.adsenseClientId || '',
        robotsAllow: activeSite.seo?.robotsAllow ?? true,
        canonicalUrl: activeSite.seo?.canonicalUrl || activeSite.url,
      });
      setKeywordsInput(kws.join(', '));
      setSaveMessage(null);
      setSaveError(null);
    }
  }, [activeSite?.id]);

  const jsonLdString = activeSite
    ? JSON.stringify(
        {
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'WebSite',
              '@id': `${(seoForm.canonicalUrl || activeSite.url).replace(/\/$/, '')}/#website`,
              url: `${(seoForm.canonicalUrl || activeSite.url).replace(/\/$/, '')}/`,
              name: seoForm.metaTitle || activeSite.name,
              description: seoForm.metaDescription || activeSite.description,
              inLanguage: ['en', 'ur', 'ar'],
            },
            {
              '@type': 'Organization',
              '@id': 'https://zaitoon.org/#organization',
              name: 'Zaitoon Universal Platform',
              url: 'https://zaitoon.org',
              founder: {
                '@type': 'Person',
                name: 'Muneeb Ur Rehman',
              },
            },
          ],
        },
        null,
        2
      )
    : '';

  const handleCopySchema = async () => {
    if (!jsonLdString) return;
    try {
      await navigator.clipboard?.writeText(jsonLdString);
      setCopiedSchema(true);
      setTimeout(() => setCopiedSchema(false), 2000);
    } catch {
      // ignore clipboard error
    }
  };

  const handleSaveSeo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSite) return;
    setIsSaving(true);
    setSaveMessage(null);
    setSaveError(null);
    try {
      const keywords = keywordsInput
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);
      await api.updateSeoConfig(activeSite.id, { ...seoForm, keywords });
      setSeoForm((prev) => ({ ...prev, keywords }));
      setSaveMessage(`SEO configuration saved for ${activeSite.name}.`);
      if (onWebsiteUpdated) await onWebsiteUpdated();
    } catch (err: any) {
      setSaveError(err?.message || 'Failed to save SEO settings.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight flex items-center gap-2.5">
            <Search className="w-6 h-6 text-[#D4AF37]" />
            {t.seoCenter} (SEO, AEO, GEO & AdSense)
          </h1>
          <p className="text-xs text-neutral-400">
            Persistent structured schema generator, live XML sitemaps, robots.txt, and AdSense metadata.
          </p>
        </div>

        {/* Website selector */}
        <div className="flex items-center gap-2 bg-[#18261A] border border-[#2A3E2D] px-3 py-1.5 rounded-xl text-xs">
          <Globe className="w-3.5 h-3.5 text-[#D4AF37]" />
          <span className="text-neutral-400">Select Website:</span>
          <select
            value={selectedSiteId}
            onChange={(e) => setSelectedSiteId(e.target.value)}
            className="bg-transparent text-white font-semibold focus:outline-none cursor-pointer"
          >
            {websites.map((w) => (
              <option key={w.id} value={w.id} className="bg-[#18261A] text-white">
                {w.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* SEO Compliance Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-[#18261A] border border-[#2A3E2D] p-4 rounded-xl space-y-1">
          <span className="text-[10px] text-neutral-400 uppercase font-bold">Crawling Policy</span>
          <div className={`font-bold text-sm flex items-center gap-1.5 ${seoForm.robotsAllow ? 'text-emerald-400' : 'text-amber-300'}`}>
            <CheckCircle2 className="w-4 h-4" />
            {seoForm.robotsAllow ? 'Allow Indexing' : 'Disallow All'}
          </div>
        </div>

        <div className="bg-[#18261A] border border-[#2A3E2D] p-4 rounded-xl space-y-1">
          <span className="text-[10px] text-neutral-400 uppercase font-bold">AEO (AI Search Engine)</span>
          <div className="text-[#D4AF37] font-bold text-sm flex items-center gap-1.5">
            <Sparkles className="w-4 h-4" /> Live JSON-LD Endpoint
          </div>
        </div>

        <div className="bg-[#18261A] border border-[#2A3E2D] p-4 rounded-xl space-y-1">
          <span className="text-[10px] text-neutral-400 uppercase font-bold">Google AdSense</span>
          <div className="text-cyan-400 font-bold text-sm flex items-center gap-1.5 truncate">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="truncate">{seoForm.adsenseClientId || 'Not Configured'}</span>
          </div>
        </div>

        <div className="bg-[#18261A] border border-[#2A3E2D] p-4 rounded-xl space-y-1">
          <span className="text-[10px] text-neutral-400 uppercase font-bold">Search Console</span>
          <div className="text-white font-bold text-sm flex items-center gap-1.5">
            <Globe className="w-4 h-4" /> Dynamic XML Sitemap
          </div>
        </div>
      </div>

      {/* Dynamic Sitemaps & Persistent SEO Editor */}
      {!activeSite ? (
        <div className="bg-[#18261A] border border-[#2A3E2D] rounded-2xl p-8 text-center text-xs text-neutral-400">
          No websites registered yet. Add a website to generate sitemaps, robots.txt, and JSON-LD schema.
        </div>
      ) : (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveSeo}
            className="bg-[#18261A] border border-[#2A3E2D] rounded-2xl p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-[#D4AF37]" />
                SEO & Metadata Settings for {activeSite.name}
              </h2>
              <button
                type="submit"
                disabled={isSaving}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-neutral-950 font-bold cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Saving...' : 'Save SEO Config'}</span>
              </button>
            </div>

            {saveMessage && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{saveMessage}</span>
              </div>
            )}

            {saveError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{saveError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Meta Title</label>
                <input
                  type="text"
                  value={seoForm.metaTitle || ''}
                  onChange={(e) => setSeoForm({ ...seoForm, metaTitle: e.target.value })}
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Canonical URL</label>
                <input
                  type="text"
                  value={seoForm.canonicalUrl || ''}
                  onChange={(e) => setSeoForm({ ...seoForm, canonicalUrl: e.target.value })}
                  placeholder="https://example.com"
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-neutral-300 font-semibold mb-1">Meta Description</label>
                <textarea
                  rows={2}
                  value={seoForm.metaDescription || ''}
                  onChange={(e) => setSeoForm({ ...seoForm, metaDescription: e.target.value })}
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Keywords (comma-separated)</label>
                <input
                  type="text"
                  value={keywordsInput}
                  onChange={(e) => setKeywordsInput(e.target.value)}
                  placeholder="quran academy, online classes, zaitoon"
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Google AdSense Publisher ID</label>
                <input
                  type="text"
                  value={seoForm.adsenseClientId || ''}
                  onChange={(e) => setSeoForm({ ...seoForm, adsenseClientId: e.target.value })}
                  placeholder="ca-pub-xxxxxxxxxxxxxxxx"
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <label className="md:col-span-2 flex items-center gap-2.5 bg-[#121C14] border border-[#243526] p-3 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={seoForm.robotsAllow !== false}
                  onChange={(e) => setSeoForm({ ...seoForm, robotsAllow: e.target.checked })}
                  className="accent-[#D4AF37] w-4 h-4"
                />
                <span className="text-neutral-200 font-medium">
                  Allow search engines to crawl and index this website in <code className="text-[#D4AF37]">robots.txt</code>
                </span>
              </label>
            </div>
          </form>

          <div className="bg-[#18261A] border border-[#2A3E2D] rounded-2xl p-6 space-y-5">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <FileCode className="w-5 h-5 text-emerald-400" />
              Central Dynamic Endpoints for {activeSite.name}
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs font-mono">
              <div className="p-4 rounded-xl bg-[#121C14] border border-[#243526] space-y-2">
                <div className="flex items-center justify-between text-neutral-300 font-bold">
                  <span>XML Sitemap</span>
                  <a
                    href={`/api/v1/seo/${activeSite.id}/sitemap.xml`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#D4AF37] hover:underline flex items-center gap-1"
                  >
                    Live <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <code className="text-emerald-300 block truncate">
                  /api/v1/seo/{activeSite.id}/sitemap.xml
                </code>
              </div>

              <div className="p-4 rounded-xl bg-[#121C14] border border-[#243526] space-y-2">
                <div className="flex items-center justify-between text-neutral-300 font-bold">
                  <span>Robots.txt</span>
                  <a
                    href={`/api/v1/seo/${activeSite.id}/robots.txt`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#D4AF37] hover:underline flex items-center gap-1"
                  >
                    Live <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <code className="text-emerald-300 block truncate">
                  /api/v1/seo/{activeSite.id}/robots.txt
                </code>
              </div>

              <div className="p-4 rounded-xl bg-[#121C14] border border-[#243526] space-y-2">
                <div className="flex items-center justify-between text-neutral-300 font-bold">
                  <span>Schema.org JSON</span>
                  <a
                    href={`/api/v1/seo/${activeSite.id}/schema.json`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#D4AF37] hover:underline flex items-center gap-1"
                  >
                    Live <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <code className="text-emerald-300 block truncate">
                  /api/v1/seo/{activeSite.id}/schema.json
                </code>
              </div>
            </div>

            {/* Schema.org Structured Data Preview */}
            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-neutral-300 block">
                  Generated Schema.org (JSON-LD) for Search Engine Optimization
                </span>
                <button
                  onClick={handleCopySchema}
                  className="px-2.5 py-1 rounded-lg bg-[#223625] hover:bg-[#2D4530] text-[#D4AF37] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedSchema ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedSchema ? 'Copied' : 'Copy JSON-LD'}</span>
                </button>
              </div>
              <pre className="p-4 rounded-xl bg-[#0E150F] border border-[#243526] text-[11px] font-mono text-emerald-300 overflow-x-auto">
                {jsonLdString}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
