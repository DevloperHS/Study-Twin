"use client";
import Link from "next/link";
import { useState } from "react";
import { MainButton } from "@/components/MainButton";
import { QueryGate } from "@/components/QueryGate";
import { Screen } from "@/components/Screen";
import { useOnline } from "@/lib/online";
import { cleanQuery, resultHref, TYPE_LABEL, useSearch } from "@/lib/search";

function Results({ q }: { q: string }) {
  const search = useSearch(q);
  return (
    <QueryGate query={search} what="the search results">
      {(data) => (
        <div aria-live="polite">
          {data.notice ? (
            <p className="mb-3 mt-0 text-sm text-muted" data-testid="search-notice">
              {data.notice}
            </p>
          ) : null}
          {data.mode === "keyword_only" ? (
            <p className="mb-3 mt-0 text-sm text-muted" data-testid="search-mode">
              Matching the words you typed.
            </p>
          ) : null}
          {(data.results ?? []).length === 0 ? (
            <p className="m-0 border-t border-line pt-3" data-testid="search-empty">
              Nothing found for “{data.query}”. Try other words.
            </p>
          ) : (
            <ul className="m-0 list-none p-0" data-testid="search-results">
              {(data.results ?? []).map((r) => {
                const href = resultHref(r);
                const inner = (
                  <>
                    <span className="text-sm font-semibold">{TYPE_LABEL[r.type]}</span>
                    <span className="text-lg">{r.title}</span>
                    {r.snippet ? <span className="text-base text-muted">{r.snippet}</span> : null}
                    <span className="text-sm text-muted">{r.source}</span>
                  </>
                );
                const cls = "flex min-h-14 flex-col gap-1 border-t border-line py-3";
                return (
                  <li key={`${r.type}-${r.id}`} data-testid="search-result">
                    {href ? (
                      <Link href={href} className={cls}>
                        {inner}
                      </Link>
                    ) : (
                      <div className={cls}>{inner}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </QueryGate>
  );
}

export default function SearchPage() {
  const online = useOnline();
  const [text, setText] = useState("");
  const [asked, setAsked] = useState<string | null>(null);

  return (
    <Screen title="Search">
      <form
        id="search-form"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (online) setAsked(cleanQuery(text));
        }}
      >
        <label htmlFor="q" className="mb-2 block text-sm font-semibold">
          Search your notes, topics and mistakes
        </label>
        <input
          id="q"
          name="q"
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="mb-6 min-h-12 w-full rounded-lg border border-black px-3 text-base"
        />
      </form>

      {!online ? (
        <p role="status" className="m-0 mb-6 rounded-lg border border-line p-4" data-testid="search-offline">
          Search needs internet. You are offline. Your saved notes can still be read in Notes.
        </p>
      ) : null}
      {asked === null && text.trim().length > 0 && cleanQuery(text) === null ? (
        <p className="m-0 mb-6 text-sm text-muted">Type at least two characters.</p>
      ) : null}
      {online && asked ? <Results q={asked} /> : null}

      <MainButton type="submit" form="search-form" disabled={!online} note={!online ? "Search is off until you are back online." : undefined}>
        Search
      </MainButton>
    </Screen>
  );
}
