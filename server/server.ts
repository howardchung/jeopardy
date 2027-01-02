import util from "node:util";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { createAdaptorServer } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { cors } from "hono/cors";
import os from "node:os";
import { Server } from "socket.io";
import { Room } from "./room.ts";
import { redis, getRedisCountDay } from "./redis.ts";
import { makeRoomName, makeUserName } from "./moniker.ts";
import config from "./config.ts";
import { getJDataStats } from "./jData.ts";
import fs from "node:fs";
import { createServer } from "node:https";

const rooms = new Map<string, Room>();
const app = new Hono();
app.use("*", cors());
app.use("*", compress());
app.use(serveStatic({ root: "./build" }));
app.get("/ping", async (c) => {
  return c.json("pong");
});

app.get("/metadata", async (c) => {
  return c.json(getJDataStats());
});

function getRoomPhase(room: Room, now: number): string {
  const pub = room.jpd.public;
  if (pub.round === "start") {
    return "idle";
  }
  if (pub.round === "end") {
    return "ended";
  }
  if (pub.waitingForWager && Object.keys(pub.waitingForWager).length > 0) {
    return "wagering";
  }
  if (
    pub.canNextQ ||
    pub.judgeArr.length > 0 ||
    pub.currentAnswer !== undefined
  ) {
    return "judging";
  }
  if (pub.currentQ) {
    if (pub.playClueEndTS > now) {
      return "reading";
    }
    if (pub.canBuzz) {
      return "buzzing";
    }
    return "answering";
  }
  return "selecting";
}

app.get("/debug", async (c) => {
  if (c.req.query("key") && c.req.query("key") === config.STATS_KEY) {
    if (fs.existsSync("./build/index.html")) {
      return c.html(fs.readFileSync("./build/index.html", "utf-8"));
    }
    c.status(404);
    return c.text("UI build not found. Run `npm run build` first.");
  } else {
    c.status(403);
    return c.json({ error: "Access Denied" });
  }
});

