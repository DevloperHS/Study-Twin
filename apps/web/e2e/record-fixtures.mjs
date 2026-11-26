// Records real responses from a locally running API (apps/api) into e2e/fixtures/api.json, so the
// screen tests can run without a server. Nothing here is shipped to students.
//   E2E_API_TOKEN=<jwt of a consented student> node e2e/record-fixtures.mjs
import { writeFileSync } from "node:fs";

const BASE = process.env.E2E_API_URL || "http://localhost:8000";
const T = process.env.E2E_API_TOKEN;
if (!T) throw new Error("Set E2E_API_TOKEN");
const H = { Authorization: `Bearer ${T}`, "Content-Type": "application/json" };
const out = {};
async function rec(method, path, body, key = `${method} ${path.split("?")[0]}`) {
  const res = await fetch(BASE + "/api/v1" + path, { method, headers: H, body: body && JSON.stringify(body) });
  out[key] = { status: res.status, body: res.status === 204 ? null : await res.json() };
  return out[key].body;
}

const consent = await rec("GET", "/consent");
await rec("POST", "/consent", { policy_version: consent.policy.version, ai_processing_acknowledged: true });
await rec("GET", "/subjects");
await rec("GET", "/preferences");
const { chapters } = await rec("GET", "/subjects/maths/chapters");
const ch = await rec("GET", `/chapters/${chapters[0].id}`);
await rec("GET", `/graph/${ch.id}`);
const cid = ch.concepts[0].id;
await rec("GET", `/concepts/${cid}`);
const lesson = await rec("GET", `/concepts/${cid}/lesson`);
const b = lesson.blocks[0];
await rec("POST", "/explain", { block_id: b.id, selection: { start: 0, end: 7, kind: "word" }, mode: "explain", level: "standard" });
const note = await rec("POST", "/notes", { text: "Imagine", note: "A recorded test note.", kind: "explanation", source_block_id: b.id, concept_id: cid });
await rec("GET", "/notes");
await rec("GET", "/search?q=derivative", undefined, "GET /search");
await rec("DELETE", `/notes/${note.id}`, undefined, "DELETE /notes/:id");
await rec("GET", "/revision/due");
const lc = await rec("GET", `/learner/concepts/${cid}`);
await rec("GET", `/revision/chapters/${lc.chapter}?subject=${lc.subject}`, undefined, "GET /revision/chapters/:chapter");
await rec("GET", "/learner/map");
await rec("GET", "/diagnosis");
await rec("GET", `/diagnosis/root-cause/${cid}`);
await rec("GET", "/sessions/current");
const s = await rec("POST", "/sessions", { planned_minutes: 25, goal: "Finish the derivative lesson" });
await rec("POST", `/sessions/${s.id}/pause`, {}, "POST /sessions/:id/pause");
await rec("POST", `/sessions/${s.id}/resume`, {}, "POST /sessions/:id/resume");
await rec("POST", `/sessions/${s.id}/end`, { outcome: "completed" }, "POST /sessions/:id/end");
await rec("POST", "/reports", { target_type: "lesson_block", target_id: b.id, message: "Recorded test report." });
await rec("POST", "/events", { idempotency_key: crypto.randomUUID(), events: [{ type: "lesson_block_opened", concept_id: cid, details: { block_id: b.id } }] });

writeFileSync(new URL("./fixtures/api.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
console.log(Object.entries(out).map(([k, v]) => `${v.status} ${k}`).join("\n"));
