// The nedito.app worker. Almost everything it serves is the built app, straight from the static
// assets; the one thing it does itself is take the anonymous usage counts (src/app/usage.ts) on
// POST /e and add each to a tally in Workers Analytics Engine.
//
// What is stored for a count: the event, its one value from a fixed list, the app's version, the
// visitor's country and region and the network that carried the request (its owner's name and
// number) as Cloudflare already reports them, and for a feedback reason the line its writer typed,
// if any. Never the IP address, the city, the user agent, a cookie, an identifier or anything from
// a diagram. Analytics Engine keeps rows for three months.
//
// The fields: blob1 event, blob2 value, blob3 country, blob4 app version, blob5 typed line,
// blob6 region, blob7 network owner, blob8 network number.
//
// Reading the counts (Cloudflare dashboard › Analytics Engine, or its SQL API), e.g. people who
// did something, per week:
//   SELECT toStartOfWeek(timestamp) AS week, SUM(_sample_interval) AS people
//   FROM nedito_usage WHERE blob1 = 'acted' GROUP BY week ORDER BY week
// and what got in the way, with what people wrote:
//   SELECT timestamp, blob2 AS reason, blob5 AS said FROM nedito_usage
//   WHERE blob1 = 'reason' ORDER BY timestamp DESC
// and which networks the visits come from, against how many of them did anything (a cloud
// provider's network with loads and no actions is bots):
//   SELECT blob7 AS network, blob8 AS asn, blob1 AS event, SUM(_sample_interval) AS n
//   FROM nedito_usage WHERE blob1 IN ('loaded', 'acted') GROUP BY network, asn, event ORDER BY n DESC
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
