// On every page: the theme button, and the marker in "On this page".
const themeButton = document.querySelector("#look");
const nameThemeButton = () => {
  const dark = document.documentElement.classList.contains("dark");
  themeButton.setAttribute("aria-label", dark ? "Use the light theme" : "Use the dark theme");
  themeButton.title = themeButton.getAttribute("aria-label");
};
themeButton.addEventListener("click", () => {
  look.set({ look: document.documentElement.classList.contains("dark") ? "light" : "dark" });
});
document.addEventListener("look", nameThemeButton);
nameThemeButton();

const contents = [...document.querySelectorAll(".toc a")];
if (contents.length) {
  const sections = contents.map((a) => document.querySelector(a.getAttribute("href")));
  const mark = () => {
    const end = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
    // The section being read is the last one whose heading has passed the top third.
    const at = end
      ? sections.length - 1
      : sections.findLastIndex((s) => s.getBoundingClientRect().top < innerHeight / 3);
    contents.forEach((a, i) => {
      if (i === Math.max(at, 0)) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    });
  };
  addEventListener("scroll", mark, { passive: true });
  mark();
}
