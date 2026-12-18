import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("report a user placement", () => {
  it("keeps the button in the top row instead of floating over the page", () => {
    const button = readFileSync("components/report-user-button.tsx", "utf8");
    const frame = readFileSync("components/platform-disclosure-frame.tsx", "utf8");
    const layout = readFileSync("app/_layout.tsx", "utf8");
    expect(button).toContain('testID="report-a-user"');
    expect(button).not.toContain('position: "absolute"');
    expect(button).not.toContain('position: "fixed"');
    expect(button).toContain("justifyContent: \"flex-end\"");
    expect(frame).toContain("<ReportUserButton />");
    expect(frame).toContain("includeTopInset={false}");
    expect(layout).not.toContain("<ReportUserButton />");
  });
});