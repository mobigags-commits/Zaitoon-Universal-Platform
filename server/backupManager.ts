import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  BACKUPS_DIR,
  BackupRecord,
  CentralDatabase,
  getDatabase,
  saveDatabase,
  replaceDatabase,
  addAuditLog,
  addNotification,
  getDefaultSystemSettings,
} from './db.js';

let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let lastSchedulerCheck = new Date().toISOString();

function ensureBackupsDir(): void {
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }
}

/**
 * Resolves a backup filename strictly inside BACKUPS_DIR to prevent path traversal.
 */
export function resolveBackupPath(fileName: string): string {
  const safeBase = path.basename(String(fileName || '').trim());
  if (!safeBase || safeBase !== fileName || !/^[a-zA-Z0-9._-]+\.json$/.test(safeBase)) {
    throw new Error('Invalid backup filename.');
  }
  const baseDir = path.resolve(BACKUPS_DIR);
  const resolved = path.resolve(baseDir, safeBase);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Backup path outside allowed storage directory.');
  }
  return resolved;
}

export function computeSha256(content: Buffer | string): string {
  return `sha256:${crypto.createHash('sha256').update(content).digest('hex')}`;
}

export function getTableCounts(db: CentralDatabase) {
  return {
    websites: Array.isArray(db.websites) ? db.websites.length : 0,
    users: Array.isArray(db.users) ? db.users.length : 0,
    submissions: Array.isArray(db.submissions) ? db.submissions.length : 0,
    orders: Array.isArray(db.orders) ? db.orders.length : 0,
    auditLogs: Array.isArray(db.auditLogs) ? db.auditLogs.length : 0,
    syncOutbox: Array.isArray(db.syncOutbox) ? db.syncOutbox.length : 0,
  };
}

export function validateBackupPayload(payload: any): { valid: boolean; error?: string } {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, error: 'Backup payload must be a JSON object.' };
  }
  const requiredArrays = ['websites', 'users', 'submissions', 'orders', 'auditLogs', 'syncOutbox'];
  for (const key of requiredArrays) {
    if (!Array.isArray(payload[key])) {
      return { valid: false, error: `Backup missing required "${key}" array.` };
    }
  }
  for (const site of payload.websites) {
    if (!site || typeof site.id !== 'string' || typeof site.name !== 'string' || typeof site.url !== 'string') {
      return { valid: false, error: 'Backup contains invalid website records.' };
    }
  }
  return { valid: true };
}

function writeSnapshotAtomic(fileName: string, content: string): { sizeBytes: number; checksum: string; filePath: string } {
  ensureBackupsDir();
  const filePath = resolveBackupPath(fileName);
  const tempPath = `${filePath}.tmp.${Date.now()}.${crypto.randomBytes(3).toString('hex')}`;
  const buffer = Buffer.from(content, 'utf-8');
  try {
    fs.writeFileSync(tempPath, buffer);
    fs.renameSync(tempPath, filePath);
  } catch (err) {
    if (fs.existsSync(tempPath)) {
      try { fs.unlinkSync(tempPath); } catch {}
    }
    throw err;
  }
  return {
    sizeBytes: buffer.length,
    checksum: computeSha256(buffer),
    filePath,
  };
}

