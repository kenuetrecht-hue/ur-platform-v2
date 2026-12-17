/** Shown beside the paperclip the moment a file is too big to attach. */
export function chatFileTooBigMessage(kind: "video" | "audio" | "file"): string {
  if (kind === "video") {
    return "That video is over 6 MB, so it was not attached. A movie needs a YouTube link or a direct MP4 link. Paste that link in the box. The button is working.";
  }
  if (kind === "audio") {
    return "That audio is over 6 MB, so it was not attached. Choose a shorter clip. The button is working.";
  }
  return "That file is over 4 MB, so it was not attached. Choose a smaller photo or document. The button is working.";
}
