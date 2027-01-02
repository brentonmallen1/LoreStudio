# Import and export

Bring a draft you already have into LoreStudio, and take your manuscript out again as a file.

## Import a draft

LoreStudio reads DOCX, DOC, RTF, Markdown, plain text and ePub, and projects from Novelcrafter and Scrivener. It turns your headings into chapters and scenes, and shows you how before it creates anything.

1. Choose **Import** on your stories page (logo menu › **All stories**).
2. Drop in your file and pick a **Target structure template**, such as **Three-Act Structure**. Choose **Import & detect structure**.
3. **Review structure**: check each heading landed at the right level. Move a part deeper or shallower, merge it into the one before, or double-click to rename it. **Undo**, or {{key:undo}}, takes back each change in turn.
4. **Extract entities**: choose **Scan with NLP** to find the characters and places named in your text. Keep the ones you want in your Lorebook, or choose **Skip**.
5. **Confirm & create**: check the title and choose **Create story**.

Your prose comes in exactly as you wrote it, and every word of it lands in a scene. The text between a chapter's heading and its first scene break becomes the chapter's first scene, named for the chapter; a chapter with no breaks becomes one scene. The new story keeps a version called **As imported** (Chronicle › **Versions**).

<!-- studio -->

In Studio mode, the importer can also ask the AI to find scene breaks (**Auto-segment**) and to fill in details for the characters it found. It only suggests; you choose what to keep. Auto-segment keeps your renames, and **Undo** takes it back.
<!-- /studio -->

### Scripts

