import { useState, type FormEvent } from "react";
import { ApiError } from "../../api/client";
import { useAuthStore } from "../../stores/authStore";
import { toast } from "../../stores/toastStore";
import styles from "../../pages/Settings.module.css";

/** The server's shortest new password (auth/utils.py MIN_PASSWORD_LENGTH). */
const MIN_LENGTH = 8;

/** Settings › Account: a new password, which signs this account out everywhere else. */
export default function PasswordCard() {
  const changePassword = useAuthStore((s) => s.changePassword);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [saving, setSaving] = useState(false);

  const problem =
    next && next.length < MIN_LENGTH
      ? `At least ${MIN_LENGTH} characters.`
      : again && again !== next
        ? "The two new passwords are not the same."
        : null;
  const ready = current && next.length >= MIN_LENGTH && again === next;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready) return;
    setSaving(true);
    try {
      await changePassword(current, next);
      setCurrent("");
      setNext("");
      setAgain("");
      toast.success("Password changed. Other windows and devices are signed out.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "The password could not be changed.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={styles.card}>
      <h3 className={styles.settingGroupLabel}>Password</h3>
      <p className={styles.sectionHint}>
        A new password signs this account out of every other window and device; this one stays signed in.
      </p>
      <form className={styles.backupForm} onSubmit={submit}>
        <label className={styles.field}>
          <span className={styles.label}>Current password</span>
          <input
            className={styles.input}
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>New password</span>
          <input
            className={styles.input}
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>New password again</span>
          <input
            className={styles.input}
            type="password"
            autoComplete="new-password"
            value={again}
            onChange={(e) => setAgain(e.target.value)}
          />
        </label>
        {problem && (
          <p className={styles.hint} role="status">
            {problem}
          </p>
        )}
        <button className={styles.saveBtn} type="submit" disabled={!ready || saving}>
          {saving ? "Changing…" : "Change password"}
        </button>
      </form>
    </div>
  );
}
