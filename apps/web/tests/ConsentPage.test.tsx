import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ consent: vi.fn(), giveConsent: vi.fn(), setSubjects: vi.fn() }));
const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }));
vi.mock("@/src/lib/api", async (orig) => {
  const real = await orig<typeof import("@/src/lib/api")>();
  return { ...real, api: m };
});
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/consent" }));

import ConsentPage from "@/app/consent/page";

const policy = { version: "v1", data_kept: [{ item: "Your settings", why: "So the app works." }], ai_notice: "AI note", rights_notice: "Rights" };

beforeEach(() => {
  vi.clearAllMocks();
  m.setSubjects.mockResolvedValue({ subjects: ["Physics"] });
});

describe("Consent screen", () => {
  it("never shows the policy to a student who already agreed: blank, then Home", async () => {
    m.consent.mockResolvedValue({ consented: true, policy });
    render(<ConsentPage />);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/home"));
    expect(screen.queryByText("Before you start")).toBeNull();
    expect(screen.queryByText("Your settings")).toBeNull();
    expect(screen.queryByRole("button", { name: "I agree" })).toBeNull();
  });

  it("shows nothing while checking", () => {
    m.consent.mockReturnValue(new Promise(() => {}));
    render(<ConsentPage />);
    expect(screen.queryByText("Before you start")).toBeNull();
  });

  it("still asks a student who has not agreed yet", async () => {
    m.consent.mockResolvedValue({ consented: false, policy });
    render(<ConsentPage />);
    expect(await screen.findByText("Before you start")).toBeInTheDocument();
    expect(screen.getByText("Your settings")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "I agree" })).toBeInTheDocument();
    expect(nav.replace).not.toHaveBeenCalled();
  });
});
