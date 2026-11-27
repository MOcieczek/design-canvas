import { getComponent, ICON_PREFIX } from "../ds/registry";
import type { SpecNode } from "../spec/types";
import { Button, Icon, Stack, Text } from "../ui";
import { buttonIcon, setButtonIcon, setSoleIcon, soleIcon, type Side } from "./buttonIcons";
import { Row, Section } from "./controls";
import { IconPicker } from "./IconPicker";

/** One icon position: add one, or see which it is, search for another, or remove it. */
function IconSlot({ label, icon, onPick, onRemove }: { label: string; icon: string | undefined; onPick: (icon: string) => void; onRemove?: () => void }) {
  const Glyph = icon ? getComponent(icon) : undefined;
  if (!icon)
    return (
      <Row label={label}>
        <Button variant="outline" size="sm" onClick={() => onPick(`${ICON_PREFIX}Plus`)}>
          Add icon
        </Button>
      </Row>
    );
  return (
    <Stack gap="3">
      <Row label={label}>
        <Stack direction="row" gap="3" align="center" justify="between" style={{ width: "100%" }}>
          <Stack direction="row" gap="3" align="center">
            {Glyph && (
              <Icon size="sm">
                <Glyph />
              </Icon>
            )}
            <Text size="sm">{icon.replace(ICON_PREFIX, "")}</Text>
          </Stack>
          {onRemove && (
            <Button variant="ghost" size="sm" onClick={onRemove}>
              Remove
            </Button>
          )}
        </Stack>
      </Row>
      <Row label="">
        <div style={{ width: "100%" }}>
          <IconPicker current={icon} onPick={onPick} />
        </div>
      </Row>
    </Stack>
  );
}

export function ButtonIconRows({ node, onChange }: { node: SpecNode; onChange: (next: SpecNode) => void }) {
  const iconOnly = node.props?.icon === true;
  return (
    <Section title="Icons">
      <Stack gap="4">
        {iconOnly ? (
          <IconSlot label="Icon" icon={soleIcon(node)} onPick={(icon) => onChange(setSoleIcon(node, icon))} />
        ) : (
          (["left", "right"] as Side[]).map((side) => (
            <IconSlot
              key={side}
              label={side === "left" ? "Left icon" : "Right icon"}
              icon={buttonIcon(node, side)}
              onPick={(icon) => onChange(setButtonIcon(node, side, icon))}
              onRemove={() => onChange(setButtonIcon(node, side, undefined))}
            />
          ))
        )}
      </Stack>
    </Section>
  );
}
