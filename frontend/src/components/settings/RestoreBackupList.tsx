import { useState } from "react";
import { History } from "lucide-react";
import { api } from "../../api/client";
import { Modal } from "../common";
import { inDesktopApp } from "../../lib/desktop";
import { reloadApp } from "../../lib/navigation";
import { parseServerDate } from "../../lib/serverDate";
import { toast } from "../../stores/toastStore";
import type { RestorableBackup } from "../../types/system";
import settings from "../../pages/Settings.module.css";
import styles from "./RestoreBackupList.module.css";

const KIND_LABEL: Record<RestorableBackup["kind"], string> = {
  backup: "Backup",
  "before-restore": "Before a restore",
  "before-upgrade": "Before an upgrade",
};

function when(b: RestorableBackup): string {
  return parseServerDate(b.created_at).toLocaleString();
}

/**
 * Settings › Versions and backups, for the admin: every backup on disk, each with "Restore this
 * backup…". The dialog says what happens before anything does; the app reloads afterwards.
 */
export default function RestoreBackupList({ backups }: { backups: RestorableBackup[] }) {
  const [chosen, setChosen] = useState<RestorableBackup | null>(null);
  const [busy, setBusy] = useState(false);

  async function restore(b: RestorableBackup) {
    setBusy(true);
    try {
      await api.restoreDbBackup(b.filename);
      reloadApp();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "That backup could not be restored.");
      setBusy(false);
    }
  }

  if (backups.length === 0) return <p className={settings.hint}>No backups on disk yet.</p>;

  return (
    <>
      <div className={settings.backupForm}>
        {backups.map((b) => (
          <div key={b.filename} className={settings.fieldRow}>
            <span className={settings.label}>{KIND_LABEL[b.kind]}</span>
            <span>
              {when(b)} · {(b.size_bytes / (1024 * 1024)).toFixed(1)} MB
            </span>
            <button className={settings.resetBtn} onClick={() => setChosen(b)} disabled={busy}>
              Restore this backup…
            </button>
          </div>
        ))}
      </div>
      {chosen && (
        <Modal
          isOpen
          onClose={() => !busy && setChosen(null)}
          title="Restore this backup?"
          icon={<History size={15} />}
          size="sm"
          footer={
            <div className={styles.footer}>
              <button type="button" className={styles.cancel} onClick={() => setChosen(null)} disabled={busy}>
                Cancel
              </button>
              <button
                type="button"
                className={styles.danger}
                onClick={() => void restore(chosen)}
                disabled={busy}
              >
                {busy ? "Restoring…" : "Restore this backup"}
              </button>
            </div>
          }
        >
          <div className={styles.body}>
            <p className={styles.lead}>
              Everything LoreStudio holds goes back to how it was on {when(chosen)}: every story, setting and
              account, for everyone who uses this LoreStudio. Anything written or changed since then is
              replaced.
            </p>
            <p>
              First, the database as it is now is saved as a backup marked “Before a restore”. It is listed
              here and comes back the same way if you change your mind.
            </p>
            <p>
              Pictures and saved story versions are files kept beside the database; they stay as they are.
            </p>
            <p>
              The app reloads when it is done.{" "}
              {inDesktopApp()
                ? "If it asks you to sign in, quit LoreStudio and open it again."
                : "If your account was made, or its password changed, after this backup, sign in as it was then."}
            </p>
          </div>
        </Modal>
      )}
    </>
  );
}
