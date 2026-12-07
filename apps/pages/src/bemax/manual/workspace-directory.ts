import { operatingManualPath } from "./operating-manual";

export interface WorkspaceGuide {
  name: string;
  to: string;
  purpose: string;
  start: string;
  governor?: boolean;
  aliases?: readonly string[];
}

export const workspaceDirectory: readonly { title: string; destinations: readonly WorkspaceGuide[] }[] = [
  { title: "Workflow and runtime", destinations: [
    { name: "BEEMAX console", to: "/portal/bemax", governor: true, aliases: ["BEEMAX", "BEMAX"],
      purpose: "Ask questions, open MAX tools, and submit supported requests.",
      start: "Type in Ask BEEMAX. For a project, read the plan and confirm before Portal creates or starts it." },
    { name: "Mission Control", to: "/portal/mission-control", governor: true,
      purpose: "Supervise projects and workflows; inspect ICV declarations, history, and sampled system health.",
      start: "Open a project under Projects or select a tracked workflow to see its state, results, and available review actions." },
    { name: "Runtime", to: "/runtime",
      purpose: "Inspect the recorded state and distribution of processes.",
      start: "Check Process distribution and Runtime context, then open Product Factory to investigate a product run." },
    { name: "Execution workers", to: "/portal/workers",
      purpose: "Inspect worker records, operation attempts, and queued compensation.",
      start: "Find an operation under Operation queue & attempts and follow its link to the related record." },
    { name: "Product factory", to: "/portal/factory",
      purpose: "Follow product intake and automated lifecycle runs.",
      start: "Open a run under Factory runs to inspect its stage. Follow the approvals link when a run is waiting for a decision." },
  ] },
  { title: "Architecture", destinations: [
    { name: "MAX Architecture", to: "/beemax/architect", governor: true, aliases: ["Architect", "ICV Universe"],
      purpose: "Inspect the registry declarations, dependencies, and evidence sources visible to BEEMAX.",
      start: "Read Declared dependencies and the ICV or module status lists. A declared connection is not verified live health." },
    { name: "Universe workspace", to: "/beemax/universe", aliases: ["MAX Universe workspace", "Universe MAX"],
      purpose: "Explore the ecosystem through data, structure, operators, dynamics, and constraints.",
      start: "Open the map under Structure for relationships, or Execution workers under Operators for recorded work." },
    { name: "Module catalog", to: "/beemax/modules", aliases: ["Modules"],
      purpose: "Browse declared MAX modules, their owners, and dependencies.",
      start: "Find a module by category and read its availability before assuming it can run." },
    { name: "Digital twin", to: "/portal/twin", aliases: ["Universe map"],
      purpose: "Explore recorded relationships between ecosystem entities.",
      start: "Use Relationship map and the Relationships list to inspect a recorded connection." },
  ] },
  { title: "Domain workspaces", destinations: [
    { name: "MAX-SPORTS", to: "/portal/domains/max-sports",
      purpose: "Explore NFL schedules, game cards, recorded sports examples, and experimental estimates.",
      start: "Read Today’s NFL slate and check its source timestamp before interpreting any lines or estimates." },
    { name: "MAX-GAMES", to: "/portal/domains/max-games",
      purpose: "Explore game prototypes, saved worlds, and links to the game planning process.",
      start: "Try Beacon Run or World Lab. For a governed product project, open Product Factory." },
    { name: "MAX-SIM", to: "/portal/max-sim",
      purpose: "Run local what-if comparisons and inspect recorded game scenarios.",
      start: "Set assumptions in the scenario lab, or enter a recorded game ID and select Load latest completed run." },
    { name: "Institute & USS", to: "/portal/institute", aliases: ["Institute", "USS"],
      purpose: "Explore the Institute divisions, the USS structure, and published registry declarations.",
      start: "Start at Institute divisions or Immutable registries; follow MANIFOLD for recorded relationships." },
    { name: "Intelligence", to: "/portal/intelligence",
      purpose: "Review rankings and signals derived from available ecosystem records.",
      start: "Read How to read these signals, then open a ranked item to see the evidence behind it." },
    { name: "Spatial HUD and video", to: "/hud", aliases: ["Spatial HUD", "Video HUD"],
      purpose: "Use the simulation controls, BEEMAX, and a video player in one spatial view.",
      start: "Choose a simulation node or paste a supported link in Watch video. Use the Video and BEEMAX switch on narrow screens." },
  ] },
  { title: "Governance", destinations: [
    { name: "Governor console", to: "/portal/governor", governor: true, aliases: ["Governor Dashboard"],
      purpose: "Start from the Governor’s ecosystem overview and open the workspace you need.",
      start: "Use Explore the ecosystem to choose a destination. Use Mission Control for work that needs supervision." },
    { name: "Governance", to: "/governance", governor: true,
      purpose: "Review critical alerts, approval work, and recorded system status.",
      start: "Open an item from Critical alerts or Approval queue to inspect it before acting." },
    { name: "Security Center", to: "/governor/security", governor: true, aliases: ["Security Centre"],
      purpose: "Review recorded access failures, security alerts, audit history, and escalations.",
      start: "Use the Audit center filters to find the event you need, or open the Governor escalation queue for outstanding items." },
    { name: "Approvals", to: "/approvals",
      purpose: "Inspect requests awaiting authorized decisions and their supporting evidence.",
      start: "Filter the queue and select a request to read its details. Use its decision controls if your role permits it." },
    { name: "Settings", to: "/settings",
      purpose: "Inspect the Worker connection and manage staff access or division settings where permitted.",
      start: "Check Worker connection first. Use the Governor access or Divisions controls for authorized changes." },
  ] },
  { title: "Products and commerce", destinations: [
    { name: "Marketplace", to: "/portal/marketplace",
      purpose: "Review storefront analytics, seller submissions, and links to publishing.",
      start: "Select Review seller submissions to inspect the queue, or open Product analytics for recorded activity." },
    { name: "Products", to: "/portal/products",
      purpose: "Find individual product records across the ecosystem.",
      start: "Select a product card to open its details, state, and available actions." },
    { name: "Publishing", to: "/portal/publishing",
      purpose: "Track release candidates and recorded publication results.",
      start: "Select a product in Release queue to read its release status and evidence. Publication still requires the applicable approvals." },
    { name: "Portfolio", to: "/portal/portfolio",
      purpose: "Compare divisions and their products, health, and reported revenue.",
      start: "Filter the portfolio and choose a division or product for more detail." },
    { name: "Pipeline", to: "/portal/pipeline",
      purpose: "See where products sit between intake and release.",
      start: "Find the product in its stage column and open its record to investigate progress." },
    { name: "Departments", to: "/portal/departments",
      purpose: "Compare department summaries, recorded trends, forecasts, and recommendations.",
      start: "Select a department to open its detail panel, then review Historical trends before relying on its forecast." },
  ] },
  { title: "Reporting", destinations: [
    { name: "Operating manual", to: operatingManualPath,
      purpose: "Read Portal and BEEMAX procedures for supported tasks.",
      start: "Open the matching section or ask BEEMAX a specific how-to question to get a reference link." },
    { name: "Dashboard", to: "/portal/dashboard", aliases: ["Portal Dashboard", "Substrate Signal Matrix", "Node Health"],
      purpose: "See a Portal overview and the Substrate Signal Matrix. Its Node Health labels are illustrative, not live monitoring.",
      start: "Read the recorded dashboard cards. Governors can open Mission Control to inspect sampled system health and active work." },
    { name: "Analytics", to: "/portal/analytics",
      purpose: "Compare recorded portfolio rankings, recommendations, and product stages.",
      start: "Start with Portfolio rankings, then open a ranked item or use Full portfolio to inspect more." },
    { name: "Revenue", to: "/portal/revenue",
      purpose: "View recorded marketplace payments and reported monthly portfolio revenue separately.",
      start: "Check Marketplace payments and Reported monthly portfolio revenue for the metric that matches your question." },
    { name: "Forecasting", to: "/portal/forecasting",
      purpose: "Compare possible revenue paths under explicit assumptions.",
      start: "Set Monthly growth assumption and Horizon, then compare the division scenarios. These are estimates, not guarantees." },
    { name: "Recommendations", to: "/portal/recommendations",
      purpose: "Review proposed next steps derived from available Portal records.",
      start: "Open the related record and check its evidence before making a decision." },
  ] },
];

