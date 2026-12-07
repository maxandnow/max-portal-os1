/** A read-only shortcut; other NFL questions stay in chat. */
export function nflSlateCommand(input: string): boolean {
  const command = input.trim()
    .replace(/[’‘]/g, "'")
    .replace(/^(?:beemax|bemax|bbeamx)\b[\s,:]+/i, "")
    .replace(/\s+/g, " ");
  return /^(?:please )?(?:pull up|pukll up|open|show(?: me)?|load) (?:today'?s |the )?nfl slate(?: for today)?[.!?]*$/i.test(command);
}
