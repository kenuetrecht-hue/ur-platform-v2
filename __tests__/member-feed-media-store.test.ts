import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { saveMemberFeedMedia } from "../server/_core/member-feed-media";
import {
  _clearFeedMediaMemoryForTests,
  restoreMemberFeedMediaFile,
  sliceMediaChunks,
} from "../server/_core/member-feed-media-persistence";

describe("member feed pictures and videos", () => {
  const dirs: string[] = [];
  const previous = process.env.MEMBER_FEED_MEDIA_DIR;

  afterEach(() => {
    if (previous === undefined) delete process.env.MEMBER_FEED_MEDIA_DIR;
    else process.env.MEMBER_FEED_MEDIA_DIR = previous;
    for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
    dirs.length = 0;
    _clearFeedMediaMemoryForTests();
  });

  it("splits a file into pieces and joins those pieces back together", () => {
    const bytes = Buffer.from("a".repeat(10));
    const parts = sliceMediaChunks(bytes, 4);
    expect(parts).toHaveLength(3);
    expect(Buffer.concat(parts)).toEqual(bytes);
  });

  it("puts the picture back after the temporary file is deleted", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ur-feed-"));
    dirs.push(dir);
    process.env.MEMBER_FEED_MEDIA_DIR = dir;
    const bytes = Buffer.from("picture-stays");
    const { id } = await saveMemberFeedMedia({
      bytes,
      contentType: "image/png",
      extension: "png",
    });
    fs.unlinkSync(path.join(dir, `${id}.png`));
    fs.unlinkSync(path.join(dir, `${id}.json`));

    expect(await restoreMemberFeedMediaFile(id, dir)).toBe(true);
    expect(fs.readFileSync(path.join(dir, `${id}.png`))).toEqual(bytes);
  });
});