app.get("/stats", async (c) => {
  if (c.req.query("key") && c.req.query("key") === config.STATS_KEY) {
    const now = Date.now();
    const roomData: Array<{
      creationTime: Date;
      lastUpdateTime: Date;
      roomId: string;
      rosterLength: number;
      playerCount: number;
      spectatorCount: number;
      round: RoundName;
      phase: string;
      epNum?: string;
      airDate?: string;
      info?: string;
      cluesRemaining: number;
      cluesTotal: number;
      questionsAsked: number;
      currentClue?: {
        id: string;
        category: string;
        value: number;
        question?: string;
        answer?: string;
        dailyDouble: boolean;
      };
      players: Array<{
        id: string;
        name: string;
        score: number;
        connected: boolean;
        spectator: boolean;
        isHost: boolean;
        submitted: boolean;
        answer?: string;
        judge?: boolean | null;
        wager?: number;
        buzzed: boolean;
      }>;
      settings: {
        enableAIJudge: boolean;
        enableAIVoices: boolean;
        allowMultipleCorrect: boolean;
        hasHost: boolean;
      };
      isPermaRoom: boolean;
    }> = [];
    let currentUsers = 0;
    rooms.forEach((room) => {
      const connected = room.roster.filter((p) => p.connected);
      const playerCount = connected.filter((p) => !p.spectator).length;
      const spectatorCount = connected.filter((p) => p.spectator).length;
      const round = room.jpd.public.round;
      const roundQuestions =
        round === "jeopardy" ||
        round === "double" ||
        round === "triple" ||
        round === "final"
          ? room.jpd[round]
          : undefined;
      const cluesTotal = roundQuestions?.length ?? 0;
      const cluesRemaining = Object.keys(room.jpd.public.board).length;
      const currentQId = room.jpd.public.currentQ;
      const currentQObj = currentQId
        ? room.jpd.public.board[currentQId]
        : undefined;
      const currentClue = currentQObj
        ? {
            id: currentQId,
            category: currentQObj.category,
            value: room.jpd.public.currentValue || currentQObj.value,
            question: currentQObj.question,
            answer:
              room.jpd.public.currentAnswer ?? room.jpd.board[currentQId]?.a,
            dailyDouble: room.jpd.public.currentDailyDouble,
          }
        : undefined;
      const players = room.roster
        .map((p) => {
          const answer = Object.hasOwn(room.jpd.public.answers, p.id)
            ? room.jpd.public.answers[p.id]
            : Object.hasOwn(room.jpd.answers, p.id)
              ? room.jpd.answers[p.id]
              : undefined;
          const judge = Object.hasOwn(room.jpd.public.judges, p.id)
            ? room.jpd.public.judges[p.id]
            : undefined;
          const wager = Object.hasOwn(room.jpd.public.wagers, p.id)
            ? room.jpd.public.wagers[p.id]
            : Object.hasOwn(room.jpd.wagers, p.id)
              ? room.jpd.wagers[p.id]
              : undefined;
          return {
            id: p.id,
            name: p.name || p.id.slice(0, 8),
            score: room.jpd.public.scores[p.id] ?? 0,
            connected: p.connected,
            spectator: p.spectator,
            isHost: room.settings.host === p.id,
            submitted: Boolean(room.jpd.public.submitted[p.id]),
            answer,
            judge,
            wager,
            buzzed: Boolean(room.jpd.public.buzzes[p.id]),
          };
        })
        .sort((a, b) => {
          if (a.spectator !== b.spectator) return a.spectator ? 1 : -1;
          if (b.score !== a.score) return b.score - a.score;
          return a.connected === b.connected ? 0 : a.connected ? -1 : 1;
        });

      const obj = {
        creationTime: room.creationTime,
        lastUpdateTime: room.lastUpdateTime,
        roomId: room.roomId,
        rosterLength: connected.length,
        playerCount,
        spectatorCount,
        round,
        phase: getRoomPhase(room, now),
        epNum: room.jpd.public.epNum,
        airDate: room.jpd.public.airDate,
        info: room.jpd.public.info,
        cluesRemaining,
        cluesTotal,
        questionsAsked: room.jpd.stats?.questions ?? 0,
        currentClue,
        players,
        settings: {
          enableAIJudge: Boolean(room.settings.enableAIJudge),
          enableAIVoices: Boolean(room.settings.enableAIVoices),
          allowMultipleCorrect: Boolean(room.settings.allowMultipleCorrect),
          hasHost: Boolean(room.settings.host),
        },
        isPermaRoom: config.permaRooms.includes(room.roomId),
      };
      currentUsers += obj.rosterLength;
      roomData.push(obj);
    });
    // Sort newest first
    roomData.sort(
      (a, b) =>
        new Date(b.creationTime).getTime() - new Date(a.creationTime).getTime(),
    );
    const cpuUsage = os.loadavg();
    const redisUsage = (await redis?.info())
      ?.split("\n")
      .find((line) => line.startsWith("used_memory:"))
      ?.split(":")[1]
      .trim();
    const chatMessages = await getRedisCountDay("chatMessages");
    const newGamesLastDay = await getRedisCountDay("newGames");
    const customGamesLastDay = await getRedisCountDay("customGames");
    const humanJudgeLastDay = await getRedisCountDay("humanJudge");
    const bulkJudgeLastDay = await getRedisCountDay("bulkJudge");
    const aiJudgeLastDay = await getRedisCountDay("aiJudge");
    const aiShortcutLastDay = await getRedisCountDay("aiShortcut");
    const aiChatGptLastDay = await getRedisCountDay("aiChatGpt");
    const aiRefuseLastDay = await getRedisCountDay("aiRefuse");
    const undoLastDay = await getRedisCountDay("undo");
    const aiUndoLastDay = await getRedisCountDay("aiUndo");
    const aiVoiceLastDay = await getRedisCountDay("aiVoice");
    const savesLastDay = await getRedisCountDay("saves");
    const jeopardyResults = await redis?.llen("jpd:results");
    const aiJudges = await redis?.llen("jpd:aiJudges");

    return c.json({
      uptime: process.uptime(),
      roomCount: rooms.size,
      cpuUsage,
      redisUsage,
      memUsage: process.memoryUsage().rss,
      chatMessages,
      currentUsers,
      newGamesLastDay,
      customGamesLastDay,
      humanJudgeLastDay,
      bulkJudgeLastDay,
      aiJudgeLastDay,
      aiShortcutLastDay,
      aiChatGptLastDay,
      aiRefuseLastDay,
      undoLastDay,
      aiUndoLastDay,
      aiVoiceLastDay,
      savesLastDay,
      jeopardyResults,
      aiJudges,
      rooms: roomData,
    });
  } else {
    c.status(403);
    return c.json({ error: "Access Denied" });
  }
});

