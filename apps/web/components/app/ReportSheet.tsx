"use client";

import { useState } from "react";
import { ApiError, api, type S } from "@/src/lib/api";
import { BottomSheet } from "./BottomSheet";
import { ErrorBox, MainButton } from "./ui";

/** "Report a problem" (POST /reports) on a lesson block, an explanation, a diagnosis or anything else. */
export function ReportSheet({
  target,
  choices,
  onClose,
}: {
  target: { type: S["ReportBody"]["target_type"]; id?: string | null; label: string };
  /** Optional list of things to point at (e.g. lesson blocks). */
  choices?: { id: string; label: string }[];
  onClose: () => void;
}) {
  const [msg, setMsg] = useState("");
  // The API needs a target for every type but "other", so a list of parts starts on its first one.
  const [pick, setPick] = useState(target.id || choices?.[0]?.id || "");
  const [err, setErr] = useState<ApiError>();
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true);
    setErr(undefined);
    try {
      await api.report({ target_type: pick || target.type === "other" ? target.type : "other", target_id: pick || null, message: msg.trim() });
      setDone(true);
    } catch (e) {
      setErr(e as ApiError);
    }
    setBusy(false);
  }
  if (done)
    return (
      <BottomSheet title="Report a problem" onClose={onClose} cancelLabel="Close">
        <p role="status" className="font-body text-sm text-title">Thank you. A person will look at it.</p>
      </BottomSheet>
    );
  return (
    <BottomSheet
      title="Report a problem"
      subtitle={`About: ${target.label}`}
      onClose={onClose}
      busy={busy}
      actions={<MainButton onClick={send} disabled={busy || msg.trim().length < 3}>{busy ? "Sending…" : "Send report"}</MainButton>}
    >
      {choices && choices.length > 0 && (
        <label className="block font-body text-sm text-title">
          Which part?
          <select value={pick} onChange={(e) => setPick(e.target.value)} className="mt-1 block min-h-11 w-full rounded-xl border-2 border-chip bg-white px-3 font-body text-sm">
            {choices.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        </label>
      )}
      <label className="mt-3 block font-body text-sm text-title">
        What is wrong?
        <textarea data-autofocus value={msg} onChange={(e) => setMsg(e.target.value)} rows={4} maxLength={2000} className="mt-1 block w-full rounded-xl border-2 border-chip p-3 font-body text-[15px]" />
      </label>
      <p className="mt-1 font-body text-xs text-muted">Please do not write your name, email or phone number.</p>
      {err && <div className="mt-3"><ErrorBox error={err} /></div>}
    </BottomSheet>
  );
}
