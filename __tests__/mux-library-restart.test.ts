import { beforeEach, describe, expect, it } from "vitest";
import {
  _resetMuxEngineForTests,
  _seedMuxLiveForTests,
  _seedMuxUploadForTests,
  getMuxLiveForSession,
  getMuxUpload,
  publicMuxLiveViewer,
  restoreMuxLibrary,
  snapshotMuxLibrary,
} from "../server/_core/mux-video-engine";

describe("class and live video list", () => {
  beforeEach(() => {
    _resetMuxEngineForTests();
  });

  it("brings the class video and the live stream back after a restart", () => {
    _seedMuxUploadForTests({
      id: "upload-1",
      muxUploadId: "mux-up-1",
      uploadUrl: "https://example.test/upload",
      purpose: "class_replay",
      ownerUserId: "owner-1",
      sessionId: "class-1",
      status: "ready",
      muxAssetId: "asset-1",
      muxPlaybackId: "play-1",
      createdAt: "2026-12-18T12:00:00.000Z",
    });
    _seedMuxLiveForTests({
      id: "live-1",
      muxLiveStreamId: "mux-live-1",
      streamKey: "host-only-key",
      ownerUserId: "owner-1",
      sessionId: "class-1",
      playbackId: "live-play-1",
      status: "idle",
      createdAt: "2026-12-18T12:00:00.000Z",
    });

    const saved = snapshotMuxLibrary();
    _resetMuxEngineForTests();
    expect(getMuxUpload("upload-1")).toBeNull();
    expect(getMuxLiveForSession("class-1")).toBeNull();

    restoreMuxLibrary(saved);
    expect(getMuxUpload("upload-1")?.muxPlaybackId).toBe("play-1");
    const live = getMuxLiveForSession("class-1");
    expect(live?.streamKey).toBe("host-only-key");
    expect(publicMuxLiveViewer(live!)).not.toHaveProperty("streamKey");
  });
});
