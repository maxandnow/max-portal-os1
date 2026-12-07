export const operatingManualPath = "/portal/manual";

export const operatingManual = {
  overview: {
    title: "Portal-OS1 and BEEMAX",
    answer: "Portal-OS1 is the control centre for MAX. Open MAX Command Center from the sidebar to find BEEMAX, the ICV registry and the domain workspaces. Use Mission Control to track, supervise and review work. BEEMAX answers questions, opens workspaces and submits supported requests. The Governor retains approval authority.",
    workspace: { title: "Open MAX Command Center", path: "/portal/ecosystem" },
  },
  icvs: {
    title: "Manage ICVs",
    answer: "Open MAX Command Center → Manage ICVs. A Governor can register or edit an ICV, assign its supervisor, and then select Activate. An active registration makes the ICV eligible for assignment; it does not prove an executor is connected or running. Suspension and archival are managed in the same panel.",
    workspace: { title: "Open MAX Command Center", path: "/portal/ecosystem" },
  },
  projects: {
    title: "Run and review a project",
    answer: "Ask BEEMAX to create a project, for example: Create MAX-GAMES project: Project Atlas. Review the plan and choose Create project to queue it, or Create and start project to request execution. If startup is blocked, open the linked project in Mission Control. Starting requires active ICVs and configured services. The Governor reviews each step before dependent work proceeds and reviews the whole project before completion.",
    workspace: { title: "Open Mission Control", path: "/portal/mission-control#projects" },
  },
  workflows: {
    title: "Track workflows and results",
    answer: "Open Mission Control and select a tracked workflow to see its status, history, assignments and any result. Queued means the workflow is waiting; it is not proof that execution began. A research demonstration performs no research. Source-based execution requires a configured source, and source-based results need Governor review.",
    workspace: { title: "Open Mission Control", path: "/portal/mission-control" },
  },
  web: {
    title: "Use BEEMAX web search",
    answer: "In BEEMAX, select Search the web for answers before sending a question. The question goes to the configured search service. If the service is unavailable or not configured, ask your Portal administrator to check the setup. A reply without web sources is not evidence that a live search ran.",
    workspace: { title: "Open BEEMAX", path: "/portal/bemax" },
  },
  slate: {
    title: "Open today's NFL slate",
    answer: "In BEEMAX, type “Pull up today’s NFL slate”, or use Speak if your browser supports it. The slate opens and refreshes in place with kickoff times in Eastern time. If the feed is stale, the panel hides lines and model estimates. The command does not record a pick.",
    workspace: { title: "Open MAX-SPORTS", path: "/portal/domains/max-sports" },
  },
  video: {
    title: "Use the Spatial HUD video player",
    answer: "Open Spatial HUD and use Watch video. On a narrow screen select Video at the top. Paste a supported YouTube, MP4 or HLS link and select Open video. Some providers require their own player, sign-in or a subscription. Select BEEMAX to return to chat on a narrow screen.",
    workspace: { title: "Open Spatial HUD", path: "/hud" },
  },
} as const;

export type ManualSection = keyof typeof operatingManual;
export const manualSectionPath = (section: ManualSection) => `${operatingManualPath}#manual-${section}`;

