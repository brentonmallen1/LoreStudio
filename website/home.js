// The home page's working parts: the desk, one scene in three forms, the tapestry, the
// Writer and Studio switch, and the palettes. The story is the app's own sample novel.

const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)],
  root = document.documentElement;
// Phones and Linux keep the link to every way to run it
const os = /Windows/.test(navigator.userAgent)
  ? "Windows"
  : /Macintosh/.test(navigator.userAgent) && !navigator.maxTouchPoints
    ? "Mac"
    : "";
if (os) {
  $("#dl").textContent = `Download for ${os}`;
  $("#dl").href = "https://github.com/brentonmallen1/LoreStudio/releases/latest";
}
const press = (box, b) =>
  box.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b));

// The desk: each marked phrase and what the app keeps about it (sample novel, services/seed.py)
const M = (k, t) =>
  `<span class="mk" role="button" tabindex="0" data-k="${k}" style="--c:${K[k].c}">${t}</span>`;
const K = {
  log: {
    c: "var(--cat-1)",
    k: "Thread",
    t: "The Missing Logs",
    p: "Opens in this scene. Eleanor writes in the log, so the reader knows what it means to her before any entry goes missing.",
    d: [
      ["Moves on in", "The Logbook, The Gap, What Thomas Knew, The Decision"],
      ["Closes in", "The New Entry"],
    ],
  },
  father: {
    c: "var(--cat-5)",
    k: "Character",
    t: "Thomas Vance",
    p: "Keeper of Harrow Island for thirty-one years. He is known only through Eleanor’s memory and the log.",
    d: [
      ["What he believed", "That protecting one person justified silence toward everyone else."],
      ["Habit", "Wrote in two inks: black for weather, green for anything he could not explain."],
    ],
  },
  glass: {
    c: "var(--cat-6)",
    k: "Clue, pointing away from the truth",
    t: "Thomas Vance Falsified the Logs",
    p: "This line suggests he valued honesty above all else. That is what the reader should believe for now.",
    d: [
      ["The truth", "He ignored a distress call and logged a quiet night."],
      ["Revealed in", "What Thomas Knew, five scenes from here"],
    ],
  },
  tense: {
    c: "var(--color-nlp)",
    k: "Finding, from a local check",
    t: "Slips out of past tense once",
    p: "“Weather lies sometimes too, but the glass is always honest about what it knows.”",
    d: [["Your call", "It is dialogue, so it may be right as it is. Dismiss it and it stays dismissed."]],
  },
  still: {
    c: "var(--color-note-marker)",
    k: "Your note",
    t: "Going very still",
    p: "This stillness mirrors Eleanor’s internal state. She is also holding her breath, waiting. Consider echoing this image when she finally has to act.",
    d: [["Pinned to", "These words. It moves with them when you edit."]],
  },
  calm: {
    c: "var(--cat-7)",
    k: "Clue, pointing to the truth",
    t: "The Visitor Has Been Here Before",
    p: "She is oddly calm for someone stranded in a storm. She asks nothing about the ferry or rescue.",
    d: [
      ["How easy to spot", "Subtle"],
      ["Revealed in", "What Thomas Knew"],
    ],
  },
  who: {
    c: "var(--cat-2)",
    k: "Speaker",
    t: "The Visitor",
    p: "LoreStudio knows who says each line, so you can read her dialogue across the whole book on its own.",
    d: [
      ["Her real name", "Calder"],
      ["Under the words", "Notes on what she means, kept beside what she says."],
    ],
  },
  door: {
    c: "var(--cat-4)",
    k: "Thread",
    t: "The Visitor’s Identity",
    p: "Opens in this scene. She introduces herself as a historian, and her calm is studied.",
    d: [
      ["Turns in", "What Thomas Knew"],
      ["Closes in", "The Departure"],
    ],
  },
};
const S = [
  {
    t: "The Light",
    ch: 1,
    go: "Next scene: Knock at the Door",
    on: "log",
    h: () =>
      `<p>The barometer had been falling since noon.</p><p>Eleanor ${M("log", "noted it in the log")} — <em>1012, 1008, 1003</em> — each reading a quiet sentence in a language she'd learned to read before she could properly read words. ${M("father", "Her father")} had taught her that. <em>${M("glass", "The glass doesn’t lie,")}</em> he'd said. <em>People lie. ${M("tense", "Weather lies sometimes too,")} but the glass is always honest about what it knows.</em></p><p>She climbed to the lamp room at half past four and stood at the railing while the sky turned the colour of a bruise. The sea was doing what the sea did before a storm: ${M("still", "going very still, as if drawing a breath")}.</p>`,
  },
  {
    t: "Knock at the Door",
    ch: 2,
    go: "Back to The Light",
    on: "calm",
    h: () =>
      `<p>She had expected a fisherman, perhaps, or someone's stray nephew caught in the weather. What she got was ${M("door", "a woman of about fifty")}, grey-haired, wearing a canvas jacket that was soaked through and carrying a bag over one shoulder as if she'd simply stepped off a bus in light drizzle.</p><p>${M("calm", "She was not panicked.")} That was the thing Eleanor kept returning to later.</p><p>${M("who", "“You’re Eleanor Vance,”")} the visitor said, as if confirming a fact.</p><p>Eleanor stepped back. Later she would wonder why.</p>`,
  },
];
let si = 0;
const show = (k) => {
  const c = K[k];
  $("#panel").style.setProperty("--c", c.c);
  $("#panel").innerHTML =
    `<div class="k">${c.k}</div><h4>${c.t}</h4><p>${c.p}</p><dl>${c.d.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("")}</dl>`;
  $$(".mk").forEach((m) => m.setAttribute("aria-pressed", m.dataset.k === k));
};
const scene = () => {
  const s = S[si];
  $("#prose").innerHTML = `<h3>${s.t}</h3>${s.h()}<button class="turn">${s.go}</button>`;
  $("#strip").innerHTML = [1, "a", 2, "b", 3, "c", "d", 4, "e", 5, "f", "g", 6, "h", "i", "j", 7, "k", "l"]
    .map((x) =>
      typeof x === "number"
        ? `<i class="ch${x === s.ch ? " in" : ""}" style="font-style:normal">${x}</i>`
        : `<i class="${x === (si ? "b" : "a") ? "on" : ""}"></i>`,
    )
    .join("");
  show(s.on);
};
$("#prose").onclick = (e) => {
  const m = e.target.closest(".mk");
  if (m) return show(m.dataset.k);
  if (e.target.closest(".turn")) {
    si = 1 - si;
    scene();
    $(".turn").focus({ preventScroll: true });
  }
};
$("#prose").onkeydown = (e) => {
  if ((e.key === "Enter" || e.key === " ") && e.target.matches(".mk")) {
    e.preventDefault();
    show(e.target.dataset.k);
  }
};
scene();
// One scene, three forms (services/seed_screenplay.py, seed_stage_play.py)
const F = {
  Novel: [
    "",
    `<h3>Knock at the Door</h3><p>The knock came at quarter past nine.</p><p>Eleanor had been expecting it ever since she saw the boat — a small, impossible thing — beached on the shingle below the breakwater. She'd watched it from the lamp room for twenty minutes, telling herself she was waiting to see if anyone emerged, knowing she was just delaying the moment when she'd have to make a decision.</p><p>She had made the decision. <em>Don't open the door.</em></p><p>The person on the other side of the door was not what she had expected.</p>`,
  ],
  Screenplay: [
    "scr",
    [
      ["heading", "INT. KEEPER'S COTTAGE - NIGHT"],
      ["action", "Rain hammers the window. Eleanor sits at the table with a cup of tea she isn't drinking."],
      ["action", "A KNOCK. Three of them, unhurried."],
      ["action", "She doesn't move. Another knock."],
      ["cue", "ELEANOR"],
      ["paren", "(to herself)"],
      ["dialogue", "Don't open the door."],
      ["action", "She opens the door."],
      ["cue", "THE VISITOR"],
      ["dialogue", "You're Eleanor Vance."],
      ["cue", "ELEANOR"],
      ["dialogue", "Who's asking?"],
    ],
  ],
  "Stage play": [
    "scr stg",
    [
      ["heading", "SCENE 1"],
      [
        "action",
        "ELEANOR VANCE, in her forties, sits with a cup of tea she is not drinking. Three knocks. She does not move.",
      ],
      ["cue", "ELEANOR"],
      ["paren", "(to herself)"],
      ["dialogue", "Don't open the door."],
      ["action", "She opens the door. THE VISITOR stands in the downpour as if it were a light drizzle."],
      ["cue", "THE VISITOR"],
      ["dialogue", "You're Eleanor Vance."],
      ["cue", "ELEANOR"],
      ["dialogue", "Who's asking?"],
      ["cue", "THE VISITOR"],
      ["dialogue", "Someone who came a long way to read your father's logs."],
    ],
  ],
};
$("#forms").innerHTML = Object.keys(F)
  .map((k) => `<button>${k}</button>`)
  .join("");