export function createRealBackup(
  backupType: BackupRecord['backupType'] = 'manual_snapshot',
  options?: { note?: string; createdBy?: string; silent?: boolean }
): BackupRecord {
  const db = getDatabase();
  const now = new Date();
  const timestamp = now.toISOString().replace(/[:.]/g, '-');
  const shortRand = crypto.randomBytes(3).toString('hex');
  const fileName = `zaitoon_${backupType}_${timestamp}_${shortRand}.json`;

  const snapshotEnvelope = {
    meta: {
      platform: 'Zaitoon Universal Platform',
      formatVersion: '2.0',
      backupType,
      createdAt: now.toISOString(),
      createdBy: options?.createdBy || 'system',
      note: options?.note || '',
    },
    database: {
      ...db,
      // Exclude recursive backup binaries/entries bloat while preserving metadata ledger
      backups: db.backups.slice(0, 50),
    },
  };

  const serialized = JSON.stringify(snapshotEnvelope, null, 2);
  const { sizeBytes, checksum } = writeSnapshotAtomic(fileName, serialized);

  const record: BackupRecord = {
    id: `bk_${Date.now()}_${shortRand}`,
    backupType,
    fileName,
    sizeBytes,
    status: 'completed',
    checksum,
    storageLocation: `local:/data/backups/${fileName}`,
    verified: true,
    storedOnDisk: true,
    note: options?.note,
    createdBy: options?.createdBy || 'mobigags@gmail.com',
    tableCounts: getTableCounts(db),
    createdAt: now.toISOString(),
  };

  db.backups.unshift(record);
  if (backupType === 'automated_daily') {
    db.systemSettings.lastAutoBackupAt = now.toISOString();
    pruneAutomatedBackups(db);
  }
  saveDatabase(db);

  if (!options?.silent) {
    addAuditLog({
      actorEmail: options?.createdBy || 'mobigags@gmail.com',
      actorRole: 'super_admin',
      action: 'BACKUP_CREATED',
      resource: `Backup:${record.id}`,
      ipAddress: '127.0.0.1',
      severity: 'info',
      details: `Saved real disk snapshot ${fileName} (${sizeBytes} bytes, ${checksum.slice(0, 22)}...)`,
    });
    if (backupType === 'manual_snapshot' || backupType === 'automated_daily') {
      addNotification({
        title: backupType === 'automated_daily' ? 'Automated Backup Completed' : 'Backup Snapshot Created',
        message: `${fileName} (${(sizeBytes / 1024).toFixed(1)} KB) verified with SHA-256.`,
        severity: 'success',
      });
    }
  }

  return record;
}

function pruneAutomatedBackups(db: CentralDatabase): number {
  const retention = Math.max(1, Math.min(200, Number(db.systemSettings?.backupRetentionCount || 15)));
  const autoBackups = db.backups.filter((b) => b.backupType === 'automated_daily');
  if (autoBackups.length <= retention) return 0;

  const toRemove = autoBackups.slice(retention);
  let removed = 0;
  for (const bk of toRemove) {
    try {
      if (bk.storedOnDisk) {
        const p = resolveBackupPath(bk.fileName);
        if (fs.existsSync(p)) fs.unlinkSync(p);
      }
    } catch {}
    const idx = db.backups.findIndex((b) => b.id === bk.id);
    if (idx !== -1) {
      db.backups.splice(idx, 1);
      removed++;
    }
  }
  return removed;
}

