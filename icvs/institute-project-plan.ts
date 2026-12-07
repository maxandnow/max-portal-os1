/** Draft a bounded investigation; every dependency must be reviewed by a Governor. */
export function instituteProjectPlan(name: string) {
  const title = name.trim();
  const label = title.slice(0, 100);
  return {
    name: title,
    module: "max-institute",
    steps: [
      { key: "research", name: title, capability: "research", dependsOn: [] },
      { key: "definitions", name: `Define terms, assumptions and claimed invariants for ${label}`, capability: "analysis", dependsOn: ["research"] },
      { key: "mapping", name: `Assess the proposed mapping and missing evidence for ${label}`, capability: "analysis", dependsOn: ["definitions"] },
      { key: "test-plan", name: `Design a falsifiable test and alternatives for ${label}`, capability: "writing", dependsOn: ["mapping"] },
      { key: "review", name: `Review evidence, limitations and test plan for ${label}`, capability: "review", dependsOn: ["test-plan"] },
    ],
  };
}
