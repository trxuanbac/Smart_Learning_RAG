/** Each major gets its own cover colour (0–4), steady across visits and
 * shared by the subject notebooks, the major chips and the major books. */
export function toneOf(majorId: string) {
  let hash = 0;
  for (const char of majorId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % 5;
}
