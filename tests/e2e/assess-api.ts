// Sets up evidence through the REAL assessment API (no browser), so a screen under test starts from real stored answers.
const RIGHT: Record<string, string[]> = { qa: ["a"], qb: ["a", "b"], qc: ["a", "c"] };
const WRONG: Record<string, string[]> = { qa: ["b"], qb: ["c", "d"], qc: ["b", "d"] };

type ApiCaller = (path: string, init?: { method?: string; body?: unknown }) => Promise<{ status: number; json: unknown }>;
type ApiQuestion = { id: string; kind: "mcq" | "msq"; options: { id: string; text: string }[] };
type ApiRun = { id: string; next_question: ApiQuestion | null };

/** Answers every question of a run (kind "tests" | "diagnostics" | "root-checks"). */
export async function apiAnswerAll(student: { api: ApiCaller }, kind: string, run: ApiRun, right: boolean): Promise<void> {
  let q = run.next_question;
  while (q) {
    const purpose = q.options[0].text.match(/\.(q[abc])$/)![1];
    const ids = (right ? RIGHT : WRONG)[purpose];
    const selected = q.options.filter((o) => ids.some((i) => o.text.startsWith(`Option ${i} of`))).map((o) => o.id);
    const res = await student.api(`/api/v1/assessment/${kind}/${run.id}/answers`, {
      method: "POST",
      body: { question_id: q.id, selected, confidence: right ? "fairly_sure" : "certain" },
    });
    if (res.status !== 200) throw new Error(`answer failed: ${res.status} ${JSON.stringify(res.json)}`);
    q = ((await student.api(`/api/v1/assessment/${kind}/${run.id}`)).json as ApiRun).next_question;
  }
}

/** Runs a whole topic test for concepts through the real API. Returns the run id. */
export async function apiRunTest(student: { api: ApiCaller }, conceptIds: string[], right: boolean): Promise<string> {
  const start = await student.api("/api/v1/assessment/tests", { method: "POST", body: { concept_ids: conceptIds } });
  const run = start.json as ApiRun;
  await apiAnswerAll(student, "tests", run, right);
  return run.id;
}
