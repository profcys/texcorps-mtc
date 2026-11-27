// Generates firestore.serverless.rules from the template with the first-admin email list.
// Usage: ADMIN_EMAILS="a@x.com,b@y.com" node scripts/build-rules.mjs
import fs from "node:fs";
const emails = (process.env.ADMIN_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
if (!emails.length) { console.error("ADMIN_EMAILS is required"); process.exit(1); }
if (emails.some((e) => !/^[^\s'"@]+@[^\s'"@]+$/.test(e))) { console.error("invalid email in ADMIN_EMAILS"); process.exit(1); }
const tpl = fs.readFileSync(new URL("../firestore.serverless.rules.tpl", import.meta.url), "utf8");
fs.writeFileSync(new URL("../firestore.serverless.rules", import.meta.url), tpl.replaceAll("__ADMIN_EMAILS__", JSON.stringify(emails).replace(/"/g, "'")));
console.log("firestore.serverless.rules written for", emails.length, "admin(s)");
