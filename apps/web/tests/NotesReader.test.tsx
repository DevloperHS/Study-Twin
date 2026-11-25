import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BAR_HIDE_MS, NotesReader, TOP_ZONE_PX } from "@/components/NotesReader";

const props = {
  title: "Magnetism",
  meta: "NCERT Class 12 · Magnetism and Matter",
  src: "/notes/magnetism/index.html",
  backHref: "/subjects/physics",
  backLabel: "Physics",
};

const focusSwitch = () => screen.getByRole("switch", { name: "Focus mode" });
const bar = () => screen.queryByRole("region", { name: "Focus mode on", hidden: true });
const barIsShown = () => !bar()!.className.includes("invisible");
const flush = () => act(async () => {});

let requestFullscreen: ReturnType<typeof vi.fn>;
let wakeRequest: ReturnType<typeof vi.fn>;
let wakeRelease: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  requestFullscreen = vi.fn().mockResolvedValue(undefined);
  HTMLElement.prototype.requestFullscreen = requestFullscreen as unknown as HTMLElement["requestFullscreen"];
  wakeRelease = vi.fn().mockResolvedValue(undefined);
  wakeRequest = vi.fn().mockResolvedValue({ release: wakeRelease });
  Object.defineProperty(navigator, "wakeLock", { value: { request: wakeRequest }, configurable: true });
});

afterEach(() => {
  vi.useRealTimers();
  // @ts-expect-error test clean-up
  delete HTMLElement.prototype.requestFullscreen;
  // @ts-expect-error test clean-up
  delete navigator.wakeLock;
});

describe("NotesReader", () => {
  it("shows the notes inside the app with a back link and Focus mode off", () => {
    render(<NotesReader {...props} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Magnetism");
    expect(screen.getByTitle("Magnetism notes")).toHaveAttribute("src", "/notes/magnetism/index.html");
    expect(screen.getByRole("link", { name: "Physics" })).toHaveAttribute("href", "/subjects/physics");
    expect(focusSwitch()).toHaveAttribute("aria-checked", "false");
    expect(bar()).toBeNull();
  });

  it("turns on full screen and keeps the screen awake", async () => {
    render(<NotesReader {...props} />);
    fireEvent.click(focusSwitch());
    await flush();
    expect(focusSwitch()).toHaveAttribute("aria-checked", "true");
    expect(requestFullscreen).toHaveBeenCalledTimes(1);
    expect(wakeRequest).toHaveBeenCalledWith("screen");
    // The page header (back link, title) is gone while focused.
    expect(screen.queryByRole("link", { name: "Physics" })).toBeNull();
    expect(screen.getByTitle("Magnetism notes")).toBeInTheDocument();
  });

  it("says plainly that it cannot lock the phone", async () => {
    render(<NotesReader {...props} />);
    fireEvent.click(focusSwitch());
    await flush();
    expect(bar()).toHaveTextContent("can't lock your phone or block other apps");
  });

  it("hides the focus bar after 2 seconds", async () => {
    render(<NotesReader {...props} />);
    fireEvent.click(focusSwitch());
    await flush();
    expect(BAR_HIDE_MS).toBe(2000);
    expect(barIsShown()).toBe(true);
    act(() => vi.advanceTimersByTime(BAR_HIDE_MS - 1));
    expect(barIsShown()).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(barIsShown()).toBe(false);
  });

  it("brings the bar back on a tap near the top, not lower down", async () => {
    render(<NotesReader {...props} />);
    fireEvent.click(focusSwitch());
    await flush();
    act(() => vi.advanceTimersByTime(BAR_HIDE_MS));
    expect(barIsShown()).toBe(false);

    fireEvent.pointerDown(window, { clientY: TOP_ZONE_PX + 100 });
    expect(barIsShown()).toBe(false);

    fireEvent.pointerDown(window, { clientY: 10 });
    expect(barIsShown()).toBe(true);
    act(() => vi.advanceTimersByTime(BAR_HIDE_MS));
    expect(barIsShown()).toBe(false);
  });

  it("brings the bar back on any key, for keyboard users", async () => {
    render(<NotesReader {...props} />);
    fireEvent.click(focusSwitch());
    await flush();
    act(() => vi.advanceTimersByTime(BAR_HIDE_MS));
    fireEvent.keyDown(window, { key: "Tab" });
    expect(barIsShown()).toBe(true);
  });

  it("keeps the bar while the switch in it has keyboard focus", async () => {
    render(<NotesReader {...props} />);
    fireEvent.click(focusSwitch());
    await flush();
    focusSwitch().focus();
    act(() => vi.advanceTimersByTime(BAR_HIDE_MS * 3));
    expect(barIsShown()).toBe(true);
  });

  it("stays on until the student turns it off", async () => {
    render(<NotesReader {...props} />);
    fireEvent.click(focusSwitch());
    await flush();
    // Leaving browser full screen (back gesture, Esc) does not end focus mode; it shows the bar.
    act(() => vi.advanceTimersByTime(BAR_HIDE_MS));
    fireEvent(document, new Event("fullscreenchange"));
    expect(barIsShown()).toBe(true);
    expect(focusSwitch()).toHaveAttribute("aria-checked", "true");

    fireEvent.click(focusSwitch());
    await flush();
    expect(focusSwitch()).toHaveAttribute("aria-checked", "false");
    expect(wakeRelease).toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Physics" })).toBeInTheDocument();
  });

  it("still works where the browser has no full screen or wake lock (iPhone)", async () => {
    // @ts-expect-error simulate a browser without the API
    delete HTMLElement.prototype.requestFullscreen;
    // @ts-expect-error simulate a browser without the API
    delete navigator.wakeLock;
    render(<NotesReader {...props} />);
    fireEvent.click(focusSwitch());
    await flush();
    expect(focusSwitch()).toHaveAttribute("aria-checked", "true");
    expect(barIsShown()).toBe(true);
  });
});
