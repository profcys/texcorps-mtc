/** Seeds the knowledge base (lecture PDF 27 pages + required references) into Firestore. Run with GOOGLE_APPLICATION_CREDENTIALS set. */
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import type { Deps } from "../context.js";
import { LocalFileStore } from "../files/store.js";
import { seedKnowledgeBase } from "../rag/index.js";
import { MemorySecretStore } from "../secrets/memory.js";
import { FirestoreStore } from "../store/firestore.js";

initializeApp();
const deps: Deps = { store: new FirestoreStore(getFirestore()), secrets: new MemorySecretStore(), providers: {}, devMode: false, adminEmails: [], verifyToken: async () => null, fileStore: new LocalFileStore() };
await seedKnowledgeBase(deps, "seed-script");
console.log("Knowledge base seeded.");
