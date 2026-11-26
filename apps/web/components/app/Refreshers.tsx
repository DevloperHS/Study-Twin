"use client";

import Link from "next/link";
import { api } from "@/src/lib/api";
import { useLoad } from "@/src/lib/useLoad";

/** Up to two quick refreshers of shaky or due prerequisites (GET /revision/refreshers), only during a study session. */
export function Refreshers({ conceptId }: { conceptId: string }) {
  const r = useLoad(async () => {
    const { session } = await api.currentSession();
    return session ? api.refreshers({ concept_id: conceptId, session_id: session.id }) : null;
  }, [conceptId]);
  const list = r.data?.refreshers.slice(0, 2) ?? [];
  if (!list.length) return null;
  return (
    <section aria-label="Quick refreshers" className="mb-4 flex flex-col gap-2">
      {list.map((x) => (
        <div key={x.concept_id} className="rounded-2xl border-2 border-chip bg-page p-3">
          <p className="font-display text-xs font-bold tracking-[0.08em] text-brand uppercase">Quick refresher</p>
          <p className="mt-1 font-display text-[15px] font-semibold text-title">{x.name}</p>
          <p className="mt-1 font-body text-sm leading-5 text-title">{x.reason}</p>
          {x.body && <p className="mt-1 font-serif text-sm text-title">{x.body}</p>}
          <Link href={`/learn/concept/${x.concept_id}`} className="mt-1 inline-flex min-h-11 items-center font-body text-sm text-brand underline">Open {x.name}</Link>
        </div>
      ))}
    </section>
  );
}
