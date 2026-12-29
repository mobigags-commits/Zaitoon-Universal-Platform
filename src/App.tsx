import React, { useState, useEffect, useRef } from 'react';
import { Header } from './components/Header.js';
import { Sidebar } from './components/Sidebar.js';
import { DashboardView } from './components/DashboardView.js';
import { WebsitesView } from './components/WebsitesView.js';
import { AddWebsiteModal } from './components/AddWebsiteModal.js';
import { SubmissionsView } from './components/SubmissionsView.js';
import { OrdersView } from './components/OrdersView.js';
import { DatabaseView } from './components/DatabaseView.js';
import { SyncEngineView } from './components/SyncEngineView.js';
import { UsersView } from './components/UsersView.js';
import { IntegrationsView } from './components/IntegrationsView.js';
import { BackupsView } from './components/BackupsView.js';
import { SecurityAuditView } from './components/SecurityAuditView.js';
import { SeoCenterView } from './components/SeoCenterView.js';
import { SettingsView } from './components/SettingsView.js';
import { ErrorBoundary } from './components/ErrorBoundary.js';
import { Language, isRTL } from './i18n.js';
import { Website, FormSubmission, OrderBooking, User, DashboardMetrics, AuditLog, SystemSettings } from './types.js';
import { api } from './api.js';
import { AlertTriangle, RotateCw, Loader2 } from 'lucide-react';

