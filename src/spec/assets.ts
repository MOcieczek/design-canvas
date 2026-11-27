import { withProject } from "./project";

export const IMAGE_ACCEPT = "image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/avif";
export const IMAGE_MAX_MB = 10;

export type UploadResult = { ok: true; src: string } | { ok: false; error: string };

/** Copies an image into the screen's project (`public/uploads/`) and gives the path to use. */
export async function uploadImage(specId: string, file: File): Promise<UploadResult> {
  if (!IMAGE_ACCEPT.split(",").includes(file.type)) return { ok: false, error: "That isn't an image the canvas can use." };
  if (file.size > IMAGE_MAX_MB * 1024 * 1024) return { ok: false, error: `The image is over ${IMAGE_MAX_MB} MB.` };
  try {
    const res = await fetch(withProject(`/api/assets/upload?spec=${encodeURIComponent(specId)}&name=${encodeURIComponent(file.name)}`), {
      method: "POST",
      headers: { "Content-Type": file.type },
      body: file,
    });
    return (await res.json()) as UploadResult;
  } catch {
    return { ok: false, error: "The upload didn't reach the canvas server." };
  }
}
