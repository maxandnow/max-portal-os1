export interface AtsPrediction {
  id: string; sequence: number; previousHash: string; recordHash: string; gameId: string; gameDate: string; kickoffUtc: string;
  homeTeam: string; awayTeam: string; side: "home" | "away"; pickTeam: string; line: number; confidence: number; confidenceSource: "user"; units: number;
  model: string; projectedHomeMargin: number; sourceUrl: string; sourceUpdatedAt: string; sourceTextSha256: string; recordedAt: string;
}
export interface AtsSettlement {
  id: string; predictionId: string; revision: number; supersedesId: string | null; correctionReason: string | null;
  homeScore: number; awayScore: number; closingLine: number; closingLineSourceUrl: string; gameEndedAt: string; sourceUrl: string; result: "W" | "L" | "P"; recordedAt: string;
}
export interface AtsLedgerEntry { prediction: AtsPrediction; settlement: AtsSettlement | null }
export interface AtsLedgerPage { entries: AtsLedgerEntry[]; nextCursor: string | null }
