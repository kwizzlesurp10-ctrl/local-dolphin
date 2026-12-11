export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).end();
    return;
  }
  const raw = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
  const prompt = String(raw.prompt || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 240);
  if (!prompt) {
    res.status(400).json({ error: "empty" });
    return;
  }
  const target = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=512&height=512`;
  const upstream = await fetch(target, { headers: { Accept: "image/jpeg,image/png" } });
  if (!upstream.ok) {
    res.setHeader("x-up", String(upstream.status));
    const wait = upstream.headers.get("retry-after") || "45";
    res.setHeader("Retry-After", wait);
    res.setHeader("x-wait", wait);
    res.status(502).end();
    return;
  }
  const bytes = Buffer.from(await upstream.arrayBuffer());
  res.setHeader("Content-Type", upstream.headers.get("content-type") || "image/jpeg");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.status(200).send(bytes);
}
