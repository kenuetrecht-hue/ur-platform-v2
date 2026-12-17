import React from "react";
import { View, Text, Image } from "react-native";
import { useColors } from "@/hooks/use-colors";
import type { ChatMessageAttachmentPreview } from "@/lib/chat-attachment-types";
import { getApiBaseUrl } from "@/constants/oauth";
import { chatWatchLinks } from "@/lib/chat-watch-links";
import { ChatFileVideo } from "@/components/chat-file-video";

type Props = {
  attachments?: ChatMessageAttachmentPreview[];
  generatedImageUrl?: string;
  /** Answer or question text. A real video link in it becomes a player. */
  text?: string;
};

function resolveImageUri(uri: string): string {
  if (uri.startsWith("http") || uri.startsWith("data:") || uri.startsWith("blob:")) {
    return uri;
  }
  const base = getApiBaseUrl()?.replace(/\/$/, "") ?? "";
  return `${base}${uri.startsWith("/") ? uri : `/${uri}`}`;
}

function isDocument(mimeType: string): boolean {
  return mimeType === "application/pdf" || mimeType.includes("word") || mimeType.includes("officedocument");
}

export function AiChatMessageMedia({ attachments, generatedImageUrl, text }: Props) {
  const colors = useColors();
  const watch = chatWatchLinks(text ?? "");

  return (
    <View style={{ marginTop: 8, gap: 8, width: "100%" }}>
      {attachments?.map((att, i) => {
        if (att.mimeType.startsWith("video/")) {
          return <ChatFileVideo key={`video-${i}`} uri={att.previewUri} label={att.fileName ?? "Attached video"} />;
        }
        if (isDocument(att.mimeType)) {
          return (
            <View
              key={`doc-${i}`}
              style={{
                padding: 10,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.surface,
              }}
            >
              <Text style={{ color: colors.foreground, fontSize: 12, fontWeight: "600" }}>
                📄 {att.fileName ?? "Document"}
              </Text>
            </View>
          );
        }
        if (!att.mimeType.startsWith("image/")) return null;

        return (
          <Image
            key={`img-${i}`}
            source={{ uri: att.previewUri }}
            style={{
              width: "100%",
              maxWidth: 280,
              height: 180,
              borderRadius: 8,
              backgroundColor: colors.surface,
            }}
            resizeMode="cover"
            accessibilityLabel={att.fileName ?? "Attached image"}
          />
        );
      })}
      {watch.map((uri) => (
        <ChatFileVideo key={uri} uri={uri} label="Video from this answer" />
      ))}

      {generatedImageUrl ? (
        <View style={{ gap: 4 }}>
          <Text style={{ color: colors.muted, fontSize: 10, fontWeight: "700" }}>🎨 GENERATED IMAGE</Text>
          <Image
            source={{ uri: resolveImageUri(generatedImageUrl) }}
            style={{ width: "100%", maxWidth: 280, height: 280, borderRadius: 8 }}
            resizeMode="contain"
            accessibilityLabel="AI generated image"
          />
        </View>
      ) : null}
    </View>
  );
}
