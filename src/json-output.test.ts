import { afterEach, describe, expect, it, vi } from "vitest";
import {
  emit_json,
  enable_json_mode,
  exit_with_json,
  is_json_mode,
  reset_json_mode_for_tests,
} from "./json-output";
import { build_commit_payload } from "./utils/json-payload";

const payload = () =>
  build_commit_payload({ version: "1.0.0", dry_run: false });

function capture_stdout(): string[] {
  const written: string[] = [];
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    written.push(String(chunk));
    return true;
  });
  return written;
}

describe("json mode", () => {
  afterEach(() => {
    reset_json_mode_for_tests();
    vi.restoreAllMocks();
  });

  it("is off until it is enabled", () => {
    expect(is_json_mode()).toBe(false);
  });

  it("writes exactly one document to stdout", () => {
    const stdout = capture_stdout();

    enable_json_mode();
    emit_json(payload());

    const document = stdout.join("");
    expect(document.endsWith("\n")).toBe(true);
    expect(JSON.parse(document)).toEqual(
      expect.objectContaining({
        schema_version: 1,
        tool: "better-commits",
        ok: true,
      }),
    );
  });

  it("emits nothing when json mode is off", () => {
    const stdout = capture_stdout();

    emit_json(payload());

    expect(stdout).toEqual([]);
  });

  it("exits with the requested code after emitting the document", () => {
    const stdout = capture_stdout();
    const exit = vi.spyOn(process, "exit").mockImplementation((code): never => {
      throw new Error(`exit ${code}`);
    });

    enable_json_mode();

    expect(() => exit_with_json(payload(), 1)).toThrow("exit 1");
    expect(exit).toHaveBeenCalledWith(1);
    expect(JSON.parse(stdout.join("")).ok).toBe(true);
  });
});