type ManualFollowUp = { question: string; match: RegExp; answer: string };
export const manualFollowUps: Partial<Record<ManualSection, readonly ManualFollowUp[]>> = {
  icvs: [
    {
      question: "What if it has no supervisor?",
      match: /\b(?:no supervisor|without (?:a )?supervisor|missing (?:a )?supervisor|need(?:s)? (?:a )?supervisor)\b/i,
      answer: "The ICV cannot be activated until a Governor assigns a supervisor. In MAX Command Center → Manage ICVs, choose Edit registration, fill in Supervisor, save, then select Activate.",
    },
  ],
  projects: [
    {
      question: "What if it cannot start?",
      match: /\b(?:blocked|won['’]t start|can(?:not|['’]t) start|failed to start|did(?: not|n['’]t) start)\b/i,
      answer: "Open the exact project in Mission Control and read the start error. Common blockers are inactive ICVs, missing research or executor services, and an unavailable production session or runtime. A project that was created before startup failed remains available there.",
    },
    {
      question: "Who approves it?",
      match: /\b(?:approv(?:al|e|es)|review(?:s|er)?)\b/i,
      answer: "The Governor reviews each completed project step in Mission Control. A dependent step waits for that review. After the steps are reviewed, the whole project needs a final Governor review.",
    },
  ],
  workflows: [
    {
      question: "What if it is still queued?",
      match: /\bqueued\b/i,
      answer: "Queued means the workflow is waiting to start. Open it in Mission Control to check the history and assignments. If a start action is available, the Governor can request it; the runtime still checks the ICV and service configuration.",
    },
  ],
  slate: [
    {
      question: "What if it is stale?",
      match: /\bstale\b/i,
      answer: "A stale feed hides lines and model estimates. Refresh the slate later and check the displayed source timestamp. Use the original provider for current odds.",
    },
  ],
  video: [
    {
      question: "What if the link will not play?",
      match: /\b(?:won['’]t play|can(?:not|['’]t) play|will not play|does(?: not|n['’]t) play|blocked)\b/i,
      answer: "Check that the link is a supported YouTube, MP4 or HLS URL. If the provider blocks embedded playback or requires a sign-in, use Open original link and watch in the provider’s player.",
    },
  ],
};

const topics: ReadonlyArray<readonly [RegExp, Exclude<ManualSection, "overview">]> = [
  [/\b(?:video player|watch video|spatial hud|mp4|hls)\b/i, "video"],
  [/\bnfl slate\b/i, "slate"],
  [/\b(?:web search|search the web)\b/i, "web"],
  [/\bicvs?\b/i, "icvs"],
  [/\bprojects?\b/i, "projects"],
  [/\b(?:workflows?|research demo(?:nstration)?)\b/i, "workflows"],
];

const normalize = (input: string) => input.trim().replace(/^(?:beemax|bemax|bbeamx)\s*[:,]\s*/i, "").replace(/^please\s+/i, "");

function resolveManualSection(prompt: string): ManualSection | "index" | null {
  if (/^(?:(?:open|show(?: me)?|read) (?:the )?)?(?:(?:portal[ -]os1?|beemax(?: os)?|bemax(?: os)?) )?(?:operating |user )?manual[.!?]*$/i.test(prompt)) return "index";
  if (!/^(?:how (?:do|can|does|should|to)|what (?:is|are|does|can)|where (?:do|can|is|are)|why (?:is|does|can)|can (?:you|beemax|bemax) (?:explain|tell)|explain|tell me about)\b/i.test(prompt)) return null;
  const topic = topics.find(([pattern]) => pattern.test(prompt))?.[1];
  const inPortal = /\b(?:portal[ -]os1?|beemax|bemax|mission control|max command cent(?:er|re)|manual)\b/i.test(prompt);
  const specificTool = /\b(?:icvs?|spatial hud|nfl slate)\b/i.test(prompt);
  if (topic && (inPortal || specificTool)) return topic;
  if (/\bmanual\b/i.test(prompt) && inPortal) return "index";
  if (/^(?:what (?:is|can)|tell me about|explain)\s+(?:the\s+)?(?:portal[ -]os1?|beemax(?: os)?|bemax(?: os)?)(?:\s+do)?[.!?]*$/i.test(prompt)) return "overview";
  if (/^how (?:do i|can i|to) use (?:the )?(?:portal[ -]os1?|beemax|bemax)[.!?]*$/i.test(prompt)) return "overview";
  if (/\b(?:mission control|max command cent(?:er|re))\b/i.test(prompt)) return "overview";
  return null;
}

export function resolveManualAnswer(input: string, previous: ManualSection | null): {
  section: ManualSection | "index";
  answer: string;
} | null {
  const prompt = normalize(input);
  const followUp = /^(?:and\s+)?(?:how|what|where|when|why|who|can|does|is)\b/i.test(prompt);
  const namedTopic = followUp && previous ? topics.find(([match]) => match.test(prompt))?.[1] : undefined;
  const section = resolveManualSection(prompt) ?? namedTopic;
  if (section === "index") {
    return { section, answer: "The operating manual covers the Command Center, ICVs, projects, workflow review, web search, the NFL slate and video. Open it below, or try “How do I activate an ICV?”" };
  }
  const context = section ?? (followUp ? previous : null);
  if (!context) return null;
  const detail = manualFollowUps[context]?.find(({ match }) => match.test(prompt));
  if (!section && !detail) return null;
  return { section: context, answer: detail?.answer ?? operatingManual[context].answer };
}
