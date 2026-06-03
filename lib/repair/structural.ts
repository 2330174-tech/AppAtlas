/**
 * Structural repair for malformed / truncated JSON produced by an LLM.
 *
 * Strategy:
 *  1. No `{`/`[` at all  -> unsalvageable, no JSON delimiters.
 *  2. Strip code fences + leading prose; take substring from the first delimiter.
 *  3. Trim trailing prose after the last `}`/`]` and try a clean parse.
 *  4. Walk char-by-char tracking string/escape state and a bracket stack;
 *     close any still-open string + brackets to build a balanced prefix,
 *     drop a dangling trailing comma, and parse.
 *  5. Fallback: progressively trim the last char and retry balancing (bounded).
 */
export function structuralRepair(text: string): {
  recovered: unknown | null;
  note: string;
} {
  // 1. Bail if there are no JSON delimiters at all.
  const firstBrace = text.indexOf("{");
  const firstBracket = text.indexOf("[");
  if (firstBrace === -1 && firstBracket === -1) {
    return { recovered: null, note: "no JSON delimiters" };
  }

  // 2. Find the FIRST `{` or `[` and take the substring from there.
  const startCandidates = [firstBrace, firstBracket].filter((i) => i !== -1);
  const start = Math.min(...startCandidates);
  let candidate = text.slice(start);

  // Strip a trailing ``` fence if present.
  candidate = candidate.replace(/```\s*$/, "").trimEnd();

  // 3a. Try a clean parse of the candidate as-is.
  const direct = tryParse(candidate);
  if (direct.ok) {
    return { recovered: direct.value, note: "parsed cleanly" };
  }

  // 3b. Trim trailing prose after the last `}` / `]` and retry clean parse.
  const trimmed = trimToLastCloser(candidate);
  if (trimmed !== candidate) {
    const trimmedParse = tryParse(trimmed);
    if (trimmedParse.ok) {
      return { recovered: trimmedParse.value, note: "parsed cleanly" };
    }
  }

  // 4. Balance + close the (trimmed) candidate.
  const balanced = balanceAndClose(trimmed);
  if (balanced !== null) {
    const balancedParse = tryParse(balanced);
    if (balancedParse.ok) {
      return { recovered: balancedParse.value, note: "balanced and closed" };
    }
  }

  // 5. Fallback: progressively trim the last char and retry balancing.
  const maxTrims = trimmed.length;
  let working = trimmed;
  for (let i = 0; i < maxTrims && working.length > 0; i += 1) {
    working = working.slice(0, -1);
    const repaired = balanceAndClose(working);
    if (repaired === null) continue;
    const parsed = tryParse(repaired);
    if (parsed.ok) {
      return { recovered: parsed.value, note: "balanced and closed" };
    }
  }

  return { recovered: null, note: "unsalvageable" };
}

function tryParse(
  text: string,
): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

/** Trim trailing prose: cut everything after the last top-level-ish `}` or `]`. */
function trimToLastCloser(text: string): string {
  const lastBrace = text.lastIndexOf("}");
  const lastBracket = text.lastIndexOf("]");
  const last = Math.max(lastBrace, lastBracket);
  if (last === -1) return text;
  return text.slice(0, last + 1);
}

/**
 * Walk the candidate tracking string state (respecting escapes) and a bracket
 * stack. At the end, close an open string first, then append matching closers
 * for the still-open brackets in reverse order. Also strips a trailing comma
 * (with optional whitespace) before closing.
 *
 * Returns the repaired string, or null if there is nothing to balance.
 */
function balanceAndClose(text: string): string | null {
  const stack: Array<"{" | "["> = [];
  let inString = false;
  let escaped = false;

  for (const ch of text) {
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === "{" || ch === "[") {
      stack.push(ch);
    } else if (ch === "}" || ch === "]") {
      stack.pop();
    }
  }

  // Nothing open and not mid-string: nothing to balance here.
  if (!inString && stack.length === 0) {
    return null;
  }

  let result = text;

  // Close an open string first.
  if (inString) {
    result += '"';
  }

  // Strip a dangling trailing comma (after optional whitespace) before closers.
  result = result.replace(/,\s*$/, "");

  // Append matching closers in reverse stack order.
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    result += stack[i] === "{" ? "}" : "]";
  }

  return result;
}
