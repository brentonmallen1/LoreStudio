// Runs before the page is drawn, so a saved theme never flashes the other one first.
// With nothing saved, the page follows the system. `look` is light or dark; `palette` is one of
// the app's own. Dracula has only a dark look.
const look = {
  saved: {},
  system: matchMedia("(prefers-color-scheme: dark)"),
  apply() {
    const { look: chosen, palette = "zen" } = this.saved;
    const dark = palette === "dracula" || (chosen ? chosen === "dark" : this.system.matches);
    const root = document.documentElement;
    root.dataset.theme = palette;
    root.classList.toggle("dark", dark);
    document.dispatchEvent(new Event("look"));
  },
  set(change) {
    Object.assign(this.saved, change);
    if (change.look === "light" && this.saved.palette === "dracula") this.saved.palette = "zen";
    try {
      localStorage.setItem("lorestudio-site", JSON.stringify(this.saved));
    } catch {
      // Storage is blocked: the choice lasts for this page.
    }
    this.apply();
  },
};
try {
  look.saved = JSON.parse(localStorage.getItem("lorestudio-site")) ?? {};
} catch {
  // Nothing readable is saved: follow the system.
}
look.system.addEventListener("change", () => look.apply());
look.apply();
