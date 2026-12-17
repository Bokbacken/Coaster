const DATABASE = "coaster-studio";
const STORE = "recovery";
const RECORD = "latest";

export interface RecoverySession {
  project: string;
  savedAt: number;
  projectName: string;
  sharedProjectId: string | null;
  sharedProjectName: string | null;
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("Session storage is unavailable."));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open session storage."));
  });
}

async function transact<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE, mode);
    const request = action(transaction.objectStore(STORE));
    let result: T;
    request.onsuccess = () => { result = request.result; };
    request.onerror = () => reject(request.error ?? new Error("Session storage request failed."));
    transaction.onabort = () => { database.close(); reject(transaction.error ?? new Error("Session storage transaction failed.")); };
    transaction.oncomplete = () => { database.close(); resolve(result!); };
    transaction.onerror = () => { database.close(); reject(transaction.error ?? new Error("Session storage transaction failed.")); };
  });
}

export async function readRecoverySession(): Promise<RecoverySession | null> {
  const value = await transact<unknown>("readonly", (store) => store.get(RECORD));
  if (!value || typeof value !== "object") return null;
  const record = value as { id?: unknown; project?: unknown; savedAt?: unknown; projectName?: unknown; sharedProjectId?: unknown; sharedProjectName?: unknown };
  return record.id === RECORD && typeof record.project === "string" && typeof record.savedAt === "number" &&
    typeof record.projectName === "string" && (record.sharedProjectId === null || typeof record.sharedProjectId === "string") &&
    (record.sharedProjectName === undefined || record.sharedProjectName === null || typeof record.sharedProjectName === "string")
    ? { project: record.project, savedAt: record.savedAt, projectName: record.projectName,
      sharedProjectId: record.sharedProjectId as string | null,
      sharedProjectName: record.sharedProjectId === null ? null :
        record.sharedProjectName === undefined ? record.projectName : record.sharedProjectName as string | null }
    : null;
}

export async function writeRecoverySession(project: string, projectName: string, sharedProjectId: string | null, sharedProjectName: string | null): Promise<void> {
  await transact("readwrite", (store) => store.put({ id: RECORD, project, projectName, sharedProjectId, sharedProjectName, savedAt: Date.now() }));
}

export async function clearRecoverySession(): Promise<void> {
  await transact("readwrite", (store) => store.delete(RECORD));
}
