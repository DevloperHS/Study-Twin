"use client";
import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import { apiFetch } from "@/lib/api";

type Props = { targetType: "lesson_block" | "explanation" | "question"; targetId: string | null; label?: string };

/** "Report a problem" (PRD 2.11). A person reads reports; a reported block can be pulled. */
export function ReportProblem({ targetType, targetId, label = "Report a problem" }: Props) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const fieldId = useId();
  const send = useMutation({
    mutationFn: () =>
      apiFetch("/api/v1/reports", { method: "POST", body: { target_type: targetType, target_id: targetId, message: message.trim() } }),
  });

  if (send.isSuccess) {
    return (
      <p role="status" className="m-0 text-sm text-muted">
        Thank you. A person will read your report.
      </p>
    );
  }
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="-ml-1 inline-flex min-h-11 items-center px-1 text-sm font-medium text-muted underline underline-offset-4"
      >
        {label}
      </button>
      {open ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (message.trim()) send.mutate();
          }}
          className="mt-1 flex flex-col gap-2"
        >
          <label htmlFor={fieldId} className="text-sm font-medium">
            What is wrong?
          </label>
          <textarea
            id={fieldId}
            required
            maxLength={2000}
            rows={3}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="rounded-lg border border-black p-3 text-base"
          />
          {send.error ? (
            <p role="alert" className="m-0 text-sm">
              {send.error.message}
            </p>
          ) : null}
          <button
            type="submit"
            disabled={send.isPending}
            className="min-h-11 self-start rounded-lg border border-black bg-white px-4 font-semibold"
          >
            {send.isPending ? "Sending…" : "Send report"}
          </button>
        </form>
      ) : null}
    </div>
  );
}
