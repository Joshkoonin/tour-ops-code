/**
 * Strips legacy auto-generated placeholder descriptions such as
 * "Curated experience in Jerusalem." or "Curated session in Israel."
 * so activity descriptions remain blank unless the operator enters real text.
 */
export const stripPlaceholderActivityDescription = (description?: string | null): string => {
  if (!description) return '';
  const trimmed = description.trim();
  if (!trimmed) return '';
  if (/^curated\s+(experience|session|activity)\s+in\b[^.!?\n]*[.!?]?$/i.test(trimmed)) {
    return '';
  }
  return trimmed;
};
