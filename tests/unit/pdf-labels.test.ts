import { describe, expect, test } from "bun:test";
import { itemsToLines, type TextItemLike } from "../../src/lib/pdf-text";
import { tagNumbers } from "../../src/lib/pdf-labels";

// Invented numbers. Each item is [text, x, y]; y grows upwards, as in a PDF.
const page = (...cells: [string, number, number][]) => cells.map(([str, x, y]) => ({ str, width: str.length * 6, height: 10, transform: [10, 0, 0, 10, x, y] })) as unknown as TextItemLike[];
const tagsOf = (items: TextItemLike[]) => Object.values(tagNumbers(items, itemsToLines(items))).flat();

describe("tagNumbers", () => {
  test("a headline number gets the label printed under it, not the one beside it", () => {
    const tags = tagsOf(page(["$4,300,000", 50, 700], ["6.10%", 250, 700], ["List Price", 50, 684], ["Cap Rate", 250, 684]));
    expect(tags.find(t => t.text === "$4,300,000")?.label).toBe("List Price");
    expect(tags.find(t => t.text === "6.10%")?.label).toBe("Cap Rate");
  });
  test("the label is found even when the PDF stores it before other text", () => {
    const tags = tagsOf(page(["Cap Rate", 250, 684], ["List Price", 50, 684], ["$4,300,000", 50, 700], ["6.10%", 250, 700]));
    expect(tags.find(t => t.text === "$4,300,000")?.label).toBe("List Price");
  });
  test("table cells get their row label and column", () => {
    const tags = tagsOf(page(["T-12", 300, 720], ["Year 1", 420, 720], ["Net Operating Income", 50, 700], ["$201,000", 290, 700], ["$245,000", 410, 700]));
    expect(tags.find(t => t.text === "$201,000")).toMatchObject({ label: "Net Operating Income", column: "T-12" });
    expect(tags.find(t => t.text === "$245,000")).toMatchObject({ label: "Net Operating Income", column: "Year 1" });
  });
  test("a page without numbers has no tags", () => expect(tagsOf(page(["Executive Summary", 50, 700]))).toEqual([]));
});
