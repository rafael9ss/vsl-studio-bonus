import { handleCta } from "../server/core.js";
import { visitor } from "./_visitor.js";

export const config = { runtime: "edge" };

export const POST = (request: Request) => handleCta(request, visitor(request));
export const OPTIONS = POST;
