import { describe, expect, it } from "vitest";
import { isUmbrellaQuestion, parseIntent } from "../../bemax/routing/intent-parser";
import { PortalRegistry } from "../../bemax/routing/registry";
import { projectCommand } from "../../bemax/routing/project-command";
import { researchExecutionCommand, researchWorkflowCommand } from "../../bemax/routing/research-command";
import { resolveWorkspaceGuide } from "../../bemax/manual/workspace-directory";

describe("BEEMAX intent routing", () => {
  it.each(["Forecast Revenue", "Future Marketplace Growth", "Run Projection", "Simulate scenario"])('%s becomes a MAX-SIM intent', (query) => {
    expect(parseIntent(query)).toMatchObject({ type: "simulate", target: "max-sim" });
  });
  it.each([["Open Marketplace", "marketplace"], ["Open Governance", "governance"], ["Open Products", "products"]] as const)("%s resolves to the registered Portal route", (query, target) => {
    const intent = parseIntent(query);
    expect(intent).toMatchObject({ type: "navigate", target });
    expect(PortalRegistry[intent.target as keyof typeof PortalRegistry].path).toMatch(/^\/portal\//);
  });
  it("registers the command destinations used by the HUD", () => {
    expect(PortalRegistry.marketplace.path).toBe("/portal/marketplace");
    expect(PortalRegistry.governance.path).toBe("/portal/governance");
    expect(PortalRegistry.products.path).toBe("/portal/products");
    expect(PortalRegistry["max-sim"].path).toBe("/portal/max-sim");
  });
  it("keeps explicit forecasting navigation distinct from forecasts", () => {
    expect(parseIntent("Open forecasting").target).toBe("forecasting");
    expect(parseIntent("Forecast Revenue").type).toBe("simulate");
  });
  it("opens the topology page from a command", () => {
    expect(parseIntent("Show topology")).toMatchObject({ type: "navigate", target: "topology" });
    expect(PortalRegistry.topology.path).toBe("/portal/twin");
  });
  it.each([["Open MAX-SPORTS", "max-sports"], ["Go to MAX GAMES", "max-games"]] as const)(
    "%s opens the domain workspace",
    (query, target) => {
      expect(parseIntent(query)).toMatchObject({ type: "navigate", target });
      expect(PortalRegistry[target].path).toMatch(/^\/portal\//);
    },
  );
});


it("opens the sports tool only for an explicit create-game command", () => {
  expect(parseIntent("Create a football game.")).toMatchObject({ type: "tool", target: "max-sports" });
  expect(parseIntent("Do not create a football game")).toMatchObject({ type: "query" });
});

it("recognises only explicit research workflow creation requests", () => {
  expect(researchWorkflowCommand('Create a workflow: "Research sportsbook regulations in New York."')).toBe("Research sportsbook regulations in New York.");
  expect(researchWorkflowCommand("Create a research workflow: Sportsbook regulations")).toBe("Sportsbook regulations");
  expect(researchWorkflowCommand("Do not create a workflow: Research regulations")).toBeNull();
  expect(researchWorkflowCommand("Create a workflow: Publish a product")).toBeNull();
  expect(researchWorkflowCommand("Research sportsbook regulations in New York")).toBeNull();
});

it("recognises direct research requests without treating negation as an action", () => {
  expect(researchExecutionCommand('BEEMAX: "Research sportsbook regulations in New York."')).toBe("Research sportsbook regulations in New York.");
  expect(researchExecutionCommand("Research sportsbook regulations in New York")).toBe("Research sportsbook regulations in New York");
  expect(researchExecutionCommand("Do not research sportsbook regulations")).toBeNull();
  expect(researchExecutionCommand("What is research?")).toBeNull();
});

it.each([
  ["Open Mission Control", "mission-control", "/portal/mission-control"],
  ["Show Security Center", "security-center", "/governor/security"],
  ["Show Governor Dashboard", "governor-dashboard", "/portal/governor"],
  ["Show ecosystem topology", "architect", "/beemax/architect"],
] as const)("routes %s to the requested workspace", (query, target, path) => {
  expect(parseIntent(query)).toMatchObject({ type: "navigate", target });
  expect(PortalRegistry[target].path).toBe(path);
});


it("requires an explicit domain project command",()=>{
  expect(projectCommand('Create MAX-GAMES project: Project Atlas')).toEqual({name:"Project Atlas",module:"max-games"});
  expect(projectCommand('Create a MAX-SPORTS project: "Research regulations"')).toEqual({name:"Research regulations",module:"max-sport"});
  expect(projectCommand('Create MAX-INSTITUTE project: MAX-Rosetta mapping')).toEqual({name:"MAX-Rosetta mapping",module:"max-institute"});
  expect(projectCommand('Do not create MAX-INSTITUTE project: MAX-Rosetta mapping')).toBeNull();
  expect(projectCommand('Do not create MAX-GAMES project: Atlas')).toBeNull();
  expect(projectCommand('Create a project: Atlas')).toBeNull();
});

it.each([
  ["SHOW ME UMBRELLA/", "ecosystem", "/portal/ecosystem"],
  ["MAX-SPORTS", "max-sports", "/portal/domains/max-sports"],
  ["Open MAX Architecture", "architect", "/beemax/architect"],
  ["ICV Universe", "architect", "/beemax/architect"],
  ["MAX Universe", "universe", "/beemax/universe"],
] as const)("routes %s without sending it to the model", (prompt, target, path) => {
  expect(parseIntent(prompt)).toMatchObject({ type: "navigate", target });
  expect(PortalRegistry[target].path).toBe(path);
});

it.each(["What is an umbrella?", "Do not show me Umbrella", "Show me Umbrella sales figures"])(
  "does not use an ecosystem shortcut for %s",
  (prompt) => expect(parseIntent(prompt).type).toBe("query"),
);

it("distinguishes the Umbrella governance layer from a generic umbrella question", () => {
  expect(isUmbrellaQuestion("What is Umbrella?")).toBe(true);
  expect(isUmbrellaQuestion("Tell me about the MAX Umbrella.")).toBe(true);
  expect(isUmbrellaQuestion("What is an umbrella?")).toBe(false);
});

it("opens the Portal directory from a request to show pages and dashboards", () => {
  expect(parseIntent("BEEMAX, show me all pages and dashboard panels")).toMatchObject({ type: "navigate", target: "page-directory" });
  expect(parseIntent("Don't show me all dashboard panels").type).toBe("query");
  expect(PortalRegistry["page-directory"].path).toBe("/portal/ecosystem#max-operations");
});

it("explains known workspaces while respecting Governor visibility and leaving commands alone", () => {
  const guide = resolveWorkspaceGuide("What does Mission Control do?", true);
  expect(guide?.to).toBe("/portal/mission-control");
  expect(resolveWorkspaceGuide("How do I use it?", false, guide)).toBeUndefined();
  expect(resolveWorkspaceGuide("What does Mission Control do?", false)).toBeUndefined();
  expect(resolveWorkspaceGuide("Open Mission Control", true)).toBeUndefined();
  expect(resolveWorkspaceGuide("What is Node Health?", true)?.to).toBe("/portal/dashboard");
});
