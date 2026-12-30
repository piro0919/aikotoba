import { pickRecent, pushRecent, sortByName, type Account } from "./account";
import { fillCode } from "./autofill";
import { readPageQr } from "./page-qr";
import { deleteAccount, load, savePendingQr, saveRecentIds } from "./storage";
import { generateTotp, secondsLeft } from "./totp";

const list = document.getElementById("list")!;
const importButton = document.getElementById("import")!;
const headerBar = document.getElementById("period")!;

const DEFAULT_PERIOD = 30;

let recentIds: string[] = [];
const cards: { account: Account; code: HTMLElement; bar: HTMLElement | null; counter: number }[] = [];

importButton.addEventListener("click", async () => {
  // Capture before opening the import page, which becomes the active tab.
  const qr = await readPageQr();
  if (qr) {
    await savePendingQr(qr);
  }
  await browser.tabs.create({ url: browser.runtime.getURL("import.html") });
  window.close();
});

function createCard(account: Account): HTMLElement {
  const card = document.createElement("button");
  card.type = "button";
  card.className = "card";

  const issuer = document.createElement("div");
  issuer.className = "issuer";
  issuer.textContent = account.issuer || account.account;

  const code = document.createElement("div");
  code.className = "code";

  const name = document.createElement("div");
  name.className = "account";
  name.textContent = account.issuer ? account.account : "";

  card.append(issuer, code, name);

  let bar: HTMLElement | null = null;
  if (account.period !== DEFAULT_PERIOD) {
    bar = document.createElement("div");
    bar.className = "bar";
    card.append(bar);
  }
  cards.push({ account, code, bar, counter: -1 });

  card.addEventListener("click", async () => {
    // Compute now rather than reading the card, which may be blank before the
    // first tick or a period behind until the next one.
    const value = await generateTotp(account.secretHex, account);
    code.textContent = value;
    await navigator.clipboard.writeText(value);
    autofill(value);
    card.classList.add("copied");
    name.textContent = "コピーしました";
    setTimeout(() => {
      card.classList.remove("copied");
      name.textContent = account.issuer ? account.account : "";
    }, 1200);
    recentIds = pushRecent(recentIds, account.id);
    await saveRecentIds(recentIds);
  });

  return card;
}

// Wraps a card with a delete button. A lost secret can't be recovered, so it
// asks once more in the card's place.
function createDeletableCard(account: Account): HTMLElement {
  const label = [account.issuer, account.account].filter(Boolean).join(" / ");
  const row = document.createElement("div");
  row.className = "row";
  const card = createCard(account);

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "delete";
  remove.textContent = "×";
  remove.title = "削除";
  remove.setAttribute("aria-label", `${label}を削除`);
  row.append(card, remove);

  remove.addEventListener("click", () => {
    const confirm = document.createElement("div");
    confirm.className = "confirm";
    const question = document.createElement("p");
    question.textContent = `${label}を削除しますか？元に戻せません。`;
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "やめる";
    const accept = document.createElement("button");
    accept.type = "button";
    accept.className = "danger";
    accept.textContent = "削除する";
    confirm.append(question, cancel, accept);
    row.replaceChildren(confirm);
    cancel.focus();

    cancel.addEventListener("click", () => {
      row.replaceChildren(card, remove);
      remove.focus();
    });
    accept.addEventListener("click", async () => {
      accept.disabled = true;
      await deleteAccount(account.id);
      await render();
    });
  });
  return row;
}

async function autofill(value: string) {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) {
    return;
  }
  try {
    await browser.scripting.executeScript({
      target: { tabId: tab.id },
      func: fillCode,
      args: [value],
    });
  } catch {
    // Pages like about: or addons.mozilla.org don't allow scripts.
  }
}

function createSection(title: string, cards: HTMLElement[]): HTMLElement {
  const section = document.createElement("section");
  const heading = document.createElement("h2");
  heading.textContent = title;
  section.append(heading, ...cards);
  return section;
}

function updateBar(bar: HTMLElement, period: number, now: number) {
  const left = secondsLeft(period, now);
  bar.style.setProperty("--left", String(left / period));
  bar.classList.toggle("ending", left <= 5);
  bar.classList.toggle("reset", left === period);
}

async function tick() {
  const now = Date.now();
  updateBar(headerBar, DEFAULT_PERIOD, now);
  await Promise.all(
    cards.map(async (card) => {
      const { account, code, bar } = card;
      const counter = Math.floor(now / 1000 / account.period);
      if (counter !== card.counter) {
        card.counter = counter;
        code.textContent = await generateTotp(account.secretHex, { ...account, now });
      }
      if (bar) {
        updateBar(bar, account.period, now);
      }
    }),
  );
}

async function render() {
  const stored = await load();
  recentIds = stored.recentIds;
  cards.length = 0;
  list.replaceChildren();

  headerBar.hidden = stored.accounts.length === 0;
  if (stored.accounts.length === 0) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "empty";
    button.textContent = "アカウントを追加";
    button.addEventListener("click", () => importButton.click());
    list.append(button);
    return;
  }

  const recent = pickRecent(stored.accounts, recentIds);
  if (recent.length > 0) {
    list.append(createSection("最近", recent.map(createCard)));
  }
  list.append(createSection("すべて", sortByName(stored.accounts).map(createDeletableCard)));

  await tick();
}

render();
setInterval(tick, 1000);
