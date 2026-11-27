import { useState } from "react";
import { uploadImage, IMAGE_ACCEPT, IMAGE_MAX_MB } from "../spec/assets";
import { Button, Dropzone, Stack, Text } from "../ui";
import { Section } from "./controls";

/** The selected picture: with none, a place to upload one; with one, see it and take it out. */
export function ImageSection({ specId, src, onUploaded, onRemove }: { specId: string; src: string | undefined; onUploaded: (src: string, name: string) => void; onRemove: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function take(files: FileList) {
    const file = files[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    const result = await uploadImage(specId, file);
    setBusy(false);
    if (result.ok) onUploaded(result.src, file.name.replace(/\.[^.]+$/, ""));
    else setError(result.error);
  }

  return (
    <Section title="Image">
      <Stack gap="4">
        {src ? (
          <>
            <img
              src={src}
              alt=""
              style={{ width: "100%", height: 120, objectFit: "contain", background: "var(--sk-color-surface-subtle)", borderRadius: "var(--sk-radius-lg)" }}
            />
            <Button variant="outline" size="sm" onClick={onRemove}>
              Remove image
            </Button>
          </>
        ) : (
          <Dropzone
            accept={IMAGE_ACCEPT}
            multiple={false}
            disabled={busy}
            hint={busy ? "Uploading…" : "Drop an image or browse"}
            description={`PNG, JPG, WebP, GIF, SVG or AVIF, up to ${IMAGE_MAX_MB} MB`}
            onFilesSelected={take}
          />
        )}
        {error && (
          <Text size="xs" variant="danger" role="alert">
            {error}
          </Text>
        )}
      </Stack>
    </Section>
  );
}
