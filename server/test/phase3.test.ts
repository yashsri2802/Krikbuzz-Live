import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { InMemoryUserStore } from "../src/auth/store";
import { ChatMessage, InMemoryChatStore } from "../src/chat/store";
import { SlidingWindowRateLimiter } from "../src/chat/rateLimit";
import { BallSimulator } from "../src/match/simulator";
import { InMemoryMatchStore } from "../src/match/store";
import { scoreCompletedOver } from "../src/predictions/routes";
import { runsToBucket, scorePrediction } from "../src/predictions/scoring";
import { InMemoryPredictionStore } from "../src/predictions/store";

const TEST_SECRET = "phase3-test-secret";

function buildPhase3App(options?: {
  onChatMessage?: (matchId: string, msg: ChatMessage) => void;
  llmBlockText?: string;
}) {
  const userStore = new InMemoryUserStore();
  const matchStore = new InMemoryMatchStore();
  const predictionStore = new InMemoryPredictionStore();
  const chatStore = new InMemoryChatStore();
  const simulator = new BallSimulator(matchStore, {
    onOverComplete: (matchId, cycle, innings, overNum) => {
      void scoreCompletedOver(matchStore, predictionStore, matchId, cycle, innings, overNum);
    },
  });

  const app = createApp({
    userStore,
    matchStore,
    predictionStore,
    chatStore,
    simulator,
    jwtSecret: TEST_SECRET,
    chatRateLimiter: new SlidingWindowRateLimiter(5, 10_000),
    llmModerator: options?.llmBlockText
      ? async (text) =>
          text.includes(options.llmBlockText!)
            ? { allowed: false, reason: "Blocked by AI moderator" }
            : { allowed: true }
      : null,
    onChatMessage: options?.onChatMessage,
  });

  return { app, matchStore, predictionStore, chatStore, simulator };
}

describe("Prediction scoring rules", () => {
  it("maps runs to buckets and awards 10 / 3 / 0 points", () => {
    expect(runsToBucket(0)).toBe("0-5");
    expect(runsToBucket(5)).toBe("0-5");
    expect(runsToBucket(6)).toBe("6-10");
    expect(runsToBucket(10)).toBe("6-10");
    expect(runsToBucket(11)).toBe("11+");

    expect(scorePrediction("0-5", 4)).toBe(10);
    expect(scorePrediction("6-10", 4)).toBe(3);
    expect(scorePrediction("11+", 4)).toBe(0);
    expect(scorePrediction("6-10", 12)).toBe(3);
    expect(scorePrediction("0-5", 12)).toBe(0);
  });
});

describe("Predictions API & Leaderboard", () => {
  it("enforces auth, prevents duplicate predictions, locks started overs, and scores leaderboard", async () => {
    const { app, matchStore, predictionStore } = buildPhase3App();

    expect(
      (
        await request(app)
          .post("/api/matches/demo/predictions")
          .send({ innings: 1, over: 1, bucket: "6-10" })
      ).status
    ).toBe(401);

    const fan1 = await request(app).post("/api/auth/signup").send({
      email: "fan1@example.com",
      password: "password123",
      name: "Alice",
    });
    const fan2 = await request(app).post("/api/auth/signup").send({
      email: "fan2@example.com",
      password: "password123",
      name: "Bob",
    });

    const first = await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${fan1.body.token}`)
      .send({ innings: 1, over: 1, bucket: "6-10" });
    expect(first.status).toBe(201);

    // Duplicate prediction rejected
    const dup = await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${fan1.body.token}`)
      .send({ innings: 1, over: 1, bucket: "11+" });
    expect(dup.status).toBe(409);

    // Fan2 predicts 0-5 for over 1 before any ball is bowled
    const second = await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${fan2.body.token}`)
      .send({ innings: 1, over: 1, bucket: "0-5" });
    expect(second.status).toBe(201);

    // Bowl 6 legal balls totaling 8 runs (bucket 6-10)
    const runsPerBall = [1, 2, 1, 0, 4, 0];
    for (let i = 0; i < 6; i += 1) {
      await matchStore.appendBall("demo", {
        innings: 1,
        overNum: 1,
        ballInOver: i + 1,
        isLegal: true,
        runsBatter: runsPerBall[i],
        extras: 0,
        extraType: null,
        isWicket: false,
        wicketType: null,
        batter: "R. Sharma",
        bowler: "M. Starc",
      });
    }

    // Over 1 is now locked!
    const locked = await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${fan1.body.token}`)
      .send({ innings: 1, over: 1, bucket: "6-10" });
    expect(locked.status).toBe(409);

    await scoreCompletedOver(matchStore, predictionStore, "demo", 1, 1, 1);

    const lb = await request(app).get("/api/matches/demo/leaderboard");
    expect(lb.status).toBe(200);
    expect(lb.body.leaderboard).toEqual([
      {
        userId: fan1.body.user.id,
        name: "Alice",
        points: 10,
        exactHits: 1,
        totalPredictions: 1,
      },
      {
        userId: fan2.body.user.id,
        name: "Bob",
        points: 3,
        exactHits: 0,
        totalPredictions: 1,
      },
    ]);
  });
});

describe("Fan Chat API, rate limit, and moderation", () => {
  it("blocks abusive messages with HTTP 422 and enforces 5 msgs / 10s rate limit", async () => {
    const broadcasted: ChatMessage[] = [];
    const { app } = buildPhase3App({
      onChatMessage: (_matchId, msg) => broadcasted.push(msg),
      llmBlockText: "toxic-llm-phrase",
    });

    const fan = await request(app).post("/api/auth/signup").send({
      email: "chatter@example.com",
      password: "password123",
      name: "Chatter",
    });
    const token = fan.body.token;

    // Local guardrail blocks abuse -> 422
    const abuse = await request(app)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${token}`)
      .send({ text: "You are such an idiot" });
    expect(abuse.status).toBe(422);

    // LLM moderator blocks abuse -> 422
    const llmAbuse = await request(app)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${token}`)
      .send({ text: "this has toxic-llm-phrase inside" });
    expect(llmAbuse.status).toBe(422);

    // Note: above 2 attempts counted toward the rate limit window (5 max / 10s)
    // Send 3 clean messages -> 201
    for (let i = 1; i <= 3; i += 1) {
      const ok = await request(app)
        .post("/api/matches/demo/chat")
        .set("Authorization", `Bearer ${token}`)
        .send({ text: `Go India! #${i}` });
      expect(ok.status).toBe(201);
    }

    // 6th request in 10s window -> 429
    const limited = await request(app)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${token}`)
      .send({ text: "Too fast!" });
    expect(limited.status).toBe(429);

    expect(broadcasted).toHaveLength(3);

    const history = await request(app).get("/api/matches/demo/chat");
    expect(history.status).toBe(200);
    expect(history.body.messages).toHaveLength(3);
  });
});
