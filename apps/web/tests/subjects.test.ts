import { describe, expect, it } from "vitest";
import {
  DEFAULT_SUBJECT,
  PICKED_SUBJECTS_KEY,
  SUBJECT_IDS,
  normaliseSubjects,
  readPickedSubjects,
  savePickedSubjects,
  subjectBySlug,
  subjectPath,
} from "@/lib/subjects";

describe("subjects", () => {
  it("uses exactly the ids the API accepts", () => {
    expect(SUBJECT_IDS).toEqual(["Physics", "Chemistry", "Maths", "Biology"]);
  });

  it("normalises to API order and drops unknown values", () => {
    expect(normaliseSubjects(["Biology", "Mathematics", "Physics", "Physics"])).toEqual(["Physics", "Biology"]);
  });

  it("round-trips through sessionStorage", () => {
    savePickedSubjects(["Chemistry", "Maths"]);
    expect(readPickedSubjects()).toEqual(["Chemistry", "Maths"]);
  });

  it("ignores broken or tampered storage", () => {
    sessionStorage.setItem(PICKED_SUBJECTS_KEY, "{not json");
    expect(readPickedSubjects()).toEqual([]);
    sessionStorage.setItem(PICKED_SUBJECTS_KEY, JSON.stringify(["Physics", 3, "History"]));
    expect(readPickedSubjects()).toEqual(["Physics"]);
  });

  it("defaults to Physics", () => {
    expect(DEFAULT_SUBJECT).toBe("Physics");
  });

  it("maps each subject to its topics page and back", () => {
    for (const id of SUBJECT_IDS) {
      const slug = subjectPath(id).replace("/subjects/", "");
      expect(subjectBySlug(slug)?.id).toBe(id);
    }
    expect(subjectPath("Maths")).toBe("/subjects/maths");
    expect(subjectBySlug("history")).toBeUndefined();
  });
});
