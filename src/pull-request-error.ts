import { Schema } from "effect";

export class PullRequestError extends Schema.TaggedError<
  PullRequestError,
  { readonly brand: unique symbol }
>()("PullRequestError", {
  code: Schema.Literals([
    "INVALID_ARGUMENT",
    "INPUT_INVALID",
    "CONFIG_INVALID",
    "TEMPLATE_INVALID",
    "MISSING_VARIABLES",
    "GIT_ERROR",
    "INTERNAL_ERROR",
    "PROMPT_ERROR",
    "GH_FAILED",
    "GH_RESULT_UNKNOWN",
  ]),
  message: Schema.String,
}) {}

export function pr_error(code: PullRequestError["code"], message: string) {
  return new PullRequestError({ code, message });
}
