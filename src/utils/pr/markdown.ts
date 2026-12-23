const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const LIST = /^ {0,3}(?:[-*+]|\d{1,9}[.)])[ \t]{1,4}/;

type Fence = { marker: string; quotes: number; indent: number };
type Lines = ReturnType<typeof markdown_lines>;

// Keep offsets from the original Markdown for the renderer.
export function markdown_lines(source: string) {
  let offset = 0;
  let fence: Fence | null = null;
  let in_comment = false;
  let inline_end = 0;
  let quote_depth = 0;
  const list_indents: number[] = [];
  return source.split("\n").map((line) => {
    const start = offset;
    offset += line.length + 1;
    const raw = line.replace(/\r$/, "");
    const text = start === 0 ? raw.replace(/^\uFEFF/, " ") : raw;
    const inline: [number, number][] = [];
    const code_line = {
      raw,
      visible: "",
      start,
      inline,
      opaque: true,
      comment: false,
      comment_open: false,
    };
    if (fence) {
      const prefix = quote_prefix(text, fence.quotes);
      const content = text.slice(prefix.end);
      if (
        prefix.depth === fence.quotes &&
        (!content.trim() || indentation(content) >= fence.indent)
      ) {
        const closing = FENCE.exec(content.slice(fence.indent));
        if (closing?.[1].startsWith(fence.marker) && !closing[2].trim())
          fence = null;
        return code_line;
      }
      fence = null;
    }
    if (!in_comment && inline_end <= start) {
      const prefix = quote_prefix(text);
      const content = text.slice(prefix.end);
      if (quote_depth !== prefix.depth) list_indents.length = 0;
      quote_depth = prefix.depth;
      const indent = indentation(content);
      while (content.trim() && (list_indents.at(-1) ?? 0) > indent)
        list_indents.pop();
      let base = list_indents.at(-1) ?? 0;
      let list = LIST.exec(content.slice(base));
      while (list) {
        base += list[0].length;
        list_indents.push(base);
        list = LIST.exec(content.slice(base));
      }
      const opening = FENCE.exec(content.slice(base));
      if (opening && (opening[1][0] === "~" || !opening[2].includes("`"))) {
        fence = { marker: opening[1], quotes: quote_depth, indent: base };
        return code_line;
      }
    }

    const markers = /`+|<!--/g;
    let cursor = 0;
    let visible = "";
    let comment = in_comment;
    while (cursor < text.length) {
      if (in_comment) {
        const close = text.indexOf("-->", cursor);
        const end = close < 0 ? text.length : close + 3;
        visible += " ".repeat(end - cursor);
        in_comment = close < 0;
        cursor = end;
      } else if (inline_end > start + cursor) {
        const end = Math.min(text.length, inline_end - start);
        inline.push([cursor, end]);
        visible += text.slice(cursor, end);
        cursor = end;
      } else {
        markers.lastIndex = cursor;
        const match = markers.exec(text);
        if (!match) {
          visible += text.slice(cursor);
          break;
        }
        const marker = match[0];
        visible += text.slice(cursor, match.index);
        cursor = markers.lastIndex;
        if (!escaped(text, match.index)) {
          if (marker === "<!--") {
            visible += " ".repeat(marker.length);
            in_comment = true;
            comment = true;
            continue;
          }
          const end = closing_backticks(source, start + cursor, marker.length);
          if (end > 0) {
            inline_end = end;
            cursor = match.index;
            continue;
          }
        }
        visible += marker;
      }
    }
    return {
      raw,
      visible,
      start,
      inline,
      opaque: false,
      comment,
      comment_open: in_comment,
    };
  });
}

// The inner text of the one complete comment that ends on the line above
// `index` and is alone on its lines.
export function comment_above(source: string, lines: Lines, index: number) {
  const last = lines[index - 1];
  if (!last?.comment) return null;
  let first = index - 1;
  while (lines[first - 1]?.comment_open) first--;
  const end = last.start + last.raw.length;
  const text = source.slice(lines[first].start, end).trim();
  const inner = /^<!--([\s\S]*)-->$/.exec(text)?.[1];
  return inner === undefined || /<!--|-->/.test(inner) ? null : inner;
}

function indentation(text: string) {
  return /^ */.exec(text)?.[0].length ?? 0;
}

function quote_prefix(text: string, limit = Infinity) {
  let depth = 0;
  let end = 0;
  while (depth < limit) {
    const match = /^ {0,3}>[ \t]?/.exec(text.slice(end));
    if (!match) break;
    depth++;
    end += match[0].length;
  }
  return { depth, end };
}

function escaped(text: string, index: number) {
  let start = index;
  while (start > 0 && text[start - 1] === "\\") start--;
  return (index - start) % 2 === 1;
}

function closing_backticks(source: string, from: number, width: number) {
  const markers = /`+|\r?\n(?=[ \t]*\r?\n| {0,3}(?:#{1,6}[ \t]|`{3,}|~{3,}))/g;
  markers.lastIndex = from;
  for (let match = markers.exec(source); match; match = markers.exec(source)) {
    if (!match[0].startsWith("`")) break;
    if (match[0].length === width) return markers.lastIndex;
  }
  return -1;
}
