import { LOGO_EXTENSIONS, LOGO_TYPES_LABEL } from "./constants";

/** Why this file can't be a logo, as a person reads it; null when it can (YUV-392: the server takes only these). */
export function logoProblem(fileName: string): string | null {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  return LOGO_EXTENSIONS.has(ext) ? null : `That file can't be a logo. Use ${LOGO_TYPES_LABEL}.`;
}
