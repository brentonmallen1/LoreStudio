import { BookCopy, ChevronDown, Library, Plus } from "lucide-react";
import PopoverMenu, { type MenuItem } from "../common/PopoverMenu";
import { useExampleStories } from "../../hooks/useExampleStories";
import { sampleParts } from "../../lib/samples";
import styles from "./NewStoryMenu.module.css";

/**
 * The Dashboard's one way to start something: New story, and beside it a menu with a new
 * series and the samples, each by its kind ("Novel: The Last Lighthouse"), so a sample is
 * chosen for what it shows rather than found on a guide page. The tutorial lessons stay where
 * they are (Start here); this only gathers what used to be three more buttons.
 */
export default function NewStoryMenu({
  onNewStory,
  onNewSeries,
}: {
  onNewStory: () => void;
  onNewSeries: () => void;
}) {
  const { samples, loading, add } = useExampleStories();
  const missing = samples.filter((s) => !s.loaded);

  const items: MenuItem[] = [
    { label: "New series", icon: BookCopy, onSelect: onNewSeries },
    ...missing.map<MenuItem>((s) => {
      const [kind, name] = sampleParts(s.title);
      return {
        key: s.title,
        group: "Load a sample story",
        label: `${kind}: ${name}`,
        icon: Library,
        hint: s.needs.length
          ? `Also loads the ${sampleParts(s.needs[0])[0].toLowerCase()} it follows`
          : undefined,
        disabled: loading !== null,
        onSelect: () => void add(s.title),
      };
    }),
  ];
  if (samples.length > 0 && missing.length === 0) {
    items.push({
      key: "all-loaded",
      group: "Load a sample story",
      label: "Every sample is in your library",
      disabled: true,
      onSelect: () => {},
    });
  }

  return (
    <div className={styles.split}>
      <button type="button" className={styles.main} onClick={onNewStory}>
        <Plus size={15} aria-hidden />
        New story
      </button>
      <PopoverMenu
        label="More ways to start: a series or a sample story"
        trigger={<ChevronDown size={15} aria-hidden />}
        triggerClassName={styles.more}
        items={items}
      />
    </div>
  );
}
