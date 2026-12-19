// System status returned by /api/system/status (Settings › Backups).
export interface DbBackupInfo {
  filename: string;
  created_at: string;
  size_bytes: number;
}

/** A copy in the backups folder that Settings can restore: a backup, or the database as it was
 * before a restore or an upgrade. */
export interface RestorableBackup extends DbBackupInfo {
  kind: "backup" | "before-restore" | "before-upgrade";
}

export interface SystemStatus {
  version: string;
  env: string;
  database: { backend: string; revision: string | null; foreign_keys: boolean | null };
  backups: {
    enabled: boolean;
    path: string;
    keep: number;
    /** How often it runs, from Settings › Automatic work. */
    every_hours?: number;
    count: number;
    latest: DbBackupInfo | null;
    /** A second place each backup is copied to (BACKUPS_COPY_PATH), or null. */
    copy_path?: string | null;
    copy_count?: number;
    /** Every copy that can be restored, newest first. */
    restorable?: RestorableBackup[];
  };
  insecure_defaults: string[];
}

/** /api/system/update: the version running and the latest release last seen (Settings › About). */
export interface UpdateStatus {
  current: string;
  latest: string | null;
  available: boolean;
  url: string | null;
  published_at: string | null;
  checked_at: string | null;
  error: string | null;
  /** How this LoreStudio was installed, for how to update it. */
  install: "docker" | "desktop" | "source";
  /** Whether the daily check (Settings › Automatic work) is on. */
  automatic: boolean;
}
