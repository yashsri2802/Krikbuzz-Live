import WebSocket from "ws";

/**
 * 50-client WebSocket fan-out load test for Krikbuzz Live.
 * Usage:
 *   npx tsx scripts/load-test.ts [wsBaseUrl] [matchId] [clientCount] [durationMs]
 * Example:
 *   npx tsx scripts/load-test.ts wss://krikbuzz-live-mchq.onrender.com demo 50 12000
 */

const baseUrl = process.argv[2] ?? "ws://127.0.0.1:3000";
const matchId = process.argv[3] ?? "demo";
const clientCount = Number(process.argv[4] ?? 50);
const durationMs = Number(process.argv[5] ?? 12_000);

interface ClientStats {
  connected: boolean;
  receivedSeqs: Set<number>;
  firstArrivalBySeq: Map<number, number>;
  errors: number;
}

async function run() {
  const cleanBase = baseUrl.replace(/\/$/, "");
  const httpBase = cleanBase.replace(/^wss:/, "https:").replace(/^ws:/, "http:");

  // Fetch current latestSeq so all 50 clients start from the same live point
  const matchesRes = await fetch(`${httpBase}/api/matches`);
  if (!matchesRes.ok) {
    throw new Error(`Failed to fetch /api/matches: ${matchesRes.status}`);
  }
  const matchesData = (await matchesRes.json()) as {
    matches: Array<{ id: string; scoreboard: { latestSeq: number } }>;
  };
  const target = matchesData.matches.find((m) => m.id === matchId);
  const startSeq = target?.scoreboard.latestSeq ?? 0;

  console.log(
    `Opening ${clientCount} WebSocket clients on ${cleanBase}/ws?matchId=${matchId}&since=${startSeq} for ${durationMs}ms...`
  );

  const clients: WebSocket[] = [];
  const stats: ClientStats[] = [];
  const seqFirstSeen = new Map<number, number>();
  const seqSpreads = new Map<number, number[]>();

  await Promise.all(
    Array.from({ length: clientCount }, (_, idx) => {
      const s: ClientStats = {
        connected: false,
        receivedSeqs: new Set(),
        firstArrivalBySeq: new Map(),
        errors: 0,
      };
      stats.push(s);

      return new Promise<void>((resolve) => {
        const ws = new WebSocket(
          `${cleanBase}/ws?matchId=${encodeURIComponent(matchId)}&since=${startSeq}`
        );
        clients.push(ws);

        const done = () => resolve();
        const timer = setTimeout(done, 8000);

        ws.once("open", () => {
          s.connected = true;
          clearTimeout(timer);
          done();
        });

        ws.on("message", (raw) => {
          try {
            const msg = JSON.parse(raw.toString()) as { type?: string; seq?: number };
            if (msg.type === "ball" && typeof msg.seq === "number" && msg.seq > startSeq) {
              const now = Date.now();
              if (!s.receivedSeqs.has(msg.seq)) {
                s.receivedSeqs.add(msg.seq);
                s.firstArrivalBySeq.set(msg.seq, now);
                if (!seqFirstSeen.has(msg.seq)) {
                  seqFirstSeen.set(msg.seq, now);
                }
                const delta = now - (seqFirstSeen.get(msg.seq) ?? now);
                const list = seqSpreads.get(msg.seq) ?? [];
                list.push(delta);
                seqSpreads.set(msg.seq, list);
              }
            }
          } catch {
            // ignore malformed
          }
        });

        ws.on("error", (err) => {
          s.errors += 1;
          if (idx === 0) console.error("Client 0 error:", err.message);
          clearTimeout(timer);
          done();
        });
      });
    })
  );

  const connectedCount = stats.filter((s) => s.connected).length;
  console.log(`Connected: ${connectedCount}/${clientCount} clients. Listening for ${durationMs}ms...`);

  await new Promise((resolve) => setTimeout(resolve, durationMs));

  for (const ws of clients) {
    try {
      ws.close();
    } catch {
      // ignore
    }
  }

  const allSeqs = Array.from(seqSpreads.keys()).sort((a, b) => a - b);
  let maxSpreadMs = 0;
  let fullDeliverySeqs = 0;

  for (const seq of allSeqs) {
    const arrivals = seqSpreads.get(seq) ?? [];
    const maxDelta = arrivals.length > 0 ? Math.max(...arrivals) : 0;
    if (maxDelta > maxSpreadMs) maxSpreadMs = maxDelta;
    if (arrivals.length === connectedCount) fullDeliverySeqs += 1;
    console.log(
      `  seq ${seq}: delivered to ${arrivals.length}/${connectedCount} clients | fan-out spread: ${maxDelta}ms`
    );
  }

  const totalErrors = stats.reduce((sum, s) => sum + s.errors, 0);
  console.log("\n=== Load Test Summary ===");
  console.log(`Clients connected : ${connectedCount}/${clientCount}`);
  console.log(`Socket errors     : ${totalErrors}`);
  console.log(`Balls observed    : ${allSeqs.length}`);
  console.log(`100% delivered    : ${fullDeliverySeqs}/${allSeqs.length}`);
  console.log(`Max fan-out spread: ${maxSpreadMs}ms (target: < 1000ms)`);

  if (connectedCount < clientCount || maxSpreadMs >= 1000 || fullDeliverySeqs < allSeqs.length) {
    console.warn("WARNING: One or more load-test targets were not fully met.");
    process.exitCode = 1;
  } else {
    console.log("PASS: All connected clients received every ball within 1s!");
  }
}

run().catch((err) => {
  console.error("Load test failed:", err);
  process.exit(1);
});
