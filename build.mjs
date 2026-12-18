import { access } from "node:fs/promises";

await access("index.html");
console.log("Static site ready: index.html");

