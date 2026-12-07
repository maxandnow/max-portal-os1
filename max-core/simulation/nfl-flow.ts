/** An educational state transition for one hypothetical legal running play. */
export interface NflFlowInput {
  offenseScore: number;
  opponentScore: number;
  quarter: number;
  secondsRemaining: number;
  down: number;
  yardsToFirst: number;
  yardsToGoal: number;
  yardsGained: number;
  elapsedSeconds: number;
}

export interface NflFlowResult {
  input: NflFlowInput;
  outcome: "touchdown" | "first_down" | "next_down" | "turnover_on_downs";
  offenseScore: number;
  opponentScore: number;
  secondsRemaining: number;
  yardsToGoal: number;
  nextDown: number | null;
  nextYardsToFirst: number | null;
}

/**
 * A single legal carry with a user-supplied result and elapsed time. No penalties,
 * turnovers, kicks, timeouts, injuries, safeties or post-touchdown tries are modeled.
 */
export function runNflFlow(input: NflFlowInput): NflFlowResult {
  const { offenseScore, opponentScore, quarter, secondsRemaining, down, yardsToFirst, yardsToGoal, yardsGained, elapsedSeconds } = input;
  if (![offenseScore, opponentScore, quarter, secondsRemaining, down, yardsToFirst, yardsToGoal, yardsGained, elapsedSeconds].every(Number.isSafeInteger) ||
      offenseScore < 0 || offenseScore > 99 || opponentScore < 0 || opponentScore > 99 ||
      quarter < 1 || quarter > 4 || secondsRemaining < 1 || secondsRemaining > 900 ||
      down < 1 || down > 4 || yardsToGoal < 1 || yardsToGoal > 99 ||
      yardsToFirst < 1 || yardsToFirst > Math.min(99, yardsToGoal) ||
      yardsGained < -99 || yardsGained > 99 || elapsedSeconds < 0 || elapsedSeconds > secondsRemaining) {
    throw new RangeError("Enter valid whole-number game values. Time elapsed cannot exceed the time remaining, and distance to the first down cannot exceed distance to the goal.");
  }
  const position = yardsToGoal - yardsGained;
  if (position >= 100) throw new RangeError("This example does not model plays that reach the offense's own goal line.");
  const touchdown = position <= 0;
  const firstDown = !touchdown && yardsGained >= yardsToFirst;
  const turnover = !touchdown && !firstDown && down === 4;
  return {
    input: { ...input },
    outcome: touchdown ? "touchdown" : firstDown ? "first_down" : turnover ? "turnover_on_downs" : "next_down",
    offenseScore: offenseScore + (touchdown ? 6 : 0),
    opponentScore,
    secondsRemaining: secondsRemaining - elapsedSeconds,
    yardsToGoal: Math.max(0, position),
    nextDown: touchdown ? null : firstDown || turnover ? 1 : down + 1,
    nextYardsToFirst: touchdown ? null : turnover ? Math.min(10, 100 - position) : firstDown ? Math.min(10, position) : yardsToFirst - yardsGained,
  };
}
