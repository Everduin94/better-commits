import { describe, expect, it } from "vitest";
import { select_template, sort_templates, template_entry } from "./selection";

const templates = sort_templates([
  ...template_entry("feat.md", ".github/PULL_REQUEST_TEMPLATE/", 0, false),
  ...template_entry("Feat.md", ".github/PULL_REQUEST_TEMPLATE/", 0, false),
  ...template_entry("feat.TXT", ".github/PULL_REQUEST_TEMPLATE/", 0, false),
  ...template_entry("Feat.md", "PULL_REQUEST_TEMPLATE/", 1, false),
  ...template_entry(
    "documentation.md",
    "docs/PULL_REQUEST_TEMPLATE/",
    2,
    false,
  ),
  ...template_entry("Pull_Request_Template.TXT", ".github/", 0, true),
  ...template_entry("pull_request_template.md", "", 1, true),
]);

describe("template selection", () => {
  it("sorts by location, extension, folded path, and then raw path", () => {
    expect(templates.map(({ path }) => path)).toEqual([
      ".github/PULL_REQUEST_TEMPLATE/Feat.md",
      ".github/PULL_REQUEST_TEMPLATE/feat.md",
      ".github/Pull_Request_Template.TXT",
      ".github/PULL_REQUEST_TEMPLATE/feat.TXT",
      "pull_request_template.md",
      "PULL_REQUEST_TEMPLATE/Feat.md",
      "docs/PULL_REQUEST_TEMPLATE/documentation.md",
    ]);
  });

  it("prefers explicit then configured paths over a type match", () => {
    const mapping = { feat: "pull_request_template.md" };
    expect(
      select_template(templates, "feat", mapping, templates[1].path),
    ).toEqual({ path: templates[1].path, source: "flag" });
    expect(select_template(templates, "feat", mapping)).toEqual({
      path: mapping.feat,
      source: "config",
    });
    expect(select_template(templates, "feat", {})).toEqual({
      path: templates[0].path,
      source: "type",
    });
  });

  it("tries aliases before falling back to a single default or no file", () => {
    expect(select_template(templates, "docs", {})).toEqual({
      path: templates[6].path,
      source: "alias",
    });
    expect(select_template(templates, "feature", {})).toEqual({
      path: templates[0].path,
      source: "alias",
    });
    expect(select_template(templates, "chore", {})).toEqual({
      path: templates[2].path,
      source: "default",
    });
    expect(select_template([], null, {})).toEqual({
      path: null,
      source: "none",
    });
  });

  it("does not silently fall back when an explicit or mapped path is missing", () => {
    const error = expect.stringContaining(
      "Template not found: gone.md. Use one of: .github/PULL_REQUEST_TEMPLATE/Feat.md",
    );
    expect(select_template(templates, "feat", {}, "gone.md")).toEqual({
      error,
    });
    expect(select_template(templates, "feat", { feat: "gone.md" })).toEqual({
      error,
    });
  });
});