export function readBackupDatabase(backup: BackupRecord): { database: CentralDatabase; actualChecksum: string; sizeBytes: number } {
  const filePath = resolveBackupPath(backup.fileName);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Backup archive "${backup.fileName}" is not stored on local disk.`);
  }
  const buffer = fs.readFileSync(filePath);
  const actualChecksum = computeSha256(buffer);
  const parsed = JSON.parse(buffer.toString('utf-8'));
  const candidateDb: CentralDatabase = parsed.database && typeof parsed.database === 'object' ? parsed.database : parsed;
  const check = validateBackupPayload(candidateDb);
  if (!check.valid) {
    throw new Error(check.error || 'Backup schema validation failed.');
  }
  return { database: candidateDb, actualChecksum, sizeBytes: buffer.length };
}

export function verifyBackupIntegrity(backupId: string) {
  const db = getDatabase();
  const backup = db.backups.find((b) => b.id === backupId);
  if (!backup) throw new Error('Backup record not found.');

  if (!backup.storedOnDisk) {
    // Check if file exists anyway on disk
    try {
      const p = resolveBackupPath(backup.fileName);
      if (!fs.existsSync(p)) {
        return {
          verified: false,
          storedOnDisk: false,
          checksumMatch: false,
          backup,
          message: `Metadata record exists (${backup.fileName}), but snapshot file is not stored on this server disk. Create a new snapshot or import a backup archive for full restore support.`,
        };
      }
      backup.storedOnDisk = true;
    } catch {
      return {
        verified: false,
        storedOnDisk: false,
        checksumMatch: false,
        backup,
        message: 'Backup file is not available locally on disk.',
      };
    }
  }

  const { database: candidateDb, actualChecksum, sizeBytes } = readBackupDatabase(backup);
  const checksumMatch = actualChecksum === backup.checksum;
  const counts = getTableCounts(candidateDb);

  backup.verified = checksumMatch;
  backup.sizeBytes = sizeBytes;
  backup.tableCounts = counts;
  saveDatabase(db);

  return {
    verified: checksumMatch,
    storedOnDisk: true,
    checksumMatch,
    expectedChecksum: backup.checksum,
    actualChecksum,
    sizeBytes,
    tableCounts: counts,
    backup,
    message: checksumMatch
      ? `Integrity verified! SHA-256 matches and all ${counts.websites} websites, ${counts.submissions} submissions, ${counts.orders} orders are intact.`
      : 'Checksum mismatch detected — snapshot file may have been modified.',
  };
}

export function restoreFromBackup(backupId: string, actorEmail: string) {
  const db = getDatabase();
  const backup = db.backups.find((b) => b.id === backupId);
  if (!backup) throw new Error('Backup not found.');

  // Verify snapshot before touching live data
  const { database: restoredDb, actualChecksum } = readBackupDatabase(backup);
  if (backup.checksum && actualChecksum !== backup.checksum) {
    throw new Error('Cannot restore: SHA-256 checksum verification failed.');
  }

  // Create automatic safety backup BEFORE overwriting live database
  const safetyBackup = createRealBackup('pre_restore', {
    createdBy: actorEmail,
    note: `Automatic safety snapshot before restoring ${backup.fileName}`,
  });

  // Preserve current backups ledger + safety snapshot + newly added system defaults
  const currentBackupsLedger = getDatabase().backups;
  const now = new Date().toISOString();
  const mergedDb: CentralDatabase = {
    version: restoredDb.version || '1.0.0-enterprise',
    lastUpdated: now,
    websites: restoredDb.websites,
    users: restoredDb.users,
    submissions: restoredDb.submissions,
    orders: restoredDb.orders,
    auditLogs: Array.isArray(restoredDb.auditLogs) ? restoredDb.auditLogs : [],
    syncOutbox: Array.isArray(restoredDb.syncOutbox) ? restoredDb.syncOutbox : [],
    notifications: Array.isArray(restoredDb.notifications) ? restoredDb.notifications : [],
    systemSettings: {
      ...getDefaultSystemSettings(now),
      ...(restoredDb.systemSettings || {}),
      updatedAt: now,
    },
    backups: currentBackupsLedger,
  };

  replaceDatabase(mergedDb);

  addAuditLog({
    actorEmail,
    actorRole: 'super_admin',
    action: 'BACKUP_RESTORED',
    resource: `Backup:${backup.id}`,
    ipAddress: '127.0.0.1',
    severity: 'critical',
    details: `Restored live database from ${backup.fileName}. Safety snapshot saved as ${safetyBackup.fileName}.`,
  });

  addNotification({
    title: 'Database Restored from Snapshot',
    message: `Restored ${backup.fileName}. Pre-restore safety snapshot (${safetyBackup.id}) was created automatically.`,
    severity: 'warn',
  });

  return {
    restoredBackup: backup,
    safetyBackup,
    tableCounts: getTableCounts(mergedDb),
  };
}

export function importBackupSnapshot(
  rawJson: any,
  originalName: string,
  restoreImmediately: boolean,
  actorEmail: string
) {
  const candidateDb = rawJson?.database && typeof rawJson.database === 'object' ? rawJson.database : rawJson;
  const validation = validateBackupPayload(candidateDb);
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid backup JSON file.');
  }

  const now = new Date();
  const timestamp = now.toISOString().replace(/[:.]/g, '-');
  const shortRand = crypto.randomBytes(3).toString('hex');
  const safeSuffix = String(originalName || 'imported')
    .replace(/\.json$/i, '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 32) || 'imported';
  const fileName = `zaitoon_imported_${safeSuffix}_${timestamp}_${shortRand}.json`;

  const envelope = {
    meta: {
      platform: 'Zaitoon Universal Platform',
      formatVersion: '2.0',
      backupType: 'imported',
      importedFrom: originalName || 'upload.json',
      createdAt: now.toISOString(),
      createdBy: actorEmail,
    },
    database: candidateDb,
  };

  const { sizeBytes, checksum } = writeSnapshotAtomic(fileName, JSON.stringify(envelope, null, 2));
  const db = getDatabase();
  const record: BackupRecord = {
    id: `bk_imp_${Date.now()}_${shortRand}`,
    backupType: 'imported',
    fileName,
    sizeBytes,
    status: 'completed',
    checksum,
    storageLocation: `local:/data/backups/${fileName}`,
    verified: true,
    storedOnDisk: true,
    note: `Imported from ${originalName || 'JSON upload'}`,
    createdBy: actorEmail,
    tableCounts: getTableCounts(candidateDb),
    createdAt: now.toISOString(),
  };

  db.backups.unshift(record);
  saveDatabase(db);

  addAuditLog({
    actorEmail,
    actorRole: 'super_admin',
    action: 'BACKUP_IMPORTED',
    resource: `Backup:${record.id}`,
    ipAddress: '127.0.0.1',
    severity: 'info',
    details: `Imported backup archive ${fileName} (${sizeBytes} bytes).`,
  });

  if (restoreImmediately) {
    const restoreRes = restoreFromBackup(record.id, actorEmail);
    return { backup: record, restored: true, ...restoreRes };
  }

  return { backup: record, restored: false };
}

export function deleteBackupRecord(backupId: string, actorEmail: string): BackupRecord {
  const db = getDatabase();
  const idx = db.backups.findIndex((b) => b.id === backupId);
  if (idx === -1) throw new Error('Backup not found.');
  const [removed] = db.backups.splice(idx, 1);

  if (removed.storedOnDisk) {
    try {
      const p = resolveBackupPath(removed.fileName);
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } catch (err) {
      console.error('[Backup] Failed removing file from disk:', err);
    }
  }

  saveDatabase(db);

  addAuditLog({
    actorEmail,
    actorRole: 'super_admin',
    action: 'BACKUP_DELETED',
    resource: `Backup:${removed.id}`,
    ipAddress: '127.0.0.1',
    severity: 'warn',
    details: `Deleted backup snapshot ${removed.fileName}.`,
  });

  return removed;
}

function sqlVal(value: any): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '0';
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  const str = typeof value === 'object' ? JSON.stringify(value) : String(value);
  return `'${str.replace(/'/g, "''")}'`;
}

