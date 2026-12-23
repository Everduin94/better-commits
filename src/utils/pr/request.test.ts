import { expect, it } from "vitest";
import { build_gh_argv, format_pr_preview, format_pr_rerun } from "./request";

const request = {
  title: "Don't expand $HOME",
  head: "fork:fix/topic",
  base: "release",
  draft: true,
  repo: "owner/repo",
};

it("builds literal argv and previews the same request", () => {
  expect(build_gh_argv(request)).toEqual([
    "gh",
    "pr",
    "create",
    "--title",
    "Don't expand $HOME",
    "--body-file",
    "-",
    "--head",
    "fork:fix/topic",
    "--base",
    "release",
    "--draft",
    "--repo",
    "owner/repo",
  ]);
  expect(
    format_pr_preview(request, "PULL_REQUEST_TEMPLATE/fix.md", "Body"),
  ).toBe(
    "Don't expand $HOME\nfork:fix/topic → release in owner/repo\nDraft: Yes\nTemplate: PULL_REQUEST_TEMPLATE/fix.md\n\nBody",
  );
  expect(
    build_gh_argv({ ...request, base: null, draft: false, repo: undefined }),
  ).not.toContain("--base");
});

it("quotes the retry command without shell expansion or bypassing confirmation", () => {
  expect(
    format_pr_rerun(
      request,
      "fix",
      "PULL_REQUEST_TEMPLATE/user's fix.md",
      new Map(),
    ),
  ).toBe(
    String.raw`better-pull-request --title='Don'\''t expand $HOME' --head='fork:fix/topic' --base='release' --repo='owner/repo' --type='fix' --template='PULL_REQUEST_TEMPLATE/user'\''s fix.md' --draft`,
  );
});
