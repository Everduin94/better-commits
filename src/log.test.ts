import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { USER_OUTPUT } from "./log";

const mocked = vi.hoisted(() => ({
  info: vi.fn(),
  success: vi.fn(),
  step: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  note: vi.fn(),
  intro: vi.fn(),
  outro: vi.fn(),
}));

vi.mock("@clack/prompts", () => ({
  log: {
    info: mocked.info,
    success: mocked.success,
    step: mocked.step,
    warn: mocked.warn,
    error: mocked.error,
  },
  note: mocked.note,
  intro: mocked.intro,
  outro: mocked.outro,
}));

const STDERR = { output: USER_OUTPUT };

describe("human output", () => {
  beforeEach(() => {
    Object.values(mocked).forEach((fn) => fn.mockReset());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("targets stderr, so stdout is free for the document", () => {
    expect(USER_OUTPUT).toBe(process.stderr);
  });

  it("hands clack stderr for every kind of line", async () => {
    const {
      log_error,
      log_info,
      log_intro,
      log_note,
      log_outro,
      log_step,
      log_success,
      log_warning,
    } = await import("./log");

    log_info("Committing changes...");
    log_success("Commit Complete");
    log_step("Reading from Repository Config");
    log_warning("branch exists");
    log_error("commit failed");
    log_note("feat(cli): add json", "Commit Preview", { format: (l) => l });
    log_intro(" better-commits ");
    log_outro("Cancelled");

    expect(mocked.info).toHaveBeenCalledWith("Committing changes...", STDERR);
    expect(mocked.success).toHaveBeenCalledWith("Commit Complete", STDERR);
    expect(mocked.step).toHaveBeenCalledWith(
      "Reading from Repository Config",
      STDERR,
    );
    expect(mocked.warn).toHaveBeenCalledWith("branch exists", STDERR);
    expect(mocked.error).toHaveBeenCalledWith("commit failed", STDERR);
    expect(mocked.note).toHaveBeenCalledWith(
      "feat(cli): add json",
      "Commit Preview",
      { format: expect.any(Function), ...STDERR },
    );
    expect(mocked.intro).toHaveBeenCalledWith(" better-commits ", STDERR);
    expect(mocked.outro).toHaveBeenCalledWith("Cancelled", STDERR);
  });

  it("clears the screen on stderr, and only in a terminal", async () => {
    const { clear_screen } = await import("./log");
    const written: string[] = [];
    vi.spyOn(USER_OUTPUT, "write").mockImplementation((chunk) => {
      written.push(String(chunk));
      return true;
    });
    const original_tty = USER_OUTPUT.isTTY;

    Object.defineProperty(USER_OUTPUT, "isTTY", {
      value: true,
      configurable: true,
    });
    clear_screen();
    expect(written).toEqual(["\u001b[2J\u001b[0;0H"]);

    written.length = 0;
    Object.defineProperty(USER_OUTPUT, "isTTY", {
      value: false,
      configurable: true,
    });
    clear_screen();
    expect(written).toEqual([]);

    Object.defineProperty(USER_OUTPUT, "isTTY", {
      value: original_tty,
      configurable: true,
    });
  });
});
