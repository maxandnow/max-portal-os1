import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "../../api/client";
import { useApi } from "../../hooks/useApi";
import { AsyncState } from "../AsyncState";

type Status = "inactive" | "active" | "suspended" | "archived";
type Action = "activate" | "suspend" | "archive";
type Draft = { id: string; name: string; role: string; domain: string; supervisor: string };
type Registration = Omit<Draft, "supervisor"> & { status: Status; supervisor: string | null };
const emptyDraft: Draft = { id: "", name: "", role: "", domain: "", supervisor: "" };
const registry = "/api/registry/icvs";

export function IcvControls() {
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const cursor = cursors.at(-1);
  const list = useApi(useCallback((signal: AbortSignal) => api<{ items: Registration[]; nextCursor: string | null }>(
    registry + (cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""), { signal },
  ), [cursor]));
  const [form, setForm] = useState<{ draft: Draft; edit: boolean } | null>(null);
  const formTarget = form ? (form.edit ? form.draft.id : "new") : null;
  const firstInput = useRef<HTMLInputElement>(null);
  useEffect(() => { if (formTarget) firstInput.current?.focus(); }, [formTarget]);
  const [archiveId, setArchiveId] = useState("");
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function mutate(action: () => Promise<Registration>, after: (saved: Registration) => void) {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const saved = await action();
      after(saved);
      setMessage(`${saved.name} · ${saved.status}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update the ICV registry.");
    } finally {
      list.reload();
      pending.current = false;
      setSaving(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    const { id, name, role, domain, supervisor } = form.draft;
    const body = { name: name.trim(), role: role.trim(), domain: domain.trim(), supervisor: supervisor.trim() || null };
    void mutate(() => api<Registration>(
      form.edit ? `${registry}/${encodeURIComponent(id)}` : registry,
      { method: form.edit ? "PATCH" : "POST", body: JSON.stringify(form.edit ? body : { ...body, id: id.trim() }) },
    ), () => {
      if (!form.edit) setCursors([null]);
      setForm(null);
    });
  }

  function transition(row: Registration, action: Action) {
    void mutate(() => api<Registration>(`${registry}/${encodeURIComponent(row.id)}/${action}`, { method: "POST" }),
      () => setArchiveId(""));
  }

  return (
    <section aria-label="ICV registry controls" className="max-command__registry">
      <p>These are registry states. Activation makes an ICV eligible for assignment; it does not start an executor.</p>
      <button type="button" disabled={saving} onClick={() => setForm({ draft: emptyDraft, edit: false })}>Register ICV</button>
      {form && (
        <form className="max-command__fields" onSubmit={submit} aria-label={form.edit ? "Edit ICV registration" : "Register ICV"}>
          {([
            ["id", "ICV ID", 120], ["name", "Name", 160], ["role", "Role", 120],
            ["domain", "Domain", 120], ["supervisor", "Supervisor", 120],
          ] as const).map(([field, label, maxLength]) => (
            <label key={field}>{label}
              <input ref={field === (form.edit ? "name" : "id") ? firstInput : undefined}
                value={form.draft[field]} required={field !== "supervisor"} maxLength={maxLength}
                pattern={field === "id" ? "[A-Za-z0-9_\\-]{1,120}" : undefined}
                readOnly={form.edit && field === "id"} disabled={saving}
                onChange={(event) => setForm({ ...form, draft: { ...form.draft, [field]: event.target.value } })} />
            </label>
          ))}
          <button type="submit" disabled={saving}>Save registration</button>
          <button type="button" disabled={saving} onClick={() => setForm(null)}>Cancel</button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      <AsyncState {...list} retry={list.reload} />
      {list.data?.items.length === 0 && <p>No ICVs on this page.</p>}
      <ul className="max-command__icvs">
        {list.data?.items.map((row) => (
          <li key={row.id}>
            <strong>{row.name}</strong> · {row.status}<br />
            {row.id} · {row.role} · {row.domain} · Supervisor: {row.supervisor ?? "not assigned"}
            {row.status !== "archived" && <div className="max-command__actions" role="group" aria-label={`Actions for ${row.name}`}>
              <button type="button" disabled={saving} onClick={() => setForm({ draft: { id: row.id, name: row.name, role: row.role, domain: row.domain, supervisor: row.supervisor ?? "" }, edit: true })}>Edit registration</button>
              {(row.status === "inactive" || row.status === "suspended") && <button type="button" disabled={saving || !row.supervisor} onClick={() => transition(row, "activate")}>Activate</button>}
              {row.status === "active" && <button type="button" disabled={saving} onClick={() => transition(row, "suspend")}>Suspend</button>}
              {(row.status === "active" || row.status === "suspended") && (archiveId === row.id
                ? <><span>Archiving cannot be undone.</span> <button type="button" disabled={saving} onClick={() => transition(row, "archive")}>Confirm archive</button> <button type="button" disabled={saving} onClick={() => setArchiveId("")}>Keep ICV</button></>
                : <button type="button" disabled={saving} onClick={() => setArchiveId(row.id)}>Archive</button>)}
            </div>}
          </li>
        ))}
      </ul>
      <div className="max-command__actions">
        <button type="button" disabled={saving || !cursor} onClick={() => setCursors((current) => current.slice(0, -1))}>Previous ICVs</button>
        <button type="button" disabled={saving || !list.data?.nextCursor} onClick={() => {
          if (list.data?.nextCursor) setCursors((current) => [...current, list.data!.nextCursor]);
        }}>Next ICVs</button>
      </div>
    </section>
  );
}