export function generateSqlDump(db: CentralDatabase): string {
  const lines: string[] = [
    '-- =================================================================',
    '-- ZAITOON UNIVERSAL PLATFORM - POSTGRESQL 16 BACKUP DUMP',
    `-- Generated At: ${new Date().toISOString()}`,
    `-- Version: ${db.version}`,
    '-- =================================================================',
    'BEGIN;',
    '',
    '-- 1. Websites Registry',
  ];

  for (const w of db.websites || []) {
    lines.push(
      `INSERT INTO zaitoon_websites (id, name, slug, url, domain, category, description, status, sync_status, settings, stats, created_at, updated_at) VALUES (${sqlVal(w.id)}, ${sqlVal(w.name)}, ${sqlVal(w.slug)}, ${sqlVal(w.url)}, ${sqlVal(w.domain || null)}, ${sqlVal(w.category)}, ${sqlVal(w.description)}, ${sqlVal(w.status)}, ${sqlVal(w.syncStatus)}, ${sqlVal(w.settings)}::jsonb, ${sqlVal(w.stats)}::jsonb, ${sqlVal(w.createdAt)}, ${sqlVal(w.updatedAt)}) ON CONFLICT (id) DO NOTHING;`
    );
  }

  lines.push('', '-- 2. Platform Users & RBAC');
  for (const u of db.users || []) {
    lines.push(
      `INSERT INTO zaitoon_users (id, email, full_name, phone, role, assigned_websites, status, email_verified, mfa_enabled, created_at) VALUES (${sqlVal(u.id)}, ${sqlVal(u.email)}, ${sqlVal(u.fullName)}, ${sqlVal(u.phone || null)}, ${sqlVal(u.role)}, ${sqlVal(u.assignedWebsites)}::jsonb, ${sqlVal(u.status)}, ${sqlVal(u.emailVerified)}, ${sqlVal(u.mfaEnabled)}, ${sqlVal(u.createdAt)}) ON CONFLICT (id) DO NOTHING;`
    );
  }

  lines.push('', '-- 3. Form Submissions');
  for (const s of db.submissions || []) {
    lines.push(
      `INSERT INTO zaitoon_submissions (id, website_id, form_key, form_name, customer_name, customer_email, customer_phone, payload, status, ip_address, notes, submitted_at) VALUES (${sqlVal(s.id)}, ${sqlVal(s.website_id)}, ${sqlVal(s.formKey)}, ${sqlVal(s.formName)}, ${sqlVal(s.customerName || null)}, ${sqlVal(s.customerEmail || null)}, ${sqlVal(s.customerPhone || null)}, ${sqlVal(s.data)}::jsonb, ${sqlVal(s.status)}, ${sqlVal(s.ipAddress)}, ${sqlVal(s.notes || null)}, ${sqlVal(s.submittedAt)}) ON CONFLICT (id) DO NOTHING;`
    );
  }

  lines.push('', '-- 4. Orders & Bookings');
  for (const o of db.orders || []) {
    lines.push(
      `INSERT INTO zaitoon_orders (id, website_id, reference_code, type, title, customer_name, customer_email, amount, currency, payment_status, fulfillment_status, details, created_at) VALUES (${sqlVal(o.id)}, ${sqlVal(o.website_id)}, ${sqlVal(o.referenceCode)}, ${sqlVal(o.type)}, ${sqlVal(o.title)}, ${sqlVal(o.customerName)}, ${sqlVal(o.customerEmail)}, ${sqlVal(o.amount)}, ${sqlVal(o.currency)}, ${sqlVal(o.paymentStatus)}, ${sqlVal(o.fulfillmentStatus)}, ${sqlVal(o.details)}::jsonb, ${sqlVal(o.createdAt)}) ON CONFLICT (id) DO NOTHING;`
    );
  }

  lines.push('', '-- 5. Audit Logs');
  for (const l of db.auditLogs || []) {
    lines.push(
      `INSERT INTO zaitoon_audit_logs (id, actor_email, actor_role, action, resource, website_id, ip_address, severity, details, created_at) VALUES (${sqlVal(l.id)}, ${sqlVal(l.actorEmail)}, ${sqlVal(l.actorRole)}, ${sqlVal(l.action)}, ${sqlVal(l.resource)}, ${sqlVal(l.website_id || null)}, ${sqlVal(l.ipAddress)}, ${sqlVal(l.severity)}, ${sqlVal(l.details)}, ${sqlVal(l.timestamp)}) ON CONFLICT (id) DO NOTHING;`
    );
  }

  lines.push('', 'COMMIT;', '');
  return lines.join('\n');
}

