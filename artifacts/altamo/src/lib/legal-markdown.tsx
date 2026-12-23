import type { ReactNode } from "react";
import { DeliveryExceptionsNotice } from "@/components/delivery-exceptions-notice";

export type LegalBlock =
  | { type: "heading"; level: number; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "delivery-exceptions"; italic?: boolean };

export function extractDocumentPage(source: string, marker: string): string {
  const start = source.indexOf(marker);
  if (start < 0) throw new Error(`Не найдена страница в документе: ${marker}`);

  const contentStart = source.indexOf("\n", start) + 1;
  const nextPage = source.indexOf("\n# Страница ", contentStart);
  const serviceSection = source.indexOf("\n# Служеб", contentStart);
  const endCandidates = [nextPage, serviceSection].filter((index) => index >= 0);
  const contentEnd = endCandidates.length > 0 ? Math.min(...endCandidates) : source.length;
  return source.slice(contentStart, contentEnd).trim();
}

export function parseLegalMarkdown(markdown: string): LegalBlock[] {
  const lines = markdown.split(/\r?\n/u);
  const blocks: LegalBlock[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  const flushParagraph = () => {
    if (paragraph.length > 0) {
      blocks.push({ type: "paragraph", text: paragraph.join("\n").trim() });
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list) {
      blocks.push({ type: "list", ...list });
      list = null;
    }
  };

  for (const rawLine of lines) {
    if (rawLine.trim().startsWith("# Служеб")) break;
    const deliveryExceptionMarker = rawLine.trim();
    if (
      deliveryExceptionMarker === "{{delivery-exceptions}}"
      || deliveryExceptionMarker === "*{{delivery-exceptions}}*"
    ) {
      flushParagraph();
      flushList();
      blocks.push({
        type: "delivery-exceptions",
        italic: deliveryExceptionMarker.startsWith("*"),
      });
      continue;
    }
    if (rawLine.trim().startsWith("[") && rawLine.trim().endsWith("]")) {
      flushParagraph();
      flushList();
      continue;
    }

    const line = rawLine.replace(/\s*\[[^\]]*\]/gu, "").trimEnd();
    if (!line.trim()) {
      flushParagraph();
      flushList();
      continue;
    }

    const heading = line.match(/^(#{2,4})\s+(.+)$/u);
    if (heading) {
      flushParagraph();
      flushList();
      blocks.push({
        type: "heading",
        level: heading[1].length,
        text: heading[2].trim(),
      });
      continue;
    }

    const unorderedItem = line.match(/^\s*[-*]\s+(.+)$/u);
    const orderedItem = line.match(/^\s*\d+\.\s+(.+)$/u);
    const item = unorderedItem ?? orderedItem;
    if (item) {
      flushParagraph();
      const ordered = Boolean(orderedItem);
      if (list && list.ordered !== ordered) flushList();
      list ??= { ordered, items: [] };
      list.items.push(item[1].trim());
      continue;
    }

    flushList();
    paragraph.push(line.trim());
  }

  flushParagraph();
  flushList();
  return blocks;
}

function formatInlineText(text: string): ReactNode[] {
  const tokenPattern = /(\*\*[^*]+\*\*|\*[^*]+\*|https?:\/\/[^\s<>()]+|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|\+7\s?\(?\d{3}\)?[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2})/gu;
  const parts = text.split(tokenPattern);

  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={index} className="font-medium text-foreground">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("*") && part.endsWith("*")) {
      return <em key={index} className="text-xs leading-relaxed text-muted-foreground">{part.slice(1, -1)}</em>;
    }
    if (/^https?:\/\//u.test(part)) {
      return <a key={index} href={part} className="underline underline-offset-4 hover:opacity-70">{part}</a>;
    }
    if (/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/u.test(part)) {
      return <a key={index} href={`mailto:${part}`} className="whitespace-nowrap underline underline-offset-4 hover:opacity-70">{part}</a>;
    }
    if (part.startsWith("+7")) {
      const digits = part.replace(/\D/gu, "");
      return <a key={index} href={`tel:+${digits}`} className="whitespace-nowrap underline underline-offset-4 hover:opacity-70">{part}</a>;
    }
    return part.split("\n").flatMap((line, lineIndex, allLines) =>
      lineIndex < allLines.length - 1
        ? [line, <br key={`${index}-${lineIndex}`} />]
        : [line],
    );
  });
}

export function LegalContent({
  blocks,
  sectionDividers = false,
}: {
  blocks: LegalBlock[];
  sectionDividers?: boolean;
}) {
  return (
    <div className="space-y-5 text-sm font-light leading-[1.85] text-foreground/85 md:text-base">
      {blocks.map((block, index) => {
        if (block.type === "delivery-exceptions") {
          return (
            <DeliveryExceptionsNotice
              key={index}
              className={block.italic ? "text-xs italic leading-relaxed text-muted-foreground" : undefined}
            />
          );
        }

        if (block.type === "heading") {
          if (block.level === 2) {
            const hasPreviousSection = blocks.slice(0, index).some(
              (previous) => previous.type === "heading" && previous.level === 2,
            );
            return (
              <h2
                key={index}
                className={`pt-8 font-serif text-2xl leading-tight text-foreground md:text-3xl ${
                  sectionDividers && hasPreviousSection ? "border-t border-border pt-8" : ""
                }`}
              >
                {block.text}
              </h2>
            );
          }
          if (block.level === 3) {
            return <h3 key={index} className="pt-5 font-serif text-xl leading-tight text-foreground md:text-2xl">{block.text}</h3>;
          }
          return <h4 key={index} className="pt-3 font-serif text-lg leading-tight text-foreground">{block.text}</h4>;
        }

        if (block.type === "list") {
          const ListTag = block.ordered ? "ol" : "ul";
          return (
            <ListTag key={index} className={`space-y-2 pl-6 ${block.ordered ? "list-decimal" : "list-disc"}`}>
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>{formatInlineText(item)}</li>
              ))}
            </ListTag>
          );
        }

        return <p key={index}>{formatInlineText(block.text)}</p>;
      })}
    </div>
  );
}
