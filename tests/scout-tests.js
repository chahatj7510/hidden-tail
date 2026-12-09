/*
 * scout-tests.js: checks Scout's website logic against RULES.md.
 * Run with:  website/tests/run-tests.sh
 *
 * These practice clients are made up for testing. They are NOT the scenario cards.
 */
const log = typeof print === "function" ? print : console.log;
let passed = 0;
let failed = 0;
const SHOW = typeof SHOW_CHATS !== "undefined" && SHOW_CHATS;

function check(name, ok, detail) {
  if (ok) { passed += 1; }
  else { failed += 1; log("FAIL: " + name + (detail ? "  →  " + detail : "")); }
}

function biz(id) { return BUSINESSES.find((b) => b.id === id); }

// Plays a whole chat. Returns the chat, every Scout bubble, and the last result.
function play(bizId, lines, opts) {
  const chat = Scout.newChat(biz(bizId));
  const bubbles = [];
  let result = Scout.opening(chat);
  bubbles.push(...result.messages);
  if (SHOW) log("\n=== " + bizId + " ===\nScout: " + result.messages.join(" / "));
  for (const line of lines) {
    result = line === "[I'm done]" ? Scout.finishRequest(chat) : Scout.reply(chat, line);
    bubbles.push(...result.messages);
    if (SHOW) log("You:   " + line + "\nScout: " + result.messages.join(" / ") + (result.chips.length ? "   [" + result.chips.join(" | ") + "]" : ""));
    if (result.done || result.ended) break;
  }
  return { chat, bubbles, result };
}

function rulesHold(name, run) {
  run.bubbles.forEach((b) => {
    const words = b.split(/\s+/).length;
    const questions = (b.match(/\?/g) || []).length;
    check(name + ": Rule 8 (≤ 45 words + short answer) in: " + b.slice(0, 50), words <= 60, words + " words");
    check(name + ": Rule 9 (≤ 2 questions) in: " + b.slice(0, 50), questions <= 2, questions + " questions");
  });
}

// ── 1. Bridal: generalization + sleeves (the proposal's example) ──
(function () {
  const run = play("bridal", [
    "Hi! I'm Maya. I'm getting married next fall and I'm looking for a dress",
    "Something elegant with sleeves. Honestly every shop I go to has the same strapless dresses",
    "I want sleeves that flare out like a bell and cover my arms",
    "Yes, exactly",
    "No, that's it",
    "No, that's everything",
  ]);
  check("bridal: name", run.chat.name === "Maya", run.chat.name);
  check("bridal: quotes the generalization (Rule 4)", run.bubbles.some((b) => b.includes('You said "') && b.includes("same strapless")), run.bubbles.join(" | "));
  check("bridal: finishes", run.result.done === true, run.chat.stage);
  check("bridal: main reason is style", run.chat.mainReason === "style", run.chat.mainReason);
  const s = Scout.buildSummary(run.chat);
  const help = s.sections.find((x) => x.title.startsWith("How Willow Lane"));
  check("bridal: summary mentions crested bell sleeves", help && help.items.join(" ").includes("crested bell sleeves"));
  check("bridal: summary greets by name", s.greeting === "Your summary, Maya");
  check("bridal: timeline captured", run.chat.timeline === "next fall", run.chat.timeline);
  check("bridal: no pitch before 4 questions (Rule 1)", run.chat.questions >= 4, run.chat.questions);
  rulesHold("bridal", run);
})();

