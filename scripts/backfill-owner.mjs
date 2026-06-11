import { Client, Databases, ID, Permission, Query, Role } from "node-appwrite";

const OWNER_USER_ID = process.env.OWNER_USER_ID || "68efbd48002488e79301";
const TARGET_BRAND = "Audi";
const TARGET_MODEL = "A4";

function readEnv(name, fallback) {
  const value = process.env[name] || fallback;
  if (!value) throw new Error(`Missing env var: ${name}`);
  return value;
}

const endpoint = readEnv("APPWRITE_ENDPOINT", process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT);
const projectId = readEnv("APPWRITE_PROJECT_ID", process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID);
const apiKey = readEnv("APPWRITE_API_KEY");
const dbId = readEnv("APPWRITE_DB_ID", process.env.NEXT_PUBLIC_DB_ID);
const carsCol = readEnv("APPWRITE_CARS_COLLECTION_ID", process.env.NEXT_PUBLIC_CARS_ID);
const logsCol = readEnv("APPWRITE_FUELLOGS_COLLECTION_ID", process.env.NEXT_PUBLIC_FUELLOGS_ID);

const client = new Client().setEndpoint(endpoint).setProject(projectId).setKey(apiKey);
const db = new Databases(client);

async function ensureAudiCar() {
  const existing = await db.listDocuments(dbId, carsCol, [
    Query.equal("ownerUserId", OWNER_USER_ID),
    Query.equal("brand", TARGET_BRAND),
    Query.equal("model", TARGET_MODEL),
    Query.limit(1),
  ]);

  if (existing.total > 0) {
    return existing.documents[0];
  }

  const created = await db.createDocument(
    dbId,
    carsCol,
    ID.unique(),
    {
      ownerUserId: OWNER_USER_ID,
      brand: TARGET_BRAND,
      model: TARGET_MODEL,
      nickname: "",
    },
    [
      Permission.read(Role.user(OWNER_USER_ID)),
      Permission.update(Role.user(OWNER_USER_ID)),
      Permission.delete(Role.user(OWNER_USER_ID)),
    ],
  );

  return created;
}

async function listAll(collectionId) {
  const output = [];
  let cursor = null;

  for (;;) {
    const query = [Query.limit(100)];
    if (cursor) query.push(Query.cursorAfter(cursor));

    const page = await db.listDocuments(dbId, collectionId, query);
    output.push(...page.documents);

    if (page.documents.length < 100) break;
    cursor = page.documents.at(-1).$id;
  }

  return output;
}

async function run() {
  console.log(`Backfilling ownerUserId=${OWNER_USER_ID}`);
  const audiCar = await ensureAudiCar();
  console.log(`Using Audi car: ${audiCar.$id}`);

  const cars = await listAll(carsCol);
  for (const car of cars) {
    await db.updateDocument(dbId, carsCol, car.$id, {
      ownerUserId: OWNER_USER_ID,
    });
  }
  console.log(`Updated ${cars.length} cars`);

  const logs = await listAll(logsCol);
  for (const log of logs) {
    const patch = {
      ownerUserId: OWNER_USER_ID,
      carId: audiCar.$id,
      receiptFileIds:
        Array.isArray(log.receiptFileIds) && log.receiptFileIds.length > 0
          ? log.receiptFileIds
          : log.receiptFileId
            ? [log.receiptFileId]
            : [],
    };

    await db.updateDocument(dbId, logsCol, log.$id, patch);
  }
  console.log(`Updated ${logs.length} fuel logs`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
