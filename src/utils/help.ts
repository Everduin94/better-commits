import color from "picocolors";
import type { ConfigData } from "../model";
import {
  infer_scope_from_branch,
  infer_ticket_from_branch,
  infer_type_from_branch,
} from "./infer";

export function to_definition_lines(
  definitions: Record<string, string>,
): string {
  const description_column = 26;
  const minimum_spacing = 2;
  return Object.entries(definitions)
    .map(([name, description]) => {
      const spaces = Math.max(
        minimum_spacing,
        description_column - name.length,
      );
      return ` ${name}${" ".repeat(spaces)}${description}`;
    })
    .join("\n");
}

export function format_branch_inference(
  config: ConfigData,
  branch: string,
): string {
  const type =
    infer_type_from_branch(branch, config.commit_type.options) || "Unknown";
  const ticket = config.check_ticket.infer_ticket
    ? infer_ticket_from_branch(branch, config.check_ticket) || "Unknown"
    : "Infer Disabled";
  const scope = config.commit_scope.infer_scope_from_branch
    ? infer_scope_from_branch(branch, config.commit_scope.options) || "Unknown"
    : "Infer Disabled";
  return `${branch || "(none)"}\n ${color.gray("Type")} ${color.blue(type)} ${color.gray("·")} ${color.gray("Scope")} ${color.cyan(scope)} ${color.gray("·")} ${color.gray("Ticket")} ${color.magenta(ticket)}`;
}
