import { Client, Databases } from "node-appwrite";

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export const appwriteConfig = {
  endpoint: requiredEnv("APPWRITE_ENDPOINT"),
  projectId: requiredEnv("APPWRITE_PROJECT_ID"),
  databaseId: requiredEnv("APPWRITE_DATABASE_ID"),
  collectionId: requiredEnv("APPWRITE_COLLECTION_ID"),
};

const client = new Client()
  .setEndpoint(appwriteConfig.endpoint)
  .setProject(appwriteConfig.projectId)
  .setKey(requiredEnv("APPWRITE_API_KEY"));

export const databases = new Databases(client);
