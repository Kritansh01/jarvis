import { withCors } from "../_shared/cors.ts";
import { handle } from "./handler.ts";

Deno.serve((req) =>
  withCors(req, (r) => handle(r, (name) => Deno.env.get(name)))
);
