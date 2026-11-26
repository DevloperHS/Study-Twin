"use client";
// The lesson reader imports this file. The real block (and every widget) is loaded on demand, so none of it is in the first-screen bundle.
import dynamic from "next/dynamic";
import type { InteractiveBlockData } from "./types";

const Block = dynamic(() => import("./InteractiveBlock"), {
  ssr: false,
  loading: () => <p role="status" className="m-0 text-sm">Loading the interactive…</p>,
});

export function LazyInteractiveBlock({ block }: { block: InteractiveBlockData }) {
  return <Block block={block} />;
}