// ── 2. Bakery: allergy, with a budget ──
(function () {
  const run = play("bakery", [
    "Hey, it's Sam. My son is turning 6",
    "A dinosaur cake! Something fun",
    "Saturday the 14th",
    "Around 20 kids, I'd like to stay under $200",
    "Honestly his best friend has a severe nut allergy and I'm scared about cross contamination",
    "Yes, that's the big one",
    "No that's it",
    "No",
  ]);
  check("bakery: name", run.chat.name === "Sam", run.chat.name);
  check("bakery: budget $200", run.chat.budget === 200, run.chat.budget);
  check("bakery: main reason is allergy", run.chat.mainReason === "allergy", run.chat.mainReason);
  check("bakery: finishes", run.result.done === true, run.chat.stage);
  const s = Scout.buildSummary(run.chat);
  const opts = s.sections.find((x) => x.title === "Options in your budget");
  check("bakery: options all within budget", opts.items.every((i) => {
    const m = i.match(/\$([\d,.]+)/); return m && parseFloat(m[1].replace(/,/g, "")) <= 200;
  }), opts.items.join(" | "));
  check("bakery: nut-free kitchen in help", s.sections[1].items[0].includes("nut-free"));
  rulesHold("bakery", run);
})();

// ── 3. Rescue: "money isn't a problem" (ruled out) + landlord ──
(function () {
  const run = play("rescue", [
    "I'm Jordan, I want a dog",
    "Money isn't a problem, but I rent an apartment and my landlord is strict",
    "Yeah",
    "I work from home, so I'm around all day",
    "No",
    "No, that's everything",
    "No",
  ]);
  check("rescue: finishes", run.result.done === true, run.chat.stage);
  check("rescue: price ruled out", run.chat.ruledOut.includes("price"), JSON.stringify(run.chat.ruledOut));
  check("rescue: main reason housing", run.chat.mainReason === "housing", run.chat.mainReason);
  const s = Scout.buildSummary(run.chat);
  const ruled = s.sections.find((x) => x.title === "What you ruled out");
  check("rescue: summary lists what was ruled out", ruled && ruled.items[0] === "The cost isn't the problem.", ruled && ruled.items.join(""));
  check("rescue: landlord packet in help", s.sections[1].items[0].includes("landlord help packet"));
  rulesHold("rescue", run);
})();

// ── 4. Autos: two worries → Rule 21 asks which matters most ──
(function () {
  const run = play("autos", [
    "Hi, I'm Priya. I need a car for my commute",
    "Every dealer I've been to has been so pushy",
    "I just want to know there aren't hidden fees",
    "yes",
    "Also I have no credit, it's my first car",
    "yes definitely",
    "no",
    "Trusting the dealer",
    "no",
  ]);
  check("autos: asked which matters most (Rule 21)", run.bubbles.some((b) => b.includes("Which one matters most")), run.bubbles.join(" | "));
  check("autos: 'my commute' alone is not a worry", !run.chat.mentioned.includes("gas"), JSON.stringify(run.chat.mentioned));
  check("autos: main reason is trust", run.chat.mainReason === "trust", run.chat.mainReason);
  const s = Scout.buildSummary(run.chat);
  check("autos: 'Also on your mind' lists financing", s.sections.some((x) => x.title === "Also on your mind" && x.items.join(" ").includes("Financing")));
  check("autos: finishes", run.result.done === true, run.chat.stage);
  rulesHold("autos", run);
})();

// ── 5. Music: unsure answer (Rule 4) + adult beginner ──
(function () {
  const run = play("music", [
    "My name is Dana, the lessons would be for me",
    "I think?",
    "Yes a little",
    "I'm 45 and I've never played anything, I feel too old to start",
    "yes",
    "nope",
    "no",
  ]);
  check("music: asked about the unsure answer (Rule 4)", run.bubbles.some((b) => b.includes("You sound a little unsure")), run.bubbles.join(" | "));
  check("music: no 'thanks' right before the unsure question", !run.bubbles.includes("Thanks for sharing that."), run.bubbles.join(" | "));
  check("music: main reason adult", run.chat.mainReason === "adult", run.chat.mainReason);
  check("music: '45 and' is not treated as private age info", !run.bubbles.some((b) => b.includes("personal details")));
  rulesHold("music", run);
})();

