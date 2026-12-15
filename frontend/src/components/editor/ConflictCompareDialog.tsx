import { GitCompare } from "lucide-react";
import Modal from "../common/Modal";
import ProseCompare from "./compare/ProseCompare";
import type { AutosaveState } from "./useSceneAutosave";
import styles from "./ConflictCompareDialog.module.css";

/**
 * A save conflict, looked at before choosing: this editor's text beside the copy saved
 * elsewhere, the words only one of them has marked. Keep mine or Take theirs from here, or
 * close it and choose in the save light's card.
 */
export default function ConflictCompareDialog({
  autosave,
  onClose,
}: {
  autosave: AutosaveState;
  onClose: () => void;
}) {
  const theirs = autosave.conflict?.node?.content ?? autosave.conflict?.take?.content ?? "";
  const mine = autosave.mine() ?? "";
  const choose = (pick: () => void) => () => {
    pick();
    onClose();
  };
  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Your text and the copy saved elsewhere"
      icon={<GitCompare size={16} />}
      size="xl"
      footer={
        <div className={styles.footer}>
          <button type="button" className={styles.secondary} onClick={choose(autosave.takeTheirs)}>
            Take theirs
          </button>
          <button type="button" className={styles.primary} onClick={choose(autosave.keepMine)}>
            Keep mine
          </button>
        </div>
      }
    >
      <p className={styles.hint}>
        This scene was saved from somewhere else (another window, an undo, a replace) while you typed. Keep
        mine saves your text over it; Take theirs loads the saved copy and drops your edits.
      </p>
      <ProseCompare
        a={mine}
        b={theirs}
        aTitle="Your text"
        bTitle="Saved elsewhere"
        aOnly="only in your text"
        bOnly="only in the saved copy"
      />
    </Modal>
  );
}
