<!-- coderabbit-ai-generated:v1 -->

# MAX roadmap: current evidence

Snapshot for the current local checkout. Local code and synthetic tests do not establish production deployment, commercial readiness or verified performance. The active development constraints remain the current Portal/Marketplace topology, no R2 and a $0 development target.

## 1. Foundation

Portal-OS has workflow, registry, Mission Control, security and session foundations. The current checkout contains JWT staff sessions and revocation, but production configuration and all release gates still require verification. Existing governance and authorization contracts remain in force.

## 2. First runtime

The repository contains a supervised research execution path and persistence, with production runtime disabled by default. Running a real workflow still depends on configured sources, active ICVs, authorization and production verification. A registry declaration alone does not prove an executor is running.

## 3. Multi-workflow coordination

Local project orchestration supports an explicitly supplied dependency graph of research, analysis, writing and review steps. It requires configured executor services and Governor review. Autonomous planning, game-building and production operation are not established.

## 4. BEEMAX coordination

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:00cecb62efbeeb1997b22da71631ba4bf589ce63f836e50be9bd2fe731e8363e -->

In Preview, BEEMAX opens the workspace directory, explains the operating manual and workspace guides, opens the NFL slate, and queues or requests startup for supported projects after Governor confirmation. The Command Center can manage registered ICVs. Real source and model access still depend on configured services. General autonomous routing and production-wide orchestration remain work for later milestones.

<!-- /coderabbit-ai-generated:v1 -->

## 5. Product slices

- MAX-SPORTS has an experimental NFL baseline and a local automatic ledger. With a configured provider key, new picks require a recent matched market snapshot. Provider-completed scores are not independently verified, and the model has not established a betting edge.
- MAX-SIM has a repeatable simulation foundation, an exploratory NFL calibration lab, and an offline historical team-form experiment. The historical experiment does not measure psychological states; real snap-level validation and the requested long-term replay remain incomplete.
- MAX-GAMES includes the small Beacon Run game in the current Portal checkout, plus the fictional World Lab. Beacon Run is browser-local and its progress is not saved. Game creation, build, QA and publishing executors remain future work.
- BLUE, MAX-QUANTUM and the remaining ecosystem modules remain a mixture of prototypes and proposed architecture; declared modules do not imply active services.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:41fd5e0b7a753dead330e1168c8f0ba807e908446592a2d8dd5f96bf9a35ab8c -->

## Delivery sequence and exit gates

Keep the existing Portal and Marketplace deployment topology. Develop against local services, with no R2 or paid provider usage unless approved. Ship only after the [production release gate](../PRODUCTION_CI_RELEASE_GATE.md) is complete. “Preview verified” means the local app was exercised; “production verified” requires a signed-in check against the deployed revision and configured services.

| Order | Workstream | Current evidence | Next integration and exit gate |
| --- | --- | --- | --- |
| 1 | Portal-OS1 and BEEMAX | Preview Command Center, workspace guides and manual, guarded ICV controls, and BEEMAX navigation and requests. | Verify the target revision, local and remote migration status, staff JWTs and role boundaries. In a supervised environment, submit one real research workflow and trace assignment, sourced result, review, and audit in Mission Control. |
| 1, in parallel | MAX-SPORTS / NFL | Both apps share the NFL slate. The Worker can record an experimental ATS pick with a timestamped provider quote. The shared scheduled tick finishes the provider attempt before the ledger reads the quote. | Configure the approved provider secret and check quota, source freshness, correct pregame matching and score corrections. Trace one real pregame quote to its recorded pick and later result. Verify outcomes independently before reporting performance. Do not treat provisional results as settlement. |
| 2 | ICV project orchestration | Explicit dependency plans and Governor reviews exist. A synthetic run covers research, analysis, writing and review. | Configure trusted research and executor services, register and activate the required ICVs, and complete one real four-step project. Verify recovery, reviewed inputs, audits, session checks and account usage before expanding the domain list. |
| 2, in parallel | MAX-SIM and BLUE | Local reproducible simulation, basic run records, a calibration prototype and exploratory NFL evaluation. | Connect one permitted historical dataset and replay slice. Compare with a fixed baseline across held-out seasons; keep experimental weights out of production until they show independent value. Verify a run can be reproduced from its recorded inputs. |
| 3 | MAX-GAMES, Product Factory and Marketplace | Playable local prototype, project planning and a governed factory handoff; payment and publication have separate controls. | Prove one saved game and one reviewed build with traceable QA and packaging evidence. Verify approvals, publisher, payment, entitlement and delivery paths separately before commercial release. |
| 4 | Remaining MAX modules and ICVs | Mixed workspaces, declarations and prototypes. | For each module, identify its operator, access rules, connected services, data source, failure recovery and an acceptance scenario before marking it operational. |

### Release order

1. Record the deployed commit and a rollback target. Verify migrations and the application in a supervised environment using the existing topology.
2. Run the first signed-in Portal workflow and MAX-SPORTS feed checks as separate gates. Missing credentials or stale data must remain visible. Set provider credentials through the Worker secret controls.
3. Expand to additional ICVs and modules only after their individual acceptance scenarios pass. Keep production claims tied to actual evidence.

<!-- /coderabbit-ai-generated:v1 -->
