import type { Handler } from "@netlify/functions";
import { handleApiRequest } from "../../server/http.js";

export const handler: Handler = async (event) => {
  const { status, body } = await handleApiRequest(event.httpMethod, event.body ?? "");
  return { statusCode: status, headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
};