const form = (b) => {
  press($("#forms"), b);
  const [c, h] = F[b.textContent];
  $("#sheet").className = "sheet " + c;
  $("#sheet").innerHTML = typeof h === "string" ? h : h.map(([e, t]) => `<p class="${e}">${t}</p>`).join("");
};
$("#forms").onclick = (e) => e.target.closest("button") && form(e.target.closest("button"));
form($("#forms button"));

// The tapestry: [scene, mark]
const N = [
  "The Light",
  "Knock at the Door",
  "The Logbook",
  "The Gap",
  "Night Passage",
  "What Thomas Knew",
  "The Decision",
  "The Departure",
  "Margaret’s Visit",
  "The New Entry",
  "The Report",
  "The Crossing",
];
const bg = "var(--color-tone)",
  G = {
    open: `<circle cx="12" cy="12" r="6" fill="${bg}" stroke="currentColor" stroke-width="2.5"/>`,
    move: '<circle cx="12" cy="12" r="4.5" fill="currentColor"/>',
    turn: `<circle cx="12" cy="12" r="8" fill="${bg}" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4.5" fill="currentColor"/>`,
    fail: `<path d="M12 5l7 7-7 7-7-7z" fill="${bg}" stroke="currentColor" stroke-width="2.2"/>`,
    win: '<path d="M12 4l8 8-8 8-8-8z" fill="currentColor"/>',
    close: `<circle cx="12" cy="12" r="6.5" fill="${bg}" stroke="currentColor" stroke-width="2.5"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/>`,
    clue: '<path d="M12 6l6 11H6z" fill="currentColor"/>',
    reveal: '<path d="M12 2l10 10-10 10L2 12z" fill="currentColor"/>',
  };
