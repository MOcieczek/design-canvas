/**
 * Which colour tokens the design system's own CSS applies to an element. The
 * stylesheets are the source of truth: each rule that matches the element and
 * sets a background, text or border colour through a known token is found, and
 * the most specific one wins (later wins a tie), as the cascade would.
 */

export type ColourSource = { role: "Background" | "Text" | "Border"; cssVar: string; inherited: boolean };

const PROPS: Record<ColourSource["role"], string[]> = {
  Background: ["background-color", "background"],
  Text: ["color"],
  Border: ["border-color", "border-top-color", "border-bottom-color", "border", "outline-color"],
};

/** Rough CSS specificity of one selector: ids, then classes/attributes/pseudo-classes, then types. */
function specificity(selector: string): number {
  const s = selector.replace(/\([^)]*\)/g, "");
  const ids = (s.match(/#[\w-]+/g) ?? []).length;
  const classes = (s.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+/g) ?? []).length;
  const types = (s.match(/(^|[\s>+~])[a-z][\w-]*/gi) ?? []).length;
  return ids * 10000 + classes * 100 + types;
}

/** Top-level comma split (a comma inside :is(...) or [attr="a,b"] doesn't separate selectors). */
function splitSelectors(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = "";
  let current = "";
  for (const ch of list) {
    if (quote) {
      if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth--;
    if (ch === "," && depth === 0 && !quote) {
      out.push(current.trim());
      current = "";
    } else current += ch;
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

function* styleRules(list: CSSRuleList): Generator<CSSStyleRule> {
  for (const rule of Array.from(list)) {
    if ("selectorText" in rule && "style" in rule) yield rule as CSSStyleRule;
    else if ("cssRules" in rule) {
      if (rule instanceof CSSMediaRule && !window.matchMedia(rule.conditionText).matches) continue;
      yield* styleRules((rule as CSSGroupingRule).cssRules);
    }
  }
}

function allRules(): CSSStyleRule[] {
  const out: CSSStyleRule[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      out.push(...styleRules(sheet.cssRules));
    } catch {
      // a stylesheet from another origin can't be read
    }
  }
  return out;
}

function sourceFor(el: Element, role: ColourSource["role"], known: Set<string>, rules: CSSStyleRule[]): string | null {
  return sourceForProps(el, PROPS[role], known, rules)[0] ?? null;
}

const ALL_VARS = /var\(\s*(--[a-z0-9-]+)/g;

/** A rule for a passing state. The pointer is on the element just after it is picked, and what
 * is wanted is how it looks at rest. (`:focus-visible` and `:focus-within` are caught too.) */
const PASSING_STATE = /:(hover|active|focus)/;

/** The tokens one of the properties is set to by the winning matching rule (all of them, in order:
 * `padding: var(--a) var(--b)` gives both). */
function sourceForProps(el: Element, props: string[], known: Set<string>, rules: CSSStyleRule[]): string[] {
  let best: { vars: string[]; weight: number } | null = null;
  rules.forEach((rule, order) => {
    const selectors = splitSelectors(rule.selectorText).filter((sel) => {
      // A state named only to be excluded (`:not(:hover)`) still describes the resting look.
      if (PASSING_STATE.test(sel.replace(/:not\([^()]*(\([^()]*\))?[^()]*\)/g, ""))) return false;
      try {
        return el.matches(sel);
      } catch {
        return false;
      }
    });
    if (selectors.length === 0) return;
    const spec = Math.max(...selectors.map(specificity));
    for (const prop of props) {
      const value = rule.style.getPropertyValue(prop);
      if (!value) continue;
      const vars = [...value.matchAll(ALL_VARS)].map((m) => m[1]).filter((v) => known.has(v));
      if (vars.length === 0) continue;
      const weight = (rule.style.getPropertyPriority(prop) === "important" ? 1e9 : 0) + spec * 1000 + order;
      if (!best || weight >= best.weight) best = { vars, weight };
    }
  });
  return best ? (best as { vars: string[] }).vars : [];
}

/**
 * The tokens the design system's own CSS gives an element for each wanted property (the values it
 * has when nothing is overridden): `wanted` maps a name to the CSS properties that can carry it.
 * `inherited` names (text colour, font) are also looked for on a few ancestors.
 */
export function defaultTokens(el: Element, wanted: Record<string, string[]>, known: Set<string>, inherited: string[] = [], stopAt?: Element): Record<string, string[]> {
  const rules = allRules();
  const out: Record<string, string[]> = {};
  for (const [name, props] of Object.entries(wanted)) {
    let found = sourceForProps(el, props, known, rules);
    if (found.length === 0 && inherited.includes(name)) {
      let up: Element | null = el.parentElement;
      for (let i = 0; up && up !== stopAt && i < 5 && found.length === 0; i++, up = up.parentElement) found = sourceForProps(up, props, known, rules);
    }
    out[name] = found;
  }
  return out;
}

/** The colour tokens behind an element's background, text and border. Text colour,
 * which is inherited, is looked for on a few ancestors when the element sets none. */
export function colourSources(el: Element, known: Set<string>, stopAt?: Element): ColourSource[] {
  const rules = allRules();
  const out: ColourSource[] = [];
  for (const role of ["Background", "Text", "Border"] as const) {
    const own = sourceFor(el, role, known, rules);
    if (own) {
      out.push({ role, cssVar: own, inherited: false });
      continue;
    }
    if (role !== "Text") continue;
    let up: Element | null = el.parentElement;
    for (let i = 0; up && up !== stopAt && i < 5; i++, up = up.parentElement) {
      const found = sourceFor(up, role, known, rules);
      if (found) {
        out.push({ role, cssVar: found, inherited: true });
        break;
      }
    }
  }
  return out;
}
