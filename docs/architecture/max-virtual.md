<!-- coderabbit-ai-generated:v1 -->

# MAX-VIRTUAL: infrastructure scenario and integration direction

## Objective

MAX-VIRTUAL is the proposed unifying layer for identity, simulation, substrate, governance and operational interfaces across the MAX ecosystem. This document maps the first implementation and the remaining boundaries. It does not establish a scientifically validated identity-physics theory, legal identity or real-world equivalence.

## First implemented slice

The MAX-SIM workspace offers a local infrastructure scenario implemented with the existing MAX-CORE `SimulationEngine`. A user supplies capacity and demand in the same units and period and an assumed reserve percentage. Model `max-virtual-infrastructure@1.0.0` calculates available capacity, supplied demand, unmet demand and unused available capacity. Replay checks that the same model reproduces the calculation. Inputs, rules and units are assumptions; outputs are not measured market conditions, valuations or forecasts. Runs remain in the browser and are not saved.

## Integration map

| Proposed capability | First slice and next work |
| --- | --- |
| Identity field | Scenario inputs do not establish an identity model. Define versioned synthetic identities and their rules before connecting existing identity context. JWTs and staff permissions remain authoritative. |
| Physics | The scenario applies explicit arithmetic to one period. Define model-specific units, laws and validation before introducing additional domains. |
| Substrate | The run is in browser memory. Durable storage, ownership, retention and replay across sessions require an authorised design using existing storage contracts. |
| Governance | Reserve is a scenario assumption, not a policy or access control. Existing server-side permissions, audits and Governor decisions remain authoritative. |
| Behaviour and simulation | The existing simulation engine performs one deterministic step. Autonomous agents, real-world forecasts and other domain models need explicit contracts and evaluation. |
| Portal surface | MAX-SIM presents the scenario and its limitations within the existing staff Portal. |
| Institute and ICV | Real research, source provenance, valuation, capital allocation and external actions remain separate work under existing review and approval controls. |

## Next evidence

1. Specify a first infrastructure domain, geography, units, period and source requirements; establish data rights, timestamps, uncertainty and source quality.
2. Define a synthetic identity and governance scenario with measurable rules and tests, preserving existing authentication and review boundaries.
3. Design owner-scoped persistence, versioned inputs and model provenance using existing substrate contracts; test access, conflicts, recovery and rollback.
4. Connect verified research and approved ICV capabilities only after their release gates are met. Human review remains required for operational action.
5. Define a valuation methodology and necessary evidence before calculating financial value. No valuation formula was specified in the request.

Retain current infrastructure, cost controls and deployment procedures. No new provider, service or production setting is enabled by this slice.
