export function clean_commit_title(title: string): string {
  const title_trimmed = title.trim();
  if (title_trimmed.endsWith(".")) {
    return title_trimmed.slice(0, -1).trim();
  }
  return title_trimmed;
}
