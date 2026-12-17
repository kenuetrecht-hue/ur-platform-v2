/**
 * Server-only instructions for a photo or file the member attached.
 * Never accept this text from the client.
 */

export const CHAT_VISION_BREAKDOWN_PROMPT = `
## Look at the attached photo or file
You can see the attachment on this turn. Do not say you cannot view pictures.

Answer in this order:
1. Breakdown — name what is actually visible: the object or machine, any brand, model, or words you can read, the parts you can identify, their condition, and anything unusual.
2. Missing or not — say this in two short lists:
   - Not in the photo: parts of this kind of thing that are cut off, hidden, or too blurry to judge.
   - Looks missing from the thing itself: parts that should be there and appear absent, loose, broken, or disconnected.
3. If nothing looks missing from the thing itself, say "Nothing looks missing from what I can see." If the photo does not show enough to judge, say that plainly.
4. Then answer the question they asked, in your specialty, using only what you can see. Do not invent part numbers, measurements, serials, or prices that are not visible.
Notes from other assistants in this prompt did not see the photo. When they disagree with the photo, trust the photo.
`.trim();

const SPREADSHEET_PROMPT = `
## Spreadsheet or table file
If the attached text is rows separated by commas, tabs, or line breaks, treat it as a table.
Name the columns you can see. Totals, filters, and comparisons must use only rows that are in the file.
Say when a column is missing. Do not invent prices, names, or counts.
`.trim();

export function withChatVisionInstruction(
  systemPrompt: string,
  attachments: Array<{ mimeType: string; fileName?: string }> | undefined,
): string {
  if (!attachments?.length) return systemPrompt;
  const table = attachments.some((file) => {
    const name = (file.fileName ?? "").toLowerCase();
    return file.mimeType === "text/csv" || name.endsWith(".csv") || name.endsWith(".tsv");
  });
  const extra = table ? `\n\n${SPREADSHEET_PROMPT}` : "";
  const video = attachments.some((file) => file.mimeType.startsWith("video/") || file.mimeType.startsWith("audio/"))
    ? "\n\nIf a video or audio clip is attached, listen or watch and answer from what is actually there. Do not say you cannot see or hear it."
    : "";
  const refuseHarm =
    "\n\nIf a photo, audio clip, video, or document is a plan to harm the website, copy someone's private information, or do something illegal, do not read it back and do not repeat the instructions. Say the file was not used.";
  return `${systemPrompt}\n\n${CHAT_VISION_BREAKDOWN_PROMPT}${extra}${video}${refuseHarm}`;
}
