import { STORY_ROUTES, sectionModes, sectionPath, storyPath } from "../routes";
import { getAIAvailable, getMode } from "../mode";
import { navigateTo } from "../navigation";
import { useStoryStore } from "../../stores/storyStore";
import { commandRegistry } from "./registry";

/**
 * Navigation commands, generated from `lib/routes.ts`: one per page, one per section, and one
 * per kind behind a section's filter, so a name that was once a page or a section still finds
 * its place in one keystroke.
 */
for (const route of STORY_ROUTES) {
  commandRegistry.register({
    id: `nav-${route.id}`,
    label: route.id === "overview" ? "Story overview" : `Go to ${route.label}`,
    keywords: [
      "go to",
      "open",
      route.label.toLowerCase(),
      ...(route.keywords ?? []),
      ...(route.sections ?? []).map((s) => s.label.toLowerCase()),
      ...(route.sections ?? []).flatMap((s) => (s.kinds ?? []).map((k) => k.label.toLowerCase())),
    ],
    icon: route.icon,
    group: route.ai ? "AI" : "Navigation",
    when: () => {
      const story = useStoryStore.getState().activeStory;
      return Boolean(story) && route.modes.includes(getMode());
    },
    action: () => {
      const story = useStoryStore.getState().activeStory;
      if (story) navigateTo(storyPath(story.id, route));
    },
  });
  // One command per section (doc 12 D6): grouping pages must not hide where things live, so
  // "characters", "personae" or "world building" each still find their place in one keystroke.
  for (const section of route.sections ?? []) {
    if (section.path === "" && section.label === route.label) continue;
    const { modes, ai } = sectionModes(route, section);
    commandRegistry.register({
      id: `nav-${route.id}-${section.id}`,
      label: `Go to ${section.label}`,
      description: `In the ${route.label}`,
      keywords: [
        "go to",
        "open",
        section.label.toLowerCase(),
        route.label.toLowerCase(),
        ...(section.keywords ?? []),
      ],
      icon: section.icon,
      group: ai ? "AI" : "Navigation",
      when: () => {
        const story = useStoryStore.getState().activeStory;
        return Boolean(story) && modes.includes(getMode()) && (!ai || getAIAvailable());
      },
      action: () => {
        const story = useStoryStore.getState().activeStory;
        if (story) navigateTo(sectionPath(story.id, route.id, section.id));
      },
    });
    // A kind behind the section's filter keeps the command it had as a section ("Go to
    // Systems"), opening the section with the kind chosen.
    for (const kind of section.kinds ?? []) {
      commandRegistry.register({
        id: `nav-${route.id}-${kind.id}`,
        label: `Go to ${kind.label}`,
        description: `In the ${route.label} › ${section.label}`,
        keywords: [
          "go to",
          "open",
          kind.label.toLowerCase(),
          section.label.toLowerCase(),
          ...(kind.keywords ?? []),
        ],
        icon: kind.icon,
        group: ai ? "AI" : "Navigation",
        when: () => {
          const story = useStoryStore.getState().activeStory;
          return Boolean(story) && modes.includes(getMode()) && (!ai || getAIAvailable());
        },
        action: () => {
          const story = useStoryStore.getState().activeStory;
          if (story) navigateTo(sectionPath(story.id, route.id, kind.id));
        },
      });
    }
  }
}
