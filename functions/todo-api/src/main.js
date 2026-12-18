import { Client, ID, Query, TablesDB } from "node-appwrite";

const databaseId = "focus";
const tableId = "tasks";

function normalizeUserKey(value) {
  if (typeof value !== "string") throw new Error("A user key is required.");
  const userKey = value.trim().toLowerCase();
  if (!/^[a-z0-9._-]{2,64}$/.test(userKey)) {
    throw new Error("Invalid user key.");
  }
  return userKey;
}

function taskFromRow(row) {
  return {
    id: row.$id,
    text: row.text,
    done: Boolean(row.done),
    createdAt: row.createdAt,
  };
}

function requestBody(req) {
  if (req.bodyJson && typeof req.bodyJson === "object") return req.bodyJson;
  if (!req.bodyRaw) return {};
  return JSON.parse(req.bodyRaw);
}

export default async ({ req, res, error: logError }) => {
  try {
    const client = new Client()
      .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
      .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
      .setKey(req.headers["x-appwrite-key"]);
    const tablesDB = new TablesDB(client);
    const requestUrl = new URL(req.url || req.path || "/", "https://todo-api.local");
    const path = requestUrl.pathname;

    if (req.method === "GET" && path === "/api/health") {
      const result = await tablesDB.listRows({
        databaseId,
        tableId,
        queries: [Query.limit(1)],
      });
      return res.json({ ok: true, backend: "appwrite-function", sampleCount: result.rows.length });
    }

    if (req.method === "GET" && path === "/api/tasks") {
      const userKey = normalizeUserKey(requestUrl.searchParams.get("userKey"));
      const result = await tablesDB.listRows({
        databaseId,
        tableId,
        queries: [
          Query.equal("userKey", userKey),
          Query.orderDesc("createdAt"),
          Query.limit(100),
        ],
      });
      return res.json({ tasks: result.rows.map(taskFromRow) });
    }

    if (req.method === "POST" && path === "/api/tasks") {
      const body = requestBody(req);
      const userKey = normalizeUserKey(body.userKey);
      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (text.length < 3 || text.length > 120) {
        return res.json({ error: "Task text must be 3–120 characters." }, 400);
      }
      const row = await tablesDB.createRow({
        databaseId,
        tableId,
        rowId: ID.unique(),
        data: { userKey, text, done: false, createdAt: new Date().toISOString() },
      });
      return res.json({ task: taskFromRow(row) }, 201);
    }

    const taskMatch = path.match(/^\/api\/tasks\/([^/]+)$/);
    if (taskMatch && req.method === "PATCH") {
      const body = requestBody(req);
      if (typeof body.done !== "boolean") {
        return res.json({ error: "The done field must be boolean." }, 400);
      }
      const row = await tablesDB.updateRow({
        databaseId,
        tableId,
        rowId: decodeURIComponent(taskMatch[1]),
        data: { done: body.done },
      });
      return res.json({ task: taskFromRow(row) });
    }

    if (taskMatch && req.method === "DELETE") {
      await tablesDB.deleteRow({
        databaseId,
        tableId,
        rowId: decodeURIComponent(taskMatch[1]),
      });
      return res.json({ ok: true });
    }

    return res.json({ error: "Not found" }, 404);
  } catch (caught) {
    logError(caught instanceof Error ? caught.message : String(caught));
    return res.json({ error: caught instanceof Error ? caught.message : "Appwrite request failed." }, 500);
  }
};

