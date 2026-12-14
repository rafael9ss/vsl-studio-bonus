import type { Context } from "@netlify/functions";
import { handleCollect } from "../../server/core.ts";

export default (request: Request, context: Context) =>
  handleCollect(request, {
    ip: context.ip ?? "0.0.0.0",
    country: context.geo?.country?.code ?? "",
    region: context.geo?.subdivision?.code ?? "",
  });
