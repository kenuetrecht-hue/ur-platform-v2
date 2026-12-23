/**
 * Small seat photos for table games. Uses the member media save path.
 * Pictures only. 4 MB cap, same as other UR photo limits.
 */

import fs from "fs";
import os from "os";
import type { Express, Request, Response } from "express";
import multer from "multer";
import { TABLE_SEAT_PHOTO_MAX_BYTES } from "../../lib/table-games/avatars";
import { buildPlatformPublicUrl } from "../../lib/platform-urls";
import { saveMemberFeedMediaFromPath } from "./member-feed-media";
import { sniffSocialUpload } from "./owner-social-upload-route";
import { sdk } from "./sdk";

const photoUpload = multer({
  storage: multer.diskStorage({
    destination: os.tmpdir(),
    filename: (_req, _file, callback) => {
      callback(null, `ur-seat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    },
  }),
  limits: { fileSize: TABLE_SEAT_PHOTO_MAX_BYTES, files: 1 },
});

export function registerTableSeatPhotoRoute(app: Express): void {
  app.post("/api/table-seat-photo", (req, res) => {
    photoUpload.single("file")(req, res, (error) => {
      if (error) {
        const tooBig = error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE";
        res.status(tooBig ? 413 : 400).json({
          error: { message: tooBig ? "That picture is over 4 MB. Use a smaller photo." : "That picture could not be read." },
        });
        return;
      }
      void handleTableSeatPhoto(req, res);
    });
  });
}

async function handleTableSeatPhoto(req: Request, res: Response): Promise<void> {
  const storedPath = req.file?.path;
  try {
    let user = null;
    try {
      user = await sdk.authenticateRequest(req);
    } catch {
      user = null;
    }
    if (!user) {
      res.status(401).json({ error: { message: "Sign in before adding a table picture." } });
      return;
    }
    if (!storedPath) {
      res.status(400).json({ error: { message: "Choose a picture of yourself first." } });
      return;
    }
    const header = Buffer.alloc(8192);
    const opened = await fs.promises.open(storedPath, "r");
    try {
      await opened.read(header, 0, header.length, 0);
    } finally {
      await opened.close();
    }
    const sniffed = sniffSocialUpload(header);
    if (!sniffed || sniffed.kind !== "image") {
      res.status(400).json({ error: { message: "Use a JPEG, PNG, WebP, or GIF picture." } });
      return;
    }
    const saved = await saveMemberFeedMediaFromPath({
      sourcePath: storedPath,
      contentType: sniffed.contentType,
      extension: sniffed.extension,
    });
    res.status(200).json({
      url: buildPlatformPublicUrl(`/api/member-feed-media/${saved.id}`),
    });
  } catch {
    res.status(502).json({ error: { message: "That picture could not be stored. Try again." } });
  } finally {
    if (storedPath) await fs.promises.unlink(storedPath).catch(() => undefined);
  }
}
