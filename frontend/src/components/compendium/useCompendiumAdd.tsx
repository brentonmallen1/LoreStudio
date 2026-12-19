import { useRef, useState } from "react";
import { File as FileIcon, FileText, Image as ImageIcon, Link as LinkIcon, Network } from "lucide-react";
import { api } from "../../api/client";
import { sectionPath } from "../../lib/routes";
import { toast } from "../../stores/toastStore";
import type { MenuItem } from "../common/PopoverMenu";
import NameDialog from "../common/NameDialog";
import CompendiumCreateDialog, { type Tab as ResearchType } from "./CompendiumCreateDialog";
import styles from "./CompendiumIndex.module.css";

/** What the Compendium's Add can make. */
export type AddKind = ResearchType | "image" | "diagram";

/**
 * The Compendium's one Add (places audit, idea 3): a research note, link or document, an
 * image or a diagram, each made the way its old section made it. `onAdded` gets the address
 * to show next: the new entry, or the images just uploaded. `uploading` is true while images
 * are going up, and Image waits until they have.
 */
export function useCompendiumAdd(storyId: string, onAdded: (to: string) => void) {
  const [research, setResearch] = useState<ResearchType | null>(null);
  const [diagram, setDiagram] = useState(false);
  const [diagramType, setDiagramType] = useState<"mindmap" | "flowchart">("mindmap");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  function add(kind: AddKind) {
    if (kind === "image") file.current?.click();
    else if (kind === "diagram") setDiagram(true);
    else setResearch(kind);
  }

  async function upload(files: File[]) {
    let failed = 0;
    setUploading(true);
    for (const f of files) {
      try {
        await api.uploadAsset(storyId, f);
      } catch {
        failed += 1;
      }
    }
    setUploading(false);
    if (failed) toast.error(`${failed} of ${files.length} files could not be uploaded.`);
    onAdded(sectionPath(storyId, "compendium", "images"));
  }

  async function makeDiagram(title: string) {
    setBusy(true);
    try {
      const d = await api.createDiagram(storyId, { title, diagram_type: diagramType });
      setDiagram(false);
      onAdded(sectionPath(storyId, "compendium", "diagrams", d.id));
    } catch {
      toast.error("The diagram could not be made.");
    } finally {
      setBusy(false);
    }
  }

  const items: MenuItem[] = [
    { label: "Research note", icon: FileText, group: "Research", onSelect: () => add("note") },
    { label: "Link", icon: LinkIcon, group: "Research", onSelect: () => add("url") },
    { label: "Document", icon: FileIcon, group: "Research", onSelect: () => add("document") },
    {
      label: "Image",
      icon: ImageIcon,
      group: "Images and diagrams",
      onSelect: () => add("image"),
      disabled: uploading,
    },
    { label: "Diagram", icon: Network, group: "Images and diagrams", onSelect: () => add("diagram") },
  ];

  const dialogs = (
    <>
      <input
        ref={file}
        type="file"
        multiple
        accept="image/*,application/pdf,text/plain"
        hidden
        data-testid="compendium-upload"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (picked.length) void upload(picked);
        }}
      />
      {research && (
        <CompendiumCreateDialog
          storyId={storyId}
          start={research}
          onClose={() => setResearch(null)}
          onCreated={(entry) => {
            setResearch(null);
            onAdded(sectionPath(storyId, "compendium", "research", entry.id));
          }}
        />
      )}
      {diagram && (
        <NameDialog
          title="New diagram"
          label="Title"
          initial=""
          confirm="Create"
          busy={busy}
          onConfirm={(title) => void makeDiagram(title)}
          onCancel={() => setDiagram(false)}
        >
          <fieldset className={styles.diagramType}>
            <legend>Kind</legend>
            <label>
              <input
                type="radio"
                name="diagram-type"
                checked={diagramType === "mindmap"}
                onChange={() => setDiagramType("mindmap")}
              />
              Mindmap: ideas around one center
            </label>
            <label>
              <input
                type="radio"
                name="diagram-type"
                checked={diagramType === "flowchart"}
                onChange={() => setDiagramType("flowchart")}
              />
              Flowchart: boxes joined by arrows
            </label>
          </fieldset>
        </NameDialog>
      )}
    </>
  );

  return { add, items, uploading, dialogs };
}