const normalize = (value: string) => value.toLowerCase().trim().replace(/[–-]/g, " ").replace(/\s+/g, " ");
export const workspaceGuideId = (guide: WorkspaceGuide) => `workspace-${normalize(guide.name).replace(/[^a-z0-9]+/g, "-")}`;
export const workspaceGuidePath = (guide: WorkspaceGuide) => `/portal/ecosystem#${workspaceGuideId(guide)}`;

export function resolveWorkspaceGuide(input: string, isGovernor: boolean, previous?: WorkspaceGuide): WorkspaceGuide | undefined {
  const prompt = normalize(input).replace(/^(?:beemax|bemax|bbeamxx?)\s*[:,]\s*/, "").replace(/^please\s+/, "").replace(/[?.!]+$/, "");
  if (previous && (!previous.governor || isGovernor) &&
    /^(?:and )?how do i (?:use it|work (?:in it|inside it|there)|start (?:in it|there)|get started(?: there)?)$/.test(prompt)) return previous;
  const subject = prompt.match(/^(?:what is|explain|tell me about|how do i (?:use|work in|start in)) (?:the )?(.+)$/)?.[1]
    ?? prompt.match(/^(?:what does|how does) (?:the )?(.+) (?:do|work)$/)?.[1];
  if (!subject) return;
  const name = subject.replace(/ and how do i use it$/, "").replace(/ (?:page|panel|workspace)$/, "");
  return workspaceDirectory.flatMap(({ destinations }) => destinations).find((guide) =>
    (!guide.governor || isGovernor) && [guide.name, ...guide.aliases ?? []].some((label) => {
      const alias = normalize(label);
      return alias === subject || alias === name;
    }),
  );
}
