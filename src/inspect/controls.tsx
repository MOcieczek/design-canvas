import type { ReactNode } from "react";
import { Separator, Stack, Text } from "../ui";

/** A titled group in an inspector panel. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Stack gap="5">
      <Text size="sm" weight="medium">
        {title}
      </Text>
      <Separator />
      {children}
    </Stack>
  );
}

/** A label with its control on the right. */
export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Stack direction="row" align="center" justify="between" gap="5">
      <Text size="sm" variant="muted">
        {label}
      </Text>
      {children}
    </Stack>
  );
}
