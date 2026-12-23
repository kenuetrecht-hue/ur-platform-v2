import { useState } from "react";
import { Image, Platform, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { AppPressable } from "@/components/app-pressable";
import { BillingStatePicker } from "@/components/billing-state-picker";
import { NoRefundPurchaseAck } from "@/components/no-refund-purchase-ack";
import { useBillingState } from "@/hooks/use-billing-state";
import { useColors } from "@/hooks/use-colors";
import { getAccessToken } from "@/lib/auth-storage";
import {
  FREE_TABLE_AVATARS,
  TABLE_SEAT_PHOTO_MAX_BYTES,
  type TableSeatLook,
} from "@/lib/table-games/avatars";
import { UR_TABLE_LOOK } from "@/lib/table-games/ur-look";
import { trpc } from "@/lib/trpc";
import { getTrpcApiUrl } from "@/lib/trpc-url";
import { getClientPlatform, openExternalCheckoutUrl } from "@/lib/web-checkout";
import type { UsStateCode } from "@/lib/us-state-taxes";

async function uploadSeatPhoto(uri: string, fileName: string, mimeType: string): Promise<string> {
  const token = await getAccessToken();
  const form = new FormData();
  if (Platform.OS === "web") {
    const blob = await (await fetch(uri)).blob();
    if (blob.size > TABLE_SEAT_PHOTO_MAX_BYTES) {
      throw new Error("That picture is over 4 MB. Use a smaller photo.");
    }
    form.append("file", blob, fileName);
  } else {
    form.append("file", { uri, name: fileName, type: mimeType } as unknown as Blob);
  }
  const response = await fetch(getTrpcApiUrl().replace(/\/api\/trpc\/?$/, "/api/table-seat-photo"), {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
    credentials: "include",
  });
  const payload = (await response.json()) as { url?: string; error?: { message?: string } };
  if (!response.ok || !payload.url) {
    throw new Error(payload.error?.message || "That picture could not be stored.");
  }
  return payload.url;
}

export function TableSeatLookPicker({ firstGame = false }: { firstGame?: boolean }) {
  const colors = useColors();
  const utils = trpc.useUtils();
  const lookQuery = trpc.games.tableSeatLook.useQuery();
  const saveLook = trpc.games.saveTableSeatLook.useMutation({
    onSuccess: () => {
      void utils.games.tableSeatLook.invalidate();
      void utils.games.loadTableGame.invalidate();
    },
  });
  const buyAvatar = trpc.games.buyTableAvatar.useMutation({
    onSuccess: (data) => {
      if (data && "checkoutUrl" in data && data.checkoutUrl) {
        void openExternalCheckoutUrl(data.checkoutUrl);
        return;
      }
      void utils.games.tableSeatLook.invalidate();
      void utils.games.loadTableGame.invalidate();
    },
  });
  const { stateCode, setStateCode } = useBillingState();
  const [tab, setTab] = useState<"free" | "paid">("free");
  const [acceptedNoRefund, setAcceptedNoRefund] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const look = lookQuery.data?.look as TableSeatLook | undefined;
  const shop = lookQuery.data?.shop ?? [];
  const ownedRows = lookQuery.data?.owned ?? [];
  const owned = new Set(ownedRows.map((row) => row.avatarId));

  const pickPhoto = async () => {
    setNotice(null);
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.8,
    });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    if ((asset.fileSize ?? 0) > TABLE_SEAT_PHOTO_MAX_BYTES) {
      setNotice("That picture is over 4 MB. Use a smaller photo.");
      return;
    }
    try {
      const url = await uploadSeatPhoto(asset.uri, asset.fileName ?? "seat.jpg", asset.mimeType ?? "image/jpeg");
      saveLook.mutate({ kind: "photo", photoUrl: url });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "That picture could not be stored.");
    }
  };

  return (
    <View style={{ gap: 8, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: UR_TABLE_LOOK.gold, backgroundColor: UR_TABLE_LOOK.indigoDeep }}>
      <Text style={{ color: UR_TABLE_LOOK.gold, fontWeight: "800" }}>
        {firstGame ? "Pick a table picture before the first game" : "Your table picture"}
      </Text>
      <Text style={{ color: UR_TABLE_LOOK.cream, fontSize: 12 }}>
        {firstGame
          ? "Choose a free avatar, upload a picture of yourself, or use a picture or avatar you already have. The game waits until you pick one."
          : "Open Free avatars or Paid avatars to change your seat. Only you can change your picture."}
      </Text>
      {notice ? <Text style={{ color: UR_TABLE_LOOK.goldSoft }}>{notice}</Text> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <AppPressable
          onPress={() => setTab("free")}
          style={{
            borderRadius: 10,
            borderWidth: 1,
            borderColor: UR_TABLE_LOOK.gold,
            paddingVertical: 8,
            paddingHorizontal: 12,
            backgroundColor: tab === "free" ? UR_TABLE_LOOK.gold : UR_TABLE_LOOK.indigo,
          }}
        >
          <Text pointerEvents="none" style={{ color: tab === "free" ? UR_TABLE_LOOK.indigoDeep : UR_TABLE_LOOK.gold, fontWeight: "800" }}>
            Free avatars
          </Text>
        </AppPressable>
        <AppPressable
          onPress={() => setTab("paid")}
          style={{
            borderRadius: 10,
            borderWidth: 1,
            borderColor: UR_TABLE_LOOK.gold,
            paddingVertical: 8,
            paddingHorizontal: 12,
            backgroundColor: tab === "paid" ? UR_TABLE_LOOK.gold : UR_TABLE_LOOK.indigo,
          }}
        >
          <Text pointerEvents="none" style={{ color: tab === "paid" ? UR_TABLE_LOOK.indigoDeep : UR_TABLE_LOOK.gold, fontWeight: "800" }}>
            Paid avatars
          </Text>
        </AppPressable>
      </View>

      {tab === "free" ? (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <AppPressable
              onPress={() => void pickPhoto()}
              style={{ borderRadius: 10, borderWidth: 1, borderColor: UR_TABLE_LOOK.gold, padding: 8 }}
            >
              <Text pointerEvents="none" style={{ color: UR_TABLE_LOOK.cream, fontWeight: "800" }}>
                Upload my picture
              </Text>
            </AppPressable>
            {look?.photoUrl ? (
              <AppPressable
                onPress={() => saveLook.mutate({ kind: "photo", photoUrl: look.photoUrl ?? undefined })}
                style={{ borderRadius: 10, borderWidth: 1, borderColor: UR_TABLE_LOOK.gold, padding: 8 }}
              >
                <Text pointerEvents="none" style={{ color: UR_TABLE_LOOK.cream, fontWeight: "800" }}>
                  Use my saved picture
                </Text>
              </AppPressable>
            ) : null}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {FREE_TABLE_AVATARS.map((avatar) => (
              <AppPressable
                key={avatar.id}
                onPress={() => saveLook.mutate({ kind: "free", avatarId: avatar.id })}
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 26,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: avatar.id === "ur-indigo" ? UR_TABLE_LOOK.indigo : UR_TABLE_LOOK.gold,
                  borderWidth: look?.kind === "free" && look.avatarId === avatar.id ? 3 : 1,
                  borderColor: UR_TABLE_LOOK.goldSoft,
                }}
              >
                <Text pointerEvents="none" style={{ color: avatar.id === "ur-indigo" ? UR_TABLE_LOOK.gold : UR_TABLE_LOOK.indigoDeep, fontWeight: "800" }}>
                  {avatar.mark}
                </Text>
              </AppPressable>
            ))}
          </View>
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <Text style={{ color: UR_TABLE_LOOK.gold, fontWeight: "800" }}>
            Paid avatars · {lookQuery.data?.priceLabel ?? "$1.00"}
          </Text>
          <Text style={{ color: UR_TABLE_LOOK.cream, fontSize: 12 }}>
            Website checkout only. A bought avatar stays yours after reload. Free pictures stay free.
          </Text>
          {ownedRows.length ? (
            ownedRows.map((avatar) => (
              <View key={`owned-${avatar.avatarId}`} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Image source={{ uri: avatar.imageUrl }} style={{ width: 40, height: 40, borderRadius: 20 }} />
                <Text style={{ color: UR_TABLE_LOOK.cream, flex: 1 }}>{avatar.name}</Text>
                <AppPressable
                  onPress={() => saveLook.mutate({ kind: "shop", avatarId: avatar.avatarId })}
                  style={{ borderRadius: 10, backgroundColor: colors.primary, padding: 8 }}
                >
                  <Text pointerEvents="none" style={{ color: "#fff", fontWeight: "800" }}>
                    Wear
                  </Text>
                </AppPressable>
              </View>
            ))
          ) : null}
          {shop.length ? (
            shop.map((avatar) => (
              <View key={avatar.id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Image source={{ uri: avatar.imageUrl }} style={{ width: 40, height: 40, borderRadius: 20 }} />
                <Text style={{ color: UR_TABLE_LOOK.cream, flex: 1 }}>{avatar.name}</Text>
                {owned.has(avatar.id) ? (
                  <AppPressable
                    onPress={() => saveLook.mutate({ kind: "shop", avatarId: avatar.id })}
                    style={{ borderRadius: 10, backgroundColor: colors.primary, padding: 8 }}
                  >
                    <Text pointerEvents="none" style={{ color: "#fff", fontWeight: "800" }}>
                      Wear
                    </Text>
                  </AppPressable>
                ) : (
                  <AppPressable
                    disabled={!acceptedNoRefund || !stateCode}
                    onPress={() => {
                      if (!stateCode) return;
                      buyAvatar.mutate({
                        avatarId: avatar.id,
                        stateCode: stateCode as UsStateCode,
                        clientPlatform: getClientPlatform(),
                        acceptedNoRefund: true,
                      });
                    }}
                    style={{
                      borderRadius: 10,
                      backgroundColor: colors.primary,
                      padding: 8,
                      opacity: !acceptedNoRefund || !stateCode ? 0.5 : 1,
                    }}
                  >
                    <Text pointerEvents="none" style={{ color: "#fff", fontWeight: "800" }}>
                      Buy {lookQuery.data?.priceLabel ?? "$1.00"}
                    </Text>
                  </AppPressable>
                )}
              </View>
            ))
          ) : (
            <Text style={{ color: UR_TABLE_LOOK.goldSoft }}>
              The owner has not posted a shop set yet. Free avatars and your own picture still work.
            </Text>
          )}
          {shop.length ? (
            <>
              <BillingStatePicker value={stateCode} onChange={setStateCode} />
              <NoRefundPurchaseAck checked={acceptedNoRefund} onToggle={() => setAcceptedNoRefund((v) => !v)} />
            </>
          ) : null}
        </View>
      )}
    </View>
  );
}
