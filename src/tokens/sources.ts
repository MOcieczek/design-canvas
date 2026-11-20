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

const TOKEN_VAR = /var\(\s*(--[a-z0-9-]+)/;

function sourceFor(el: Element, role: ColourSource["role"], known: Set<string>, rules: CSSStyleRule[]): string | null {
  let best: { cssVar: string; weight: number } | null = null;
  rules.forEach((rule, order) => {
    const selectors = splitSelectors(rule.selectorText).filter((sel) => {
      try {
        return el.matches(sel);
      } catch {
        return false;
      }
    });
    if (selectors.length === 0) return;
    const spec = Math.max(...selectors.map(specificity));
    for (const prop of PROPS[role]) {
      const value = rule.style.getPropertyValue(prop);
      const cssVar = value ? TOKEN_VAR.exec(value)?.[1] : undefined;
      if (!cssVar || !known.has(cssVar)) continue;
      const weight = (rule.style.getPropertyPriority(prop) === "important" ? 1e9 : 0) + spec * 1000 + order;
      if (!best || weight >= best.weight) best = { cssVar, weight };
    }
  });
  return best ? (best as { cssVar: string }).cssVar : null;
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
