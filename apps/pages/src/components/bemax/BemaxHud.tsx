import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { chatBemax, createConversation, getConversationMessages, listConversations, searchMemory, type BemaxConversation, type BemaxConversationMessage, type BemaxMemory, type StudySource, type WebSource } from "../../api/bemax";
import { isUmbrellaQuestion, parseIntent } from "../../bemax/routing/intent-parser";
import { routePortalIntent } from "../../bemax/routing/portal-router";
import { projectCommand } from "../../bemax/routing/project-command";
import { createProject, startProject } from "../../api/projects";
import { PortalRegistry } from "../../bemax/routing/registry";
import { researchExecutionCommand, researchWorkflowCommand } from "../../bemax/routing/research-command";
import { simulationCommand } from "../../bemax/routing/simulation-command";
import { nflSlateCommand } from "../../bemax/routing/nfl-slate-command";
import { manualSectionPath, operatingManualPath, resolveManualAnswer, type ManualSection } from "../../bemax/manual/operating-manual";
import { resolveWorkspaceGuide, workspaceGuidePath, type WorkspaceGuide } from "../../bemax/manual/workspace-directory";
import { createResearchWorkflow, ensureResearchIcv } from "../../api/workflows";
import type { ApiError } from "../../api/client";
import { SportsGameForm } from "./SportsGameForm";
import { useGovernor } from "../../layouts/GovernorLayout";
import { BemaxMemoryPanel } from "./BemaxMemoryPanel";
import { BemaxPromptInput } from "./BemaxPromptInput";
import { BemaxResponsePanel, BemaxStudySources, BemaxWebSources } from "./BemaxResponsePanel";
import { BemaxToolPanel, type BemaxToolStatus } from "./BemaxToolPanel";
import { ScenarioLab } from "../max-sim/ScenarioLab";
import { VideoPlayer } from "../video/VideoPlayer";
import { NflFlowLab } from "../nfl-flow/NflFlowLab";
import { NflSlate } from "../nfl-slate/NflSlate";
import "../max-sim/max-sim.css";

interface ChatMessage { role: "user" | "assistant"; content: string; manualPath?: string; workspaceGuide?: WorkspaceGuide; webSources?: WebSource[]; studySources?: StudySource[]; }
function restoreMessages(history: BemaxConversationMessage[]): ChatMessage[] {
  return history.flatMap((message): ChatMessage[] => {
    if (message.role !== "user" && message.role !== "assistant") return [];
    const stored = message.metadata?.webSources;
    const webSources = message.role === "assistant" && Array.isArray(stored) ? stored.filter((source) => {
      if (!source || typeof source.id !== "string" || typeof source.title !== "string" || typeof source.snippet !== "string" || typeof source.url !== "string") return false;
      try { const url = new URL(source.url); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; }
    }) : undefined;
    const studySources = message.role === "assistant" && Array.isArray(message.metadata?.studySources) ? message.metadata.studySources.filter((source) => {
      if (!source || typeof source.id !== "string" || typeof source.title !== "string" || typeof source.url !== "string" || typeof source.edition !== "string" || typeof source.reviewedAt !== "string") return false;
      try { const url = new URL(source.url); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; }
    }) : undefined;
    return [{ role: message.role, content: message.content, webSources, studySources }];
  });
}

