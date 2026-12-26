// Lets the web app, which lives on another address, call a function from the browser.
// Any origin is fine: there are no cookies, so a page without the user's token gets a 401.
const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Max-Age": "86400",
};

export async function withCors(
  req: Request,
  handler: (req: Request) => Promise<Response>,
): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: HEADERS });
  }
  const res = await handler(req);
  for (const [name, value] of Object.entries(HEADERS)) {
    res.headers.set(name, value);
  }
  return res;
}
