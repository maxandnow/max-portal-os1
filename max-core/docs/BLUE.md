<!-- coderabbit-ai-generated:v1 -->

# BLUE v0.1: local run foundation

BLUE provides a first versioned run record around the existing MAX-CORE seeded what-if model. The Portal what-if lab uses this local path. The model compares two hypothetical chances using the same pseudo-random draw for each trial; its inputs are assumptions and its outputs are not forecasts.

## Local contract

`BlueRuntime` registers `max-sim-what-if@1.0.0` in an instance-local `ModuleRegistryImpl`. `listModels()` returns declared manifests; it is not a service health check. `run({ modelId, version, target, inputs })` accepts only the registered model and the `local` target. Input bounds and the seeded calculation are preserved from the existing what-if model. Unknown versions and targets fail rather than silently choosing another.

A `BlueScenarioRun` contains its schema version, model ID and version, local target, supplied chances, trial count and seed, successes, replay result and elapsed milliseconds. The caller may supply a monotonic clock; absent or invalid timing is `null`. The reported time includes model execution and replay. Replay confirms consistency for the model and inputs; it does not establish accuracy or confidence in real-world outcomes.

The returned record and registry are in memory. The application does not save runs or retain them across reloads. The existing `runScenario` Portal import remains available and preserves its previous result shape. Neither this record nor a module declaration proves production deployment, calibrated accuracy, model health or access to remote hardware.

## Next boundaries

- Define durable, owner-scoped storage and audit requirements before persisting runs.
- Introduce an authorised API and explicit adapters only when a concrete consumer requires them; keep existing server-side access controls.
- Define a real reference dataset, units and benchmarks before reporting accuracy or performance targets.
- Specify measurable signatures and supported execution targets before adding them. GPU, cluster and quantum routing are not provided here.
