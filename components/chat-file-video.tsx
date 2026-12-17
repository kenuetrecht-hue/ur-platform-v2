import { Linking, Platform, Pressable, Text, View } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import { isYoutubeEmbed } from "@/lib/chat-watch-links";

type Props = {
  uri: string;
  label?: string;
};

/** Plays a file the member attached, or a video link the AI put in the answer. */
export function ChatFileVideo({ uri, label }: Props) {
  if (isYoutubeEmbed(uri)) {
    if (Platform.OS === "web") {
      return (
        <View style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: 12, overflow: "hidden", backgroundColor: "#000" }}>
          {/* Web-only player. The address is a YouTube embed we built from a real link. */}
          {/* @ts-expect-error web-only player */}
          <iframe
            title={label ?? "Video"}
            src={uri}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            style={{ width: "100%", height: "100%", border: 0 }}
          />
        </View>
      );
    }
    const watch = uri.replace("https://www.youtube-nocookie.com/embed/", "https://www.youtube.com/watch?v=");
    return (
      <Pressable
        accessibilityLabel={label ?? "Watch video"}
        onPress={() => void Linking.openURL(watch)}
        style={{ borderRadius: 12, backgroundColor: "#111", padding: 16 }}
      >
        <Text style={{ color: "#fff", fontWeight: "800" }}>▶ Watch video</Text>
      </Pressable>
    );
  }

  return <ChatDirectVideo uri={uri} label={label} />;
}

function ChatDirectVideo({ uri, label }: { uri: string; label?: string }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = false;
  });
  return (
    <View style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: 12, overflow: "hidden", backgroundColor: "#000" }}>
      <VideoView
        player={player}
        style={{ width: "100%", height: "100%" }}
        nativeControls
        contentFit="contain"
        accessibilityLabel={label ?? "Video"}
      />
    </View>
  );
}
