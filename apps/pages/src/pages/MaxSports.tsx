import { Link } from "react-router-dom";
import MaxSim from "./MaxSim";
import { lazy, Suspense } from "react";
import { useGovernor } from "../layouts/GovernorLayout";
import { SportsFormLab } from "../components/sports-form/SportsFormLab";
import { SportsObservations } from "../components/sports-observations/SportsObservations";
import { VideoPlayer } from "../components/video/VideoPlayer";
import { NflFlowLab } from "../components/nfl-flow/NflFlowLab";
import { NflCalibrationLab } from "../components/nfl-calibration/NflCalibrationLab";
import { NflSlate } from "../components/nfl-slate/NflSlate";
import "./max-sports.css";

const SportsReplay = lazy(() => import("../components/sports-replay/SportsReplay"));

export default function MaxSports() {
  const { role } = useGovernor();
  return (
    <section className="max-sports" aria-label="MAX-SPORTS workspace">
      <div className="max-sports__backlinks">
        {role === "Governor" && <Link to="/portal/mission-control">← Mission Control</Link>}
        <Link to="/portal/bemax">Ask BEEMAX ↗</Link>
      </div>
      <section className="max-sports__hero" aria-labelledby="max-sports-title">
        <div className="max-sports__hero-copy">
          <span className="max-sports__eyebrow">THE MAX ECOSYSTEM / MAX-SPORTS</span>
          <h1 id="max-sports-title">See the game<br /><em>from a new angle.</em></h1>
          <p>Explore plays and scenarios in your dedicated MAX-SPORTS workspace.</p>
          <div className="max-sports__actions">
            <a href="#sports-play">Explore the play <span aria-hidden="true">↗</span></a>
            <a href="#sports-scenarios">Open scenario lab <span aria-hidden="true">↗</span></a>
          </div>
        </div>
        <div className="max-sports__mark" aria-hidden="true"><span>MAX</span><small>SPORTS</small></div>
      </section>
      <p className="max-sports__notice">The play is synthetic. Scenario comparisons use your assumptions and are not live predictions.</p>
      <NflSlate />
      <VideoPlayer />
      <NflFlowLab />
      <NflCalibrationLab />
      <SportsObservations />
      <SportsFormLab />
      <div id="sports-play" className="max-sports__section"><Suspense fallback={<p>Loading play lab…</p>}><SportsReplay /></Suspense></div>
      <div id="sports-scenarios" className="max-sports__section"><MaxSim embedded /></div>
    </section>
  );
}
