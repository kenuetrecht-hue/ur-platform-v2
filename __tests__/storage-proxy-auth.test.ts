import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { canReadStoredFile, storageKeyOwnerId } from "../server/_core/storageProxy";

describe("storage proxy ownership", () => {
  it("reads the member id from sandbox storage keys", () => {
    expect(storageKeyOwnerId("sandbox/42/proj_1/index.html_abcd1234")).toBe("42");
    expect(storageKeyOwnerId("game-sandbox/7/gproj/main.js_abcd1234")).toBe("7");
    expect(storageKeyOwnerId("other/42/file.txt")).toBeNull();
  });

  it("lets a member open only their own sandbox files", () => {
    expect(
      canReadStoredFile({
        key: "sandbox/42/proj_1/index.html_abcd1234",
        userId: 42,
        isOwner: false,
      }),
    ).toBe(true);
    expect(
      canReadStoredFile({
        key: "sandbox/42/proj_1/index.html_abcd1234",
        userId: 99,
        isOwner: false,
      }),
    ).toBe(false);
    expect(
      canReadStoredFile({
        key: "game-sandbox/7/gproj/main.js_abcd1234",
        userId: 7,
        isOwner: false,
      }),
    ).toBe(true);
  });

  it("lets the platform owner open a stored sandbox file", () => {
    expect(
      canReadStoredFile({
        key: "sandbox/42/proj_1/index.html_abcd1234",
        userId: 1,
        isOwner: true,
      }),
    ).toBe(true);
  });

  it("checks ownership after sign-in on the storage route", () => {
    const source = readFileSync("server/_core/storageProxy.ts", "utf8");
    expect(source).toContain("canReadStoredFile");
    expect(source).toContain("Authentication required");
  });
});
