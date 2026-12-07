import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { manualFollowUps, operatingManual, type ManualSection } from "../bemax/manual/operating-manual";

export default function OperatingManual() {
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash.startsWith("#manual-")) return;
    const section = document.getElementById(hash.slice(1));
    section?.focus({ preventScroll: true });
    section?.scrollIntoView({ block: "start" });
  }, [hash]);

  return <section className="page-shell">
    <div className="page-heading">
      <div><div className="eyebrow">PORTAL-OS1 · BEEMAX</div><h1>Operating manual</h1>
        <p>Use these guides to learn the controls. Availability depends on your access and the services configured for this Portal.</p></div>
      <Link to="/portal/bemax">Ask BEEMAX</Link>
    </div>
    {Object.entries(operatingManual).map(([id, section]) => (
      <section key={id} className="panel" id={`manual-${id}`} tabIndex={-1} style={{ marginBottom: 12 }}>
        <h2>{section.title}</h2>
        <p>{section.answer}</p>
        {manualFollowUps[id as ManualSection]?.map((item) => (
          <details key={item.question}><summary>{item.question}</summary><p>{item.answer}</p></details>
        ))}
        <Link to={section.workspace.path}>{section.workspace.title}</Link>
      </section>
    ))}
  </section>;
}
