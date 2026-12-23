import type { ReactNode } from "react";

/**
 * The body of one part of an entry.
 *
 * Deliberately small: a blank line starts a new paragraph, consecutive lines
 * that all start with "- " become a list, and `code` and **bold** work inline.
 * Study notes do not need a markdown engine, and every character here is
 * escaped by React, so nothing written from outside can inject markup.
 */

const INLINE = /(\*\*[^*]+\*\*|`[^`]+`)/g;
const BULLET = /^[-•*]\s+/;
const STEP = /^\d+[.)]\s+/;

function inline(text: string, keyBase: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  let index = 0;
  let match: RegExpExecArray | null;
  INLINE.lastIndex = 0;

  while ((match = INLINE.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const token = match[0];
    if (token.startsWith("**")) {
      nodes.push(<strong key={`${keyBase}-b${index}`}>{token.slice(2, -2)}</strong>);
    } else {
      nodes.push(
        <code className="kk-inline" key={`${keyBase}-c${index}`}>
          {token.slice(1, -1)}
        </code>,
      );
    }
    last = match.index + token.length;
    index += 1;
  }

  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

export function EntryProse({ text }: { text: string }) {
  const blocks = text
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);
  if (blocks.length === 0) return null;

  return (
    <>
      {blocks.map((block, blockIndex) => {
        const lines = block
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean);
        const isList = lines.length > 1 && lines.every((line) => BULLET.test(line));

        if (isList) {
          return (
            <ul className="points" key={`b${blockIndex}`}>
              {lines.map((line, lineIndex) => (
                <li key={`b${blockIndex}-${lineIndex}`}>
                  {inline(line.replace(BULLET, ""), `b${blockIndex}-${lineIndex}`)}
                </li>
              ))}
            </ul>
          );
        }

        if (lines.length > 1 && lines.every((line) => STEP.test(line))) {
          return (
            <ol className="steps" role="list" key={`b${blockIndex}`}>
              {lines.map((line, lineIndex) => (
                <li key={`b${blockIndex}-${lineIndex}`}>
                  {inline(line, `b${blockIndex}-${lineIndex}`)}
                </li>
              ))}
            </ol>
          );
        }

        return <p key={`b${blockIndex}`}>{inline(lines.join(" "), `b${blockIndex}`)}</p>;
      })}
    </>
  );
}
