/*
 * app.js: makes Hidden Tail a single-page app.
 *
 * The whole site is one page (index.html) with two views: Home and Chat.
 * Instead of loading a new page, this script shows one view and hides the other,
 * based on the "hash" (the part of the link after #):
 *
 *   #/chat         → Chat view, where you pick a business
 *   #/chat/autos   → Chat view with that business (so a link can open one directly)
 *   anything else  → Home view; #how, #about, … scroll to that section
 *
 * Because the page never reloads, a chat in progress is kept when you visit Home
 * and come back. The browser's Back button still works, because every view has its own link.
 */
(function () {
  "use strict";

  const homeView = document.getElementById("homeView");
  const chatView = document.getElementById("chatView");
  const navChat = document.getElementById("navChat");

  // The 5 business cards in the "Try it" section (text only, no HTML from data).
  const grid = document.getElementById("homeGrid");
  BUSINESSES.forEach((b) => {
    const a = document.createElement("a");
    a.className = "card biz-card";
    a.href = "#/chat/" + b.id;
    a.style.setProperty("--accent", b.accent);
    [["emoji", b.emoji], ["label", b.label], ["name", b.name], ["blurb", b.blurb]].forEach(([cls, text]) => {
      const span = document.createElement("span");
      span.className = cls;
      span.textContent = text;
      a.appendChild(span);
    });
    grid.appendChild(a);
  });

  function showView(name) {
    const chat = name === "chat";
    homeView.hidden = chat;
    chatView.hidden = !chat;
    document.body.classList.toggle("in-chat", chat);
    if (chat) navChat.setAttribute("aria-current", "page");
    else navChat.removeAttribute("aria-current");
  }

  function route() {
    const hash = location.hash;
    if (hash.startsWith("#/chat")) {
      showView("chat");
      window.scrollTo(0, 0);
      ScoutChat.open(hash.split("/")[2] || "");   // "#/chat/autos" → "autos"
    } else {
      showView("home");
      document.title = "Hidden Tail · Meet Scout";
      const section = hash.length > 1 ? document.getElementById(hash.slice(1)) : null;
      if (section) section.scrollIntoView();
      else window.scrollTo(0, 0);
    }
  }

  window.addEventListener("hashchange", route);
  route();
})();
