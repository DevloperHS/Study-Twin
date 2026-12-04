"use client";
// Forwards what a notes book reports about its pages (see notes-bridge.ts) to the learning-signal queue.
import { useEffect, type RefObject } from "react";
import { sendEvent } from "@/src/lib/api";
import { saveBookNote } from "./book-notes";
import { attachNotesBridge } from "./notes-bridge";

export function useNotesSignals(frame: RefObject<HTMLIFrameElement | null>, conceptId?: string): void {
  useEffect(() => attachNotesBridge(window, () => frame.current?.contentWindow, window.location.origin, sendEvent, conceptId, saveBookNote), [frame, conceptId]);
}
