// functions/src/push.ts
// Sends through the Expo Push Service (which forwards to FCM on Android and APNs on iOS).
// It works from Expo Go on a physical iPhone, which matches the proposal's test setup.
// If you later move to a development build with native FCM tokens, replace only sendBatch().
import * as logger from "firebase-functions/logger";
import { db } from "./common";

export interface PushPayload {
  title: string;
  body: string;
  data?: Record<string, string>;
}

interface TokenRow {
  userId: string;
  token: string;
  docId: string;
}

const EXPO_URL = "https://exp.host/--/api/v2/push/send";

/** FR16: users who turned notifications off (notificationPreference === false) are skipped. */
async function usersWhoAllow(userIds: string[]): Promise<string[]> {
  if (userIds.length === 0) return [];
  const snaps = await db.getAll(...userIds.map((id) => db.doc(`users/${id}`)));
  return snaps.filter((s) => s.exists && s.get("notificationPreference") !== false).map((s) => s.id);
}

async function tokensFor(userIds: string[]): Promise<TokenRow[]> {
  const rows: TokenRow[] = [];
  for (let i = 0; i < userIds.length; i += 30) {
    // Firestore "in" accepts at most 30 values.
    const snap = await db.collection("pushTokens").where("userId", "in", userIds.slice(i, i + 30)).get();
    snap.docs.forEach((d) => rows.push({ userId: d.get("userId"), token: d.get("token"), docId: d.id }));
  }
  return rows;
}

/**
 * Notifies the given users on all their devices. `build` lets each recipient get
 * their own wording ("You missed..." vs "Mum missed..."). Returns how many
 * device messages Expo accepted (0 = nobody was reachable).
 */
export async function notifyUsers(userIds: string[], build: (userId: string) => PushPayload): Promise<number> {
  const allowed = await usersWhoAllow([...new Set(userIds)]);
  const tokens = await tokensFor(allowed);
  if (tokens.length === 0) return 0;

  const messages = tokens.map((t) => {
    const p = build(t.userId);
    return {
      to: t.token,
      title: p.title,
      body: p.body,
      data: p.data ?? {},
      sound: "default",
      priority: "high",
      channelId: "default",
    };
  });

  let accepted = 0;
  const stale: Promise<unknown>[] = [];
  for (let start = 0; start < messages.length; start += 100) {
    try {
      const res = await fetch(EXPO_URL, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          ...(process.env.EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` } : {}),
        },
        body: JSON.stringify(messages.slice(start, start + 100)),
      });
      const json = (await res.json()) as {
        data?: { status: string; details?: { error?: string } }[];
      };
      if (!Array.isArray(json.data)) {
        logger.error("Expo push rejected the request", json);
        continue;
      }
      json.data.forEach((ticket, i) => {
        if (ticket.status === "ok") accepted++;
        else if (ticket.details?.error === "DeviceNotRegistered") {
          // The app was uninstalled or the token expired: stop sending to it.
          stale.push(db.doc(`pushTokens/${tokens[start + i].docId}`).delete());
        }
      });
    } catch (e) {
      logger.error("Expo push request failed", e);
    }
  }
  await Promise.allSettled(stale);
  return accepted;
}
