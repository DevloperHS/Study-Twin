"use client";
// Renders a lesson block of kind "interactive": a widget by id, with params checked against its schema first.
// Falls back to the static steps and description when: the params are invalid, the widget fails to load (offline before it was
// opened), or Reduce motion is on (the student can still open the widget, without autoplay).
import { useQuery } from "@tanstack/react-query";
import { Suspense, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { apiFetch } from "@/lib/api";
import { useReducedMotion } from "./motion";
import { DEFAULT_PLAN, mergeParams, parsePlan, type Plan } from "./plan";
import { WIDGET_LOADERS } from "./registry";
import { createReporter } from "./report";
import { isWidgetId, WIDGET_SCHEMAS } from "./schemas";
import type { InteractiveBlockData, WidgetProps } from "./types";
import { validate } from "./validate";
import { Btn } from "./ui";

type Props = {
  block: InteractiveBlockData;
  /** Given by a caller that already has it (the gallery). Otherwise the plan is fetched from the API. */
  plan?: Plan;
  /** Optional data for widgets that draw API data (the concept map). */
  data?: unknown;
};

function StaticFallback({ block, note, onOpen }: { block: InteractiveBlockData; note?: string; onOpen?: () => void }) {
  return (
    <div data-testid="static-fallback" className="rounded-xl border border-line p-3">
      {note ? <p className="m-0 mb-2 text-sm" role="status">{note}</p> : null}
      <p className="m-0 text-sm">{block.description}</p>
      <ol className="my-2 list-decimal pl-6 text-sm" data-testid="fallback-steps">
        {block.fallback.steps.map((s, i) => (
          <li key={i} className="py-0.5">{s}</li>
        ))}
      </ol>
      {onOpen ? <Btn testId="open-interactive" onClick={onOpen}>Open the interactive version</Btn> : null}
    </div>
  );
}

export function InteractiveBlock({ block, plan: given, data }: Props) {
  const reduced = useReducedMotion();
  const [opened, setOpened] = useState(false);
  const [failed, setFailed] = useState(false);
  const [near, setNear] = useState(typeof IntersectionObserver === "undefined");
  const [Comp, setComp] = useState<ComponentType<WidgetProps<never>> | null>(null);
  const [why, setWhy] = useState(false);
  const holder = useRef<HTMLElement>(null);

  const checked = useMemo(() => {
    if (!isWidgetId(block.widget)) return { ok: false as const };
    return { ok: validate(WIDGET_SCHEMAS[block.widget], block.params).ok, id: block.widget };
  }, [block.widget, block.params]);

  const planQuery = useQuery({
    queryKey: ["visual-plan", block.id],
    queryFn: async () => parsePlan(await apiFetch(`/api/v1/visuals/blocks/${encodeURIComponent(block.id)}/plan`)),
    enabled: !given && checked.ok,
    retry: false,
    staleTime: 60_000,
  });
  const rawPlan = given ?? planQuery.data ?? DEFAULT_PLAN;
  // The plan's starting case is merged over the block's parameters and checked against the schema again; if it does not fit, it is ignored.
  const { params, plan } = useMemo(() => {
    if (!checked.ok || !("id" in checked) || !rawPlan.overrides) return { params: block.params, plan: { ...rawPlan, overrides: null } };
    const merged = mergeParams(block.params, rawPlan.overrides);
    return validate(WIDGET_SCHEMAS[checked.id], merged).ok ? { params: merged, plan: rawPlan } : { params: block.params, plan: { ...rawPlan, overrides: null } };
  }, [checked, rawPlan, block.params]);
  const planReady = Boolean(given) || !planQuery.isPending;

  const reporter = useMemo(() => createReporter(block.widget, block.id), [block.widget, block.id]);
  useEffect(() => () => reporter.dispose(), [reporter]);

  useEffect(() => {
    const el = holder.current;
    if (!el || near) return;
    const obs = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && (setNear(true), obs.disconnect()), { rootMargin: "300px" });
    obs.observe(el);
    return () => obs.disconnect();
  }, [near]);

  const wantWidget = checked.ok && near && (!reduced || opened);
  useEffect(() => {
    if (!wantWidget || !checked.ok || !("id" in checked) || Comp || failed) return;
    let dead = false;
    WIDGET_LOADERS[checked.id]()
      .then((m) => !dead && setComp(() => m.default))
      .catch(() => !dead && setFailed(true));
    return () => {
      dead = true;
    };
  }, [wantWidget, checked, Comp, failed]);

  let body;
  if (!checked.ok) body = <StaticFallback block={block} note="This interactive could not be shown. Here is the same idea in steps." />;
  else if (failed) body = <StaticFallback block={block} note="The interactive version could not load. Here is the same idea in steps." />;
  else if (reduced && !opened) body = <StaticFallback block={block} note="Reduce motion is on, so the animation is off. Here are the steps." onOpen={() => setOpened(true)} />;
  else if (!Comp || !planReady) body = <p role="status" className="m-0 min-h-80 rounded-xl border border-line p-3 text-sm" data-testid="widget-loading">Loading the interactive…</p>;
  else {
    const W = Comp;
    body = (
      <Suspense fallback={<p role="status" className="text-sm">Loading…</p>}>
        <W params={params as never} plan={plan} reducedMotion={reduced} onInteract={reporter.report} description={block.description} data={data} />
      </Suspense>
    );
  }

  return (
    <figure ref={holder} className="m-0" data-testid="interactive-block" data-widget={block.widget} data-mode={body.type === StaticFallback ? "static" : "widget"}>
      {body}
      <figcaption className="mt-2 text-sm" data-testid="interactive-caption">{block.caption}</figcaption>
      {plan.reason && checked.ok ? (
        <div className="mt-1">
          <Btn pressed={why} onClick={() => setWhy((w) => !w)} testId="why-version">Why am I seeing this version?</Btn>
          {why ? <p className="m-0 mt-1 text-sm" data-testid="plan-reason">{plan.reason}</p> : null}
        </div>
      ) : null}
    </figure>
  );
}

export default InteractiveBlock;
