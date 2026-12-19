import { Book, BookOpenText, Footprints, ListTree, MapIcon, NotebookPen, PenLine } from "lucide-react";
import type { UIMode } from "../mode";
import type { StoryRoute } from "../routes";

const BOTH: UIMode[] = ["writer", "studio"];

/** The Write group of the logo menu: the overview, the prose and the ways to plan and see it, in the order of B-Wayfinding (doc 29 D8). Part of `STORY_ROUTES` (lib/routes.ts). */
export const WRITE_ROUTES: StoryRoute[] = [
  {
    id: "overview",
    path: "",
    label: "Overview",
    purpose: "Where your story stands, and what to do next",
    guide: "getting-started",
    icon: Book,
    domain: "home",
    modes: BOTH,
    keywords: [
      "home",
      "dashboard",
      "summary",
      "what you've written",
      "what have i written",
      "your writing",
      "words a day",
    ],
  },
  {
    id: "write",
    path: "/write",
    label: "Write",
    purpose: "The prose, scene by scene",
    guide: "typing",
    icon: PenLine,
    domain: "manuscript",
    modes: BOTH,
    keywords: ["editor", "scene", "manuscript", "prose"],
  },
  // What happens, part by part (doc 29 D2): the outliner over the acts, chapters and scenes,
  // as a List, as Cards (once the Storyboard, whose address now opens Cards) or as Summaries
  // (once a page of its own, whose address now opens that view).
  {
    id: "outline",
    path: "/outline",
    label: "Outline",
    purpose: "What happens, part by part",
    guide: "structure",
    icon: ListTree,
    domain: "manuscript",
    modes: BOTH,
    keywords: [
      "outliner",
      "plan",
      "acts",
      "chapters",
      "scenes",
      "what happens",
      "synopsis",
      "planned scenes",
      "not placed yet",
      "tray",
      "ideas",
      "beat board",
      "beat boards",
      "summaries",
      "scene summaries",
      "recap",
    ],
  },
  // Guided questions that fill the Outline (doc 29 D4): the ways in, in plain words. The beat
  // boards it once held are the Outline's tray; its Timeline, the Outline as it happens.
  {
    id: "plan",
    path: "/plan",
    label: "Plan with questions",
    purpose: "Guided questions that fill your Outline",
    guide: "planning",
    icon: MapIcon,
    domain: "manuscript",
    modes: BOTH,
    keywords: [
      "plan",
      "guided planning",
      "questions",
      "four questions",
      "the essentials",
      "snowflake",
      "mice",
      "method",
      "logline",
      "scene list",
      "classic pattern",
      "beat sheet",
    ],
  },
  {
    // Loose writing, a heading for each day; words made into notes and characters (doc 15 N3).
    id: "freewrite",
    path: "/freewrite",
    label: "Freewrite",
    purpose: "Empty your head; sort it out later",
    guide: "notes-and-freewrite",
    icon: NotebookPen,
    domain: "manuscript",
    modes: BOTH,
    keywords: ["ideas", "brain dump", "stream of consciousness", "journal", "loose", "capture"],
  },
  {
    // Seven short steps for a new writer (doc 18 C10), from New story, the way in at the top of
    // Plan with questions or the palette. Not a row in the logo menu since the places audit
    // (it reverses A2): one guided flow is the way into the other.
    id: "first-story",
    path: "/first-story",
    label: "First story guide",
    guide: "getting-started",
    purpose: "Seven guided steps from an idea to a first scene",
    icon: Footprints,
    domain: "home",
    modes: BOTH,
    menu: false,
    keywords: [
      "my first story",
      "walkthrough",
      "tutorial",
      "first steps",
      "new writer",
      "guide me",
      "onboarding",
      "start here",
    ],
  },
  {
    // The book read straight through, and exported from there (doc 24 D12).
    id: "manuscript",
    path: "/manuscript",
    label: "Manuscript",
    purpose: "The whole story as one document, to read through, fix in place or export",
    guide: "import-and-export",
    icon: BookOpenText,
    domain: "manuscript",
    modes: BOTH,
    keywords: [
      "read through",
      "read it through",
      "whole book",
      "full text",
      "export",
      "print",
      "view",
      "edit in place",
    ],
  },
];
