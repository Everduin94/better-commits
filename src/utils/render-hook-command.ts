import type { BranchData } from "../model";

const HOOK_TEMPLATE =
  /(?<!\{)\{\{(USER|TYPE|SCOPE|DESCRIPTION|TICKET|BRANCH-VERSION|CHECKOUT)\}\}(?!\})/g;

function hook_values(state: BranchData) {
  return {
    USER: state.user,
    TYPE: state.type,
    SCOPE: state.scope,
    DESCRIPTION: state.description,
    TICKET: state.ticket,
    "BRANCH-VERSION": state.version,
    CHECKOUT: state.checkout,
  };
}

type HookValues = ReturnType<typeof hook_values>;
export type HookTemplate = { template: string; values: HookValues };

export function branch_hook(template: string, state: BranchData): HookTemplate {
  return { template, values: hook_values(state) };
}

/** Display only. Executed hooks use references to environment data instead. */
export function render_hook_command(
  command: string,
  state: BranchData,
): string {
  const values = hook_values(state);
  return command.replace(
    HOOK_TEMPLATE,
    (_, token: keyof HookValues) =>
      `'${values[token].replaceAll("'", "'\\''")}'`,
  );
}

export function bind_hook_values(
  hook: HookTemplate,
  reference: (name: string) => string,
) {
  const env: Record<string, string> = {};
  const script = hook.template.replace(
    HOOK_TEMPLATE,
    (_, token: keyof HookValues) => {
      const name = `BETTER_COMMITS_HOOK_${token.replaceAll("-", "_")}`;
      env[name] = hook.values[token];
      return reference(name);
    },
  );
  return { script, env };
}
