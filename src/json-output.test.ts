import { Writable } from "node:stream";
import { Effect } from "effect";
import { parse } from "valibot";
import { describe, expect, it, vi } from "vitest";
import { parse_runtime_flags } from "./args";
import { parse_branch_runtime_flags } from "./branch-args";
import { format_branch_help } from "./branch-help";
import { command_program } from "./cli/command";
import { flush_output } from "./cli/output";
import { action_error } from "./errors";
import { format_help } from "./help";
import { fake_services, git_output } from "./test/fake-services";
import { failed_handoff } from "./utils/handoff";
import {
  build_branch_payload,
  build_commit_payload,
} from "./utils/json-payload";
import { BranchState } from "./valibot-state";
import { run_commit } from "./workflows/commit";

const metadata = { version: "1.0.0", dry_run: false };
const payload = (error?: string) =>
  build_commit_payload({ ...metadata, error });
const invocation = {
  cwd: Effect.succeed("/caller"),
  home: "/home",
  package_json: "/package.json",
};
const command = {
  name: " better-commits ",
  help: format_help,
  payload: build_commit_payload,
  run: run_commit,
};

function capture() {
  const writes: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _, done) {
      writes.push(chunk.toString());
      done();
    },
  });
  return { writes, stream };
}

describe("JSON output lifecycle", () => {
  it("writes one complete document and waits for its write callback", async () => {
    const writes: string[] = [];
    let release: (() => void) | undefined;
    const writer = new Writable({
      write(chunk: Buffer, _, done) {
        writes.push(chunk.toString());
        release = done;
      },
    });
    let settled = false;
    const execution = flush_output(
      { exit_code: 0, stdout: payload() },
      writer,
      capture().stream,
    ).then((code) => {
      settled = true;
      return code;
    });
    expect(writes).toEqual([`${JSON.stringify(payload(), null, 2)}\n`]);
    expect(settled).toBe(false);
    expect(release).toBeTypeOf("function");
    release?.();
    expect(await execution).toBe(0);
    expect(settled).toBe(true);
  });

  it("preserves a successfully written document's exit status when stderr is closed", async () => {
    const stdout = capture();
    const stderr = capture().stream;
    stderr.destroy();
    expect(
      await flush_output(
        { exit_code: 0, stdout: payload() },
        stdout.stream,
        stderr,
      ),
    ).toBe(0);
    expect(stdout.writes).toEqual([`${JSON.stringify(payload(), null, 2)}\n`]);
  });

  it("still fails the invocation if it cannot write the requested document", async () => {
    const stdout = capture().stream;
    stdout.destroy();
    expect(
      await flush_output(
        { exit_code: 0, stdout: payload() },
        stdout,
        capture().stream,
      ),
    ).toBe(1);
  });

  it("emits exactly one error document for an exception in setup", async () => {
    const fake = fake_services();
    fake.files.read_text.mockImplementation((path) =>
      path === invocation.package_json
        ? Effect.succeed('{"version":"1.0.0"}')
        : Effect.die(new Error("unreadable config")),
    );
    fake.files.exists.mockReturnValue(Effect.succeed(true));
    const flags = parse_runtime_flags(["--json", "--title=will-not-commit"]);
    const stdout = capture();
    const execution = fake.run(
      command_program(invocation, flags, flags.commit_state, command),
    );
    expect(stdout.writes).toHaveLength(0);
    const reply = await execution;
    expect(await flush_output(reply, stdout.stream, capture().stream)).toBe(1);
    expect(stdout.writes).toHaveLength(1);
    expect(JSON.parse(stdout.writes[0])).toEqual(payload("unreadable config"));
    expect(fake.git).not.toHaveBeenCalled();
  });

  it("does not change the exit status of a structured post-hook failure when flushing", async () => {
    const stdout = capture();
    const failure = payload("post hook failed");
    expect(
      await flush_output(
        { exit_code: 1, stdout: failure },
        stdout.stream,
        capture().stream,
      ),
    ).toBe(1);
    expect(stdout.writes).toHaveLength(1);
    expect(JSON.parse(stdout.writes[0])).toEqual(failure);
  });

  it("skips the working directory for --version and reports it as a startup failure otherwise", async () => {
    const fake = fake_services();
    fake.files.read_text.mockReturnValue(Effect.succeed('{"version":"1.0.0"}'));
    const error = "Could not determine the working directory: ENOENT";
    const read_cwd = vi.fn(() => Effect.fail(action_error(error)));
    const removed = { ...invocation, cwd: Effect.suspend(read_cwd) };
    const run = (args: string[]) => {
      const flags = parse_runtime_flags(["--json", ...args]);
      return fake.run(
        command_program(removed, flags, flags.commit_state, command),
      );
    };
    expect(await run(["--version"])).toEqual({
      exit_code: 0,
      stdout: payload(),
    });
    expect(read_cwd).not.toHaveBeenCalled();
    expect(await run(["--title=will-not-commit"])).toEqual({
      exit_code: 1,
      stdout: payload(error),
    });
    expect(read_cwd).toHaveBeenCalledOnce();
    expect(fake.git).not.toHaveBeenCalled();
    expect(fake.terminal.banner).not.toHaveBeenCalled();
  });

  it("rejects explicit interactive JSON mode before setting up the repo or starting prompts", async () => {
    const fake = fake_services();
    fake.files.read_text.mockReturnValue(Effect.succeed('{"version":"1.0.0"}'));
    const flags = parse_runtime_flags(["--json", "--interactive"]);
    const reply = await fake.run(
      command_program(invocation, flags, flags.commit_state, command),
    );
    expect(reply).toMatchObject({
      exit_code: 1,
      stdout: {
        ok: false,
        error: expect.stringContaining("Drop --interactive"),
      },
    });
    expect(fake.git).not.toHaveBeenCalled();
    expect(fake.terminal.banner).not.toHaveBeenCalled();
    expect(fake.terminal.text).not.toHaveBeenCalled();

    const version = parse_runtime_flags(["--json", "--version"]);
    expect(
      await fake.run(
        command_program(invocation, version, version.commit_state, command),
      ),
    ).toEqual({ exit_code: 0, stdout: payload() });
  });
});

