import { useMemo } from "react";
import { Section, Row } from "./controls";
import { Stack, Text } from "../ui";
import { TokenPicker, type TokenGroup } from "../tokens/TokenPicker";
import { aliasLabel, asVar, currentTheme, shortName, useColorTokens } from "../tokens/colors";

/** The style properties a component's colours can be set through. */
const ROLES = [
  { key: "background", label: "Background" },
  { key: "color", label: "Text" },
  { key: "borderColor", label: "Border" },
] as const;

const varOf = (value: unknown) => (typeof value === "string" ? /^var\(\s*(--[a-z0-9-]+)\s*\)$/.exec(value.trim())?.[1] : undefined);

/**
 * Override a component's colours with design system colour tokens. Each choice
 * is written as `var(--token)`, so it follows the token if the design system's
 * colour later changes — never a raw value.
 */
export function ColourSection({ style, onChange }: { style: Record<string, unknown>; onChange: (next: Record<string, unknown> | undefined) => void }) {
  const { editable, primitives, semantic } = useColorTokens();
  const groups = useMemo<TokenGroup[]>(
    () => [
      { title: "Semantic", options: semantic.map((t) => ({ id: t.cssVar, label: shortName(t.cssVar), cssVar: t.cssVar, detail: aliasLabel(t.alias[currentTheme()]) })) },
      { title: "Scale", options: primitives.map((t) => ({ id: t.cssVar, label: shortName(t.cssVar), cssVar: t.cssVar })) },
    ],
    [semantic, primitives],
  );
  if (!editable) return null;

  const set = (key: string, cssVar: string | null) => {
    const next = { ...style };
    if (cssVar) next[key] = asVar(cssVar);
    else delete next[key];
    onChange(Object.keys(next).length > 0 ? next : undefined);
  };

  return (
    <Section title="Colour">
      <Stack gap="5">
        {ROLES.map(({ key, label }) => {
          const current = varOf(style[key]);
          return (
            <Row key={key} label={label}>
              <TokenPicker
                label={label}
                currentLabel={current ? shortName(current) : "Default"}
                currentVar={current}
                groups={groups}
                selectedId={current}
                onPick={(option) => set(key, option.cssVar)}
                onClear={current ? () => set(key, null) : undefined}
              />
            </Row>
          );
        })}
        <Text size="xs" variant="muted">
          Overrides this one component with a colour token.
        </Text>
      </Stack>
    </Section>
  );
}
