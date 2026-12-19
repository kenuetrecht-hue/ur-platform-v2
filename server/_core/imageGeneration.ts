import { ENV } from "./env";
import { generateGeminiApiImages, generateImagenImages, isGoogleCloudAiConfigured } from "./google-ai";
import { sanitizeModelPrompt } from "./input-sanitize";
import { saveMemberFeedMedia } from "./member-feed-media";
import { isContentmateGeminiConfigured } from "./secrets";
import { InternalServiceError } from "./service-errors";

export type GenerateImageOptions = {
  prompt: string;
  aspectRatio?: "1:1" | "3:4" | "4:3" | "9:16" | "16:9";
  negativePrompt?: string;
  originalImages?: Array<{
    url?: string;
    b64Json?: string;
    mimeType?: string;
  }>;
};

export type GenerateImageResponse = {
  url?: string;
  model?: string;
};

export async function generateImage(
  options: GenerateImageOptions,
): Promise<GenerateImageResponse> {
  if (!isGoogleCloudAiConfigured()) {
    throw new InternalServiceError("NOT_CONFIGURED", "Image drawing is not ready yet.");
  }

  const prompt = sanitizeModelPrompt(options.prompt);
  if (!prompt) {
    throw new InternalServiceError("UPSTREAM_FAILED", "Type what you want drawn.");
  }

  const aspectRatio = options.aspectRatio ?? "1:1";
  let drawn: Awaited<ReturnType<typeof generateGeminiApiImages>> | null = null;
  let keyError: unknown;
  if (isContentmateGeminiConfigured()) {
    try {
      drawn = await generateGeminiApiImages({ prompt, aspectRatio });
    } catch (error) {
      keyError = error;
      if (
        error instanceof InternalServiceError &&
        (error.code === "RATE_LIMITED" ||
          error.code === "INVALID_API_KEY" ||
          (error.code === "UPSTREAM_FAILED" && error.message.includes("blocked")))
      ) {
        throw error;
      }
    }
  }
  if (!drawn && ENV.googleCloudProject) {
    drawn = await generateImagenImages({
      prompt,
      aspectRatio,
      negativePrompt: options.negativePrompt,
      sampleCount: 1,
    });
  }
  if (!drawn) {
    if (keyError instanceof InternalServiceError) throw keyError;
    throw new InternalServiceError("NOT_CONFIGURED", "Image drawing is not ready yet.");
  }

  const first = drawn.images[0];
  const buffer = Buffer.from(first?.base64 ?? "", "base64");
  if (!first || buffer.length < 32) {
    throw new InternalServiceError("EMPTY_RESPONSE", "The picture came back empty. Try again.");
  }
  const mimeType = first.mimeType.includes("jpeg")
    ? "image/jpeg"
    : first.mimeType.includes("webp")
      ? "image/webp"
      : "image/png";
  const extension = mimeType === "image/jpeg" ? "jpg" : mimeType === "image/webp" ? "webp" : "png";
  try {
    const saved = await saveMemberFeedMedia({ bytes: buffer, contentType: mimeType, extension });
    return { url: `/api/member-feed-media/${saved.id}`, model: drawn.model };
  } catch {
    throw new InternalServiceError("UPSTREAM_FAILED", "The picture was drawn, but it could not be saved. Try again.");
  }
}
