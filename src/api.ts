import {
  Website,
  WebsiteSeoConfig,
  User,
  FormSubmission,
  OrderBooking,
  AuditLog,
  SyncOutbox,
  Backup,
  BackupSchedulerStatus,
  NotificationItem,
  SystemSettings,
  DashboardMetrics,
} from './types.js';

const BASE_URL = '/api/v1';

async function request<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 25000);

  try {
    const res = await fetch(`${BASE_URL}${endpoint}`, {
      ...options,
      signal: options?.signal || controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(options?.headers || {}),
      },
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      let parsedError = '';
      try {
        const json = JSON.parse(text);
        parsedError = json.error || json.message || '';
      } catch {
        parsedError = text && !text.startsWith('<') ? text : '';
      }
      throw new Error(parsedError || `Request failed with status ${res.status}`);
    }

    return res.json();
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new Error('Request timed out. Please check your connection and try again.');
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

export const api = {
  // Dashboard & Health
  getDashboard: () =>
    request<{
      metrics: DashboardMetrics;
      submissionsByWebsite: Record<string, number>;
      recentActivity: AuditLog[];
      websites: Array<{ id: string; name: string; url: string; category: string; status: string; health: any; submissionsCount: number }>;
    }>('/dashboard'),

  getHealth: () =>
    request<{
      status: string;
      timestamp: string;
      version: string;
      services: Record<string, any>;
      totalWebsitesRegistered: number;
      activeWebsitesCount: number;
      unreadNotifications?: number;
      httpsBaseUrl?: string;
      apiEndpointsCount?: number;
      corsPolicy?: 'allow_all' | 'restricted';
    }>('/health'),

  pingAllWebsites: () =>
    request<{
      success: boolean;
      timestamp: string;
      results: Array<{ id: string; url: string; status: string; httpStatus?: number; latencyMs?: number; error?: string }>;
    }>('/websites/ping-all', { method: 'POST' }),

  pingWebsite: (id: string) =>
    request<{ success: boolean; result: any; website: Website }>(`/websites/${id}/ping`, { method: 'POST' }),

  testWebhook: (id: string) =>
    request<{ success: boolean; httpStatus?: number; latencyMs?: number; message?: string; error?: string }>(`/websites/${id}/test-webhook`, {
      method: 'POST',
    }),

  // Websites
  getWebsites: () => request<{ websites: Website[] }>('/websites'),
  getWebsite: (id: string) => request<{ website: Website }>(`/websites/${id}`),
  createWebsite: (data: Partial<Website> & { adminEmail?: string; themeColor?: string }) =>
    request<{ success: boolean; website: Website; message: string }>('/websites', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateWebsite: (id: string, data: Partial<Website>) =>
    request<{ success: boolean; website: Website }>(`/websites/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  regenerateApiKey: (id: string) =>
    request<{ success: boolean; apiKey: string }>(`/websites/${id}/regenerate-key`, {
      method: 'POST',
    }),
  deleteWebsite: (id: string) =>
    request<{ success: boolean; safetyBackupId?: string; message: string }>(`/websites/${id}`, {
      method: 'DELETE',
    }),

  // Submissions
  getSubmissions: (params?: { website_id?: string; status?: string; search?: string; limit?: number }) => {
    const query = new URLSearchParams();
    if (params?.website_id) query.append('website_id', params.website_id);
    if (params?.status) query.append('status', params.status);
    if (params?.search) query.append('search', params.search);
    if (params?.limit) query.append('limit', String(params.limit));
    return request<{ total: number; submissions: FormSubmission[] }>(`/submissions?${query.toString()}`);
  },
  createSubmission: (data: {
    website_id: string;
    formKey: string;
    formName?: string;
    data: Record<string, any>;
    customerName?: string;
    customerEmail?: string;
    customerPhone?: string;
  }) =>
    request<{ success: boolean; submissionId: string; status: string; message: string }>('/submissions', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateSubmission: (id: string, data: Partial<Pick<FormSubmission, 'notes' | 'status' | 'customerName' | 'customerEmail' | 'customerPhone'>>) =>
    request<{ success: boolean; submission: FormSubmission }>(`/submissions/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  updateSubmissionStatus: (id: string, status: string, notes?: string) =>
    request<{ success: boolean; submission: FormSubmission }>(`/submissions/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status, notes }),
    }),
  bulkUpdateSubmissionStatus: (ids: string[], status: string, notes?: string) =>
    request<{ success: boolean; updated: number }>('/submissions/bulk-status', {
      method: 'POST',
      body: JSON.stringify({ ids, status, notes }),
    }),
  deleteSubmission: (id: string) =>
    request<{ success: boolean; message: string }>(`/submissions/${id}`, {
      method: 'DELETE',
    }),

  // Orders
  getOrders: (params?: { website_id?: string; type?: string; paymentStatus?: string }) => {
    const query = new URLSearchParams();
    if (params?.website_id) query.append('website_id', params.website_id);
    if (params?.type) query.append('type', params.type);
    if (params?.paymentStatus) query.append('paymentStatus', params.paymentStatus);
    return request<{ orders: OrderBooking[] }>(`/orders?${query.toString()}`);
  },
  createOrder: (data: Partial<OrderBooking>) =>
    request<{ success: boolean; order: OrderBooking }>('/orders', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateOrder: (id: string, data: Partial<OrderBooking>) =>
    request<{ success: boolean; order: OrderBooking }>(`/orders/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteOrder: (id: string) =>
    request<{ success: boolean; message: string }>(`/orders/${id}`, {
      method: 'DELETE',
    }),

  // Users
  getUsers: () => request<{ users: User[] }>('/users'),
  createUser: (data: Partial<User>) =>
    request<{ success: boolean; user: User }>('/users', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateUser: (id: string, data: Partial<User>) =>
    request<{ success: boolean; user: User }>(`/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteUser: (id: string) =>
    request<{ success: boolean; message: string }>(`/users/${id}`, {
      method: 'DELETE',
    }),

  // Database & SQL
  getDatabaseSchema: () =>
    request<{
      engine: string;
      isolation: string;
      fileSizeBytes?: number;
      lastUpdated?: string;
      tables: Array<{ name: string; rows: number; sizeKb: number; columns: string[] }>;
    }>('/database/schema'),
  executeSql: (sql: string) =>
    request<{
      rowCount: number;
      executionMs?: number;
      columns: string[];
      rows: any[];
    }>('/database/query', {
      method: 'POST',
      body: JSON.stringify({ sql }),
    }),

  // Sync Engine
  getSyncOutbox: () =>
    request<{ queue: SyncOutbox[]; status: { isSyncing: boolean; lastSyncTimestamp: string; pendingItems: number } }>('/sync/outbox'),
  triggerSync: () =>
    request<{ success: boolean; syncedCount?: number; message: string }>('/sync/trigger', { method: 'POST' }),
  retrySyncItem: (id: string) =>
    request<{ success: boolean; item: SyncOutbox; message: string }>(`/sync/retry/${id}`, { method: 'POST' }),
  clearSyncedOutbox: () =>
    request<{ success: boolean; cleared: number; message: string }>('/sync/clear-synced', { method: 'POST' }),
  deleteSyncItem: (id: string) =>
    request<{ success: boolean; message: string }>(`/sync/outbox/${id}`, { method: 'DELETE' }),

  // Real Backups & Disaster Recovery
  getBackups: () =>
    request<{ backups: Backup[]; scheduler: BackupSchedulerStatus }>('/backups'),
  createBackup: (backupType?: Backup['backupType'], note?: string) =>
    request<{ success: boolean; backup: Backup; scheduler: BackupSchedulerStatus; message: string }>('/backups/create', {
      method: 'POST',
      body: JSON.stringify({ backupType, note }),
    }),
  verifyBackup: (id: string) =>
    request<{
      success: boolean;
      verified: boolean;
      storedOnDisk: boolean;
      checksumMatch: boolean;
      expectedChecksum?: string;
      actualChecksum?: string;
      sizeBytes?: number;
      tableCounts?: Record<string, number>;
      backup: Backup;
      message: string;
    }>(`/backups/${id}/verify`, { method: 'POST' }),
  restoreBackup: (id: string) =>
    request<{
      success: boolean;
      message: string;
      restoredBackup: Backup;
      safetyBackup: Backup;
      scheduler: BackupSchedulerStatus;
    }>(`/backups/${id}/restore`, {
      method: 'POST',
    }),
  importBackup: (payload: { data: any; fileName: string; restoreImmediately?: boolean }) =>
    request<{
      success: boolean;
      backup: Backup;
      restored: boolean;
      scheduler: BackupSchedulerStatus;
      message: string;
    }>('/backups/import', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteBackup: (id: string) =>
    request<{ success: boolean; deletedId: string; scheduler: BackupSchedulerStatus; message: string }>(`/backups/${id}`, {
      method: 'DELETE',
    }),
  updateBackupSchedule: (data: { enabled?: boolean; intervalHours?: number; retentionCount?: number }) =>
    request<{ success: boolean; scheduler: BackupSchedulerStatus }>('/backups/schedule', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  // System Settings
  getSettings: () =>
    request<{
      settings: SystemSettings;
      scheduler: BackupSchedulerStatus;
      storage: { databaseBytes: number; dataDirectory: string; backupsDirectory: string };
    }>('/settings'),
  updateSettings: (data: Partial<SystemSettings>) =>
    request<{ success: boolean; settings: SystemSettings; scheduler: BackupSchedulerStatus }>('/settings', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  // Notifications
  getNotifications: () =>
    request<{ unreadCount: number; notifications: NotificationItem[] }>('/notifications'),
  createNotification: (data: { title: string; message: string; severity?: NotificationItem['severity']; website_id?: string }) =>
    request<{ success: boolean; notification: NotificationItem }>('/notifications', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  markNotificationRead: (id: string) =>
    request<{ success: boolean; notification: NotificationItem }>(`/notifications/${id}/read`, { method: 'POST' }),
  markAllNotificationsRead: () =>
    request<{ success: boolean; unreadCount: number }>('/notifications/read-all', { method: 'POST' }),
  deleteNotification: (id: string) =>
    request<{ success: boolean }>(`/notifications/${id}`, { method: 'DELETE' }),

  // Integrations SDK & HTTPS APIs / Links Directory
  getIntegrationSnippet: (website_id: string) =>
    request<{
      website: Website;
      apiUrl: string;
      apiBaseUrl?: string;
      htmlSnippet: string;
      reactHookSnippet: string;
      curlSnippet?: string;
      endpoints?: Record<string, string>;
    }>(`/integrations/${website_id}/snippet`),

  getEndpointsDirectory: () =>
    request<{
      name: string;
      version: string;
      baseUrl: string;
      apiBaseUrl: string;
      protocol: string;
      totalEndpoints: number;
      openApiUrl: string;
      endpoints: Array<{
        group: string;
        method: 'GET' | 'POST' | 'PUT' | 'DELETE';
        path: string;
        url: string;
        description: string;
        auth: string;
      }>;
    }>('/endpoints'),

  getLinksDirectory: () =>
    request<{
      baseUrl: string;
      apiBaseUrl: string;
      platformLinks: Record<string, string>;
      websites: Array<{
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
      }>;
    }>('/links'),

  // Security & Audit
  getSecurityStats: () =>
    request<{
      totalEvents: number;
      securityEvents: number;
      warningEvents: number;
      activeApiKeys: number;
      rateLimitPerMinute: number;
      mfaEnforcedUsers: number;
      totalUsers: number;
      verifiedBackupsOnDisk: number;
    }>('/security/stats'),
  getAuditLogs: (params?: { severity?: string; limit?: number }) => {
    const query = new URLSearchParams();
    if (params?.severity) query.append('severity', params.severity);
    if (params?.limit) query.append('limit', String(params.limit));
    return request<{ total: number; logs: AuditLog[] }>(`/security/audit-logs?${query.toString()}`);
  },

  // SEO
  updateSeoConfig: (website_id: string, data: WebsiteSeoConfig) =>
    request<{ success: boolean; website: Website; seo: WebsiteSeoConfig }>(`/seo/${website_id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
};