describe("JSON handoff", () => {
  const next = failed_handoff("better-commits", "test handoff");
  const state = parse(BranchState, {});

  async function branch(args: string[], error?: string) {
    const fake = fake_services();
    fake.files.read_text.mockReturnValue(Effect.succeed('{"version":"1.0.0"}'));
    fake.git.mockReturnValue(Effect.succeed(git_output(0, "/caller\n")));
    const handoff = vi.fn(() => Effect.succeed(next));
    const flags = parse_branch_runtime_flags(args);
    const reply = await fake.run(
      command_program(invocation, flags, flags.branch_state, {
        name: " better-branch ",
        help: format_branch_help,
        payload: build_branch_payload,
        run: () =>
          Effect.succeed({
            state,
            result: { branch: "feat/topic" },
            error: error === undefined ? undefined : action_error(error),
          }),
        handoff,
      }),
    );
    return { reply, handoff };
  }

  it("adds the next command only after a successful JSON run", async () => {
    const { reply, handoff } = await branch(["--json"]);
    expect(reply).toMatchObject({
      exit_code: 0,
      stdout: { ok: true, result: { branch: "feat/topic" }, handoff: next },
    });
    expect(handoff).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ ok: true, handoff: null }),
      { cwd: "/caller", git_options: [] },
      invocation.home,
    );
  });

  it.each([
    ["dry run", ["--json", "--dry-run"], undefined],
    ["failure", ["--json"], "post-hook failed"],
    ["human run", ["--no-interactive"], undefined],
  ])("has no handoff for a %s", async (_name, args, error) => {
    const { reply, handoff } = await branch(args, error);
    if (reply.stdout) expect(reply.stdout).toMatchObject({ handoff: null });
    expect(handoff).not.toHaveBeenCalled();
  });
});
