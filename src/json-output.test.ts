import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reject_interactive_json, run_json } from "./json-output";
import { build_commit_payload } from "./utils/json-payload";

const payload = (error?: string) =>
  build_commit_payload({ version: "1.0.0", dry_run: false, error });

let exit_code: typeof process.exitCode;
let writes: string[];

beforeEach(() => {
  exit_code = process.exitCode;
  writes = [];
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    writes.push(String(chunk));
    return true;
  });
});

afterEach(() => {
  process.exitCode = exit_code;
  vi.restoreAllMocks();
});

describe("run_json", () => {
  it("writes one complete document only after the operation settles", async () => {
    const exit = vi.spyOn(process, "exit");
    const execution = run_json(async () => {
      await Promise.resolve();
      expect(writes).toHaveLength(0);
      return payload();
    }, payload);

    expect(writes).toHaveLength(0);
    await execution;
    expect(writes).toEqual([`${JSON.stringify(payload(), null, 2)}\n`]);
    expect(process.exitCode).toBe(0);
    expect(exit).not.toHaveBeenCalled();
  });

  it("emits exactly one error document for an exception in setup", async () => {
    await run_json(async () => {
      throw new Error("unreadable config");
    }, payload);

    expect(writes).toHaveLength(1);
    expect(JSON.parse(writes[0])).toEqual(payload("unreadable config"));
    expect(process.exitCode).toBe(1);
  });

  it("derives a nonzero exit code from a structured failure without forcing exit", async () => {
    const exit = vi.spyOn(process, "exit");
    const failure = payload("post hook failed");
    await run_json(async () => failure, payload);
    expect(writes).toHaveLength(1);
    expect(JSON.parse(writes[0])).toEqual(failure);
    expect(process.exitCode).toBe(1);
    expect(exit).not.toHaveBeenCalled();
  });

  it("rejects explicit interactive mode before starting any prompts", () => {
    expect(() => reject_interactive_json(true)).toThrow("Drop --interactive");
    expect(() => reject_interactive_json(false)).not.toThrow();
  });
});