const T = [
  ["Threads"],
  [
    "The Missing Logs",
    1,
    [
      [1, "open"],
      [3, "move"],
      [4, "move"],
      [6, "move"],
      [7, "move"],
      [10, "close"],
    ],
  ],
  [
    "The Visitor’s Identity",
    4,
    [
      [2, "open"],
      [3, "move"],
      [5, "move"],
      [6, "turn"],
      [8, "close"],
    ],
  ],
  [
    "Eleanor’s Father",
    2,
    [
      [1, "open"],
      [2, "fail"],
      [4, "fail"],
      [5, "turn"],
      [6, "turn"],
      [7, "win"],
      [9, "move"],
      [10, "close"],
    ],
  ],
  ["Staying or Leaving", 3, [[10, "open"]], 1],
  ["Twists"],
  [
    "The Visitor Has Been Here Before",
    7,
    [
      [2, "clue"],
      [3, "clue"],
      [4, "clue"],
      [6, "reveal"],
    ],
  ],
  [
    "Thomas Vance Falsified the Logs",
    5,
    [
      [1, "clue"],
      [3, "clue"],
      [6, "reveal"],
    ],
  ],
];
const x = (n) => ((n - 0.5) / 12) * 100;
let tw = 0;
$("#tl").innerHTML = T.map(([n, c, m, next]) => {
  if (!c) {
    tw = n === "Twists";
    return `<div class="grp">${n}</div>`;
  }
  const a = m[0][0],
    z = next ? 12.5 : m.at(-1)[0];
  return `<div class="tr${tw ? " tw" : ""}" style="--c:var(--cat-${c})"><b>${n}</b><div class="trk"><div class="ln${next ? " nx" : ""}" style="left:${x(a)}%;width:${x(z) - x(a)}%"></div>${next ? "" : `<div class="ln past" data-a="${a}" data-z="${z}" style="left:${x(a)}%"></div>`}${m.map(([s, k]) => `<svg viewBox="0 0 24 24" data-s="${s}" style="left:${x(s)}%" aria-hidden="true">${G[k]}</svg>`).join("")}</div></div>`;
}).join("");
const TW = [
  [
    "The stranger",
    [2, 3, 4],
    "She is an investigator, here for the first time.",
    "She met Thomas two weeks before he died.",
  ],
  [
    "The missing entries",
    [1, 3],
    "A clerical gap, or her father’s illness.",
    "He ignored a distress call and logged a quiet night.",
  ],
];
const know = () => {
  const n = +$("#sc").value;
  $("#sname").textContent = N[n - 1];
  $("#sc").setAttribute("aria-valuetext", N[n - 1]);
  $$(".trk svg").forEach((s) => {
    s.classList.toggle("off", +s.dataset.s > n);
    s.classList.toggle("now", +s.dataset.s === n);
  });
  $$(".past").forEach(
    (l) => (l.style.width = Math.max(0, x(Math.min(n, +l.dataset.z)) - x(+l.dataset.a)) + "%"),
  );
  const th = T.slice(1, 5)
    .filter((t) => t[2][0][0] <= n && (t[3] || t[2].at(-1)[0] > n))
    .map((t) => t[0]);
  $("#knows").innerHTML =
    `<div><h3>Still open</h3><p>${th.join(", ") || "Nothing"}</p></div>` +
    TW.map(([t, c, f, r]) => {
      const k = c.filter((s) => s <= n).length;
      return `<div><h3>${t}</h3><p>${n >= 6 ? `<strong>Knows:</strong> ${r}` : k ? `<strong>Believes:</strong> ${f}` : "Has not come up yet."}</p><p>${n >= 6 ? "Revealed in What Thomas Knew" : k ? `${k} true clue${k > 1 ? "s" : ""} planted so far` : ""}</p></div>`;
    }).join("");
};
$("#sc").oninput = know;
know();

