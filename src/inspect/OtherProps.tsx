import { useEffect, useState } from "react";
import { Stack, Switch, Text, TextField } from "../ui";
import { isSlotProp } from "../spec/types";
import { Row, Section } from "./controls";

/** Props the inspector handles elsewhere (or that mean nothing to edit by hand). */
const SKIP = new Set(["style", "children", "key", "ref", "className", "render", "container"]);

type ListItem = { label: string; value?: unknown } & Record<string, unknown>;
const isLabelList = (v: unknown): v is ListItem[] => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === "object" && x !== null && typeof (x as ListItem).label === "string");

/** A prop whose value is data (an object, a list): edited as JSON, applied once it parses. */
function JsonField({ name, value, onChange }: { name: string; value: unknown; onChange: (v: unknown) => void }) {
  const [text, setText] = useState(() => JSON.stringify(value));
  const [bad, setBad] = useState(false);
  useEffect(() => setText(JSON.stringify(value)), [value]);
  return (
    <Stack gap="2">
      <TextField
        label={name}
        value={text}
        onChange={(e: { target: { value: string } }) => {
          setText(e.target.value);
          try {
            onChange(JSON.parse(e.target.value));
            setBad(false);
          } catch {
            setBad(true);
          }
        }}
      />
      {bad && (
        <Text size="xs" variant="danger">
          Not valid JSON yet; the last valid value is kept.
        </Text>
      )}
    </Stack>
  );
}

/**
 * Every prop on the node that the design system's options don't cover: a Select's placeholder
 * and its list of options, a Thumbnail image's source, an aria-label. Text, numbers and switches
 * are edited directly; a list of labelled options (a Select's items) as one field per label;
 * other data as JSON.
 */
export function OtherProps({ props, known, onChange }: { props: Record<string, unknown> | undefined; known: Set<string>; onChange: (name: string, value: unknown) => void }) {
  const entries = Object.entries(props ?? {}).filter(([name, value]) => !known.has(name) && !SKIP.has(name) && !name.startsWith("data-") && !isSlotProp(value));
  if (entries.length === 0) return null;
  return (
    <Section title="Other properties">
      <Stack gap="5">
        {entries.map(([name, value]) => {
          if (typeof value === "string")
            return <TextField key={name} label={name} value={value} onChange={(e: { target: { value: string } }) => onChange(name, e.target.value)} />;
          if (typeof value === "number")
            return (
              <TextField
                key={name}
                label={name}
                inputMode="numeric"
                value={String(value)}
                onChange={(e: { target: { value: string } }) => {
                  const n = Number(e.target.value);
                  onChange(name, e.target.value.trim() !== "" && Number.isFinite(n) ? n : undefined);
                }}
              />
            );
          if (typeof value === "boolean")
            return (
              <Row key={name} label={name}>
                <Switch checked={value} onCheckedChange={(on: boolean) => onChange(name, on)} aria-label={name} />
              </Row>
            );
          if (isLabelList(value))
            return (
              <Stack key={name} gap="4">
                <Text size="sm" variant="muted">
                  {name}
                </Text>
                {value.map((item, i) => (
                  <TextField
                    key={i}
                    label={`Option ${i + 1}`}
                    value={item.label}
                    onChange={(e: { target: { value: string } }) => onChange(name, value.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                  />
                ))}
              </Stack>
            );
          return <JsonField key={name} name={name} value={value} onChange={(v) => onChange(name, v)} />;
        })}
      </Stack>
    </Section>
  );
}
