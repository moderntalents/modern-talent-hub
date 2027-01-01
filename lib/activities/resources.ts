// Which kinds of file are attached to an activity, for the small icons on its card. Pure, safe to import anywhere.

import { fileExtension, isVideoFile } from "@/lib/uploads";

export type ResourceKind = "video" | "word" | "pdf";

const WORD_EXTENSIONS = new Set(["doc", "docx", "docm", "dot", "dotx", "dotm"]);
const WORD_TYPES = /^application\/(msword|vnd\.ms-word\.|vnd\.openxmlformats-officedocument\.wordprocessingml\.)/i;

function kindOf(file: { file_name: string; file_type: string | null }): ResourceKind | null {
  const extension = fileExtension(file.file_name);
  if (isVideoFile(file.file_type, file.file_name)) return "video";
  if (WORD_EXTENSIONS.has(extension) || WORD_TYPES.test(file.file_type ?? "")) return "word";
  if (extension === "pdf" || /^application\/pdf\b/i.test(file.file_type ?? "")) return "pdf";
  return null;
}

/** Each kind once, always in the same order. Any other file (a picture, a slide show) has no icon. */
export function resourceKinds(files: readonly { file_name: string; file_type: string | null }[] | null | undefined): ResourceKind[] {
  const found = new Set((files ?? []).map(kindOf));
  return (["video", "word", "pdf"] as const).filter((kind) => found.has(kind));
}
