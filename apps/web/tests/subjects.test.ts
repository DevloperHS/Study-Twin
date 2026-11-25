import { describe, expect, it } from "vitest";
import { PICKED_SUBJECTS_KEY, SUBJECT_IDS, normaliseSubjects, readPickedSubjects, savePickedSubjects } from "@/lib/subjects";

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
});
