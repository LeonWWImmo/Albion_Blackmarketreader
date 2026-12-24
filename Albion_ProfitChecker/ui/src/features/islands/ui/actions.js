// What the buttons and fields of the Islands page do. The HTML the page builds only names an action,
// e.g. data-click="openItem('T4_BAG')"; one listener per event type on the page runs it. Only the
// functions registered here can be reached, and only with plain values: text a player typed (names of
// chests, characters, other players) can never become code.
const ACTIONS = new Map();

/** Makes functions callable from data-click, data-change, data-input, data-enter and data-toggle. */
export function register(fns) {
  for (const [name, fn] of Object.entries(fns)) ACTIONS.set(name, fn);
}

/** A string as an argument inside a data-… attribute. */
export function q(value) {
  const text = String(value).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  return `'${text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)}'`;
}

const TOKEN = /\s*(?:'((?:[^'\\]|\\.)*)'|(-?\d+(?:\.\d+)?)|(true|false|null)|this\.(value|open|files)|(this))\s*(,|\)|$)/y;
const WORDS = { true: true, false: false, null: null };

/** "setK(3,'CARROT');save()" -> [[fn, [3, "CARROT"]], [fn, []]]; anything unknown stops it. */
export function parseAction(code, el) {
  const calls = [];
  let at = 0;
  while (at < code.length) {
    const head = /\s*(\w+)\(\s*(\))?/y;
    head.lastIndex = at;
    const m = head.exec(code);
    if (!m || !ACTIONS.has(m[1])) throw new Error(`unknown action: ${code}`);
    at = head.lastIndex;
    const args = [];
    while (!m[2]) {
      TOKEN.lastIndex = at;
      const t = TOKEN.exec(code);
      if (!t) throw new Error(`bad argument: ${code}`);
      at = TOKEN.lastIndex;
      if (t[1] !== undefined) args.push(t[1].replace(/\\(.)/g, "$1"));
      else if (t[2] !== undefined) args.push(+t[2]);
      else if (t[3]) args.push(WORDS[t[3]]);
      else args.push(t[4] ? el[t[4]] : el);
      if (t[6] !== ",") break;
    }
    calls.push([m[1], args]);
    if (code[at] === ";") at++;
    else if (at < code.length) throw new Error(`bad action: ${code}`);
  }
  return calls;
}

export function runAction(code, el) {
  for (const [name, args] of parseAction(code, el)) ACTIONS.get(name)(...args);
}

/** Starts listening on the page's root element; the signal ends it. */
export function listen(root, signal) {
  const on = (type, attr, take = () => true, capture = false) =>
    root.addEventListener(
      type,
      (e) => {
        const el = e.target.closest?.(`[${attr}]`);
        if (el && take(e, el)) runAction(el.getAttribute(attr), el);
      },
      { signal, capture }
    );
  on("click", "data-click", (e, el) => !el.disabled);
  on("change", "data-change");
  on("input", "data-input");
  on("toggle", "data-toggle", undefined, true); // toggle does not bubble
  // an item picture the render service does not have: no broken image
  root.addEventListener("error", (e) => e.target.tagName === "IMG" && (e.target.style.visibility = "hidden"), { signal, capture: true });
  on("keydown", "data-enter", (e, el) => {
    if (e.key !== "Enter") return false;
    e.preventDefault();
    if (el.getAttribute("data-enter")) return true;
    el.blur();
    return false;
  });
}
