// Normalize NFC and strip control/format/bidi/zero-width characters while keeping Thai combining marks.
export function normalizeDisplayName(value: string): string {
  return value
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 24);
}