export function BemaxHud() {
  const navigate = useNavigate();
  const { role } = useGovernor();
  const [sportsForm, setSportsForm] = useState(false);
  const [simulationOpen, setSimulationOpen] = useState(false);
  const [videoOpen, setVideoOpen] = useState(false);
  const [nflFlowOpen, setNflFlowOpen] = useState(false);
  const [nflSlateOpen, setNflSlateOpen] = useState(true);
  const [slateRequest, setSlateRequest] = useState(0);
  const slatePanel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!slateRequest) return;
    slatePanel.current?.focus({ preventScroll: true });
    slatePanel.current?.scrollIntoView({ block: "start" });
  }, [slateRequest]);
  const [conversationId, setConversationId] = useState("");
  const [conversations, setConversations] = useState<BemaxConversation[]>([]);
  const [conversationBusy, setConversationBusy] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [response, setResponse] = useState("");
  const [confidence, setConfidence] = useState<number>();
  const [loading, setLoading] = useState(false);
  const [webSearch, setWebSearch] = useState(false);
  const [webSources, setWebSources] = useState<WebSource[]>();
  const [studySources, setStudySources] = useState<StudySource[]>();
  const [error, setError] = useState("");
  const [memories, setMemories] = useState<BemaxMemory[]>([]);
  const [memoryLoading, setMemoryLoading] = useState(false);
  const [memoryError, setMemoryError] = useState("");
  const [activeTools, setActiveTools] = useState<BemaxToolStatus>("idle");
  const [lastPrompt, setLastPrompt] = useState("");
  const recentManualSection = useRef<ManualSection | null>(null);
  const recentWorkspaceGuide = useRef<WorkspaceGuide | undefined>(undefined);
  const [pendingProject, setPendingProject] = useState<{name:string;module:string} | null>(null);
  const [createdProjectId, setCreatedProjectId] = useState("");
  const projectRequestId = useRef("");
  const [pendingResearch, setPendingResearch] = useState<string | null>(null);
  const [createdWorkflowId, setCreatedWorkflowId] = useState("");
  const [actionError, setActionError] = useState(false);
  const initialization = useRef<Promise<{ conversation: BemaxConversation; conversations: BemaxConversation[]; history: BemaxConversationMessage[] }> | null>(null);
  const conversationInFlight = useRef(false);
  const workflowInFlight = useRef(false);
  const workflowRequestId = useRef("");
  const directResearchRequest = useRef<{ name: string; key: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    initialization.current ??= (async () => {
      const conversations = await listConversations();
      const conversation = conversations[0] ?? await createConversation();
      const history = await getConversationMessages(conversation.id);
      return { conversation, conversations: conversations.length ? conversations : [conversation], history };
    })();
    initialization.current.then(({ conversation, conversations, history }) => {
      if (!cancelled) {
        setConversationId(conversation.id);
        setConversations(conversations);
        setMessages((previous) => previous.length ? previous : restoreMessages(history));
      }
    }).catch((cause: unknown) => {
      if (!cancelled) { setError(cause instanceof Error ? cause.message : "Unable to open BEEMAX conversations."); setActionError(true); setHistoryError("Conversation history is unavailable."); }
    }).finally(() => { if (!cancelled) setConversationBusy(false); });
    return () => { cancelled = true; };
  }, []);

  const refreshConversations = useCallback(async () => {
    try { setConversations(await listConversations()); setHistoryError(""); }
    catch { setHistoryError("Conversation history is unavailable."); }
  }, []);

  const switchConversation = useCallback(async (id?: string) => {
    if (conversationInFlight.current || loading || conversationBusy || (id && id === conversationId)) return;
    conversationInFlight.current = true; setConversationBusy(true); setError("");
    try {
      const nextId = id ?? (await createConversation()).id;
      const history = id ? await getConversationMessages(nextId) : [];
      setConversationId(nextId);
      recentManualSection.current = null;
      recentWorkspaceGuide.current = undefined;
      setMessages(restoreMessages(history));
      setResponse(""); setConfidence(undefined); setWebSources(undefined); setStudySources(undefined); setMemories([]); setMemoryError("");
      setPendingResearch(null); setPendingProject(null); setCreatedProjectId(""); setCreatedWorkflowId(""); setActionError(false); setLastPrompt(""); setActiveTools("idle");
      await refreshConversations();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to open the conversation."); setActionError(true);
    } finally { conversationInFlight.current = false; setConversationBusy(false); }
  }, [conversationId, conversationBusy, loading, refreshConversations]);

  const handlePrompt = useCallback(async (prompt: string) => {
    const previousManualSection = recentManualSection.current;
    recentManualSection.current = null;
    const previousWorkspaceGuide = recentWorkspaceGuide.current;
    recentWorkspaceGuide.current = undefined;
    setError(""); setResponse(""); setConfidence(undefined); setWebSources(undefined); setStudySources(undefined); setLastPrompt(prompt);
    setPendingResearch(null); setPendingProject(null); setCreatedProjectId(""); setCreatedWorkflowId(""); setActionError(false);
    if (nflSlateCommand(prompt)) {
      const message = "Opening today’s NFL slate. Kickoff times are shown in Eastern time.";
      setNflSlateOpen(true); setSlateRequest((request) => request + 1);
      setMemories([]); setMemoryError(""); setActiveTools("idle");
      setResponse(message);
      setMessages((previous) => [...previous, { role: "user", content: prompt }, { role: "assistant", content: message }]);
      return;
    }
    if (isUmbrellaQuestion(prompt)) {
      const message = "Umbrella is the governance layer across your MAX ecosystem. Portal-OS1 is the control centre, and BEEMAX coordinates authorized work through the connected modules and ICVs. Say “Show me Umbrella” to open the ecosystem workspace.";
      setMemories([]); setMemoryError(""); setActiveTools("idle");
      setResponse(message);
      setMessages((previous) => [...previous, { role: "user", content: prompt }, { role: "assistant", content: message }]);
      return;
    }
    const workspaceGuide = resolveWorkspaceGuide(prompt, role === "Governor", previousWorkspaceGuide);
    if (workspaceGuide) {
      recentWorkspaceGuide.current = workspaceGuide;
      const message = workspaceGuide === previousWorkspaceGuide
        ? `${workspaceGuide.name} — start here: ${workspaceGuide.start}`
        : `${workspaceGuide.name}: ${workspaceGuide.purpose} Start here: ${workspaceGuide.start}`;
      setMemories([]); setMemoryError(""); setActiveTools("idle");
      setResponse(message);
      setMessages((previous) => [...previous, { role: "user", content: prompt }, { role: "assistant", content: message, workspaceGuide }]);
      return;
    }
    const manual = resolveManualAnswer(prompt, previousManualSection);
    if (manual) {
      const { answer: message, section } = manual;
      recentManualSection.current = section === "index" ? null : section;
      const manualPath = section === "index" ? operatingManualPath : manualSectionPath(section);
      setMemories([]); setMemoryError(""); setActiveTools("idle");
      setResponse(message);
      setMessages((previous) => [...previous, { role: "user", content: prompt }, { role: "assistant", content: message, manualPath }]);
      return;
    }
    if (simulationCommand(prompt)) {
      setMemories([]); setMemoryError(""); setActiveTools("idle"); setSimulationOpen(true);
      setMessages((previous) => [...previous, { role: "user", content: prompt }, { role: "assistant", content: "MAX-SIM is ready. Choose your assumptions and run a local comparison." }]);
      return;
    }
    const project = projectCommand(prompt);
    if (project) {
      setMemories([]); setMemoryError("");
      if (role !== "Governor") { setError("Governor permission required to create a project."); setActionError(true); return; }
      if (project.name.length > 150) { setError("Project objectives must be 150 characters or fewer."); setActionError(true); return; }
      setMessages((previous) => [...previous, { role:"user", content:prompt }]);
      projectRequestId.current = crypto.randomUUID(); setPendingProject(project); setActiveTools("idle"); return;
    }
    const research = researchWorkflowCommand(prompt);
    if (research !== null) {
      setMemories([]); setMemoryError("");
      if (role !== "Governor") { setError("Governor permission required to create a workflow."); setActionError(true); return; }
      if (research.length > 160) { setError("Workflow requests must be 160 characters or fewer."); setActionError(true); return; }
      setMessages((previous) => [...previous, { role: "user", content: prompt }]);
      workflowRequestId.current = crypto.randomUUID();
      setPendingResearch(research);
      setActiveTools("idle");
      return;
    }
    const directResearch = researchExecutionCommand(prompt);
    if (directResearch !== null) {
      setMemories([]); setMemoryError("");
      if (role !== "Governor") { setError("Governor permission required to run a workflow."); setActionError(true); return; }
      if (directResearch.length > 160) { setError("Workflow requests must be 160 characters or fewer."); setActionError(true); return; }
      if (workflowInFlight.current) return;
      if (directResearchRequest.current?.name !== directResearch) directResearchRequest.current = { name: directResearch, key: crypto.randomUUID() };
      workflowInFlight.current = true; setLoading(true); setActiveTools("running");
      setMessages((previous) => [...previous, { role: "user", content: prompt }]);
      let workflowId = "";
      try {
        await ensureResearchIcv();
        const workflow = await createResearchWorkflow(directResearch, directResearchRequest.current.key, true);
        workflowId = workflow.workflowId; setCreatedWorkflowId(workflowId);
        const mode = workflow.executionMode;
        directResearchRequest.current = null;
        const message = mode === "demonstration"
          ? `Started a research workflow demonstration for “${workflow.name}”. The demonstration does not perform research; view its status in Mission Control.`
          : mode === "research"
            ? `Started source-based research for “${workflow.name}”. Review its status and evidence in Mission Control.`
            : `Started a research workflow for “${workflow.name}”. View its execution mode and status in Mission Control.`;
        setResponse(message); setMessages((previous) => [...previous, { role: "assistant", content: message }]); setActiveTools("completed");
      } catch (cause) {
        const reason = cause instanceof Error ? cause.message : "Unable to start research execution.";
        setError(workflowId ? `Workflow created. ${reason} View it in Mission Control.` : `${reason} Check Mission Control before retrying; the creation outcome may be unknown.`);
        setActionError(true); setActiveTools("failed");
      } finally { workflowInFlight.current = false; setLoading(false); }
      return;
    }
    const intent = parseIntent(prompt);
    if (intent.type === "tool" && intent.target === "max-sports") {
      if (role === "Governor") setSportsForm(true);
      else setError("Governor permission required to create a sports game.");
      return;
    }
    if (intent.type === "navigate" || intent.type === "simulate") {
      const target = intent.type === "simulate" ? "max-sim" : intent.target;
      if (!target) {
        setError("BEEMAX could not determine a valid Portal destination.");
        return;
      }
      setMessages((previous) => [...previous, { role: "user", content: prompt }, { role: "assistant", content: `Opening ${PortalRegistry[target].title}.` }]);
      routePortalIntent(target, navigate);
      return;
    }
    if (!conversationId) { setError("BEEMAX is still creating your secure conversation. Please try again in a moment."); return; }

    setLoading(true); setMemoryLoading(true); setMemoryError(""); setActiveTools("running");
    setMessages((previous) => [...previous, { role: "user", content: prompt }]);
    const memoryRequest = searchMemory(prompt).then((items) => { setMemories(items); }).catch((cause: unknown) => {
      setMemoryError(cause instanceof Error ? cause.message : "Memory retrieval failed.");
    }).finally(() => setMemoryLoading(false));
    try {
      const result = await chatBemax(conversationId, prompt, webSearch);
      setResponse(result.response || "No response was returned.");
      setConfidence(result.confidence);
      setWebSources(result.webSources);
      setStudySources(result.studySources);
      setActiveTools("completed");
      setMessages((previous) => [...previous, { role: "assistant", content: result.response || "No response was returned.", webSources: result.webSources, studySources: result.studySources }]);
      void refreshConversations();
      await memoryRequest;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "BEEMAX could not complete the request.");
      setActiveTools("failed");
    } finally { setLoading(false); }
  }, [conversationId, navigate, role, webSearch, refreshConversations]);

  const confirmProject = useCallback(async (run: boolean) => {
    if (!pendingProject || workflowInFlight.current || role !== "Governor") return;
    workflowInFlight.current = true; setLoading(true); setActiveTools("running"); setError("");
    try {
      const key = projectRequestId.current;
      const project = await createProject(pendingProject.name, pendingProject.module, key);
      setPendingProject(null); setCreatedProjectId(project.id);
      let message = pendingProject.module === "max-institute" ? `Queued Institute investigation “${project.name}” with research, definitions, mapping, a test plan and review. Execution has not started.` : `Queued project “${project.name}” with research, analysis, writing and review steps. Execution has not started.`;
      if (run) {
        try {
          await startProject(project.id, `bemax-start-${key}`);
          message = `Portal accepted the start request for “${project.name}”. Track execution and review each result in Mission Control.`;
        } catch (cause) {
          const reason = cause instanceof Error ? cause.message : "Unable to confirm project start";
          setError(`Project “${project.name}” was created, but start could not be confirmed: ${reason}. Check it in Mission Control.`);
          setActionError(true); setActiveTools("failed");
          return;
        }
      }
      setResponse(message); setMessages((previous) => [...previous,{role:"assistant",content:message}]); setActiveTools("completed");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to create project."); setActionError(true); setActiveTools("failed");
    } finally { workflowInFlight.current = false; setLoading(false); }
  }, [pendingProject,role]);

  const confirmResearch = useCallback(async () => {
    if (!pendingResearch || workflowInFlight.current || role !== "Governor") return;
    workflowInFlight.current = true;
    const name = pendingResearch;
    setLoading(true); setActiveTools("running"); setError("");
    try {
      const workflow = await createResearchWorkflow(name, workflowRequestId.current);
      setPendingResearch(null);
      const message = `Queued research workflow “${workflow.name}”. No ICV is assigned and execution has not started.`;
      setResponse(message); setCreatedWorkflowId(workflow.workflowId); setActiveTools("completed");
      setMessages((previous) => [...previous, { role: "assistant", content: message }]);
    } catch (cause) {
      const status = cause instanceof Error ? (cause as ApiError).status : undefined;
      const reason = cause instanceof Error ? cause.message : "Unable to create workflow.";
      setError(status === undefined || status >= 500 ? `${reason} You can retry this request using the same key.` : reason);
      setActionError(true); setActiveTools("failed");
    } finally { workflowInFlight.current = false; setLoading(false); }
  }, [pendingResearch, role]);

  const retryLast = useCallback(() => { if (lastPrompt && !loading) void handlePrompt(lastPrompt); }, [handlePrompt, lastPrompt, loading]);

  return (
    <section className="bemax-hud" aria-label="BEEMAX command surface">
      <header className="bemax-hud__heading"><div className="bemax-hud__identity"><span className="bemax-hud__mark" aria-hidden="true">✦</span><div><span className="bemax-hud__eyebrow">YOUR PORTAL ASSISTANT</span><h2>BEEMAX</h2></div></div>
        <span className={`bemax-hud__connection ${conversationId ? "is-ready" : ""}`} aria-live="polite">{conversationId ? "Conversation ready" : error ? "Conversation unavailable" : "Connecting"}</span>
      </header>
      <div className="bemax-conversations">
        <button type="button" onClick={() => void switchConversation()} disabled={loading || conversationBusy}>New conversation</button>
        <details><summary>Recent conversations</summary>
          <p>Up to 50 recent conversations; each shows the latest 100 saved messages. AI chat is saved; Portal commands and local comparisons are not.</p>
          {historyError && <p role="alert">{historyError} <button type="button" onClick={() => void refreshConversations()}>Retry history</button></p>}
          {!historyError && conversations.length === 0 && <p>No earlier conversations found.</p>}
          <ul>{conversations.map((conversation) => <li key={conversation.id}>
            <button type="button" disabled={loading || conversationBusy || conversation.id === conversationId} aria-current={conversation.id === conversationId ? "true" : undefined} onClick={() => void switchConversation(conversation.id)}>
              {conversation.title} · {new Date(conversation.updatedAt).toLocaleString()}{conversation.id === conversationId ? " (current)" : ""}
            </button></li>)}</ul>
        </details>
      </div>
      <p>Try asking “Teach me NFL basics” to use the 2026 rules reference.</p>
      <BemaxPromptInput onSubmit={handlePrompt} loading={loading || conversationBusy} />
      <p><Link to={operatingManualPath}>Operating manual</Link> · Try “How do I activate an ICV?”</p>
      <label className="bemax-web-option"><input type="checkbox" checked={webSearch} disabled={loading} onChange={(event) => setWebSearch(event.target.checked)} /> Search the web for answers (sends your question to the search service)</label>
      <p><button type="button" onClick={() => setSimulationOpen((open) => !open)} aria-expanded={simulationOpen} aria-controls={simulationOpen ? "bemax-simulation" : undefined}>{simulationOpen ? "Close MAX-SIM comparison" : "Try a MAX-SIM comparison"}</button></p>
      {simulationOpen && <div id="bemax-simulation"><ScenarioLab /><p><Link to="/portal/max-sim">Open MAX-SIM workspace</Link></p></div>}
      <p><button type="button" onClick={() => setNflFlowOpen((open) => !open)} aria-expanded={nflFlowOpen}>{nflFlowOpen ? "Close NFL game situation" : "Explore an NFL game situation"}</button></p>
      {nflFlowOpen && <NflFlowLab askDisabled={loading || conversationBusy} onAskBemax={(prompt) => void handlePrompt(prompt)} />}
      <p><button type="button" onClick={() => setNflSlateOpen((open) => !open)} aria-expanded={nflSlateOpen}>{nflSlateOpen ? "Close NFL slate" : "Open NFL slate"}</button></p>
      {nflSlateOpen && <div ref={slatePanel} tabIndex={-1}><NflSlate refreshRequest={slateRequest} askDisabled={loading || conversationBusy} onAskBemax={(prompt) => void handlePrompt(prompt)} /></div>}
      <p><button type="button" onClick={() => setVideoOpen((open) => !open)} aria-expanded={videoOpen}>{videoOpen ? "Close video player" : "Open video player"}</button></p>
      {videoOpen && <VideoPlayer />}
      {pendingProject && <section className="panel" aria-label="Confirm project"><h3>Confirm project</h3>
        <p>{pendingProject.name} · {pendingProject.module}</p><p>{pendingProject.module === "max-institute" ? "Research, definitions, mapping, a test plan and review will be queued for supervision." : "Research, analysis, writing and review steps will be queued for supervision."}</p>
        <p>Starting requests execution through the registered ICVs. Results still require Governor review.</p>
        <button type="button" disabled={loading} onClick={() => void confirmProject(false)}>Create project</button>{" "}
        <button type="button" disabled={loading} onClick={() => void confirmProject(true)}>Create and start project</button>{" "}
        <button type="button" disabled={loading} onClick={() => setPendingProject(null)}>Cancel</button></section>}
      {createdProjectId && <p><Link to={`/portal/mission-control?project=${encodeURIComponent(createdProjectId)}#projects`}>View project in Mission Control</Link></p>}
      {pendingResearch && <section className="panel" aria-label="Confirm research workflow"><h3>Confirm research workflow</h3>
        <p>{pendingResearch}</p><p>The workflow will be queued for supervision.</p>
        <button type="button" disabled={loading} onClick={() => void confirmResearch()}>Create workflow</button>{" "}
        <button type="button" disabled={loading} onClick={() => setPendingResearch(null)}>Cancel</button></section>}
      {createdWorkflowId && <p><Link to={`/mission-control/history/${encodeURIComponent(createdWorkflowId)}`}>View workflow in Mission Control</Link></p>}
      {sportsForm && role === "Governor" && <SportsGameForm onClose={() => setSportsForm(false)} />}
      <div className="bemax-hud__messages" role="log" aria-live="polite" aria-relevant="additions">
        {messages.length === 0 && <p className="bemax-hud__empty">Ask BEEMAX to open a Portal workspace or answer a question.</p>}
        {messages.map((message, index) => <article className={`bemax-hud__message is-${message.role}`} key={`${index}-${message.role}`}><span>{message.role === "user" ? "YOU" : "BEEMAX"}</span><p>{message.content}</p>{message.manualPath && <Link to={message.manualPath}>Read in the operating manual</Link>}{message.workspaceGuide && <p><Link to={message.workspaceGuide.to}>Open {message.workspaceGuide.name}</Link>{" · "}<Link to={workspaceGuidePath(message.workspaceGuide)}>Read workspace guide</Link></p>}{message.webSources && <details><summary>Sources for this answer</summary><BemaxWebSources sources={message.webSources} /></details>}{message.studySources?.length ? <details><summary>Study material provided</summary><BemaxStudySources sources={message.studySources} /></details> : null}</article>)}
      </div>
      <BemaxResponsePanel response={response} confidence={confidence} evidence={memories} webSources={webSources} studySources={studySources} loading={loading} error={error} onRetry={actionError ? undefined : retryLast} />
      <div className="bemax-hud__support-panels"><BemaxMemoryPanel memories={memories} loading={memoryLoading} error={memoryError} /><BemaxToolPanel onStatus={setActiveTools} /></div>
      <p className="bemax-hud__tool-status" aria-live="polite">Tool activity: {activeTools}</p>
      <footer className="bemax-hud__footer">Say “run MAX-SIM comparison” to try a local what-if model. Navigation opens Portal pages.</footer>
    </section>
  );
}

