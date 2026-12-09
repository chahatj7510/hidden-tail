/*
 * chat.js: runs the chat view of the page (the part inside #chatView in index.html).
 * It shows messages and buttons. All of Scout's thinking happens in scout.js.
 * app.js decides when the chat view is on screen and calls ScoutChat.open().
 *
 * Safety note: everything typed by the client is shown with textContent,
 * never as HTML, so nobody can inject code into the page.
 */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  let business = null;
  let chat = null;
  let busy = false;          // true while Scout is "typing"
  let clientSpoke = false;   // has the client sent anything yet?
  let pendingSwitch = null;  // business waiting for "Start over?"

  // ───────── Business picker ─────────

  function bizCard(b) {
    const a = document.createElement("a");
    a.className = "card biz-card";
    a.href = "#/chat/" + b.id;
    a.style.setProperty("--accent", b.accent);
    a.addEventListener("click", (e) => { e.preventDefault(); askToSwitch(b); });
    [["emoji", b.emoji], ["label", b.label], ["name", b.name], ["blurb", b.blurb]].forEach(([cls, text]) => {
      const span = document.createElement("span");
      span.className = cls;
      span.textContent = text;
      a.appendChild(span);
    });
    return a;
  }

  function renderPicker() {
    const list = $("bizList");
    list.textContent = "";
    BUSINESSES.forEach((b) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "biz-option";
      btn.style.setProperty("--accent", b.accent);
      btn.style.setProperty("--bg", b.background);
      btn.setAttribute("aria-pressed", business && business.id === b.id ? "true" : "false");
      const emoji = document.createElement("span");
      emoji.className = "emoji";
      emoji.textContent = b.emoji;
      const name = document.createElement("span");
      name.textContent = b.name;
      btn.append(emoji, name);
      btn.addEventListener("click", () => askToSwitch(b));
      list.appendChild(btn);
    });
    const grid = $("welcomeGrid");
    grid.textContent = "";
    BUSINESSES.forEach((b) => grid.appendChild(bizCard(b)));
  }

  // Changing the business mid-chat asks first (docs/ui-design.md 3.2).
  function askToSwitch(b) {
    if (business && b.id === business.id) return;
    if (!clientSpoke) { start(b); return; }
    pendingSwitch = b;
    keepLink();   // the link keeps naming the current chat until the client says "Start over"
    $("switchText").textContent = "Start over with " + b.name + "? This chat will be cleared.";
    $("switchNotice").hidden = false;
  }

  // ───────── Starting a chat ─────────

  function start(b) {
    business = b;
    chat = Scout.newChat(b);
    clientSpoke = false;
    busy = false;
    pendingSwitch = null;
    $("switchNotice").hidden = true;

    document.documentElement.style.setProperty("--accent", b.accent);
    document.documentElement.style.setProperty("--bg", b.background);
    $("bizIcon").textContent = b.emoji;
    $("bizLabel").textContent = b.label;
    $("bizName").textContent = b.name;
    document.title = "Chat with Scout · " + b.name;
    keepLink();

    $("welcome").hidden = true;
    $("chatArea").hidden = false;
    $("messages").textContent = "";
    $("chips").textContent = "";
    setInputEnabled(true);
    renderPicker();

    const day = document.createElement("div");
    day.className = "day";
    day.textContent = "Today · " + timeNow();
    $("messages").appendChild(day);

    scoutSays(Scout.opening(chat));
  }

  // ───────── Messages ─────────

  function timeNow() {
    return new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }

  function addBubble(from, text) {
    const row = document.createElement("div");
    row.className = "msg " + from;
    if (from === "scout") {
      const img = document.createElement("img");
      img.className = "avatar";
      img.src = "img/scout-fox.svg";
      img.alt = "";
      row.appendChild(img);
    }
    const col = document.createElement("div");
    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = from === "scout" ? "Scout · " + timeNow() : "You";
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    bubble.textContent = text;
    col.append(meta, bubble);
    row.appendChild(col);
    $("messages").appendChild(row);
    scrollDown();
    return row;
  }

  function showTyping() {
    const row = addBubble("scout", "");
    const bubble = row.querySelector(".bubble");
    bubble.classList.add("typing");
    bubble.setAttribute("aria-label", "Scout is typing");
    for (let i = 0; i < 3; i += 1) bubble.appendChild(document.createElement("span"));
    return row;
  }

  function scrollDown() {
    const box = $("messages");
    box.scrollTop = box.scrollHeight;
  }

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // Shows Scout's reply one bubble at a time, with typing dots so it feels human.
  async function scoutSays(result) {
    const chatAtStart = chat;
    busy = true;
    setInputEnabled(false);
    for (const text of result.messages) {
      const typing = showTyping();
      await wait(Math.min(450 + text.length * 14, 1500));
      if (chat !== chatAtStart) return; // the client started over while Scout was typing
      typing.remove();
      addBubble("scout", text);
    }
    busy = false;
    showChips(result.chips);
    if (result.ended) {
      setInputEnabled(false);
      $("input").placeholder = "This chat has ended. Press New client to start again.";
    } else if (result.done) {
      setInputEnabled(false);
      showReveal();
    } else {
      setInputEnabled(true);
      $("input").focus({ preventScroll: true });
    }
  }

  function showChips(chips) {
    const box = $("chips");
    box.textContent = "";
    (chips || []).forEach((label) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip";
      b.textContent = label;
      b.addEventListener("click", () => send(label));
      box.appendChild(b);
    });
  }

  function setInputEnabled(on) {
    $("input").disabled = !on;
    $("sendBtn").disabled = !on;
    $("doneBtn").disabled = !on;
  }

  function send(text) {
    text = String(text || "").trim();
    if (!text || busy || !chat) return;
    clientSpoke = true;
    addBubble("you", text);
    $("input").value = "";
    autoGrow();
    showChips([]);
    scoutSays(Scout.reply(chat, text));
  }

  function pressDone() {
    if (busy || !chat) return;
    clientSpoke = true;
    showChips([]);
    scoutSays(Scout.finishRequest(chat));
  }

  // ───────── Reveal + summary (docs/ui-design.md 3.3) ─────────

  function showReveal() {
    const box = document.createElement("div");
    box.className = "card reveal";
    const h = document.createElement("h2");
    h.textContent = "Your summary is ready!";
    const p = document.createElement("p");
    p.textContent = "Did Scout figure out your secret? Press Reveal to find out!";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-primary";
    btn.textContent = "Reveal";
    btn.addEventListener("click", () => { box.remove(); showSummary(); });
    box.append(h, p, btn);
    $("messages").appendChild(box);
    scrollDown();
    btn.focus({ preventScroll: true });
  }

  const ICONS = {
    "What's been holding you back": "🔍",
    "Also on your mind": "💭",
    "Options in your budget": "🏷️",
    "What you ruled out": "✖️",
    "Your details": "📝",
    "Your next step": "👉",
    "Questions to ask the shop": "❓",
    "Talk to a person": "📞",
  };

  function showSummary() {
    const s = Scout.buildSummary(chat);
    const card = document.createElement("article");
    card.className = "card summary";

    const head = document.createElement("div");
    head.className = "head";
    const label = document.createElement("div");
    label.className = "label";
    label.textContent = s.business.toUpperCase();
    const h = document.createElement("h2");
    h.textContent = s.greeting;
    head.append(label, h);

    const body = document.createElement("div");
    body.className = "body";
    s.sections.forEach((sec) => {
      const el = document.createElement("section");
      const h3 = document.createElement("h3");
      const ico = document.createElement("span");
      ico.className = "ico";
      ico.setAttribute("aria-hidden", "true");
      ico.textContent = ICONS[sec.title] || (sec.title.startsWith("How ") ? "🤝" : "•");
      const t = document.createElement("span");
      t.textContent = sec.title;
      h3.append(ico, t);
      el.appendChild(h3);
      if (sec.text) {
        const p = document.createElement("p");
        p.textContent = sec.text;
        el.appendChild(p);
      }
      if (sec.items && sec.items.length) {
        const ul = document.createElement("ul");
        sec.items.forEach((item) => {
          const li = document.createElement("li");
          li.textContent = item;
          ul.appendChild(li);
        });
        el.appendChild(ul);
      }
      body.appendChild(el);
    });

    const again = document.createElement("div");
    again.className = "again";
    const newBtn = document.createElement("button");
    newBtn.type = "button";
    newBtn.className = "btn btn-blue";
    newBtn.textContent = "Chat again as a new client";
    newBtn.addEventListener("click", () => start(business));
    const home = document.createElement("a");
    home.className = "btn btn-outline";
    home.href = "#about";
    home.textContent = "How Scout works";
    again.append(newBtn, home);
    body.appendChild(again);

    card.append(head, body);
    $("messages").appendChild(card);
    card.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // ───────── Typing box ─────────

  function autoGrow() {
    const t = $("input");
    t.style.height = "auto";
    t.style.height = Math.min(t.scrollHeight, 140) + "px";
  }

  $("composer").addEventListener("submit", (e) => { e.preventDefault(); send($("input").value); });
  $("input").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send($("input").value); }
  });
  $("input").addEventListener("input", autoGrow);
  $("doneBtn").addEventListener("click", pressDone);
  $("newClient").addEventListener("click", () => business && start(business));
  $("switchYes").addEventListener("click", () => pendingSwitch && start(pendingSwitch));
  $("switchNo").addEventListener("click", () => { pendingSwitch = null; $("switchNotice").hidden = true; });

  // ───────── Links (the part after # in the address bar) ─────────

  // Makes the address bar show the current chat, e.g. "#/chat/autos".
  // replaceState changes the link without adding a Back-button step or reloading.
  function keepLink() {
    if (business) history.replaceState(null, "", "#/chat/" + business.id);
  }

  // Called by app.js whenever the chat view is shown. id is "" or a business id.
  function open(id) {
    const b = BUSINESSES.find((x) => x.id === id);
    if (b) askToSwitch(b);       // starts it, or asks "Start over?" if a chat is going
    else keepLink();             // plain "#/chat": keep any chat in progress
    document.title = business ? "Chat with Scout · " + business.name : "Chat with Scout · Hidden Tail";
  }

  renderPicker();
  window.ScoutChat = { open };
})();
