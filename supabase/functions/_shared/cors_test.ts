import { withCors } from "./cors.ts";

Deno.test("the browser's preflight never reaches the handler", async () => {
  const res = await withCors(
    new Request("http://local/speak", { method: "OPTIONS" }),
    () => Promise.reject(new Error("handler was called")),
  );
  if (res.status !== 204) throw new Error(`status ${res.status}`);
  if (!res.headers.get("Access-Control-Allow-Headers")?.includes("auth")) {
    throw new Error("authorization header not allowed");
  }
});

Deno.test("errors are readable by the web app too", async () => {
  const res = await withCors(
    new Request("http://local/speak", { method: "POST" }),
    () => Promise.resolve(Response.json({ error: "x" }, { status: 401 })),
  );
  if (res.status !== 401) throw new Error(`status ${res.status}`);
  if (res.headers.get("Access-Control-Allow-Origin") !== "*") {
    throw new Error("missing header");
  }
});