export function getSchedulerStatus() {
  const db = getDatabase();
  const s = db.systemSettings || getDefaultSystemSettings();
  const lastRun = s.lastAutoBackupAt ? new Date(s.lastAutoBackupAt).getTime() : null;
  const intervalMs = Math.max(1, s.backupIntervalHours || 24) * 3600 * 1000;
  const nextRunAt = s.autoBackupEnabled
    ? new Date((lastRun || Date.now()) + intervalMs).toISOString()
    : null;

  const diskBackups = db.backups.filter((b) => {
    if (!b.storedOnDisk) return false;
    try {
      return fs.existsSync(resolveBackupPath(b.fileName));
    } catch {
      return false;
    }
  });

  const totalStorageBytes = diskBackups.reduce((acc, b) => acc + (b.sizeBytes || 0), 0);

  return {
    enabled: Boolean(s.autoBackupEnabled),
    intervalHours: s.backupIntervalHours || 24,
    retentionCount: s.backupRetentionCount || 15,
    lastAutoBackupAt: s.lastAutoBackupAt || null,
    nextAutoBackupAt: nextRunAt,
    lastSchedulerCheck,
    diskBackupCount: diskBackups.length,
    totalStorageBytes,
  };
}

export function ensureInitialRealBackup(): void {
  ensureBackupsDir();
  const db = getDatabase();
  const hasRealBackupOnDisk = db.backups.some((b) => {
    if (!b.storedOnDisk) return false;
    try {
      return fs.existsSync(resolveBackupPath(b.fileName));
    } catch {
      return false;
    }
  });

  if (!hasRealBackupOnDisk) {
    createRealBackup('automated_daily', {
      createdBy: 'system-bootstrap',
      note: 'Initial verified full-platform backup archive stored on disk.',
      silent: true,
    });
  }
}

export function startBackupScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }

  ensureInitialRealBackup();

  // Check every 15 minutes whether an automated backup is due
  schedulerTimer = setInterval(() => {
    lastSchedulerCheck = new Date().toISOString();
    try {
      const db = getDatabase();
      const s = db.systemSettings;
      if (!s?.autoBackupEnabled) return;
      const intervalMs = Math.max(1, s.backupIntervalHours || 24) * 3600 * 1000;
      const lastRun = s.lastAutoBackupAt ? new Date(s.lastAutoBackupAt).getTime() : 0;
      if (Date.now() - lastRun >= intervalMs) {
        createRealBackup('automated_daily', {
          createdBy: 'auto-scheduler',
          note: `Scheduled ${s.backupIntervalHours}h automated snapshot`,
        });
      }
    } catch (err) {
      console.error('[Backup Scheduler] Error running scheduled backup:', err);
    }
  }, 15 * 60 * 1000);
}
