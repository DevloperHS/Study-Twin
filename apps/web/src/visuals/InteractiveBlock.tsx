"use client";
// Renders a lesson block of kind "interactive": a widget by id, with its params checked against the widget's
// schema first. Shows the static steps instead when the params do not fit, the widget cannot load, or Reduce
// motion is on (the student can still open the widget, without autoplay).
import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { api } from "@/src/lib/api";
import { useLoad } from "@/src/lib/useLoad";
import { useReducedMotion } from "./motion";
import { DEFAULT_PLAN, mergeParams, parsePlan, type Plan } from "./plan";
import { WIDGET_LOADERS } from "./registry";
import { createReporter } from "./report";
import { isWidgetId, WIDGET_SCHEMAS, type WidgetId } from "./schemas";
import type { InteractiveBlockData, WidgetProps } from "./types";
import { Btn } from "./ui";
import { validate } from "./validate";

type Props = {
  block: InteractiveBlockData;
  /** Given by a caller that already has it (the samples page). Otherwise GET /visuals/blocks/{id}/plan. */
  plan?: Plan;
  /** Optional data for widgets that draw API data (the concept map samples). */
  data?: unknown;
};

/** Which widget to load, or null when the block names an unknown widget or its params break the schema. */
export function checkBlock(block: Pick<InteractiveBlockData, "widget" | "params">): WidgetId | null {
  if (!isWidgetId(block.widget)) return null;
  return validate(WIDGET_SCHEMAS[block.widget], block.params).ok ? block.widget : null;
}

/** The plan's start case merged over the params, kept only if the result still fits the schema. */
export function planParams(id: WidgetId, params: unknown, plan: Plan): { params: unknown; plan: Plan } {
  if (!plan.overrides) return { params, plan };
  const merged = mergeParams(params, plan.overrides);
  return validate(WIDGET_SCHEMAS[id], merged).ok ? { params: merged, plan } : { params, plan: { ...plan, overrides: null } };
}

function StaticFallback({ block, note, onOpen }: { block: InteractiveBlockData; note?: string; onOpen?: () => void }) {
  return (
    <div data-testid="static-fallback" className="rounded-3xl border-2 border-chip bg-white p-3">
      {note && (
        <p role="status" className="mb-2 font-body text-sm text-title">
          {note}
        </p>
      )}
      <p className="font-body text-sm leading-5 text-muted">{block.description}</p>
      <ol className="my-2 list-decimal pl-6 font-body text-sm leading-5 text-title" data-testid="fallback-steps">
        {block.fallback.steps.map((s, i) => (
          <li key={i} className="py-0.5">
            {s}
          </li>
        ))}
      </ol>
      {onOpen && (
        <Btn testId="open-interactive" onClick={onOpen}>
          Open the interactive version
        </Btn>
      )}
    </div>
  );
}

export function InteractiveBlock({ block, plan: given, data }: Props) {
  const reduced = useReducedMotion();
  const [opened, setOpened] = useState(false);
  const [failed, setFailed] = useState(false);
  const [near, setNear] = useState(() => typeof IntersectionObserver === "undefined");
  const [Comp, setComp] = useState<ComponentType<WidgetProps<never>> | null>(null);
  const [why, setWhy] = useState(false);
  const holder = useRef<HTMLElement>(null);
  const id = useMemo(() => checkBlock(block), [block]);

  // How it should play for this student: chosen by code on the server from the learner model.
  const planLoad = useLoad(() => (given || !id ? Promise.resolve(null) : api.visualPlan(block.id).then(parsePlan)), [block.id, !!given, id]);
  const planReady = !!given || !id || !planLoad.loading;
  const { params, plan } = useMemo(() => {
    const p = given ?? planLoad.data ?? DEFAULT_PLAN; // no plan (offline, error): the standard version
    return id ? planParams(id, block.params, p) : { params: block.params, plan: p };
  }, [id, given, planLoad.data, block.params]);

  const reporter = useMemo(() => createReporter(block.widget, block.id, block.conceptId), [block.widget, block.id, block.conceptId]);
  useEffect(() => () => reporter.dispose(), [reporter]);

  useEffect(() => {
    const el = holder.current;
    if (!el || near) return;
    const obs = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) {
        setNear(true);
        obs.disconnect();
      }
    }, { rootMargin: "300px" });
    obs.observe(el);
    return () => obs.disconnect();
  }, [near]);

  const want = !!id && near && (!reduced || opened);
  useEffect(() => {
    if (!want || !id || Comp || failed) return;
    let dead = false;
    WIDGET_LOADERS[id]()
      .then((m) => !dead && setComp(() => m.default))
      .catch(() => !dead && setFailed(true));
    return () => {
      dead = true;
    };
  }, [want, id, Comp, failed]);

  let body;
  let mode = "static";
  if (!id) body = <StaticFallback block={block} note="This interactive could not be shown. Here is the same idea in steps." />;
  else if (failed) body = <StaticFallback block={block} note="The interactive version could not load. Here is the same idea in steps." />;
  else if (reduced && !opened) body = <StaticFallback block={block} note="Reduce motion is on, so the animation is off. Here are the steps." onOpen={() => setOpened(true)} />;
  else if (!Comp || !planReady)
    body = (
      <p role="status" className="min-h-40 rounded-3xl border-2 border-chip p-3 font-body text-sm text-muted" data-testid="widget-loading">
        Loading the interactive…
      </p>
    );
  else {
    const W = Comp;
    mode = "widget";
    body = <W params={params as never} plan={plan} reducedMotion={reduced} onInteract={reporter.report} description={block.description} data={data} />;
  }

  return (
    <figure ref={holder} className="m-0" data-testid="interactive-block" data-widget={block.widget} data-mode={mode}>
      {body}
      <figcaption className="mt-2 font-body text-sm text-title" data-testid="interactive-caption">
        {block.caption}
      </figcaption>
      {plan.reason && id && (
        <div className="mt-1">
          <button
            type="button"
            aria-expanded={why}
            onClick={() => setWhy((w) => !w)}
            className="press min-h-11 cursor-pointer border-0 bg-transparent p-0 font-body text-sm text-brand underline"
            data-testid="why-version"
          >
            Why this version?
          </button>
          {why && (
            <p className="font-body text-sm text-muted" data-testid="plan-reason">
              {plan.reason}
            </p>
          )}
        </div>
      )}
    </figure>
  );
}

export default InteractiveBlock;
