import { handleConfig } from "../../server/core.js";

export const config = { runtime: "edge" };

export const GET = (request: Request) => handleConfig(request);
export const OPTIONS = GET;
