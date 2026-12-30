import type { Account } from "./account";

interface Stored {
  accounts: Account[];
  recentIds: string[];
}

export async function load(): Promise<Stored> {
  const stored = await browser.storage.local.get(["accounts", "recentIds"]);
  return {
    accounts: (stored.accounts as Account[] | undefined) ?? [],
    recentIds: (stored.recentIds as string[] | undefined) ?? [],
  };
}

export async function saveAccounts(accounts: Account[]): Promise<void> {
  await browser.storage.local.set({ accounts });
}

export async function deleteAccount(id: string): Promise<void> {
  const { accounts, recentIds } = await load();
  await browser.storage.local.set({
    accounts: accounts.filter((account) => account.id !== id),
    recentIds: recentIds.filter((recentId) => recentId !== id),
  });
}

export async function saveRecentIds(recentIds: string[]): Promise<void> {
  await browser.storage.local.set({ recentIds });
}

// Hands a QR code from the popup to the import page. It holds a secret, so it
// stays in memory and is dropped as soon as it is read.
export async function savePendingQr(text: string): Promise<void> {
  await browser.storage.session.set({ pendingQr: text });
}

export async function takePendingQr(): Promise<string | null> {
  const { pendingQr } = await browser.storage.session.get("pendingQr");
  await browser.storage.session.remove("pendingQr");
  return typeof pendingQr === "string" ? pendingQr : null;
}
