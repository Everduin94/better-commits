/** Clack needs a synchronous hint. The workflow still asks Git to validate the assembled name. */
export function branch_component_error(
  name: string | undefined,
): string | undefined {
  if (!name) return;
  if (
    name === "HEAD" ||
    name.startsWith("-") ||
    name.endsWith(".") ||
    /[~^:?*[\\]/u.test(name) ||
    has_forbidden_ascii(name) ||
    name.includes("..") ||
    name.includes("@{") ||
    name
      .split("/")
      .some(
        (segment) =>
          !segment || segment.startsWith(".") || segment.endsWith(".lock"),
      )
  ) {
    return `'${name}' is not a valid branch name [git-check-ref-format]`;
  }
}

function has_forbidden_ascii(name: string): boolean {
  for (const char of name) {
    const code = char.charCodeAt(0);
    if (code <= 0x20 || code === 0x7f) return true;
  }
  return false;
}
