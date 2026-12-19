# Versions, backups and undo

Three layers keep your work safe: undo, versions of each story, and backups of everything.

- **Undo** takes back what you just did.
- A **version** is a saved copy of one story, to come back to.
- A **backup** is a copy of all of LoreStudio: every story and every setting.

## Undo

{{key:undo}} takes back the last thing you did, and {{key:redo}} puts it back. It covers typing, renames, deleted characters, moved chapters and fixed findings, in the order you did them.

> **Tip:** Logo menu › **Chronicle** › **Changes** lists every change. Undo any one there, as long as nothing later depends on it.

## Versions

A version is a saved copy of the whole story at one moment. Open logo menu › **Chronicle** › **Versions**.

- **Save a version** saves one now, under a name like "Draft 1". Each card says **Saved by you** or **Saved automatically**.
- An imported story starts with a version called **As imported**, so you can always go back to it.
- LoreStudio also saves versions by itself while a story is open: the page's ⋯ › **Automatic versions…** sets how often and how many to keep. The ones you save yourself are never thinned.
- **Restore** brings the story back to a version, saving it as it is first.
- **Compare** shows what changed between two versions.
- **Download** saves a version as a file; **Import from a file…** brings one back.
- **Rename** names a version, or renames it.

## Backups

A backup is a copy of all of LoreStudio, every story and setting, in a backups folder: every 24 hours, keeping the last 14. LoreStudio also takes one before any update changes its data. Story versions are kept apart from it.

Settings › **Versions and backups** shows the latest backup and the folder, and the versions a new story starts with; Settings › **Automatic work** sets the schedule.

To go back to a backup, the admin chooses **Restore this backup…** beside it there. Everything goes back to how it was then, for every account: anything written or changed since is replaced. The database as it is now is saved first as a backup marked **Before a restore**, listed with the others and restored the same way, so a restore can be taken back. Pictures and saved story versions are files beside the database and stay as they are. The app reloads when it is done; if the sign-in no longer matches, sign in again.

## If a save fails

Your words are also kept in the browser. If the light in the status corner turns red, nothing is lost: reopen the scene and choose **Restore draft**.
