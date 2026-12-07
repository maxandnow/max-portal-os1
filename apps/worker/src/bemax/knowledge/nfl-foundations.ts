import type { RecentConversationMessage } from "../reasoning/context-reasoner.js";

/** A curated, edition-specific reference. This is prompt context, not trained model knowledge. */
export interface StudySource {
  id: string;
  title: string;
  url: string;
  edition: string;
  reviewedAt: string;
}

const source: StudySource = {
  id: "nfl-rulebook-2026",
  title: "NFL 2026 Rulebook",
  url: "https://operations.nfl.com/rules-officiating/2026-nfl-rulebook/",
  edition: "2026",
  reviewedAt: "2026-12-06",
};

const lessons = {
  scoring: "A touchdown scores 6 points, a field goal 3, and a safety 2. After a touchdown, a successful try scores 1 or 2 points depending on the play.",
  downs: "A series consists of four charged scrimmage downs. The offense must reach the line to gain to retain possession with a new series; penalties and other rules can affect the outcome.",
  timing: "Regulation lasts 60 minutes, in four 15-minute periods. A tie after regulation is subject to the overtime rules; the regulation clock is not the same as elapsed real time.",
} as const;

const topics = {
  scoring: /\b(?:scor(?:e|es|ing)|touchdowns?|field[ -]goals?|safet(?:y|ies)|extra[ -]points?|two[ -]points?|points?)\b/i,
  downs: /\b(?:downs?|first[ -]down|line[ -]to[ -]gain|yards?)\b/i,
  timing: /\b(?:time|timing|clock|quarters?|regulation|periods?|length|duration|overtime)\b/i,
} as const;

const nfl = /\b(?:nfl|national football league)\b/i;
const otherSport = /\b(?:nba|ncaa|college|soccer|basketball|baseball|nhl|cfl)\b/i;
const introduction = /\b(?:learn|teach|understand|intro(?:duction)?|basics?|foundations?|rules?|curriculum|mastery)\b/i;

export function nflFoundations(query: string, history: RecentConversationMessage[] = []): { facts: string[]; sources: StudySource[] } {
  const latestUser = [...history].reverse().find((message) => message.role === "user")?.content ?? "";
  const explicitNFL = nfl.test(query);
  const followUp = !otherSport.test(query) && nfl.test(latestUser);
  if (!explicitNFL && !followUp) return { facts: [], sources: [] };

  const selected = (Object.keys(topics) as Array<keyof typeof topics>).filter((topic) => topics[topic].test(query));
  if (!selected.length && explicitNFL && introduction.test(query)) selected.push("scoring", "downs", "timing");
  if (!selected.length) return { facts: [], sources: [] };
  return { facts: selected.map((topic) => lessons[topic]), sources: [{ ...source }] };
}