// Writer mode removes the Assistant from this page, as it does in the app
const A = {
  studio: [
    "Not a ghostwriter. Not a co-author. A guide.",
    "An optional Assistant runs on your own Ollama. Interview your characters, ask about your story, or have a passage read closely. It asks and answers. It does not write your book.",
    "Switch to Writer to see what happens.",
  ],
  writer: [
    "Writer mode has no AI in it.",
    "The Assistant is gone from this page, from the menu above, and from the app. Everything else works the same.",
    "",
  ],
};
const mode = (m) => {
  document.body.classList.toggle("writer", m === "writer");
  [$("#aih").textContent, $("#aip").textContent, $("#aim").textContent] = A[m];
  press($("#mode"), $(`[data-m=${m}]`));
};
$("#mode").onclick = (e) => e.target.dataset.m && mode(e.target.dataset.m);
mode("studio");

// Palettes: the app's own theme files
const P = [
  ["zen", "Zen"],
  ["nord", "Nord"],
  ["catppuccin", "Catppuccin"],
  ["gruvbox", "Gruvbox"],
  ["solarized", "Solarized"],
  ["dracula", "Dracula"],
  ["e-ink", "E-ink"],
];
const sw = () => {
  const d = root.classList.contains("dark");
  $("#sw").innerHTML = P.map(
    ([k, n]) =>
      `<button data-t="${k}" aria-pressed="${root.dataset.theme === k}"><span data-theme="${k}" class="${d ? "dark" : ""}"></span>${n}</button>`,
  ).join("");
  press($("#ld"), $(`#ld [data-d="${d ? 1 : ""}"]`));
};
$("#sw").onclick = (e) => {
  const b = e.target.closest("button");
  if (b) {
    look.set({ palette: b.dataset.t });
    $(`[data-t=${b.dataset.t}]`).focus();
  }
};
$("#ld").onclick = (e) => {
  const b = e.target.closest("button");
  if (b) {
    look.set({ look: b.dataset.d ? "dark" : "light" });
  }
};
document.addEventListener("look", sw);
sw();
$("#cp").onclick = async (e) => {
  try {
    await navigator.clipboard.writeText($("#cmd").textContent);
    e.target.textContent = "Copied";
  } catch {
    e.target.textContent = "Press ⌘C";
    getSelection().selectAllChildren($("#cmd"));
  }
  setTimeout(() => (e.target.textContent = "Copy"), 1800);
};