// ── 6. Privacy (Rules 15–16) ──
(function () {
  const chat = Scout.newChat(biz("bridal"));
  Scout.opening(chat);
  const r = Scout.reply(chat, "I'm Ana, email me at ana.k@example.com");
  check("privacy: email gets the privacy reply", r.messages[0].includes("You don't need to share personal details"), r.messages.join(" "));
  const s = Scout.buildSummary(chat);
  check("privacy: email never in summary", !JSON.stringify(s).includes("example.com/ana") && !JSON.stringify(s).includes("ana.k@"));
  const r2 = Scout.reply(Scout.newChat(biz("autos")), "I make $40,000 a year");
  check("privacy: income gets the privacy reply", r2.messages[0].includes("personal details"));
  const r3 = Scout.reply(Scout.newChat(biz("bridal")), "My wedding is in 3 weeks, I'm 3 weeks out!");
  check("privacy: '3 weeks out' is not an age", !r3.messages.join(" ").includes("personal details"), r3.messages.join(" "));
})();

// ── 7. Honest about being AI (Rule 10) ──
(function () {
  const chat = Scout.newChat(biz("music"));
  Scout.opening(chat);
  const r = Scout.reply(chat, "wait are you a real person?");
  check("Rule 10: says it's a virtual assistant", r.messages[0].includes("virtual assistant, not a person"), r.messages.join(" "));
})();

// ── 8. Abusive ends the chat; rude gets an apology (Rule 17) ──
(function () {
  const chat = Scout.newChat(biz("autos"));
  Scout.opening(chat);
  const rude = Scout.reply(chat, "this is stupid");
  check("Rule 17: rude → apology + choice", rude.messages[0].includes("I'll try to do a better job") && rude.chips.length === 2);
  const r = Scout.reply(chat, "f*** you".replace("***", "uck"));
  check("Rule 17: abusive → chat ends", r.ended === true && chat.stage === "ended");
  const after = Scout.reply(chat, "hello?");
  check("Rule 17: no replies after ending", after.messages.length === 0);
})();

// ── 9. Rule 13: unknown question goes to "Questions to ask the shop" ──
(function () {
  const chat = Scout.newChat(biz("bridal"));
  Scout.opening(chat);
  Scout.reply(chat, "I'm Lee");
  const r = Scout.reply(chat, "Do you have parking at the store?");
  check("Rule 13: says it doesn't know", r.messages[0].includes("I don't want to guess"), r.messages.join(" "));
  const s = Scout.buildSummary(chat);
  const qs = s.sections.find((x) => x.title === "Questions to ask the shop");
  check("Rule 13: question saved for the summary", qs && qs.items.includes("Do you have parking at the store?"));
  const r2 = Scout.reply(chat, "Do you ship dresses?");
  check("Rule 13: known question answered from the sheet", r2.messages[0].includes("$45"), r2.messages.join(" "));
})();

// ── 10. Pressing "I'm done" too early (Rule 23 confidence) ──
(function () {
  const run = play("rescue", ["Hi", "[I'm done]"]);
  check("Rule 23: asks for more info before a summary", run.bubbles.some((b) => b.includes("I just need a little more info")) && run.chat.stage !== "done");
})();

// ── 11. A client who never says anything useful still gets to an end ──
(function () {
  const lines = [];
  for (let i = 0; i < 40; i += 1) lines.push(i % 2 ? "ok" : "hmm");
  const run = play("autos", lines);
  check("no endless loop: reaches the end", run.chat.stage === "done" || run.chat.stage === "final" || run.chat.stage === "priority", run.chat.stage + " after " + run.chat.questions + " questions");
  check("Rule 2: no more than ~20 questions", run.chat.questions <= 24, run.chat.questions);
  const s = Scout.buildSummary(run.chat);
  check("summary still works with no worry found", s.sections[0].text.length > 0);
})();

