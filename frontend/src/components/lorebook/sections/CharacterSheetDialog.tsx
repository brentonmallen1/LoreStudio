import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { downloadCharacterSheet } from "../../../api/characterSheet";
import { api } from "../../../api/client";
import { toast } from "../../../stores/toastStore";
import type { Character } from "../../../types";
import type { PaperSize, SheetPart } from "../../../types/characterSheet";
import Modal from "../../common/Modal";
import styles from "./CharacterSheetDialog.module.css";

/** In the order they print. The ones that start off give the most of the story away. */
const PARTS: { id: SheetPart; label: string; holds: string; starts?: true }[] = [
  { id: "key_facts", label: "Key facts", holds: "Age, pronouns, languages, other traits", starts: true },
  {
    id: "looks",
    label: "Looks and manner",
    holds: "Personality, appearance, speech, quirks",
    starts: true,
  },
  { id: "background", label: "Background", holds: "Past, heritage, faith, family, money", starts: true },
  { id: "wants", label: "Wants", holds: "Motivation, and the line under the name", starts: true },
  { id: "relationships", label: "Relationships", holds: "Who they know, and how" },
  { id: "arc", label: "Arc", holds: "Conflict, stakes, need, flaws, milestones" },
  { id: "hides", label: "What they hide", holds: "The lie, sore spots, hidden relationships" },
  { id: "identity", label: "Identity", holds: "Gender, presentation, sex, orientation" },
  { id: "own_words", label: "In their own words", holds: "The arc as they would tell it" },
  { id: "planning", label: "Planning notes", holds: "Purpose in the story, archetypes, your notes" },
];

const PAPERS: { id: PaperSize; label: string }[] = [
  { id: "letter", label: "Letter" },
  { id: "a4", label: "A4" },
];

/** The portraits the server prints (PORTRAIT_FORMATS in character_sheet.py). */
const PRINTS = ["image/png", "image/apng", "image/jpeg", "image/webp", "image/gif", "image/avif"];

/** Choose what goes on a character's printed sheet, and download it. */
export default function CharacterSheetDialog({
  character,
  onClose,
}: {
  character: Character;
  onClose: () => void;
}) {
  const [parts, setParts] = useState(() => PARTS.filter((p) => p.starts).map((p) => p.id));
  const [paper, setPaper] = useState<PaperSize>("letter");
  const [busy, setBusy] = useState(false);
  const [portraitType, setPortraitType] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    api
      .listAssets(character.story_id)
      .then((assets) => {
        // The one the server prints (portrait_path in character_sheet.py): the first that was set
        const [portrait] = assets
          .filter((asset) => asset.mime_type.startsWith("image/"))
          .flatMap(({ mime_type, attachments }) => attachments.map((a) => ({ ...a, mime_type })))
          .filter(
            (a) => a.object_type === "character" && a.object_id === character.id && a.role === "portrait",
          )
          .sort((a, b) => a.created_at.localeCompare(b.created_at));
        if (current) setPortraitType(portrait?.mime_type ?? null);
      })
      .catch(() => {}); // Only the line about the portrait needs this; the sheet downloads without it
    return () => {
      current = false;
    };
  }, [character.id, character.story_id]);

  const toggle = (id: SheetPart) =>
    setParts((now) => (now.includes(id) ? now.filter((p) => p !== id) : [...now, id]));

  async function download() {
    setBusy(true);
    try {
      const chosen = PARTS.map((p) => p.id).filter((id) => parts.includes(id));
      await downloadCharacterSheet(character.id, chosen, paper);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The character sheet could not be made");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`${character.name}: character sheet`}
      icon={<Download size={15} aria-hidden />}
      size="lg"
      footer={
        <>
          <span id="sheet-paper" className={styles.label}>
            Paper
          </span>
          <div className={styles.papers} role="group" aria-labelledby="sheet-paper">
            {PAPERS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                className={paper === id ? styles.paperOn : styles.paper}
                aria-pressed={paper === id}
                onClick={() => setPaper(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={styles.primary}
            disabled={busy}
            aria-busy={busy}
            onClick={() => void download()}
          >
            Download PDF
          </button>
        </>
      }
    >
      <div className={styles.body}>
        <h3 id="sheet-parts" className={styles.label}>
          On the sheet
        </h3>
        <div className={styles.parts} role="group" aria-labelledby="sheet-parts">
          {PARTS.map(({ id, label, holds }) => (
            <div key={id} className={styles.part}>
              <button
                type="button"
                className={styles.pill}
                aria-pressed={parts.includes(id)}
                aria-describedby={`sheet-${id}`}
                onClick={() => toggle(id)}
              >
                {label}
              </button>
              <span id={`sheet-${id}`} className={styles.holds}>
                {holds}
              </span>
            </div>
          ))}
        </div>
        <p className={styles.hint}>
          The parts that start off give away the most. Background and the traits you added can also give the
          story away.
        </p>
        {portraitType && !PRINTS.includes(portraitType) && (
          <p className={styles.hint}>
            This portrait&apos;s file type can&apos;t be printed. Use a PNG or JPEG to include one.
          </p>
        )}
      </div>
    </Modal>
  );
}