A script in **Fountain** (`.fountain`, `.spmd`) or **Final Draft** (`.fdx`) comes in as a screenplay, with nothing guessed: a scene starts at each scene heading and is named for its place, `#` sections (Final Draft's New Act) become acts, and an opening `FADE IN:` stays with the first scene. Its title page, each scene's synopsis (`=` in Fountain, the scene summary in Final Draft) and its notes come with it, a note beside the line it was written on. The characters it suggests are the names in its cues, for anyone who speaks twice or more, and its places are the ones its headings name. Italics and bold are kept. Two characters speaking at once (`^` in Fountain, dual dialogue in Final Draft) come in as speeches spoken at the same time, centered lines and lyrics as themselves, and the Fountain boneyard (`/* … */`) is left out.

### From Novelcrafter

In Novelcrafter, export the whole story (the **full** export, a `.zip`) and drop that file into the importer. Nothing is dropped without telling you:

- **The manuscript** comes in through **Review structure** as any draft does: acts, chapters, and a scene at each `* * *`. Novelcrafter's "Chapter 1: Scene 1:" numbering is taken off the titles. If it reads like a script (scene headings, character cues), **What comes over** offers to import it as a screenplay.
- **What comes over** lists every codex entry, snippet and conversation, where each will go, and a menu to send it somewhere else. Characters, places and subplots (as threads) come over with their other names, images and links. An entry such as _Richard (Physical)_ folds into Richard's appearance; one tagged _Trope_ becomes a trope in play, and one tagged _Theme_ a theme. Snippets become notes; one called _Logline_ becomes the logline, if you have none.
- **Decide later** is for anything with no clear home, such as lore. It waits in **Discoveries** › **Imported**, where you make each one a character, a place, a note or anything else, keep it in the Compendium, or let it go. **Keep the rest in the Compendium** settles the lot at once, and one undo puts it back.
- **No place in LoreStudio** names what the file holds that LoreStudio has nowhere for, such as tags on characters. It is kept in the import's record. **Not in the file** lists what Novelcrafter keeps but leaves out of its export, such as scene summaries and POV: copy those across by hand.

<!-- studio -->

In Studio mode, the AI conversations come into the Chronicle, marked as from Novelcrafter. In Writer mode they stay in the file.
<!-- /studio -->

### From Scrivener

LoreStudio reads Scrivener 3 projects. A browser can't upload a folder, so zip the project first: in Finder, Control-click the `.scriv` folder and choose **Compress** (on Windows, right-click it and choose **Send to › Compressed (zipped) folder**). Drop the `.zip` into the importer.

- **The Draft** comes in through **Review structure** as the binder has it: folders become chapters (or acts and chapters, when folders hold folders) and each text document a scene, with its prose. A document loose at the top of the Draft becomes a chapter with one scene. Each document's synopsis becomes its scene's synopsis, and its notes a note on the scene.
- **Characters** and **Places** (or **Locations**, **Settings**): each text document in a folder with one of these names becomes a character or a place, with its synopsis and notes in its text.
- **Research**: each text document becomes a Compendium entry, tagged with the folders it sat in.
- **Anything else** outside the Draft, such as a Notes folder, waits in **Discoveries** › **Imported**, where you decide what each one is.
- **Left out**: images, PDFs and web pages, the Trash, template sheets, comments and earlier versions of documents stay in the original file, and the import's record lists them. Labels, status and keywords aren't brought over.

When the story is made, its report opens: Chronicle › **Imports** says what came over, what is still waiting, and what had no place, and keeps the original file to download.

## Read it through, and edit in place

The **Manuscript** page shows the whole story as one document, the way a reader will see it. You can fix what you find without leaving it: click into a scene's text, or choose **Edit here** under it, and that scene opens for writing where it stands, with a faint edge round it. Everything you can type in the editor works the same: `@` names, `[[` places, `<` speakers, `/` commands. It saves as you go, just as the editor does, and {{key:undo}} takes back your typing.

One scene is open at a time. Clicking into another saves the first and opens that one; **Escape**, **Done** or a click elsewhere on the page puts it back to reading, and the word count and reading time at the top follow what you saved. A scene's title still opens it in the editor, with its notes and tools.

A screenplay or stage play reads here as its printed pages, which can't be edited in place: choose **Open in the editor** above them.

## Export your manuscript

Open the **Manuscript** page and choose **Export**, or choose **Export manuscript…** in the command palette ({{key:palette}}). Pick a format and your options, then choose **Download**.

| Format              | Good for                                            |
| ------------------- | --------------------------------------------------- |
| DOCX                | Opening in Word or sharing with an editor           |
| DOCX (Manuscript)   | Standard manuscript format, for agents and editors  |
| ePub                | Reading on an e-reader                              |
| PDF                 | Printing; pick a layout such as Novel or Manuscript |
| Plain text          | Pasting into submission forms                       |
| Markdown, HTML, ODT | Other editors and the web                           |

The options:

- **Title page**, with your byline from Lorebook › **Story Identity** › **Author byline**.
- **Include act / chapter headings** and **Include scene titles**.
- **Scene break**: the mark printed between scenes.
- **Include scenes**: all of them, only revised and final, or only final.

### Screenplays

A screenplay exports as a script, not as prose. **Manuscript** shows its pages as they will print, and the export offers:

| Format         | Notes                                                                             |
| -------------- | --------------------------------------------------------------------------------- |
| Screenplay PDF | Industry layout: Courier 12 point, US Letter or A4, (MORE) and (CONT'D) at breaks |
| Final Draft    | `.fdx`, which opens in Final Draft, Fade In, WriterDuet and Highland              |
| Fountain       | `.fountain`, the plain-text screenplay format                                     |

Options: a title page (its credit, "based on" line, contact block, draft and date are kept with the story), scene numbers in both margins for a shooting script, bold scene headings, and (CONT'D) on a cue when the same character speaks again after action. The preview follows the options, so the pages you see are the pages that export.

## Print a character sheet

Open a character in the Lorebook and choose **Download character sheet** in the **More** menu. You get a PDF with their name, role and portrait at the top, and the parts you choose below.

**Key facts**, **Looks and manner**, **Background** and **Wants** start on. The other six give the most of the story away, so they start off: relationships, the arc, what they hide, identity, the arc in their own words, and your planning notes. **Background** and the traits you added (under **Key facts**) can also give the story away, so look them over before you share a sheet. The choice starts fresh each time.

- A portrait prints when it is a PNG, JPEG, WebP, GIF or AVIF; any other file type, such as an SVG, is left off the sheet.
- A field you haven't filled in leaves no gap on the sheet.
- A relationship marked hidden prints only under **What they hide**. So does anything in **Body and mind** or **What formed them** that not everyone knows.
- Content notes and relationships still waiting as suggestions never print.
- **Paper** is Letter or A4. A long sheet carries on over as many pages as it needs, with the name and page number at the foot.

> **Tip:** To move a whole story, notes and Lorebook included, to another copy of LoreStudio, download a version from Chronicle › **Versions**, then choose **Import from a file…** there on the other copy. See [Versions, backups and undo](/guides/snapshots-and-backups).
