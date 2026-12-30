import { sortByName, type Account } from "./account";
import { EncryptedBackupError, mergeAccounts, parseBackup, type ParseResult } from "./backup";
import { parseQr } from "./qr";
import { startScan } from "./scan";
import { load, saveAccounts, takePendingQr } from "./storage";

const input = document.getElementById("file") as HTMLInputElement;
const result = document.getElementById("result")!;
const scanButton = document.getElementById("scan") as HTMLButtonElement;
const video = document.getElementById("camera") as HTMLVideoElement;
const found = document.getElementById("found") as HTMLFormElement;
const foundList = document.getElementById("found-list")!;

function showResult(text: string, isError = false) {
  result.textContent = text;
  result.className = isError ? "error" : "";
}

async function importAccounts(parsed: ParseResult) {
  const stored = await load();
  const merged = mergeAccounts(stored.accounts, parsed.accounts, () => crypto.randomUUID());
  await saveAccounts(merged.accounts);

  const lines = [`${merged.added}件を読み込みました。`];
  const duplicated = parsed.accounts.length - merged.added;
  if (duplicated > 0) {
    lines.push(`${duplicated}件は重複していたため飛ばしました。`);
  }
  if (parsed.skipped > 0) {
    lines.push(`${parsed.skipped}件は対応していない形式のため飛ばしました。`);
  }
  showResult(lines.join("\n"));
}

input.addEventListener("change", async () => {
  const file = input.files?.[0];
  if (!file) {
    return;
  }
  input.value = "";
  resetScan();

  try {
    await importAccounts(parseBackup(await file.text()));
  } catch (error) {
    showResult(
      error instanceof EncryptedBackupError
        ? "暗号化されたバックアップは読み込めません。暗号化しない形式で書き出したファイルを選んでください。"
        : "このファイルは読み込めませんでした。",
      true,
    );
  }
});

let stopCamera: (() => void) | null = null;
let knownSecrets = new Set<string>();
let scanned: { account: Omit<Account, "id">; checkbox: HTMLInputElement }[] = [];
let skipped = 0;
let batchId = "";
let readIndexes = new Set<number>();

function endCamera() {
  stopCamera?.();
  stopCamera = null;
  video.hidden = true;
  scanButton.textContent = "カメラでQRコードを読む";
}

function resetScan() {
  endCamera();
  scanned = [];
  skipped = 0;
  batchId = "";
  readIndexes = new Set();
  foundList.replaceChildren();
  found.hidden = true;
  showResult("");
}

async function loadKnownSecrets() {
  knownSecrets = new Set((await load()).accounts.map((account) => account.secretHex));
}

function addFound(account: Omit<Account, "id">) {
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.checked = true;
  const name = document.createElement("span");
  name.textContent = [account.issuer, account.account].filter(Boolean).join(" / ");
  const label = document.createElement("label");
  label.append(checkbox, name);
  foundList.append(label);
  scanned.push({ account, checkbox });
  found.hidden = false;
}

function onRead(text: string) {
  const parsed = parseQr(text);
  if (!parsed) {
    showResult("認証用のQRコードではないようです。", true);
    return;
  }

  const { id, index, size } = parsed.batch;
  if (id !== batchId) {
    batchId = id;
    readIndexes = new Set();
  }
  if (!readIndexes.has(index)) {
    readIndexes.add(index);
    skipped += parsed.skipped;
    for (const account of sortByName(parsed.accounts)) {
      if (!knownSecrets.has(account.secretHex)) {
        knownSecrets.add(account.secretHex);
        addFound(account);
      }
    }
  }

  if (readIndexes.size < size) {
    showResult(`${size}枚中${readIndexes.size}枚を読みました。次のQRコードを見せてください。`);
    return;
  }
  endCamera();
  const lines = [
    scanned.length > 0
      ? `新しいアカウントが${scanned.length}件あります。`
      : "新しいアカウントはありませんでした。",
  ];
  if (skipped > 0) {
    lines.push(`${skipped}件は対応していない形式のため飛ばしました。`);
  }
  showResult(lines.join("\n"));
}

scanButton.addEventListener("click", async () => {
  if (stopCamera) {
    endCamera();
    showResult("");
    return;
  }
  resetScan();
  scanButton.disabled = true;
  try {
    await loadKnownSecrets();
    video.hidden = false;
    stopCamera = await startScan(video, onRead);
    scanButton.textContent = "カメラを止める";
  } catch (error) {
    endCamera();
    const name = error instanceof DOMException ? error.name : "";
    showResult(
      name === "NotAllowedError"
        ? "カメラの使用が許可されていません。Firefoxの確認画面で許可してください。"
        : name === "NotFoundError"
          ? "カメラが見つかりませんでした。"
          : "カメラを使えませんでした。ほかのアプリが使っていないか確認してください。",
      true,
    );
  } finally {
    scanButton.disabled = false;
  }
});

found.addEventListener("submit", async (event) => {
  event.preventDefault();
  const accounts = scanned.filter(({ checkbox }) => checkbox.checked).map(({ account }) => account);
  const parsed = { accounts, skipped };
  resetScan();
  await importAccounts(parsed);
});

// The popup leaves a code here when the page it was opened on shows one.
const pendingQr = await takePendingQr();
if (pendingQr) {
  await loadKnownSecrets();
  onRead(pendingQr);
}