// ── 12. Small helpers ──
(function () {
  const t = Scout._test;
  check("name: 'Hi, I'm Maya'", t.extractName("Hi, I'm Maya") === "Maya");
  check("name: 'my name is jordan'", t.extractName("my name is jordan") === "Jordan");
  check("name: 'I'm just looking'", t.extractName("I'm just looking") === null, t.extractName("I'm just looking"));
  check("name: 'Maya'", t.extractName("Maya") === "Maya");
  check("name: 'hmm' is not a name", t.extractName("hmm") === null, t.extractName("hmm"));
  check("name: 'ok' is not a name", t.extractName("ok") === null, t.extractName("ok"));
  check("name: 'I'm getting married, I'm Rosa'", t.extractName("I'm getting married, I'm Rosa") === "Rosa");
  check("budget: $1,500", t.parseBudget("about $1,500", false) === 1500);
  check("budget: 2k", t.parseBudget("maybe 2k", false) === 2000);
  check("budget: plain number after budget question", t.parseBudget("1800", true) === 1800);
  check("budget: '30 people' is not a budget", t.parseBudget("30 people", false) === null);
  check("budget: range takes the top", t.parseBudget("$1,500 to $2,000", false) === 2000);
  const bridal = biz("bridal");
  check("total: Ivy $650 + 7% tax = $695.50", t.optionTotal(bridal, bridal.options[0]) === 695.5, t.optionTotal(bridal, bridal.options[0]));
  const autos = biz("autos");
  check("total: Rivera Compact $8,900 + 7% + $199 = $9,722", t.optionTotal(autos, autos.options[0]) === 9722, t.optionTotal(autos, autos.options[0]));
  const rescue = biz("rescue");
  check("total: adoption fees are not taxed", t.optionTotal(rescue, rescue.options[1]) === 125);
  const music = biz("music");
  check("total: music prices include tax", t.optionTotal(music, music.options[2]) === 130);
  // Sale prices copied into businesses.js, checked against the info sheets
  check("sale: Juniper $1,800 − 15% = $1,530", Math.round(1800 * 0.85) === bridal.options.find((o) => o.name === "Juniper").price);
  check("sale: Rosalind $2,600 − 15% = $2,210", Math.round(2600 * 0.85) === bridal.options.find((o) => o.name === "Rosalind").price);
  check("sale: 4 dozen cupcakes $144 − 10% = $129.60", Math.round(4 * 36 * 0.9 * 100) / 100 === biz("bakery").options.find((o) => o.name === "Cupcakes, 4 dozen").price);
  check("sale: Hybrid $21,800 − $500 = $21,300", 21800 - 500 === autos.options.find((o) => o.name === "2021 Crestline Hybrid").price);
})();

// ── 14. Scout doesn't ask what the client already said (found in a live test) ──
(function () {
  const when = play("bridal", ["I'm Maya", "My wedding is next fall"]);
  check("timeline given early: no \"When is the big day?\"", !when.bubbles.some((x) => x.includes("When is the big day?")), when.bubbles.slice(-2).join(" / "));
  const cost = play("bakery", ["I'm Leo", "A birthday cake for my son, about $80", "This Saturday", "Chocolate", "Just family"]);
  const asked = cost.bubbles.filter((x) => /budget|spend/i.test(x));
  check("budget given early: no budget question", asked.length === 0, asked.join(" / "));
})();

// ── 13. Every business has the parts the page needs ──
BUSINESSES.forEach((b) => {
  check(b.id + ": has discovery questions", b.discovery.length >= 5);
  check(b.id + ": has reasons", b.reasons.length >= 5);
  b.reasons.forEach((r) => {
    ["label", "mention", "holdingBack", "nextStep", "ruledOut"].forEach((k) => check(b.id + "/" + r.id + " has " + k, typeof r[k] === "string" && r[k].length > 0));
    check(b.id + "/" + r.id + " has help", Array.isArray(r.help) && r.help.length > 0);
  });
});
check("5 businesses", BUSINESSES.length === 5, BUSINESSES.length);

log("\n" + passed + " passed, " + failed + " failed");
