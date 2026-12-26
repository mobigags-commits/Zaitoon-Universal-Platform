import React, { useState, useEffect } from 'react';
import {
  Code2,
  Copy,
  Check,
  Globe,
  Send,
  CheckCircle2,
  AlertCircle,
  FileCode,
  Sparkles,
  Link2,
  ExternalLink,
  Search,
  Lock,
  Terminal,
} from 'lucide-react';
import { Language, translations } from '../i18n.js';
import { Website } from '../types.js';
import { api } from '../api.js';

interface IntegrationsViewProps {
  currentLang: Language;
  websites: Website[];
  selectedWebsiteId: string;
}

interface EndpointItem {
  group: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string;
  url: string;
  description: string;
  auth: string;
}

interface WebsiteLinksItem {
  id: string;
  name: string;
  category: string;
  status: string;
  websiteUrl: string;
  links: {
    liveSite: string;
    submissionsApi: string;
    ordersApi: string;
    submissionsCsv: string;
    sdkSnippet: string;
    sitemapXml: string;
    robotsTxt: string;
    schemaJson: string;
    pingEndpoint: string;
  };
}

export const IntegrationsView: React.FC<IntegrationsViewProps> = ({
  currentLang,
  websites,
  selectedWebsiteId,
}) => {
  const t = translations[currentLang];
  const [activeSiteId, setActiveSiteId] = useState<string>(
    selectedWebsiteId === 'all' ? websites[0]?.id || '' : selectedWebsiteId
  );
  const [snippetData, setSnippetData] = useState<{
    htmlSnippet: string;
    reactHookSnippet: string;
    curlSnippet: string;
    apiUrl: string;
    apiBaseUrl: string;
    endpoints: Record<string, string>;
  } | null>(null);
  const [snippetLoading, setSnippetLoading] = useState(false);
  const [snippetError, setSnippetError] = useState<string | null>(null);

  const [copiedType, setCopiedType] = useState<string | null>(null);
  const [activeSnippetTab, setActiveSnippetTab] = useState<'react' | 'html' | 'curl' | 'audit'>('react');

  // HTTPS APIs & Links Directory state
  const [endpointsDir, setEndpointsDir] = useState<{
    baseUrl: string;
    apiBaseUrl: string;
    openApiUrl: string;
    totalEndpoints: number;
    endpoints: EndpointItem[];
  } | null>(null);
  const [linksDir, setLinksDir] = useState<{
    baseUrl: string;
    apiBaseUrl: string;
    platformLinks: Record<string, string>;
    websites: WebsiteLinksItem[];
  } | null>(null);
  const [dirSearch, setDirSearch] = useState('');
  const [dirGroup, setDirGroup] = useState('all');

  // Test form state
  const [testFormKey, setTestFormKey] = useState('contact_or_inquiry');
  const [testName, setTestName] = useState('Ahmad Raza');
  const [testEmail, setTestEmail] = useState('ahmad.raza@example.pk');
  const [testMessage, setTestMessage] = useState('Testing live HTTPS API submission from adapter.');
  const [testLoading, setTestLoading] = useState(false);
  const [testResult, setTestResult] = useState<any>(null);

  useEffect(() => {
    if (selectedWebsiteId && selectedWebsiteId !== 'all') {
      setActiveSiteId(selectedWebsiteId);
    } else if (!activeSiteId && websites.length > 0) {
      setActiveSiteId(websites[0].id);
    }
  }, [selectedWebsiteId, websites]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.getEndpointsDirectory(), api.getLinksDirectory()])
      .then(([epRes, linkRes]) => {
        if (cancelled) return;
        setEndpointsDir(epRes);
        setLinksDir(linkRes);
      })
      .catch(() => {
        // non-blocking
      });
    return () => {
      cancelled = true;
    };
  }, [websites.length]);

  useEffect(() => {
    let cancelled = false;
    if (!activeSiteId) {
      setSnippetData(null);
      return;
    }
    setSnippetLoading(true);
    setSnippetError(null);
    api
      .getIntegrationSnippet(activeSiteId)
      .then((data) => {
        if (cancelled) return;
        setSnippetData({
          htmlSnippet: data.htmlSnippet,
          reactHookSnippet: data.reactHookSnippet,
          curlSnippet: data.curlSnippet || '',
          apiUrl: data.apiUrl,
          apiBaseUrl: data.apiBaseUrl || `${data.apiUrl}/api/v1`,
          endpoints: data.endpoints || {},
        });
      })
      .catch((err: any) => {
        if (cancelled) return;
        setSnippetError(err.message || 'Failed to load integration snippet');
        setSnippetData(null);
      })
      .finally(() => {
        if (!cancelled) setSnippetLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeSiteId]);

  const copyToClipboard = async (text: string, type: string) => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2000);
    } catch {
      setSnippetError('Clipboard write failed — please copy manually.');
    }
  };

  const handleSendTestPayload = async (e: React.FormEvent) => {
    e.preventDefault();
    setTestLoading(true);
    setTestResult(null);
    try {
      const res = await api.createSubmission({
        website_id: activeSiteId,
        formKey: testFormKey,
        formName: testFormKey.toUpperCase(),
        customerName: testName,
        customerEmail: testEmail,
        data: {
          customerName: testName,
          customerEmail: testEmail,
          message: testMessage,
          adapterTest: true,
          timestamp: new Date().toISOString(),
        },
      });
      setTestResult(res);
    } catch (err: any) {
      setTestResult({ error: err.message });
    } finally {
      setTestLoading(false);
    }
  };

  const activeSite = websites.find((w) => w.id === activeSiteId) || websites[0];

  const allGroups = Array.from(new Set((endpointsDir?.endpoints || []).map((e) => e.group)));
  const filteredEndpoints = (endpointsDir?.endpoints || []).filter((ep) => {
    const matchGroup = dirGroup === 'all' || ep.group === dirGroup;
    const q = dirSearch.trim().toLowerCase();
    const matchQ =
      !q ||
      ep.path.toLowerCase().includes(q) ||
      ep.url.toLowerCase().includes(q) ||
      ep.description.toLowerCase().includes(q) ||
      ep.method.toLowerCase().includes(q);
    return matchGroup && matchQ;
  });

  const methodBadgeClass = (method: string) => {
    if (method === 'GET') return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
    if (method === 'POST') return 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30';
    if (method === 'PUT') return 'bg-amber-500/20 text-amber-300 border-amber-500/30';
    return 'bg-rose-500/20 text-rose-300 border-rose-500/30';
  };

  const quickLinks = endpointsDir
    ? [
        { key: 'apiBase', label: 'HTTPS API Base URL', url: endpointsDir.apiBaseUrl },
        { key: 'openApi', label: 'OpenAPI 3.1 Spec (Postman)', url: endpointsDir.openApiUrl },
        { key: 'catalog', label: 'All API Endpoints JSON', url: `${endpointsDir.apiBaseUrl}/endpoints` },
        { key: 'linksJson', label: 'All Website Links JSON', url: `${endpointsDir.apiBaseUrl}/links` },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight flex items-center gap-2.5">
            <Code2 className="w-6 h-6 text-[#D4AF37]" />
            {t.clientSdk}, HTTPS APIs & Links
          </h1>
          <p className="text-xs text-neutral-400">
            Ready-to-use HTTPS endpoints, OpenAPI schema, direct website links, and SDK adapters for all {websites.length} registered platforms.
          </p>
        </div>

        {/* Website Selector */}
        <div className="flex items-center gap-2 bg-[#18261A] border border-[#2A3E2D] px-3 py-1.5 rounded-xl text-xs">
          <Globe className="w-3.5 h-3.5 text-[#D4AF37]" />
          <span className="text-neutral-400">Target Website:</span>
          <select
            value={activeSiteId}
            onChange={(e) => setActiveSiteId(e.target.value)}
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

      {/* Quick HTTPS Discovery Cards */}
      {quickLinks.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {quickLinks.map((item) => (
            <div
              key={item.key}
              className="bg-[#18261A] border border-[#2A3E2D] rounded-2xl p-4 space-y-2 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#D4AF37] flex items-center gap-1">
                  <Lock className="w-3 h-3" /> {item.label}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => copyToClipboard(item.url, item.key)}
                    className="p-1 rounded bg-[#223625] hover:bg-[#2C4530] text-neutral-200 cursor-pointer"
                    title="Copy HTTPS Link"
                  >
                    {copiedType === item.key ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="p-1 rounded bg-[#223625] hover:bg-[#2C4530] text-[#D4AF37]"
                    title="Open HTTPS Link"
                  >
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
              <div className="font-mono text-[11px] text-emerald-300 truncate bg-[#121C14] border border-[#243526] px-2.5 py-1.5 rounded-lg">
                {item.url}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Main Split: Code Snippets on Left, Live Adapter Tester on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: 2 Columns - Code Snippets & Audit Report */}
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-[#18261A] border border-[#2A3E2D] rounded-2xl overflow-hidden shadow-sm">
            {/* Snippet Header */}
            <div className="px-5 py-3 bg-[#142016] border-b border-[#2A3E2D] flex items-center justify-between flex-wrap gap-2 text-xs">
              <div className="flex items-center gap-2">
                <FileCode className="w-4 h-4 text-[#D4AF37]" />
                <span className="font-bold text-white">
                  HTTPS Integration Adapter for <span className="text-[#D4AF37]">{activeSite?.name}</span>
                </span>
              </div>

              {/* Tabs */}
              <div className="flex flex-wrap items-center bg-[#1E2E21] p-1 rounded-lg">
                <button
                  onClick={() => setActiveSnippetTab('react')}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-all cursor-pointer ${
                    activeSnippetTab === 'react' ? 'bg-[#D4AF37] text-neutral-950 font-bold' : 'text-neutral-400'
                  }`}
                >
                  React Hook
                </button>
                <button
                  onClick={() => setActiveSnippetTab('html')}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-all cursor-pointer ${
                    activeSnippetTab === 'html' ? 'bg-[#D4AF37] text-neutral-950 font-bold' : 'text-neutral-400'
                  }`}
                >
                  HTML / JS
                </button>
                <button
                  onClick={() => setActiveSnippetTab('curl')}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-all cursor-pointer flex items-center gap-1 ${
                    activeSnippetTab === 'curl' ? 'bg-[#D4AF37] text-neutral-950 font-bold' : 'text-neutral-400'
                  }`}
                >
                  <Terminal className="w-3 h-3" /> cURL
                </button>
                <button
                  onClick={() => setActiveSnippetTab('audit')}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-all cursor-pointer ${
                    activeSnippetTab === 'audit' ? 'bg-[#D4AF37] text-neutral-950 font-bold' : 'text-neutral-400'
                  }`}
                >
                  Audit
                </button>
              </div>
            </div>

            {/* Code Box */}
            <div className="p-4 relative bg-[#0D140E] min-h-[180px]">
              {snippetError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2 mb-3">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{snippetError}</span>
                </div>
              )}

              {snippetLoading && activeSnippetTab !== 'audit' && (
                <div className="py-10 text-center text-xs text-neutral-400 animate-pulse">
                  Loading HTTPS SDK adapter snippet...
                </div>
              )}

              {!snippetLoading && activeSnippetTab === 'react' && snippetData && (
                <div>
                  <button
                    onClick={() => copyToClipboard(snippetData.reactHookSnippet, 'react')}
                    className="absolute top-6 right-6 p-2 rounded-lg bg-[#223625] hover:bg-[#2D4530] text-[#D4AF37] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {copiedType === 'react' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedType === 'react' ? 'Copied' : 'Copy Hook'}</span>
                  </button>
                  <pre className="text-emerald-300 font-mono text-xs overflow-x-auto p-2 leading-relaxed">
                    {snippetData.reactHookSnippet}
                  </pre>
                </div>
              )}

              {!snippetLoading && activeSnippetTab === 'html' && snippetData && (
                <div>
                  <button
                    onClick={() => copyToClipboard(snippetData.htmlSnippet, 'html')}
                    className="absolute top-6 right-6 p-2 rounded-lg bg-[#223625] hover:bg-[#2D4530] text-[#D4AF37] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {copiedType === 'html' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedType === 'html' ? 'Copied' : 'Copy Script'}</span>
                  </button>
                  <pre className="text-emerald-300 font-mono text-xs overflow-x-auto p-2 leading-relaxed">
                    {snippetData.htmlSnippet}
                  </pre>
                </div>
              )}

              {!snippetLoading && activeSnippetTab === 'curl' && snippetData && (
                <div>
                  <button
                    onClick={() => copyToClipboard(snippetData.curlSnippet, 'curl')}
                    className="absolute top-6 right-6 p-2 rounded-lg bg-[#223625] hover:bg-[#2D4530] text-[#D4AF37] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {copiedType === 'curl' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedType === 'curl' ? 'Copied' : 'Copy cURL'}</span>
                  </button>
                  <pre className="text-cyan-300 font-mono text-xs overflow-x-auto p-2 leading-relaxed">
                    {snippetData.curlSnippet}
                  </pre>
                </div>
              )}

              {activeSnippetTab === 'audit' && (
                <div className="space-y-4 text-xs text-neutral-300 p-2 leading-relaxed">
                  <div className="p-3 bg-[#162419] rounded-xl border border-[#263C2A] space-y-2">
                    <span className="font-bold text-[#D4AF37] text-sm block">
                      Phase 1 Source Inspection & Diagnostic Audit
                    </span>
                    <p>
                      <strong>Endpoint URL:</strong>{' '}
                      <a href={activeSite?.url} target="_blank" rel="noreferrer" className="text-cyan-400 underline">
                        {activeSite?.url}
                      </a>
                    </p>
                    <p>
                      <strong>Connection Status:</strong>{' '}
                      <span className={activeSite?.status === 'active' ? 'text-emerald-400 font-semibold' : 'text-amber-300 font-semibold'}>
                        {activeSite?.status?.toUpperCase()} (HTTP {activeSite?.health?.httpStatus ?? 'N/A'})
                      </span>
                    </p>
                    {activeSite?.auditNote ? (
                      <p className="text-amber-200 bg-amber-500/10 border border-amber-500/30 p-2 rounded-lg">
                        <strong>Inspection Finding:</strong> {activeSite.auditNote}
                      </p>
                    ) : (
                      <>
                        <p>
                          <strong>Frontend Framework:</strong> React SPA with Vite + Tailwind CSS.
                        </p>
                        <p>
                          <strong>Target Integration:</strong> Route form submissions to{' '}
                          <code className="text-emerald-300">POST /api/v1/submissions</code> over HTTPS with Bearer API Key.
                        </p>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Direct HTTPS Links for Selected Website */}
          {snippetData && Object.keys(snippetData.endpoints).length > 0 && (
            <div className="bg-[#18261A] border border-[#2A3E2D] rounded-2xl p-5 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Link2 className="w-4 h-4 text-[#D4AF37]" />
                Direct HTTPS Links for {activeSite?.name}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {Object.entries(snippetData.endpoints).map(([label, url]) => (
                  <div
                    key={label}
                    className="flex items-center justify-between gap-2 bg-[#121C14] border border-[#243526] rounded-xl px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase font-bold text-neutral-400">
                        {label.replace(/([A-Z])/g, ' $1').trim()}
                      </div>
                      <div className="font-mono text-[11px] text-emerald-300 truncate">{url}</div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => copyToClipboard(url, `site-${label}`)}
                        className="p-1.5 rounded-lg bg-[#223625] hover:bg-[#2C4530] text-neutral-200 cursor-pointer"
                        title="Copy URL"
                      >
                        {copiedType === `site-${label}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <a
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="p-1.5 rounded-lg bg-[#223625] hover:bg-[#2C4530] text-[#D4AF37]"
                        title="Open URL"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: 1 Column - Live API Sandbox Tester */}
        <div className="bg-[#18261A] border border-[#2A3E2D] rounded-2xl p-5 shadow-sm space-y-4 text-xs h-fit">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#D4AF37]" />
              Live API Connection Tester
            </h2>
            <p className="text-[11px] text-neutral-400 mt-0.5">
              Simulate an incoming HTTPS submission from {activeSite?.name} to verify central intake.
            </p>
          </div>

          <form onSubmit={handleSendTestPayload} className="space-y-3">
            <div>
              <label className="block text-neutral-300 font-semibold mb-1">Form Key</label>
              <input
                type="text"
                value={testFormKey}
                onChange={(e) => setTestFormKey(e.target.value)}
                className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white font-mono"
              />
            </div>

            <div>
              <label className="block text-neutral-300 font-semibold mb-1">Customer / Applicant</label>
              <input
                type="text"
                value={testName}
                onChange={(e) => setTestName(e.target.value)}
                className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
              />
            </div>

            <div>
              <label className="block text-neutral-300 font-semibold mb-1">Email</label>
              <input
                type="email"
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
              />
            </div>

            <div>
              <label className="block text-neutral-300 font-semibold mb-1">Payload Content</label>
              <textarea
                rows={2}
                value={testMessage}
                onChange={(e) => setTestMessage(e.target.value)}
                className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
              />
            </div>

            <button
              type="submit"
              disabled={testLoading || !activeSiteId}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8972E] text-neutral-950 font-bold transition-all disabled:opacity-50 cursor-pointer shadow-md"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{testLoading ? 'Transmitting...' : 'Send Live Test Payload'}</span>
            </button>
          </form>

          {testResult && (
            <div
              className={`p-3 rounded-xl border font-mono text-[11px] ${
                testResult.success
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              }`}
            >
              {testResult.success ? (
                <div>
                  <div className="font-bold flex items-center gap-1 mb-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> 201 Created
                  </div>
                  <div>ID: {testResult.submissionId}</div>
                  <div>Status: {testResult.status}</div>
                </div>
              ) : (
                <div>Error: {testResult.error}</div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Complete HTTPS REST API Endpoints Catalog */}
      {endpointsDir && (
        <div className="bg-[#18261A] border border-[#2A3E2D] rounded-2xl overflow-hidden shadow-sm">
          <div className="px-5 py-4 bg-[#142016] border-b border-[#2A3E2D] flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Lock className="w-4 h-4 text-emerald-400" />
                Complete HTTPS API Directory ({filteredEndpoints.length} / {endpointsDir.totalEndpoints} Endpoints)
              </h2>
              <p className="text-[11px] text-neutral-400">
                Every route supports HTTPS with JSON responses. Import the OpenAPI 3.1 link into Postman or Swagger.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="flex items-center gap-1.5 bg-[#1E2E21] border border-[#2D4532] px-2.5 py-1.5 rounded-xl">
                <Search className="w-3.5 h-3.5 text-neutral-400" />
                <input
                  type="text"
                  value={dirSearch}
                  onChange={(e) => setDirSearch(e.target.value)}
                  placeholder="Search endpoints..."
                  className="bg-transparent text-white placeholder-neutral-500 focus:outline-none w-40"
                />
              </div>
              <select
                value={dirGroup}
                onChange={(e) => setDirGroup(e.target.value)}
                className="bg-[#1E2E21] border border-[#2D4532] text-neutral-200 rounded-xl px-2.5 py-1.5 focus:outline-none cursor-pointer"
              >
                <option value="all" className="bg-[#18261A]">All Groups</option>
                {allGroups.map((g) => (
                  <option key={g} value={g} className="bg-[#18261A]">{g}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#101911] text-[#A0B0A2] uppercase font-mono text-[10px] border-b border-[#243526] sticky top-0">
                <tr>
                  <th className="py-2.5 px-4">Method</th>
                  <th className="py-2.5 px-4">HTTPS Endpoint URL</th>
                  <th className="py-2.5 px-4">Description</th>
                  <th className="py-2.5 px-4">Auth</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#243526]">
                {filteredEndpoints.map((ep, idx) => (
                  <tr key={`${ep.method}-${ep.path}-${idx}`} className="hover:bg-[#1E2E21]/60">
                    <td className="py-2.5 px-4">
                      <span className={`px-2 py-0.5 rounded border font-mono text-[10px] font-bold ${methodBadgeClass(ep.method)}`}>
                        {ep.method}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-emerald-300 max-w-md truncate">
                      {ep.url}
                    </td>
                    <td className="py-2.5 px-4 text-neutral-300">{ep.description}</td>
                    <td className="py-2.5 px-4 text-[10px] text-neutral-400 whitespace-nowrap">{ep.auth}</td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => copyToClipboard(ep.url, `ep-${idx}`)}
                          className="p-1.5 rounded-lg bg-[#223625] hover:bg-[#2C4530] text-neutral-200 cursor-pointer"
                          title="Copy HTTPS URL"
                        >
                          {copiedType === `ep-${idx}` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {ep.method === 'GET' && !ep.path.includes(':') && (
                          <a
                            href={ep.url}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1.5 rounded-lg bg-[#223625] hover:bg-[#2C4530] text-[#D4AF37]"
                            title="Open Endpoint"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* All Connected Websites HTTPS Links Table */}
      {linksDir && linksDir.websites.length > 0 && (
        <div className="bg-[#18261A] border border-[#2A3E2D] rounded-2xl overflow-hidden shadow-sm">
          <div className="px-5 py-4 bg-[#142016] border-b border-[#2A3E2D]">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Link2 className="w-4 h-4 text-[#D4AF37]" />
              Connected Websites HTTPS Links Directory ({linksDir.websites.length} Websites)
            </h2>
            <p className="text-[11px] text-neutral-400">
              Direct HTTPS site links, XML sitemaps, robots.txt, JSON-LD schema, and CSV export links for every website.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#101911] text-[#A0B0A2] uppercase font-mono text-[10px] border-b border-[#243526]">
                <tr>
                  <th className="py-2.5 px-4">Website</th>
                  <th className="py-2.5 px-4">Live HTTPS Site</th>
                  <th className="py-2.5 px-4">SEO & Discovery Links</th>
                  <th className="py-2.5 px-4 text-right">API & Export</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#243526]">
                {linksDir.websites.map((w) => (
                  <tr key={w.id} className="hover:bg-[#1E2E21]/60">
                    <td className="py-3 px-4">
                      <div className="font-bold text-white">{w.name}</div>
                      <div className="text-[10px] font-mono text-neutral-400">{w.id}</div>
                    </td>
                    <td className="py-3 px-4">
                      <a
                        href={w.links.liveSite}
                        target="_blank"
                        rel="noreferrer"
                        className="text-cyan-300 hover:underline font-mono text-[11px] flex items-center gap-1 max-w-xs truncate"
                      >
                        <span className="truncate">{w.links.liveSite}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <a
                          href={w.links.sitemapXml}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2 py-1 rounded bg-[#223625] hover:bg-[#2C4530] text-emerald-300 text-[10px] font-semibold"
                        >
                          sitemap.xml
                        </a>
                        <a
                          href={w.links.robotsTxt}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2 py-1 rounded bg-[#223625] hover:bg-[#2C4530] text-neutral-200 text-[10px] font-semibold"
                        >
                          robots.txt
                        </a>
                        <a
                          href={w.links.schemaJson}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2 py-1 rounded bg-[#223625] hover:bg-[#2C4530] text-[#D4AF37] text-[10px] font-semibold"
                        >
                          schema.json
                        </a>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <a
                          href={w.links.sdkSnippet}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2 py-1 rounded bg-[#223625] hover:bg-[#2C4530] text-cyan-300 text-[10px] font-semibold"
                        >
                          SDK JSON
                        </a>
                        <a
                          href={w.links.submissionsCsv}
                          className="px-2 py-1 rounded bg-[#223625] hover:bg-[#2C4530] text-emerald-300 text-[10px] font-semibold"
                        >
                          CSV
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
