import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

const push = vi.fn();
const back = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, back }) }));

afterEach(() => {
  cleanup();
  push.mockReset();
  back.mockReset();
  sessionStorage.clear();
});

export { back as routerBack, push as routerPush };
