import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useGovernor } from "../../layouts/GovernorLayout";
import { rolePolicy } from "../../security/RolePolicy";
import { workspaceDirectory, workspaceGuideId } from "../../bemax/manual/workspace-directory";
import { BemaxHud } from "../bemax/BemaxHud";
import { IcvControls } from "./IcvControls";
import "./command-center.css";

export function CommandCenter() {
  const { role } = useGovernor();
  const location = useLocation();
  const directory = useRef<HTMLElement>(null);
  const [assistantLoaded, setAssistantLoaded] = useState(false);
  const [registryLoaded, setRegistryLoaded] = useState(false);

  useEffect(() => {
    if (!location.hash) return;
    const target = location.hash === "#max-operations" ? directory.current
      : location.hash.startsWith("#workspace-") ? document.getElementById(location.hash.slice(1)) : null;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "start" });
  }, [location.hash, location.key]);

  return (
    <section className="max-command" aria-labelledby="max-command-heading">
      <h2 id="max-command-heading">MAX Command Center</h2>
      <p>Send a command to BEEMAX, manage registered ICVs, or open a MAX workspace.</p>
      {rolePolicy(role).canConverse && (
        <details className="panel max-command__tool" onToggle={(event) => {
          if (event.currentTarget.open) setAssistantLoaded(true);
        }}>
          <summary>Ask BEEMAX</summary>
          {assistantLoaded && <div className="max-command__assistant"><BemaxHud /></div>}
        </details>
      )}
      {role === "Governor" && (
        <details className="panel max-command__tool" onToggle={(event) => {
          if (event.currentTarget.open) setRegistryLoaded(true);
        }}>
          <summary>Manage ICVs</summary>
          {registryLoaded && <IcvControls />}
        </details>
      )}
      <h3>Pages and dashboards</h3>
      <p>See what each workspace does and how to get started. You can also ask BEEMAX “What does Mission Control do?”</p>
      <nav id="max-operations" tabIndex={-1} ref={directory} aria-label="MAX operations" className="max-command__workspaces">
        {workspaceDirectory.map(({ title, destinations }) => (
          <section key={title} className="panel">
            <h3>{title}</h3>
            <ul>
              {destinations.filter(({ governor }) => !governor || role === "Governor").map((guide) => (
                <li key={guide.to} id={workspaceGuideId(guide)} tabIndex={-1}>
                  <Link to={guide.to}>{guide.name}</Link>
                  <p>{guide.purpose}</p>
                  <p><strong>Start here:</strong> {guide.start}</p>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>
    </section>
  );
}
