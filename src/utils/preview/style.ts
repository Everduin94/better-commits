import type { Colors } from "picocolors/types";

/** Every part of a commit message that a style can paint. */
type CommitRole =
  | "type"
  | "scope"
  | "ticket"
  | "bang"
  | "title"
  | "body"
  | "breaking_title"
  | "breaking_body"
  | "deprecated_title"
  | "deprecated_body"
  | "footer"
  | "closes"
  | "trailer";

type Paint = (text: string) => string;

/**
 * How each part of a commit message looks. A style wraps text, it never
 * changes the text or its order: with the plain style the result is the
 * message Git gets.
 */
export type CommitStyle = Readonly<Record<CommitRole, Paint>>;

const keep: Paint = (text) => text;

export const PLAIN_STYLE: CommitStyle = {
  type: keep,
  scope: keep,
  ticket: keep,
  bang: keep,
  title: keep,
  body: keep,
  breaking_title: keep,
  breaking_body: keep,
  deprecated_title: keep,
  deprecated_body: keep,
  footer: keep,
  closes: keep,
  trailer: keep,
};

/** The colors of the interactive Commit Preview. */
export function preview_style(colors: Colors): CommitStyle {
  return {
    type: colors.blue,
    scope: colors.cyan,
    ticket: colors.magenta,
    bang: colors.red,
    title: colors.reset,
    body: colors.reset,
    breaking_title: colors.red,
    breaking_body: colors.red,
    deprecated_title: colors.yellow,
    deprecated_body: colors.yellow,
    footer: colors.reset,
    closes: colors.reset,
    trailer: colors.dim,
  };
}
