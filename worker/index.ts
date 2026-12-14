// The nedito.app worker. Almost everything it serves is the built app, straight from the static
// assets; the one thing it does itself is take the anonymous usage counts (src/app/usage.ts) on
// POST /e and add each to a tally in Workers Analytics Engine.
//
// What is stored for a count: the event, its one value from a fixed list, the app's version and
// the visitor's country as Cloudflare already reports it. Never the IP address, the user agent, a
// cookie, an identifier or anything from a diagram. Analytics Engine keeps rows for three months.
//
// Reading the counts (Cloudflare dashboard › Analytics Engine, or its SQL API), e.g. people who
// did something, per week:
//   SELECT toStartOfWeek(timestamp) AS week, SUM(_sample_interval) AS people
//   FROM nedito_usage WHERE blob1 = 'acted' GROUP BY week ORDER BY week
import { handleUsage, type UsageEnv } from "./events";

interface Env extends UsageEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (new URL(request.url).pathname === "/e") return handleUsage(request, env);
    return env.ASSETS.fetch(request);
  },
};