export default function App() {
  const [currentLang, setCurrentLang] = useState<Language>('en');
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [selectedWebsiteId, setSelectedWebsiteId] = useState<string>(() => {
    try {
      return localStorage.getItem('zaitoon_selected_website_id') || 'all';
    } catch {
      return 'all';
    }
  });
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isPinging, setIsPinging] = useState(false);

  // Core Data
  const [websites, setWebsites] = useState<Website[]>([]);
  const [submissions, setSubmissions] = useState<FormSubmission[]>([]);
  const [orders, setOrders] = useState<OrderBooking[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [healthInfo, setHealthInfo] = useState<any | null>(null);
  const [defaultCurrency, setDefaultCurrency] = useState<string>('PKR');
  const [recentActivity, setRecentActivity] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settingsHydratedRef = useRef(false);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast({ message, type });
    toastTimerRef.current = setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Sync RTL with language
  useEffect(() => {
    const rtl = isRTL(currentLang);
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
    document.documentElement.lang = currentLang;
  }, [currentLang]);

  // Persist selected website filter preference locally
  useEffect(() => {
    try {
      localStorage.setItem('zaitoon_selected_website_id', selectedWebsiteId);
    } catch {
      // ignore storage quota errors
    }
  }, [selectedWebsiteId]);

  // Persist language change to central backend settings
  const handleLanguageChange = async (lang: Language) => {
    setCurrentLang(lang);
    try {
      await api.updateSettings({ defaultLanguage: lang });
    } catch {
      // UI remains switched even if background sync fails temporarily
    }
  };

  // Load all initial data from Zaitoon Core API
  const refreshData = async () => {
    try {
      setLoadError(null);
      const [dashData, sitesData, subsData, ordersData, usersData, healthData, settingsData] = await Promise.all([
        api.getDashboard(),
        api.getWebsites(),
        api.getSubmissions({ limit: 200 }),
        api.getOrders(),
        api.getUsers(),
        api.getHealth().catch(() => null),
        api.getSettings().catch(() => null),
      ]);

      setMetrics(dashData.metrics);
      setRecentActivity(dashData.recentActivity);
      setWebsites(sitesData.websites);
      setSubmissions(subsData.submissions);
      setOrders(ordersData.orders);
      setUsers(usersData.users);
      if (healthData) setHealthInfo(healthData);
      if (settingsData?.settings) {
        setDefaultCurrency(settingsData.settings.defaultCurrency || 'PKR');
        if (!settingsHydratedRef.current) {
          settingsHydratedRef.current = true;
          const savedLang = settingsData.settings.defaultLanguage;
          if (savedLang === 'en' || savedLang === 'ur' || savedLang === 'ar') {
            setCurrentLang(savedLang);
          }
        }
      }
      if (
        selectedWebsiteId !== 'all' &&
        !sitesData.websites.some((w) => w.id === selectedWebsiteId)
      ) {
        setSelectedWebsiteId('all');
      }
    } catch (err: any) {
      const msg = err?.message || 'Unable to connect to Zaitoon Core API.';
      setLoadError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshData();
  }, []);

  // Handler: Ping all registered websites
  const handlePingAll = async () => {
    setIsPinging(true);
    try {
      const res = await api.pingAllWebsites();
      const healthyCount = res.results.filter((r) => r.status === 'healthy').length;
      showToast(`Pinging complete: ${healthyCount}/${res.results.length} websites reachable.`);
      await refreshData();
    } catch (err: any) {
      showToast(`Ping failed: ${err.message}`, 'error');
    } finally {
      setIsPinging(false);
    }
  };

  // Handler: Ping single website
  const handlePingWebsite = async (id: string) => {
    try {
      const res = await api.pingWebsite(id);
      const status = res.result?.status || res.website?.health?.status || 'checked';
      const httpCode = res.result?.httpStatus ? ` (HTTP ${res.result.httpStatus})` : '';
      showToast(`${res.website?.name || id}: ${status}${httpCode}`, status === 'healthy' ? 'success' : 'error');
      await refreshData();
    } catch (err: any) {
      showToast(`Ping failed: ${err.message}`, 'error');
      throw err;
    }
  };

  // Handler: Test webhook for a website
  const handleTestWebhook = async (id: string) => {
    try {
      const res = await api.testWebhook(id);
      if (res.success) {
        showToast(res.message || `Webhook responded (HTTP ${res.httpStatus || 200}).`);
      } else {
        showToast(res.error || 'Webhook delivery failed.', 'error');
      }
      return res;
    } catch (err: any) {
      showToast(`Webhook test failed: ${err.message}`, 'error');
      throw err;
    }
  };

  // Handler: Add Website
  const handleAddWebsite = async (data: any) => {
    try {
      const res = await api.createWebsite(data);
      showToast(`Website "${res.website.name}" registered successfully.`);
      await refreshData();
    } catch (err: any) {
      showToast(`Error: ${err.message}`, 'error');
      throw err;
    }
  };

  // Handler: Update Website
  const handleUpdateWebsite = async (id: string, data: Partial<Website>) => {
    try {
      await api.updateWebsite(id, data);
      showToast('Website configurations updated.');
      await refreshData();
    } catch (err: any) {
      showToast(`Error: ${err.message}`, 'error');
      throw err;
    }
  };

  // Handler: Regenerate API Key
  const handleRegenerateKey = async (id: string) => {
    try {
      await api.regenerateApiKey(id);
      showToast('New API token generated & persisted.');
      await refreshData();
    } catch (err: any) {
      showToast(`Error: ${err.message}`, 'error');
    }
  };

  // Handler: Delete Website (Safeguarded with automatic pre-delete backup)
  const handleDeleteWebsite = async (id: string) => {
    try {
      const res = await api.deleteWebsite(id);
      if (selectedWebsiteId === id) setSelectedWebsiteId('all');
      showToast(res.safetyBackupId ? 'Website removed. Safety snapshot created.' : 'Website deregistered. Historical records safeguarded.');
      await refreshData();
    } catch (err: any) {
      showToast(`Error: ${err.message}`, 'error');
    }
  };

  // Handler: Update Submission Status
  const handleUpdateSubmissionStatus = async (id: string, status: string, notes?: string) => {
    try {
      await api.updateSubmissionStatus(id, status, notes);
      showToast(`Submission status updated to ${status}.`);
      await refreshData();
    } catch (err: any) {
      showToast(`Error: ${err.message}`, 'error');
    }
  };

  // Handler: Update Submission details / notes
  const handleUpdateSubmission = async (
    id: string,
    data: Partial<Pick<FormSubmission, 'notes' | 'status' | 'customerName' | 'customerEmail' | 'customerPhone'>>
  ) => {
    try {
      await api.updateSubmission(id, data);
      showToast('Submission notes & details saved.');
      await refreshData();
    } catch (err: any) {
      showToast(`Error: ${err.message}`, 'error');
      throw err;
    }
  };

  // Handler: Bulk update submission statuses
  const handleBulkUpdateSubmissions = async (ids: string[], status: string) => {
    try {
      const res = await api.bulkUpdateSubmissionStatus(ids, status);
      showToast(`Updated ${res.updated} submission(s) to ${status}.`);
      await refreshData();
    } catch (err: any) {
      showToast(`Bulk update failed: ${err.message}`, 'error');
      throw err;
    }
  };

  // Handler: Delete Submission
  const handleDeleteSubmission = async (id: string) => {
    try {
      await api.deleteSubmission(id);
      showToast('Submission deleted.');
      await refreshData();
    } catch (err: any) {
      showToast(`Error: ${err.message}`, 'error');
    }
  };

  // Handler: Create Submission
  const handleCreateSubmission = async (data: any) => {
    try {
      await api.createSubmission(data);
      showToast('Form submission persisted to central database.');
      await refreshData();
    } catch (err: any) {
      showToast(`Error: ${err.message}`, 'error');
      throw err;
    }
  };

  // Handler: Create Order
  const handleCreateOrder = async (orderData: Partial<OrderBooking>) => {
    try {
      await api.createOrder(orderData);
      showToast('Order / booking recorded in central ledger.');
      await refreshData();
    } catch (err: any) {
      showToast(`Error: ${err.message}`, 'error');
      throw err;
    }
  };

  // Handler: Update Order
  const handleUpdateOrder = async (id: string, orderData: Partial<OrderBooking>) => {
    try {
      await api.updateOrder(id, orderData);
      showToast('Order status & details updated.');
      await refreshData();
    } catch (err: any) {
      showToast(`Error: ${err.message}`, 'error');
      throw err;
    }
  };

  // Handler: Delete Order
  const handleDeleteOrder = async (id: string) => {
    try {
      await api.deleteOrder(id);
      showToast('Order removed from ledger.');
      await refreshData();
    } catch (err: any) {
      showToast(`Error: ${err.message}`, 'error');
    }
  };

  // Handler: Create User
  const handleCreateUser = async (userData: Partial<User>) => {
    try {
      await api.createUser(userData);
      showToast('New user account provisioned.');
      await refreshData();
    } catch (err: any) {
      showToast(`Error: ${err.message}`, 'error');
      throw err;
    }
  };

  // Handler: Update User
  const handleUpdateUser = async (id: string, userData: Partial<User>) => {
    try {
      await api.updateUser(id, userData);
      showToast('User permissions updated.');
      await refreshData();
    } catch (err: any) {
      showToast(`Error: ${err.message}`, 'error');
      throw err;
    }
  };

  // Handler: Delete User
  const handleDeleteUser = async (id: string) => {
    try {
      await api.deleteUser(id);
      showToast('User account deleted.');
      await refreshData();
    } catch (err: any) {
      showToast(`Error: ${err.message}`, 'error');
    }
  };

  // Handler: Trigger Outbox Sync
  const handleTriggerSync = async () => {
    try {
      await api.triggerSync();
      showToast('All outbox records synchronized.');
      await refreshData();
    } catch (err: any) {
      showToast(`Sync Error: ${err.message}`, 'error');
    }
  };

  const handleSettingsSaved = (savedSettings: SystemSettings) => {
    if (savedSettings.defaultLanguage === 'en' || savedSettings.defaultLanguage === 'ur' || savedSettings.defaultLanguage === 'ar') {
      setCurrentLang(savedSettings.defaultLanguage);
    }
    if (savedSettings.defaultCurrency) {
      setDefaultCurrency(savedSettings.defaultCurrency);
    }
    showToast('Platform settings saved permanently.');
    refreshData();
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#0D150E] text-neutral-100 flex flex-col font-sans">
        {/* Toast Notification */}
        {toast && (
          <div
            className={`fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl shadow-2xl text-xs font-semibold flex items-center gap-2 border ${
              toast.type === 'error'
                ? 'bg-[#2A1215] border-rose-500/60 text-rose-200'
                : 'bg-[#1E2E21] border-[#D4AF37] text-white'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                toast.type === 'error' ? 'bg-rose-400' : 'bg-[#D4AF37]'
              }`}
            ></span>
            <span>{toast.message}</span>
          </div>
        )}

        {/* Top Header */}
        <Header
          currentLang={currentLang}
          onLanguageChange={handleLanguageChange}
          websites={websites}
          selectedWebsiteId={selectedWebsiteId}
          onSelectWebsite={setSelectedWebsiteId}
          onOpenAddModal={() => setIsAddModalOpen(true)}
          onPingAll={handlePingAll}
          isPinging={isPinging}
          activeTab={activeTab}
          onToggleMobileMenu={() => setIsMobileMenuOpen((prev) => !prev)}
          unreadNotifications={metrics?.unreadNotifications || 0}
        />

        {/* Main Container */}
        <div className="flex-1 flex overflow-hidden">
          {/* Sidebar */}
          <Sidebar
            currentLang={currentLang}
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            websitesCount={websites.length}
            submissionsCount={submissions.length}
            syncPendingCount={metrics?.syncQueuePending || 0}
            isMobileOpen={isMobileMenuOpen}
            onCloseMobile={() => setIsMobileMenuOpen(false)}
          />

          {/* Dynamic Content View Area */}
          <main className="flex-1 p-4 lg:p-8 overflow-y-auto max-h-[calc(100vh-61px)]">
            <div className="max-w-7xl mx-auto space-y-6">
              {loadError && (
                <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2.5 text-rose-200">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>Core API Sync Warning: {loadError}</span>
                  </div>
                  <button
                    onClick={() => {
                      setLoading(true);
                      refreshData();
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-white font-semibold self-start sm:self-auto cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>Retry</span>
                  </button>
                </div>
              )}

              {loading && websites.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-24 space-y-3 text-neutral-400 text-xs">
                  <Loader2 className="w-8 h-8 animate-spin text-[#D4AF37]" />
                  <span>Connecting to Zaitoon Core API & Central Database...</span>
                </div>
              ) : (
                <>
                  {activeTab === 'dashboard' && (
                    <DashboardView
                      currentLang={currentLang}
                      metrics={metrics}
                      healthInfo={healthInfo}
                      websites={websites}
                      submissions={submissions}
                      recentActivity={recentActivity}
                      onSelectTab={setActiveTab}
                      onOpenAddModal={() => setIsAddModalOpen(true)}
                      onPingAll={handlePingAll}
                      isPinging={isPinging}
                      onTriggerSync={handleTriggerSync}
                      onSelectWebsite={(id) => {
                        setSelectedWebsiteId(id);
                        setActiveTab('submissions');
                      }}
                    />
                  )}

                  {activeTab === 'websites' && (
                    <WebsitesView
                      currentLang={currentLang}
                      websites={websites}
                      onOpenAddModal={() => setIsAddModalOpen(true)}
                      onUpdateWebsite={handleUpdateWebsite}
                      onRegenerateKey={handleRegenerateKey}
                      onDeleteWebsite={handleDeleteWebsite}
                      onPingWebsite={handlePingWebsite}
                      onTestWebhook={handleTestWebhook}
                      onSelectWebsiteForSnippet={(siteId) => {
                        setSelectedWebsiteId(siteId);
                        setActiveTab('integrations');
                      }}
                    />
                  )}

                  {activeTab === 'submissions' && (
                    <SubmissionsView
                      currentLang={currentLang}
                      submissions={submissions}
                      websites={websites}
                      selectedWebsiteId={selectedWebsiteId}
                      onUpdateStatus={handleUpdateSubmissionStatus}
                      onUpdateSubmission={handleUpdateSubmission}
                      onBulkUpdateSubmissions={handleBulkUpdateSubmissions}
                      onDeleteSubmission={handleDeleteSubmission}
                      onCreateSubmission={handleCreateSubmission}
                    />
                  )}

                  {activeTab === 'orders' && (
                    <OrdersView
                      currentLang={currentLang}
                      orders={orders}
                      websites={websites}
                      selectedWebsiteId={selectedWebsiteId}
                      defaultCurrency={defaultCurrency}
                      onCreateOrder={handleCreateOrder}
                      onUpdateOrder={handleUpdateOrder}
                      onDeleteOrder={handleDeleteOrder}
                    />
                  )}

                  {activeTab === 'database' && (
                    <DatabaseView currentLang={currentLang} />
                  )}

                  {activeTab === 'sync' && (
                    <SyncEngineView currentLang={currentLang} />
                  )}

                  {activeTab === 'users' && (
                    <UsersView
                      currentLang={currentLang}
                      users={users}
                      websites={websites}
                      onCreateUser={handleCreateUser}
                      onUpdateUser={handleUpdateUser}
                      onDeleteUser={handleDeleteUser}
                    />
                  )}

                  {activeTab === 'integrations' && (
                    <IntegrationsView
                      currentLang={currentLang}
                      websites={websites}
                      selectedWebsiteId={selectedWebsiteId}
                    />
                  )}

                  {activeTab === 'backups' && (
                    <BackupsView currentLang={currentLang} onDataRestored={refreshData} />
                  )}

                  {activeTab === 'security' && (
                    <SecurityAuditView currentLang={currentLang} />
                  )}

                  {activeTab === 'seo' && (
                    <SeoCenterView
                      currentLang={currentLang}
                      websites={websites}
                      onWebsiteUpdated={refreshData}
                    />
                  )}

                  {activeTab === 'settings' && (
                    <SettingsView
                      currentLang={currentLang}
                      onSettingsSaved={handleSettingsSaved}
                    />
                  )}
                </>
              )}
            </div>
          </main>
        </div>

        {/* Add New Website Modal (Unlimited expansion) */}
        <AddWebsiteModal
          currentLang={currentLang}
          isOpen={isAddModalOpen}
          onClose={() => setIsAddModalOpen(false)}
          onSubmit={handleAddWebsite}
        />
      </div>
    </ErrorBoundary>
  );
}
