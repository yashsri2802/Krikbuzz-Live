import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { BatchedCommentaryWorker, CommentaryUpdate } from "../src/ai/commentary";
import { LlmClient } from "../src/ai/llm";
import { generateInningsSummary } from "../src/ai/summary";
import { InMemoryMatchStore } from "../src/match/store";

const mockLlm: LlmClient = {
  async complete(_sys, user) {
    if (user.includes("seq")) {
      const batch = JSON.parse(user) as Array<{ seq: number; batter: string; runsBatter: number }>;
      return JSON.stringify(
        batch.map((b) => ({ seq: b.seq, line: `AI line: ${b.batter} gets ${b.runsBatter}.` }))
      );
    }
    return "India finished strongly with a solid total.";
  },
};

describe("Phase 4 AI features & guardrails", () => {
  it("answers Ask the match with exact stored stats and refuses unanswerable questions", async () => {
    const matchStore = new InMemoryMatchStore();
    await matchStore.appendBall("demo", {
      innings: 1,
      overNum: 1,
      ballInOver: 1,
      isLegal: true,
      runsBatter: 6,
      extras: 0,
      extraType: null,
      isWicket: false,
      wicketType: null,
      batter: "V. Kohli",
      bowler: "M. Starc",
      commentary: "SIX!",
    });
    await matchStore.appendBall("demo", {
      innings: 1,
      overNum: 1,
      ballInOver: 2,
      isLegal: true,
      runsBatter: 4,
      extras: 0,
      extraType: null,
      isWicket: false,
      wicketType: null,
      batter: "V. Kohli",
      bowler: "M. Starc",
      commentary: "FOUR!",
    });
    await matchStore.appendBall("demo", {
      innings: 1,
      overNum: 1,
      ballInOver: 3,
      isLegal: true,
      runsBatter: 0,
      extras: 0,
      extraType: null,
      isWicket: true,
      wicketType: "caught",
      batter: "R. Sharma",
      bowler: "P. Cummins",
      commentary: "OUT!",
    });

    const summary = await generateInningsSummary(
      "demo",
      1,
      1,
      "India",
      await matchStore.getCycleBalls("demo", 1),
      mockLlm
    );

    const app = createApp({
      matchStore,
      llmClient: mockLlm,
      getLatestSummary: () => summary,
    });

    const topScorer = await request(app)
      .post("/api/matches/demo/ask")
      .send({ question: "Who is the top scorer?" });
    expect(topScorer.status).toBe(200);
    expect(topScorer.body.refused).toBe(false);
    expect(topScorer.body.answer).toContain("V. Kohli");
    expect(topScorer.body.answer).toContain("10 runs");

    const topBowler = await request(app)
      .post("/api/matches/demo/ask")
      .send({ question: "Who is the top bowler?" });
    expect(topBowler.status).toBe(200);
    expect(topBowler.body.answer).toContain("P. Cummins");
    expect(topBowler.body.answer).toContain("1 wicket");

    const boundaries = await request(app)
      .post("/api/matches/demo/ask")
      .send({ question: "How many boundaries so far?" });
    expect(boundaries.status).toBe(200);
    expect(boundaries.body.answer).toContain("1 four");
    expect(boundaries.body.answer).toContain("1 six");

    const career = await request(app)
      .post("/api/matches/demo/ask")
      .send({ question: "What is Virat Kohli's career average?" });
    expect(career.status).toBe(200);
    expect(career.body.refused).toBe(true);

    const future = await request(app)
      .post("/api/matches/demo/ask")
      .send({ question: "Who will win the next match?" });
    expect(future.status).toBe(200);
    expect(future.body.refused).toBe(true);

    const sumRes = await request(app).get("/api/matches/demo/summary");
    expect(sumRes.status).toBe(200);
    expect(sumRes.body.summary.highlights).toHaveLength(3);
    expect(sumRes.body.summary.highlights[0]).toContain("10/1");
  });

  it("batches commentary updates without blocking", async () => {
    const updates: CommentaryUpdate[] = [];
    const worker = new BatchedCommentaryWorker(mockLlm, (u) => updates.push(u), 5000, 5);
    const store = new InMemoryMatchStore();
    const { ball } = await store.appendBall("demo", {
      innings: 1,
      overNum: 1,
      ballInOver: 1,
      isLegal: true,
      runsBatter: 4,
      extras: 0,
      extraType: null,
      isWicket: false,
      wicketType: null,
      batter: "S. Gill",
      bowler: "M. Starc",
    });

    worker.enqueue(ball);
    await worker.flush();
    worker.stop();

    expect(updates).toHaveLength(1);
    expect(updates[0].seq).toBe(1);
    expect(updates[0].commentary).toContain("S. Gill");
  });
});
