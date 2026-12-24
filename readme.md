<h3 align="center">

![bc-gradient](https://github.com/Everduin94/better-commits/assets/14320878/2f94e6ea-a40f-4f3e-b0b2-5cc7d83a9a7d)

[![better commits is enabled](https://img.shields.io/badge/better--commits-enabled?style=for-the-badge&logo=git&color=a6e3a1&logoColor=D9E0EE&labelColor=302D41)](https://github.com/Everduin94/better-commits)
[![downloads](https://img.shields.io/npm/dt/better-commits.svg?style=for-the-badge&logo=npm&color=74c7ec&logoColor=D9E0EE&labelColor=302D41)](https://npmx.dev/package/better-commits)
[![discord](https://img.shields.io/badge/discord-join--discord?style=for-the-badge&logo=discord&color=cba6f7&logoColor=D9E0EE&labelColor=302D41)](https://discord.gg/grHVnZwYup)

</h3>

<p align="center">
A CLI for writing better commits, following the conventional commits specification.
</p>

<video src="https://github.com/Everduin94/better-commits/assets/14320878/8fb15d46-17c4-4e5d-80d9-79abe0a2a00a"></video>

## ✨ Features

- Generate conventional commits through a series of prompts
- Highly configurable with sane defaults
- Infers ticket, commit scope, and commit-type from branch for consistent & fast commits
- Consistent branch / worktree creation with flexible workflow hooks via `better-branch`
- Interactive git status/add on commit
- Preview commit messages in color
- Support for git emojis per commit-type
- Configure globally or per repository
- Config validation and error messaging
- Scriptable and works with agents via CLI flags
- [Lightweight](https://bundlejs.com/?q=better-commits&treeshake=%5B*%5D) (34kb)

As a side-effect of formatting messages

- Auto populate PR title / body
- Automate semantic releases
- Automate changelogs
- Automatically link & close related tickets / issues

## 📦 Installation

> Requires Node.js 20 or newer.

```sh
npm install -g better-commits
```

## 🚀 Usage

To run the CLI in your terminal:

```sh
better-commits # Create a new commit
better-branch # Create a new branch / worktree
better-pull-request # Open a PR with the template for your commit type
```

`better-commits` will prompt a series of questions. These prompts will build a commit message, which you can preview, before confirming the commit. - To better understand these prompts and their intention, read [Conventional Commits Summary](https://www.conventionalcommits.org/en/v1.0.0-beta.4/#summary)

Some of the values in these prompts will be inferred by your branch name and auto populated. You can adjust this in your `.better-commits.jsonc` (or `.better-commits.json`) configuration file.

For documentation on passing commit values to `better-commits` via the CLI, see [CLI Flags](#cli-flags).

> [!TIP]
> The `--no-interactive` flag, allows automated workflows or AI agents like OpenCode and Claude Code, to use better-commits to generate consistent commit messages using less tokens.
>
> Run `better-commits --help`, `better-branch --help` or `better-pull-request --help` for more information.

## ⚙️ Configuration

### Global

Your first time running `better-commits`, a default config will be generated in your `$HOME` directory, named `.better-commits.jsonc` (formerly `.better-commits.json`)

- This config will be used if a repository-specific config cannot be found.

### Repository

To create a **repository-specific config**, navigate to the root of your project.

- Run `better-commits-init`
- This will create a default config named `.better-commits.jsonc`
- Properties such as `confirm_with_editor` and `overrides` will prefer the global config

### 💫 Properties

> [!NOTE]<br>
> All properties are optional and can be removed from the config. They will be replaced by the default at run-time.
>
> - See `.better-commits.json` in this repository as an example

```jsonc
{
  // Run interactive `git status` before composing a commit
  "check_status": true,
  "check_status_autocomplete": true,

  /* COMMIT FIELDS */
  "commit_type": {
    "enable": true,

    // Default selected type from options
    "initial_value": "feat",

    "max_items": 20,

    // Infer type from the current branch name: user/TYPE/my-branch
    "infer_type_from_branch": true,

    // Include emoji in prompt label
    "append_emoji_to_label": false,

    // Include emoji from prompt label in commit message
    "append_emoji_to_commit": false,

    // "Start" | "After-Colon"
    "emoji_commit_position": "Start",

    "autocomplete": true,

    "options": [
      {
        "value": "feat",
        "label": "feat",
        "hint": "A new feature",
        "emoji": "🌟",
        "trailer": "Changelog: feature",
      },
      {
        "value": "fix",
        "label": "fix",
        "hint": "A bug fix",
        "emoji": "🐛",
        "trailer": "Changelog: fix",
      },
      {
        "value": "docs",
        "label": "docs",
        "hint": "Documentation only changes",
        "emoji": "📚",
        "trailer": "Changelog: documentation",
      },
      {
        "value": "refactor",
        "label": "refactor",
        "hint": "A code change that neither fixes a bug nor adds a feature",
        "emoji": "🔨",
        "trailer": "Changelog: refactor",
      },
      {
        "value": "perf",
        "label": "perf",
        "hint": "A code change that improves performance",
        "emoji": "🚀",
        "trailer": "Changelog: performance",
      },
      {
        "value": "test",
        "label": "test",
        "hint": "Adding missing tests or correcting existing tests",
        "emoji": "🚨",
        "trailer": "Changelog: test",
      },
      {
        "value": "build",
        "label": "build",
        "hint": "Changes that affect the build system or external dependencies",
        "emoji": "🚧",
        "trailer": "Changelog: build",
      },
      {
        "value": "ci",
        "label": "ci",
        "hint": "Changes to our CI configuration files and scripts",
        "emoji": "🤖",
        "trailer": "Changelog: ci",
      },
      {
        "value": "chore",
        "label": "chore",
        "hint": "Other changes that do not modify src or test files",
        "emoji": "🧹",
        "trailer": "Changelog: chore",
      },
      {
        "value": "",
        "label": "none",
      },
    ],
  },

  "commit_scope": {
    "enable": true,

    // If true, users can type a scope not listed in options
    "custom_scope": false,

    // Default selected scope from options
    "initial_value": "app",

    // Infer scope from the current branch name: user/type/ticket-SCOPE-my-branch
    "infer_scope_from_branch": true,

    "max_items": 20,
    "autocomplete": true,
    "options": [
      { "value": "app", "label": "app" },
      { "value": "shared", "label": "shared" },
      { "value": "server", "label": "server" },
      { "value": "tools", "label": "tools" },
      { "value": "", "label": "none" },
    ],
  },

  "check_ticket": {
    // Infer ticket / issue from the branch name - user/type/TICKET-my-branch
    "infer_ticket": true,

    // Prompt for confirmation / edit before using an inferred ticket
    "confirm_ticket": true,

    // Add the ticket to the commit title - feat(app): TICKET my commit title
    "add_to_title": true,

    // Deprecated, prefer `prepend_hashtag`
    "append_hashtag": false,

    // "Never" | "Prompt" | "Always" - 12345 --> #12345
    "prepend_hashtag": "Never",

    // Wrap the ticket in the commit title: "" | "[]" | "()" | "{}"
    "surround": "",

    // "start" | "end" | "before-colon" | "beginning"
    "title_position": "start",
  },

  "commit_title": {
    // Includes total size of title + type + scope + ticket
    "max_size": 70,
  },

  "commit_body": {
    "enable": true,
    "required": false,

    // Split sentences into multiple lines automatically
    "split_by_period": false,
  },

  "commit_footer": {
    "enable": true,
    "initial_value": [],

    // "closes", "trailer", "breaking-change", "deprecated", "custom"
    "options": ["closes", "trailer", "breaking-change", "deprecated", "custom"],
  },

  "breaking_change": {
    // Adds `!` to the commit title when a breaking change is selected
    "add_exclamation_to_title": true,
  },

  // Confirm / edit with $GIT_EDITOR or $EDITOR
  "confirm_with_editor": false,

  // Show a final confirmation prompt before running git commit
  "confirm_commit": true,

  // Reuse the last known value from a previous canceled or failed commit
  "cache_last_value": true,

  // Pretty-print the final commit preview before execution
  "print_commit_output": true,

  // How the commit preview looks, in the prompts and in --json output (result.preview)
  // - "note": a box (as before) | "default": the message | "compact" | "summary" | "card"
  "preview_theme": "note",

  /* BRANCH FIELDS */
  // Optional shell commands to run before / after creating branches or worktrees
  // - Variables: {{USER}}, {{TYPE}}, {{SCOPE}}, {{DESCRIPTION}}, {{TICKET}}, {{BRANCH-VERSION}}, {{CHECKOUT}}
  // - Use tokens as unquoted arguments or argument segments. Values are passed as data.
  "branch_pre_commands": [],
  "branch_post_commands": [],
  "worktree_pre_commands": [],
  "worktree_post_commands": [],

  "branch_user": {
    "enable": true,
    "required": false,

    // "/" | "-" | "_" - user/feat/my-branch
    "separator": "/",
  },

  "branch_type": {
    "enable": true,
    "separator": "/",
    "autocomplete": true,
  },

  "branch_scope": {
    "enable": true,
    "separator": "-",
    "autocomplete": true,
  },

  "branch_ticket": {
    "enable": true,
    "required": false,
    "separator": "-",
  },

  "branch_version": {
    "enable": false,
    "required": false,
    "separator": "/",
  },

  "branch_description": {
    // Maximum length for the description segment of the branch name
    "max_length": 70,

    // Allowed values: "" | "/" | "-" | "_"
    "separator": "",
  },

  // "branch" | "worktree"
  "branch_action_default": "branch",

  // Order of values in the final branch name
  "branch_order": ["user", "version", "type", "ticket", "scope", "description"],

  // Deprecated, prefer `worktrees.enable`
  "enable_worktrees": true,

  "worktrees": {
    // If false, always create a branch instead of prompting for a worktree
    "enable": true,

    // Directory where worktrees are created
    "base_path": "..",

    // Available template variables include:
    // {{repo_name}}, {{branch_description}}, {{user}}, {{type}}, {{scope}}, {{ticket}}, {{version}}
    "folder_template": "{{repo_name}}-{{ticket}}-{{branch_description}}",
  },

  /* OTHER FIELDS */
  "pull_request": {
    // Default to a draft PR (otherwise false)
    "draft": false,
    // Optional type -> repo-relative template path
    "templates": { "feat": ".github/PULL_REQUEST_TEMPLATE/change.md" },
  },

  "overrides": {
    // Optional shell for configured hooks and the human commit flow
    "shell": "/bin/sh",
  },
}
```

### 🔎 Inference

`better-commits` will attempt to infer the ticket/issue, commit-type, and commit scope from your branch name. It will auto populate the corresponding field if found.

**Ticket / Issue-Number**

- If a `STRING-NUMBER` or `NUMBER` are at the start of the branch name or after a `/`

**Commit Type**

- If a type is at the start of the branch or is followed by a `/`

**Commit Scope**

- If a configured scope appears as its own branch word, separated by `/`, `-`, or `_`
- If scope appears after a ticket, the expected shape is `TICKET-SCOPE-description`
- Empty scope values and the `custom` scope option are ignored during inference

## 🌳 Better Branch

Better branch is a secondary feature that works with better commits

- Supports consistent branch naming conventions
- Uses same type-list/prompt from your config
- Enables better-commits to infer type, scope, and ticket
- Caches your username for speedy branching
- Convenient worktree creation and hooks

To run the CLI in your terminal:

```sh
better-branch
```

### Worktree Support

`better-branch` will prompt for **Branch** or **Worktree**. The Worktree flow creates a folder/worktree from your **branch description** and a git branch inside with your **full branch name**.

> [!NOTE]<br>
> Creating a worktree named `everduin94/feat/TAC-123-add-worktrees` with the native git command would create a nested folder for each `/`. `better-branch` removes the hassle by creating 1 folder while still using the full name for the branch.

> [!TIP]
> By default, `better-branch` will create **worktrees** as a sibling folder. To change this, see `worktrees.base_path`.

> [!TIP]
> Use worktrees in a repository often?
>
> You can target your **main** folder for **worktree creation** from any folder (root or sibling)
>
> alias create_worktree='better-branch --checkout worktree --git-dir="MAIN_FOLDER/.git" --work-tree="MAIN_FOLDER"'

### Pre/Post Branch Checkout Hooks

Configure commands to run before or after creating a branch or worktree:

```jsonc
{
  "branch_pre_commands": ["git pull -r origin main"],
  "branch_post_commands": ["npm install"],
  "worktree_pre_commands": ["echo Creating {{TYPE}} for {{TICKET}}"],
  "worktree_post_commands": ["npm run setup -- --ticket={{TICKET}}"],
}
```

Hooks are trusted shell scripts. Use exact tokens as argument data, without adding quotes around a token or evaluating it as shell code. Branch hooks and worktree pre-hooks run at the repository root; a worktree post-hook runs in the new worktree. A dry run displays hooks without executing them.

If an existing hook puts a token inside quoted code, move it to a separate argument. For example, replace `python3 -c 'print("{{TICKET}}")'` with `python3 -c 'import sys; print(sys.argv[1])' {{TICKET}}`. Token values are not interpolated into the Python source.

## 📬 Better Pull Request

Open a GitHub PR with the template for your commit type.

```sh
better-commits && better-pull-request
better-commits --json --type feat --scope app --title "add filters" | better-pull-request --json --dry-run
```

```text
.github/
  PULL_REQUEST_TEMPLATE/
    feat.md
    fix.md
  pull_request_template.md
```

For example, `feat.md`:

```md
## Why

<!-- What breaks without this change? -->
{{why}}

## How tested
{{how_tested?}}
```

- The first conventional commit since the comparison base sets the title and type. If none matched, use the head commit, then the branch name for type. For a stacked PR, set `--base` or Git's `branch.<name>.gh-merge-base`.
- The CLI reads templates from the checkout (`.github/`, then root, then `docs/`). Use `--template` or `pull_request.templates` to override the type match. Without a match, use `pull_request_template.md` or the commit body.

- Install and sign in to [GitHub CLI](https://cli.github.com/), then push the head branch yourself. Review the preview and confirm (default No). `--json` and `--no-interactive` create without confirmation; `--dry-run` never calls `gh`.
- `--base` or `gh-merge-base` sets the PR target; otherwise `gh` uses the repo default. Use `--head OWNER:BRANCH` and `--repo OWNER/REPO` for forks. `--draft` and `--no-draft` override `pull_request.draft` (repo, then home). Check GitHub before retrying a failed create.

- `{{why}}` is required; `{{how_tested?}}` is optional. Use `--describe --json` to find the fields, then pass values like `--var-how-tested "Ran the unit tests"`. A dry run shows missing fields; create stops until they're filled.
- The comment directly above a field on its own line is the field's hint in prompts and its `description` in `--describe --json` and the commit `handoff`. Nothing can sit between them, not even a blank line. Comments with `{{` are skipped as commented-out fields, and a field used twice with different comments gets no hint. Comments stay in the PR body.
- Built-ins are optional: `scope`, `ticket`, `description`, `subject` and `body` are editable with `--var-*`. `type`, `branch`, `head` and `base` come from the plan. In a commit description, mark a numeric ticket with `#` or your configured brackets so it isn't mistaken for prose. GitHub's editor shows the braces as text. Use `\{{name}}` for literal braces in CLI output. Use lowercase `snake_case`; other spellings are left as written with a warning.

- Use `better-commits && better-pull-request` for prompts. The JSON pipe is for scripts and agents; the producer can commit even when the PR is a dry run. To see the PR flags first, save the document and read its [`handoff`](#json-output): `better-commits --json --title "add filters" > commit.json`, then `better-pull-request --json --dry-run --var-why "..." < commit.json`. Input must match the head branch and SHA. A failed, stale or empty pipe can't create a PR; use `--no-stdin` for an ad hoc script. On POSIX, `/dev/null` (including a closed stdin that Node reopens as `/dev/null`) counts as ad hoc; other redirected character devices don't.
- Piped input uses the saved commit subject, including hook edits. A dry-run commit can only feed a PR dry run. It can also fill `closes`, `breaking_title`, `breaking_body`, `deprecates_title`, `deprecates_body` and `custom_footer`.

- On a terminal, edit the suggested title and fill in the fields. Flags skip their prompts. You can pick another template if routing falls back and you didn't pass field flags. If `gh` fails, the CLI prints a command with your answers so you can review them again.

- Existing templates can stay as they are. Without a `{{body}}` token, the commit body fills the first section with only guidance comments. `--section-<slug>` overrides it; `--section-<slug>=` leaves it blank. A field like `- **Ticket:** DEMO-???` fills in when the project key matches.
- Use `--check-<slug> "Exact label"` once per selected item, or `--check-<slug>=` to clear a checklist. Use `--describe` for the flags and labels. Slugs come from the heading or bold label: lowercase words joined with `-`.

## 💡 Tips & Tricks

### Building / Versioning

`better-commits` works with [Semantic Release](https://github.com/semantic-release/semantic-release)

- See _package.json_ and _.github/workflows/publish.yml_ for example

### Github

If you use `better-commits` to create your _first_ commit on a new branch

- When you open a PR for that branch, it will properly **auto-populate the title and body**.
- When you squash/merge, all later commits like "addressing comments" or "fixing mistake". Will be prefixed with an asterisk for easy deletion. This way, you **maintain your pretty commit even when squashing**.

If you're using Github issues to track your work, and select the `closes` footer option when writing your commit. Github will **automatically link and close** that issue when your **pr is merged**

### Changelogs

`better-commits` can append a commit trailer per commit type. This allows you to [automate change logs](https://docs.gitlab.com/ee/user/project/changelogs.html) with tools like Gitlab.

### Git

`better-commits` uses native `git` commands under the hood. So any hooks, tools, or staging should work as if it was a normal commit.

Setting `confirm_with_editor=true` will allow you to edit/confirm a commit with your editor.

- For example, to edit with Neovim: `git config --global core.editor "nvim"`
- For VS Code, `git config --global core.editor "code -n --wait"`

You can pass arguments to `git` through `better-commits` like so:

```sh
better-commits --git-dir="$HOME/.config" --work-tree="$HOME"
```

A practical example of this would be managing dotfiles, as described in this [Atlassian Article](https://www.atlassian.com/git/tutorials/dotfiles)

### CLI Flags

Use CLI flags to pass commit values directly instead of answering prompts.

- Use `--no-interactive` to skip prompts, confirmation, and editor flows. This is the recommended mode for OpenCode, Claude Code, and other coding agents.
- Use `--dry-run` to validate the generated `git commit` command without creating a commit.
- Use `--json` to print one JSON document instead of terminal output. See [JSON Output](#json-output).
- Supported commit field flags: `--type`, `--scope`, `--title`, `--body`, `--ticket`, `--closes`, `--deprecates`, `--breaking-title`, `--breaking-body`, `--deprecates-title`, `--deprecates-body`, `--custom-footer`, `--trailer`.
- Supported branch field flags: `--user`, `--type`, `--scope`, `--description`, `--ticket`, `--branch-version`, `--checkout`.
- Values like ticket, scope, and type will still attempt to be inferred where possible when using `--no-interactive`

**Examples**

```sh
better-commits --no-interactive --dry-run --type feat --scope cli --title "add parser"

better-branch --no-interactive --type feat --scope cli --ticket TAC-123 --description "add parser" --checkout worktree
```

### JSON Output

`--json` (`better-commits`, `better-branch`, and `better-pull-request`) writes one complete JSON document to stdout after the operation finishes. Exit status is `0` for `ok: true` and `1` for `ok: false`, including config and hook failures. `--json` implies `--no-interactive`, rejects an explicit `--interactive`, and leaves the interactive prompt cache alone.

```bash
set -o pipefail
better-commits --json --type feat --scope cli --title "add parser" | jq -er 'select(.ok) | .result.sha'
```

```jsonc
{
  "schema_version": 1,
  "tool": "better-commits", // or "better-branch" or "better-pull-request"
  "command": "commit", // or "branch"
  "version": "1.26.1",
  "ok": true,
  "dry_run": false,
  "error": null, // message when ok is false
  "state": {/* the resolved commit/branch state */},
  "result": {
    "planned_message": "feat(cli): add parser",
    "message": "feat(cli): add parser",
    "committed": true,
    "sha": "db59b3da03d05275f6850945aeafefa2cd150c57",
    "branch": "main",
    "git_command": "git commit -m \"feat(cli): add parser\"",
    "git_argv": ["git", "commit", "-m", "feat(cli): add parser"],
    "git_cwd": "/path/to/repo",
    "output": "[main db59b3d] feat(cli): add parser",
    "stderr": "",
    "output_truncated": false,
    "stderr_truncated": false,
  },
  "handoff": {/* the next command and its flags; see Handoff */},
}
```

- **Commit:** `planned_message` is the generated preview. `preview` is `{ theme, ansi }`: the same message with ANSI colors, laid out by the `preview_theme` config, for a person to read. The prompts use the same theme before "Confirm Commit?". Themes: `"note"` (default, a box like the prompts always showed), `"default"` (the message), `"compact"`, `"summary"` and `"card"`. See [Troubleshooting: preview colors](#troubleshooting-preview-colors-show-as-34m). After a real commit, `message` is read from Git (including hook edits, without trailing newlines) and `sha` is the full object ID. On a dry run, `message` and `sha` are `null` and `committed` is `false`. `branch` is `null` on detached HEAD.
- **Pull request:** `command` is `pull-request`. A plan includes the title, body, selected template and its source.
- **Branch/worktree:** The result includes `branch`, `checkout`, and an absolute `worktree_path` (or `null` for a branch checkout). `created` means Git created a branch; `worktree_created` means Git added a worktree, even if the branch already existed. Both are `false` in a dry run, and either can be `null` if Git fails and the effect cannot be verified. `would_create_branch` indicates that the planned command includes `-b`.
- **Handoff:** On success, `better-branch` and `better-commits` add `handoff`, the next command and its flags. `inferred` flags are already filled, so pass one only to change it. `required` is what you still need, like `{ "flag": "--title", "max_length": 54 }`, and `optional` is the rest. A flag can also list `choices` (`repeatable` for a checklist), other flags it `requires`, or the `description` from a PR template comment. `handoff` is `null` on a dry run, with `--version`, or when `ok` is false. If the checkout, config or template can't be read, `handoff.error` says why; the result and exit status don't change.
  - After `better-branch`, run `better-commits` in `worktree_path` for a worktree; otherwise use the same directory and Git options. `max_length` assumes the inferred type, scope and ticket.
  - After `better-commits`, `"stdin": "better-commits"` means pipe this same document to `better-pull-request` in the same checkout.
- **Command and output:** Use `git_argv` with `git_cwd` to invoke Git without a shell; `git_command` is for display only. `output` and `stderr` are captured Git stdout and stderr, trimmed and capped at 1 MiB each; the truncation flags indicate when more was produced. Git stderr is also relayed to the CLI's stderr. Configured branch/worktree hooks have no stdin in JSON mode and send their output only to stderr. JSON commits call Git directly, without `overrides.shell`.
- **Failures:** `state` and `result` are `null` if the operation failed before they were available. `ok: false` does not imply rollback: for example, a failed worktree post-hook still reports the created worktree. Check the result and Git state before retrying.
- **Interruption:** On POSIX, SIGINT (exit 130) or SIGTERM (exit 143) may leave stdout empty. This is not rollback: a commit or checkout may already have changed Git state.

Prompts, logs, and human-mode Git output go to stderr. `--help` still prints text to stdout; `--version` alone prints to stderr, while `--json --version` returns the JSON envelope with `state` and `result` set to `null`.

### Troubleshooting: preview colors show as `[34m…`

`result.preview.ansi` is the commit preview with ANSI colors. Some models can't write the escape character (`0x1b`), so it's dropped before the text reaches the terminal and only `[34m…[0m` is left. Models that can write it (e.g. GPT) show color.

Smallest fix: restore it where the text is displayed, by replacing each `\[(\d{1,3}(;\d{1,3})*)m` with the escape character followed by the match. Or print `result.planned_message`, which has no colors.

---

### 🪟 Troubleshooting Windows

#### Git Bash

`TTY initialization failed: uv_tty_init returned EBADF (bad file descriptor)`. This may happen because you're running something like git-bash on Windows. Try another terminal/command-prompt or `winpty` to see if its still an issue.

#### Shell override

Git receives multiline commit messages as literal arguments; no shell override is required for multiline support. For human commits and configured hooks you can still select Git Bash in `.better-commits.jsonc`. Git itself launches the editor configured through `core.editor`, `GIT_EDITOR`, or `EDITOR`.

Example

```json
"overrides": {
   "shell": "c:\\Program Files\\Git\\bin\\bash.exe"
}
```

<h1 align="center">🌟 Sponsors</h1>

<h3 align="center">

[![flotes-g-2](https://github.com/Everduin94/Everduin94/assets/14320878/b0fd0aa5-ca9d-4a2d-8579-7616140927a7)](https://flotes.app)

[Markdown Notetaking - Built for Learning](https://flotes.app)

</h3>