app.get("/jeopardyResults", async (c) => {
  if (c.req.query("key") && c.req.query("key") === config.STATS_KEY) {
    const data = await redis?.lrange("jpd:results", 0, -1);
    return c.json(data);
  } else {
    c.status(403);
    return c.json({ error: "Access Denied" });
  }
});

app.get("/aiJudges", async (c) => {
  if (c.req.query("key") && c.req.query("key") === config.STATS_KEY) {
    const data = await redis?.lrange("jpd:aiJudges", 0, -1);
    return c.json(data);
  } else {
    c.status(403);
    return c.json({ error: "Access Denied" });
  }
});

app.post("/createRoom", async (c) => {
  const genName = () => "/" + makeRoomName();
  let name = genName();
  // Keep retrying until no collision
  while (rooms.has(name)) {
    name = genName();
  }
  console.log("createRoom: ", name);
  const newRoom = new Room(io, name);
  newRoom.saveRoom();
  rooms.set(name, newRoom);
  return c.json({ name: name.slice(1) });
});

app.get("/generateName", async (c) => {
  return c.text(makeUserName());
});

setInterval(freeUnusedRooms, 5 * 60 * 1000);
async function freeUnusedRooms() {
  // Only run if redis persistence is turned on
  // Clean up rooms that are no longer in redis and empty
  // Frees up some JS memory space when process is long-running
  // If running without redis, keep rooms in memory
  // We don't currently attempt to reload rooms from redis on demand
  if (!redis) {
    return;
  }
  for (const [key, room] of rooms) {
    if (room.roster.length !== 0) {
      continue;
    }
    try {
      if (await redis.get(key)) {
        continue;
      }
    } catch (e) {
      console.error("Failed to check room in redis:", key, e);
      continue;
    }
    if (room.roster.length === 0 && rooms.get(key) === room) {
      room.destroy();
      rooms.delete(key);
      // Unregister the namespace to avoid dupes
      io._nsps.delete(key);
    }
  }
}

const server = createAdaptorServer({
  fetch: app.fetch,
  createServer:
    config.SSL_CRT_FILE && config.SSL_KEY_FILE
      ? createServer
      : undefined,
  serverOptions: config.SSL_KEY_FILE && config.SSL_CRT_FILE ? {
    key: fs.readFileSync(config.SSL_KEY_FILE),
    cert: fs.readFileSync(config.SSL_CRT_FILE),
  } : undefined,
});
const io = new Server(server, {
  cors: { origin: "*" },
  transports: ["websocket"],
});

if (redis) {
  // Load rooms from Redis
  console.log("loading rooms from redis");
  const keys = await redis.keys("/*");
  console.log(util.format("found %s rooms in redis", keys.length));
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const roomData = await redis.get(key);
    // console.log(key, roomData?.length);
    rooms.set(key, new Room(io, key, roomData));
  }
}
config.permaRooms.forEach((roomId) => {
  // Create the room if it doesn't exist
  if (!rooms.has(roomId)) {
    rooms.set(roomId, new Room(io, roomId));
  }
});
server.listen(Number(config.PORT));
