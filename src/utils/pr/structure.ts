import type { markdown_lines } from "./markdown";
import type { FieldPlacement, PrField, TemplateEdit } from "./template";

const HEADING = /^ {0,3}#{1,6}[ \t]+(.+?)\s*$/;
const THEMATIC = /^ {0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const BOLD_LABEL = /^ {0,3}\*\*(.+?):\*\*[ \t]*$/;
const CHECKBOX = /^((?:[-*+]|\d{1,9}[.)])[ \t]+\[)([ xX])\][ \t]+(\S.*)$/;
const TICKET_STUB =
  /^( {0,3}(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)?)(\*\*[^*:]+:\*\*|\*\*[^*:]+\*\*:|[\w -]+:)[ \t]+([A-Z][A-Z0-9]*)-\?\?\?[ \t]*$/i;

type Lines = ReturnType<typeof markdown_lines>;

export function infer_structure(
  source: string,
  lines: Lines,
  ticket: string | null,
  body: string | null,
) {
  const fields: FieldPlacement[] = [];
  const edits: TemplateEdit[] = [];
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  const issue = /^#?(([a-z][a-z0-9]*)-\d+)$/i.exec(ticket ?? "");
  let heading = "";
  let last_content = "";
  let checklist_end = 0;
  let default_body = body?.trim() ? body : null;
  for (const [index, line] of lines.entries()) {
    if (index < checklist_end) continue;
    const name = HEADING.exec(line.visible)?.[1];
    if (name) {
      heading = name.replace(/[ \t]+#+$/, "");
      const end = section_end(lines, index + 1);
      if (end !== null) {
        const at = lines[end]?.start ?? source.length;
        const field: PrField = {
          ...field_info("section", heading),
          kind: "text",
          value: default_body,
          source: default_body ? "body" : null,
        };
        default_body = null;
        fields.push({ field, at: line.start });
        edits.push({
          start: at,
          end: at,
          render() {
            if (!field.value?.trim()) return "";
            const before = source.slice(0, at);
            let separation = eol.repeat(2);
            if (/\r?\n[ \t]*\r?\n$/.test(before)) separation = "";
            else if (before.endsWith("\n")) separation = eol;
            return `${separation}${field.value}${eol}${end < lines.length ? eol : ""}`;
          },
        });
      }
    }

    const group = BOLD_LABEL.exec(last_content)?.[1] || heading;
    if (group && CHECKBOX.test(line.visible)) {
      const listed = read_checklist(lines, index, group);
      checklist_end = listed.end;
      fields.push({ field: listed.field, at: line.start });
      edits.push(...listed.edits);
    }
    if (line.opaque || line.visible.trim()) last_content = line.visible;

    if (!issue) continue;
    const stub = TICKET_STUB.exec(line.visible);
    if (
      !stub ||
      !/\b(?:jira|issues?|tickets?)\b/i.test(stub[2]) ||
      stub[3].toLowerCase() !== issue[2].toLowerCase()
    )
      continue;
    const start = line.start + stub[0].lastIndexOf(`${stub[3]}-???`);
    edits.push({
      start,
      end: start + stub[3].length + 4,
      render: () => issue[1],
    });
  }
  return { fields, edits };
}

function field_info(prefix: "section" | "check", label: string) {
  const slug =
    label
      .toLowerCase()
      .match(/[a-z0-9]+/g)
      ?.join("-") || "field";
  const name = `${prefix}-${slug}`;
  return { name, flag: `--${name}`, label, required: false as const };
}

// Stop at prose or code. Only a complete guidance comment makes a text field.
function section_end(lines: Lines, start: number) {
  let index = start;
  let has_comment = false;
  while (
    index < lines.length &&
    !lines[index].opaque &&
    !lines[index].visible.trim()
  ) {
    has_comment ||= lines[index].comment;
    index++;
  }
  if (!has_comment || lines[index - 1]?.comment_open) return null;
  if (index === lines.length) return index;
  const next = lines[index].visible;
  return HEADING.test(next) || THEMATIC.test(next) ? index : null;
}

function read_checklist(lines: Lines, start: number, label: string) {
  const field: Extract<PrField, { kind: "multiselect" }> = {
    ...field_info("check", label),
    kind: "multiselect",
    choices: [],
    source: "template",
    value: [],
  };
  const edits: TemplateEdit[] = [];
  let index = start;
  let indent = 0;
  let nested = false;
  for (; index < lines.length; index++) {
    const item = CHECKBOX.exec(lines[index].visible);
    if (!item) {
      const text = lines[index].raw;
      if (text.trim() && is_indented(text, indent)) {
        nested = true;
        continue;
      }
      if (!text.trim()) {
        let next = index + 1;
        while (next < lines.length && !lines[next].raw.trim()) next++;
        if (
          nested ||
          (next < lines.length && is_indented(lines[next].raw, indent))
        ) {
          index = next - 1;
          continue;
        }
      }
      break;
    }
    nested = false;
    indent = item[1].length - 1;
    const original = item[2];
    const choice = item[3].trimEnd();
    const at = lines[index].start + item[1].length;
    field.choices.push(choice);
    if (original !== " ") field.value.push(choice);
    edits.push({
      start: at,
      end: at + 1,
      render() {
        if (field.source === "template") return original;
        if (!field.value.includes(choice)) return " ";
        return original === " " ? "x" : original;
      },
    });
  }
  return { field, edits, end: index };
}

function is_indented(text: string, indent: number) {
  const padding = /^[ \t]+/.exec(text)?.[0];
  return (
    padding !== undefined && padding.replaceAll("\t", "    ").length >= indent
  );
}
