import { ID, Query } from "node-appwrite";
import { appwriteConfig, databases } from "./appwrite";

type TaskDocument = {
  $id: string;
  userKey: string;
  text: string;
  done: boolean;
  createdAt: string;
};

class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function normalizeUserKey(value: unknown): string {
  if (typeof value !== "string") throw new HttpError(400, "A user key is required.");
  const userKey = value.trim().toLowerCase();
  if (!/^[a-z0-9._-]{2,64}$/.test(userKey)) {
    throw new HttpError(400, "User keys may contain 2–64 letters, numbers, dots, underscores, or hyphens.");
  }
  return userKey;
}

function taskFromDocument(document: TaskDocument) {
  return {
    id: document.$id,
    text: document.text,
    done: Boolean(document.done),
    createdAt: document.createdAt,
  };
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new Error();
    }
    return body as Record<string, unknown>;
  } catch {
    throw new HttpError(400, "Request body must be valid JSON.");
  }
}

const server = Bun.serve({
  port: Number(process.env.PORT ?? 3000),
  async fetch(request) {
    const url = new URL(request.url);

    try {
      if (url.pathname === "/" && request.method === "GET") {
        return new Response(Bun.file("./index.html"), {
          headers: { "Content-Type": "text/html; charset=utf-8" },
        });
      }

      if (url.pathname === "/api/health" && request.method === "GET") {
        const result = await databases.listDocuments(
          appwriteConfig.databaseId,
          appwriteConfig.collectionId,
          [Query.limit(1)],
        );
        return json({
          ok: true,
          backend: "appwrite",
          databaseId: appwriteConfig.databaseId,
          collectionId: appwriteConfig.collectionId,
          sampleCount: result.documents.length,
        });
      }

      if (url.pathname === "/api/tasks" && request.method === "GET") {
        const userKey = normalizeUserKey(url.searchParams.get("userKey"));
        const result = await databases.listDocuments(
          appwriteConfig.databaseId,
          appwriteConfig.collectionId,
          [
            Query.equal("userKey", userKey),
            Query.orderDesc("createdAt"),
            Query.limit(100),
          ],
        );
        return json({
          tasks: result.documents.map((document) =>
            taskFromDocument(document as unknown as TaskDocument),
          ),
        });
      }

      if (url.pathname === "/api/tasks" && request.method === "POST") {
        const body = await readJson(request);
        const userKey = normalizeUserKey(body.userKey);
        const text = typeof body.text === "string" ? body.text.trim() : "";
        if (text.length < 3 || text.length > 120) {
          throw new HttpError(400, "Task text must be 3–120 characters.");
        }

        const document = await databases.createDocument(
          appwriteConfig.databaseId,
          appwriteConfig.collectionId,
          ID.unique(),
          {
            userKey,
            text,
            done: false,
            createdAt: new Date().toISOString(),
          },
        );
        return json({ task: taskFromDocument(document as unknown as TaskDocument) }, 201);
      }

      const taskMatch = url.pathname.match(/^\/api\/tasks\/([^/]+)$/);
      if (taskMatch && request.method === "PATCH") {
        const body = await readJson(request);
        if (typeof body.done !== "boolean") {
          throw new HttpError(400, "The done field must be boolean.");
        }
        const document = await databases.updateDocument(
          appwriteConfig.databaseId,
          appwriteConfig.collectionId,
          decodeURIComponent(taskMatch[1]),
          { done: body.done },
        );
        return json({ task: taskFromDocument(document as unknown as TaskDocument) });
      }

      if (taskMatch && request.method === "DELETE") {
        await databases.deleteDocument(
          appwriteConfig.databaseId,
          appwriteConfig.collectionId,
          decodeURIComponent(taskMatch[1]),
        );
        return json({ ok: true });
      }

      return json({ error: "Not found" }, 404);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      const message = error instanceof HttpError ? error.message : "Appwrite request failed.";
      console.error(error);
      return json({ error: message }, status);
    }
  },
});

console.log(`Todo app running at ${server.url}`);
