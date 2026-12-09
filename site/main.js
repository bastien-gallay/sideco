// sideco.dev: copy buttons, the workshop switcher and the install tabs.

const copyText = (root) => {
  const source = root.querySelector("[data-copy-text]");
  return source.textContent.replace(/^(\$|PS>) /gm, "").trim();
};

// What the copy came to, said under its command: aloud to a screen reader, and
// in plain sight when the browser refused it.
const say = (root, text) => {
  const status = root.parentElement.querySelector(".copy-status");
  if (status) status.textContent = text;
};

const flash = (button, root) => {
  const label = button.querySelector("[data-copy-label]");
  button.dataset.copied = "true";
  if (label) label.textContent = "Copied";
  say(root, label ? "" : "Copied.");
  clearTimeout(button._copyTimer);
  button._copyTimer = setTimeout(() => {
    delete button.dataset.copied;
    if (label) label.textContent = "Copy";
    say(root, "");
  }, 1600);
};

for (const button of document.querySelectorAll("[data-copy]")) {
  button.addEventListener("click", async () => {
    const root = button.closest("[data-copy-root]");
    try {
      await navigator.clipboard.writeText(copyText(root));
      flash(button, root);
    } catch {
      const range = document.createRange();
      range.selectNodeContents(root.querySelector("[data-copy-text]"));
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      say(root, "Your browser refused the copy: the text is selected, copy it from there.");
    }
  });
}

// Arrow keys move between the tabs of one list, as a tablist expects.
const arrowNav = (tabs, onSelect, back, forth) => (event) => {
  const index = tabs.indexOf(event.currentTarget);
  const step = back.includes(event.key) ? -1 : forth.includes(event.key) ? 1 : 0;
  let next;
  if (step) next = tabs[(index + step + tabs.length) % tabs.length];
  if (event.key === "Home") next = tabs[0];
  if (event.key === "End") next = tabs.at(-1);
  if (!next) return;
  event.preventDefault();
  onSelect(next);
  next.focus();
};

const selectTab = (tabs, chosen) => {
  for (const tab of tabs) {
    const on = tab === chosen;
    tab.setAttribute("aria-selected", String(on));
    tab.tabIndex = on ? 0 : -1;
  }
};

// Workshops: one list swaps the framed capture.
const stage = document.getElementById("ws-panel");
if (stage) {
  const tabs = [...document.querySelectorAll(".ws__item")];
  const img = stage.querySelector("[data-ws-img]");
  // Each workshop has a light take, data-src, and a dark one, which the picture's source holds.
  const dark = stage.querySelector("[data-ws-dark]");
  const inDark = matchMedia("(prefers-color-scheme: dark)");
  const darkOf = (src) => src.replace(/\.png$/, "-dark.png");
  const title = stage.querySelector("[data-ws-title]");
  const question = stage.querySelector("[data-ws-q]");
  let wanted;
  const show = (tab) => {
    if (tab.getAttribute("aria-selected") === "true") return;
    selectTab(tabs, tab);
    tab.scrollIntoView({ block: "nearest", inline: "nearest" });
    const { src, w, h, alt } = tab.dataset;
    const name = tab.querySelector(".ws__name").textContent;
    const asks = tab.querySelector(".ws__q").textContent;
    const swap = () => {
      img.src = src;
      if (dark) dark.srcset = darkOf(src);
      img.width = Number(w);
      img.height = Number(h);
      img.alt = alt;
      title.textContent = name;
      question.textContent = asks;
    };
    wanted = tab;
    const next = new Image();
    next.src = inDark.matches ? darkOf(src) : src;
    stage.dataset.swapping = "true";
    next.decode().catch(() => {}).finally(() => {
      if (wanted !== tab) return;
      swap();
      requestAnimationFrame(() => delete stage.dataset.swapping);
    });
  };
  for (const tab of tabs) {
    tab.addEventListener("click", () => show(tab));
    tab.addEventListener("keydown", arrowNav(tabs, show, ["ArrowUp", "ArrowLeft"], ["ArrowDown", "ArrowRight"]));
  }
  // On a phone the list is a strip that scrolls: it says on which side more workshops lie.
  const list = document.querySelector(".ws__list");
  const edges = () => {
    const before = list.scrollLeft > 1;
    const after = list.scrollLeft + list.clientWidth < list.scrollWidth - 1;
    const more = before && after ? "both" : after ? "end" : before ? "start" : undefined;
    if (more) list.dataset.more = more;
    else delete list.dataset.more;
  };
  list.addEventListener("scroll", edges, { passive: true });
  addEventListener("resize", edges);
  edges();
}

// Binary: one command per system; the visitor's own is chosen first, unless they chose.
const guessSystem = async () => {
  const hints = navigator.userAgentData;
  const platform = (hints?.platform || navigator.platform || "").toLowerCase();
  let arm = /arm|aarch/i.test(navigator.userAgent);
  const known = Boolean(hints?.getHighEntropyValues);
  if (known) arm = await hints.getHighEntropyValues(["architecture"]).then((v) => v.architecture === "arm", () => arm);
  if (platform.includes("win")) return "sideco-windows-x64.exe";
  if (platform.includes("linux")) return arm ? "sideco-linux-arm64" : "sideco-linux-x64";
  // Safari tells no architecture: most Macs sold today are Apple silicon.
  return known && !arm ? "sideco-darwin-x64" : "sideco-darwin-arm64";
};
const systems = [...document.querySelectorAll("[data-system]")];
if (systems.length) {
  let chosen = false;
  const choose = (name) => {
    for (const button of systems) button.setAttribute("aria-pressed", String(button.dataset.system === name));
    for (const term of document.querySelectorAll("[data-for]")) term.hidden = term.dataset.for !== name;
  };
  for (const button of systems)
    button.addEventListener("click", () => {
      chosen = true;
      choose(button.dataset.system);
    });
  void guessSystem().then((name) => chosen || choose(name));
}

// Install tabs.
for (const group of document.querySelectorAll("[data-tabs]")) {
  const tabs = [...group.querySelectorAll('[role="tab"]')];
  const show = (tab) => {
    selectTab(tabs, tab);
    for (const other of tabs) {
      document.getElementById(other.getAttribute("aria-controls")).hidden = other !== tab;
    }
  };
  for (const tab of tabs) {
    tab.addEventListener("click", () => show(tab));
    tab.addEventListener("keydown", arrowNav(tabs, show, ["ArrowLeft"], ["ArrowRight"]));
  }
}

// On a wide screen the hero is a film; a phone shows a still and never fetches it. The film waits on
// its first picture under reduced motion, and one button holds it or plays it. Once the visitor has
// pressed it, the page no longer starts or stops the film by itself.
const film = document.querySelector("[data-film]");
const pause = document.querySelector("[data-pause]");
if (film && pause) {
  const phone = matchMedia("(max-width: 40rem)");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let chosen = false;
  const say = () => {
    pause.textContent = film.paused ? "Play" : "Pause";
  };
  // A browser may refuse to play: the button says what the film does, not what was asked.
  film.addEventListener("play", say);
  film.addEventListener("pause", say);
  const play = (on) => {
    if (on) film.play().catch(say);
    else film.pause();
    say();
  };
  pause.addEventListener("click", () => {
    chosen = true;
    play(film.paused);
  });
  const start = () => {
    if (!phone.matches) film.poster = film.dataset.poster;
    if (!chosen) play(!phone.matches && !reduced.matches);
  };
  phone.addEventListener("change", start);
  reduced.addEventListener("change", start);
  start();
}
