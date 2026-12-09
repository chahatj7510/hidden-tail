/*
 * scout.js: Scout's brain for the website version.
 *
 * This version has NO AI. It follows Scout's rules (RULES.md) with a script:
 *   1. Get to know the client with open-ended questions first (Rules 1–3).
 *   2. Notice the client's exact words: worries, generalizations like
 *      "every shop", and unsure answers like "I think?" (Rule 4).
 *   3. Check each worry with a yes/no question before believing it (Rule 4).
 *   4. Dig one more time: "So is there anything else?" (Rule 6).
 *   5. Name every concern and ask which matters most (Rule 21).
 *   6. Write a summary TO the client (Rule 23).
 *
 * Nothing the client types is saved or sent anywhere. It only lives in the
 * browser tab until the page is closed.
 *
 * The page uses three functions: Scout.newChat(), Scout.reply(), Scout.buildSummary().
 */
(function (global) {
  "use strict";

  const MIN_QUESTIONS = 4;   // ask at least this many before wrapping up (Rule 2 allows fewer once the reason is confirmed)
  const MAX_QUESTIONS = 20;  // Rule 2: never more than 20–30 questions

  const OPENING = "Hi! I'm Scout, your virtual assistant. I'm here to help you find exactly what you're looking for, so let's take it step by step. What's your name, and what brings you in today?"; // Rule 19, word for word

  const ACKNOWLEDGE = ["Got it.", "That makes sense.", "Thanks for sharing that.", "I hear you.", "Okay, that helps.", "Good to know."];

  const YES_NO = ["Yes", "No", "Not sure"];

  // ───────────────────────── Reading the client's words ─────────────────────────

  // Lowercase, curly quotes to straight, and apostrophes removed ("don't" → "dont"),
  // so "dont" and "don't" are read the same way.
  function normalize(text) {
    return String(text).toLowerCase().replace(/[’‘`']/g, "").replace(/\s+/g, " ").trim();
  }

  function escapeRegex(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  // "afford*" → matches words starting with "afford". "rent" → matches only "rent".
  const regexCache = new Map();
  function keywordRegex(keyword) {
    if (!regexCache.has(keyword)) {
      const k = normalize(keyword);
      const prefix = k.endsWith("*");
      const body = escapeRegex(prefix ? k.slice(0, -1) : k);
      regexCache.set(keyword, new RegExp("(^|[^a-z0-9])" + body + (prefix ? "" : "(?![a-z0-9])")));
    }
    return regexCache.get(keyword);
  }

  function hasKeyword(text, keywords) {
    return keywords.some((k) => keywordRegex(k).test(text));
  }

  // Phrases that mean "this is NOT my worry", like "money isn't a problem".
  const NOT_A_WORRY = [
    "isnt a problem", "is not a problem", "not a problem", "no problem", "isnt an issue", "not an issue",
    "not worried", "dont care about", "doesnt matter", "does not matter", "is fine", "are fine",
    "isnt a big deal", "not a big deal", "isnt a concern", "not a concern", "isnt the problem",
    "not the problem", "isnt the issue", "not the issue", "is no issue",
  ];

  // Rule 4: generalizations ("every shop has the same sleeves") usually point at the real issue.
  const GENERALIZATION = /\b(every (shop|store|site|website|place|bakery|dealer|dealership|dress|car|cake|one|teacher|studio|shelter|time)|everyone|everywhere|nobody|no one|they all|all the same|the same)\b/;
  const NOT_A_GENERALIZATION = /\b(always wanted|always loved|always dreamed|the same day|same time)\b/;

  // Rule 4: unsure answers ("I think?", "I don't know", "maybe").
  const UNSURE = /(\bi think\?|\bi dont know\b|\bidk\b|\bmaybe\b|\bnot sure\b|\bim not sure\b|\bi guess\?|\bkind of\?|\bprobably\?)/;

  const YES = /^(yes|yeah|yea|yep|yup|ya|sure|definitely|exactly|absolutely|correct|right|true|kind of|kinda|sort of|i guess|i think so|probably|a little|a bit|totally|for sure|thats it|thats right|that too|both|mostly)\b/;
  const NO = /^(no|nope|nah|not really|not at all|i dont think so|none|nothing)\b/;
  const THATS_ALL = /\b(thats it|thats all|nothing else|no thats it|thats everything|im done|i think thats it|all good)\b/;

  // Rule 17: rude or abusive messages.
  const ABUSIVE = /\b(f+u+c+k\w*|shit\w*|bitch\w*|asshole\w*|bastard\w*|cunt\w*|kill yourself|kys)\b/;
  const RUDE = /\b(stupid|dumb|idiot\w*|useless|shut up|you suck|hate you|annoying|worst bot)\b/;

  // Rules 15–16: private information Scout never asks for or keeps.
  const PRIVATE = [
    /[\w.+-]+@[\w-]+\.[a-z]{2,}/i,                         // email
    /\b\d{3}[-.\s)]*\d{3}[-.\s]*\d{4}\b/,                  // phone number
    /\b(my salary|my income|i make \$?\d|i earn|my paycheck|social security|ssn)/i,
    /\b(i am|im|i'm) \d{1,2}( years? old| yo\b|\s*[.!,]|\s*$)/i,  // age ("I'm 16"), but not "I'm 3 weeks out"
    /\b\d{1,5} [a-z]+ (street|st|road|rd|avenue|ave|lane|ln|court|ct|boulevard|blvd)\b/i, // home address
  ];

  // Rule 10: if asked, Scout tells the truth about being a virtual assistant.
  const ASKS_IF_AI = /\b(are you (a |an )?(real|human|person|bot|robot|ai|computer)|is this (a |an )?(bot|ai|real person|human)|am i (talking|chatting) (to|with) (a |an )?(bot|ai|person|human|real))/;

  const QUESTION_START = /^(how|what|whats|when|where|which|why|who|do|does|did|can|could|is|are|will|would|should|any)\b/;
  const WHAT_DO_YOU_MEAN = /\b(what do you mean|i dont understand|confused|huh\b|what\?$)/;

  function capitalize(s) {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function wordCount(s) {
    return s.split(/\s+/).filter(Boolean).length;
  }

  // Finds the client's first name (Rule 15: first name only).
  const NOT_NAMES = new Set(["just", "looking", "here", "not", "so", "a", "an", "the", "interested", "trying", "getting", "planning",
    "thinking", "buying", "shopping", "hoping", "wondering", "good", "fine", "okay", "ok", "new", "in", "on", "for", "very", "really",
    "still", "having", "going", "ready", "sure", "kind", "pretty", "engaged", "married", "from", "hi", "hello", "hey", "yo",
    "need", "want", "would", "like", "a", "and", "to", "my", "me", "is", "it", "its", "im", "i", "this", "that", "about", "also",
    "hmm", "hm", "um", "uh", "ok", "okay", "yes", "no", "yeah", "nope", "thanks", "idk", "lol", "nothing", "well", "sure", "help"]);

  function extractName(rawText) {
    const text = String(rawText).replace(/[’‘`]/g, "'");
    const pattern = /\b(?:i'?m|i am|my name is|my name's|name is|this is|call me|it'?s)\s+([a-z][a-z'-]{1,20})/gi;
    let m;
    while ((m = pattern.exec(text)) !== null) {
      if (!NOT_NAMES.has(m[1].toLowerCase())) return capitalize(m[1].toLowerCase());
    }
    // A short reply like "Maya" or "Hi, Maya here"
    const words = text.replace(/[^a-z' ]/gi, " ").split(/\s+/).filter(Boolean);
    const rest = words.filter((w) => !["hi", "hello", "hey", "yo", "here"].includes(w.toLowerCase()));
    if (rest.length === 1 && words.length <= 3 && !NOT_NAMES.has(rest[0].toLowerCase().replace(/'/g, "")) && /^[a-z][a-z-]{1,20}$/i.test(rest[0])) {
      return capitalize(rest[0].toLowerCase());
    }
    return null;
  }

  // Finds a budget like "$1,500", "2k", "1500 dollars". Inside an answer to the
  // budget question, a plain number like "1500" counts too.
  function parseBudget(rawText, expectingBudget) {
    const text = String(rawText).toLowerCase();
    let best = null;
    const money = /\$\s?(\d[\d,]*(?:\.\d+)?)\s*(k\b|thousand)?|(\d[\d,]*(?:\.\d+)?)\s*(k\b|thousand|grand|dollars|bucks)/g;
    let m;
    while ((m = money.exec(text)) !== null) {
      const num = parseFloat((m[1] || m[3]).replace(/,/g, ""));
      const unit = m[2] || m[4] || "";
      const value = /k|thousand|grand/.test(unit) ? num * 1000 : num;
      if (value > 0 && (best === null || value > best)) best = value;
    }
    if (best === null && expectingBudget) {
      const plain = text.match(/\b\d[\d,]{1,}\b/g) || [];
      plain.forEach((p) => {
        const value = parseFloat(p.replace(/,/g, ""));
        if (value >= 10 && (best === null || value > best)) best = value;
      });
    }
    return best;
  }

  const TIMELINE = /\b(in (a|one|two|three|four|five|six|\d+) (days?|weeks?|months?)|next (week|month|year|weekend|spring|summer|fall|winter)|this (weekend|week|month|summer|fall|spring|winter)|tomorrow|(january|february|march|april|may|june|july|august|september|october|november|december)( \d{1,2})?)\b/i;

  // ───────────────────────── The chat ─────────────────────────

  function newChat(business) {
    return {
      business: business,
      stage: "start",      // start → chat → anythingElse → priority → final → done (or ended)
      name: null,
      questions: 0,        // how many questions Scout has asked (Rule 2)
      scores: {},          // how often each worry came up
      mentioned: [],       // worries the client brought up, in order
      probed: [],          // worries Scout has already asked about
      confirmed: [],       // worries the client said yes to
      ruledOut: [],        // worries the client said were NOT the problem
      pending: null,       // what Scout's last question was about
      discoveryIndex: 0,
      generalizationsAsked: 0,
      unsureAsked: 0,
      stepBacks: 0,
      mainReason: null,
      budget: null,
      timeline: null,
      unanswered: [],      // client questions the info sheet can't answer (Rule 13)
      lastQuestion: null,
      lastTopic: null,
    };
  }

  function opening(chat) {
    return say(chat, [OPENING]);
  }

  function reasonById(chat, id) {
    return chat.business.reasons.find((r) => r.id === id);
  }

  // Builds Scout's reply and counts the questions in it (Rule 9: 1–2 per message).
  function say(chat, messages, extra) {
    messages.forEach((m) => {
      if (m.includes("?")) {
        chat.questions += 1;
        const cut = Math.max(m.lastIndexOf(". "), m.lastIndexOf("! "));
        chat.lastQuestion = cut === -1 ? m : m.slice(cut + 2);
      }
    });
    return Object.assign({ messages: messages, chips: [], done: false, ended: false }, extra || {});
  }

  function addMention(chat, id) {
    chat.scores[id] = (chat.scores[id] || 0) + 1;
    if (!chat.mentioned.includes(id)) chat.mentioned.push(id);
    const i = chat.ruledOut.indexOf(id);
    if (i !== -1 && chat.scores[id] > 1) chat.ruledOut.splice(i, 1); // they brought it up again
  }

  function confirm(chat, id) {
    if (!chat.confirmed.includes(id)) chat.confirmed.push(id);
    if (!chat.mentioned.includes(id)) chat.mentioned.push(id);
    chat.ruledOut = chat.ruledOut.filter((r) => r !== id);
  }

  function ruleOut(chat, id) {
    if (!chat.ruledOut.includes(id)) chat.ruledOut.push(id);
    chat.confirmed = chat.confirmed.filter((r) => r !== id);
  }

  // Reads one client message: which worries it hints at, and how it sounds.
  function analyze(chat, rawText) {
    const text = normalize(rawText);
    const result = { text: text, matched: [], negated: [] };

    // Split into clauses so "the price is fine, but the sleeves..." is read in two parts.
    const clauses = text.split(/[.!?;,]+|\bbut\b|\bthough\b/).map((c) => c.trim()).filter(Boolean);
    chat.business.reasons.forEach((reason) => {
      const labelMatch = text === normalize(reason.label) || text === normalize(reason.mention);
      clauses.forEach((clause) => {
        if (!labelMatch && !hasKeyword(clause, reason.keywords)) return;
        const notAWorry = NOT_A_WORRY.some((p) => clause.includes(p));
        const list = notAWorry ? result.negated : result.matched;
        if (!list.includes(reason.id)) list.push(reason.id);
      });
      if (labelMatch && !result.matched.includes(reason.id)) result.matched.push(reason.id);
    });

    result.yes = YES.test(text);
    result.no = !result.yes && NO.test(text);
    result.thatsAll = THATS_ALL.test(text);
    result.unsure = UNSURE.test(text) || (wordCount(text) <= 6 && /\?\s*$/.test(text) && !QUESTION_START.test(text));
    result.generalization = !NOT_A_GENERALIZATION.test(text) && GENERALIZATION.test(text);
    result.question = QUESTION_START.test(text) && (/\?\s*$/.test(text) || wordCount(text) > 3) && !result.yes && !result.no;
    return result;
  }

  // Quotes the client's own words back (Rule 4), cut down to a short phrase.
  function quoteGeneralization(rawText) {
    const sentences = String(rawText).split(/[.!?\n]+/).map((s) => s.trim()).filter(Boolean);
    const hit = sentences.find((s) => GENERALIZATION.test(normalize(s))) || sentences[0] || "";
    return hit.length > 70 ? hit.slice(0, 67).trim() + "…" : hit;
  }

  // Rule 13: answer from the info sheet, or say so honestly and give the question to ask.
  function answerQuestion(chat, a, rawText) {
    const faq = chat.business.faqs.find((f) => hasKeyword(a.text, f.keywords));
    if (faq) return faq.answer;
    const question = String(rawText).trim().replace(/\s+/g, " ");
    if (!chat.unanswered.includes(question)) chat.unanswered.push(question);
    return "That's a great question, and I don't want to guess. The team can tell you for sure: " + chat.business.contact + " I'll add it to your summary.";
  }

  // The worries that belong in the summary: the ones the client said yes to.
  // If they never said yes to any, use the ones they brought up most.
  function concerns(chat) {
    if (chat.confirmed.length) return chat.confirmed.slice();
    return chat.mentioned
      .filter((id) => !chat.ruledOut.includes(id))
      .sort((x, y) => (chat.scores[y] || 0) - (chat.scores[x] || 0));
  }

  function listWords(items) {
    if (items.length <= 1) return items.join("");
    if (items.length === 2) return items[0] + " and " + items[1];
    return items.slice(0, -1).join(", ") + ", and " + items[items.length - 1];
  }

  // ───────────────────────── Deciding what to ask next ─────────────────────────

  // intro: something to say first (an answer, or a short "Got it.").
  // introIsThanks: true when the intro is only a polite "Got it.", which is skipped
  // when Scout is about to ask about the client's exact words.
  // Skips a get-to-know-you question the client already answered,
  // e.g. "My wedding is next fall" already answers "When is the big day?"
  function skipAnswered(chat) {
    const list = chat.business.discovery;
    while (chat.discoveryIndex < list.length) {
      const topic = list[chat.discoveryIndex].topic;
      const known = (topic === "timeline" && chat.timeline) || (topic === "budget" && chat.budget !== null);
      if (!known) break;
      chat.discoveryIndex += 1;
    }
  }

  function nextMove(chat, a, intro, introIsThanks) {
    let prefix = intro ? [intro] : [];
    const ask = (text, chips, pending) => {
      chat.pending = pending || null;
      return say(chat, prefix.concat([text]), { chips: chips || [] });
    };

    // 1. What did they say about Scout's last question?
    const p = chat.pending;
    chat.pending = null;
    if (p && (p.type === "probe" || p.type === "checkTop")) {
      if (a.yes || a.matched.includes(p.reason)) confirm(chat, p.reason);
      else if (a.no || a.negated.includes(p.reason)) ruleOut(chat, p.reason);
    } else if (p && p.type === "stepBack") {
      if (a.matched.length) a.matched.forEach((id) => confirm(chat, id));
      else if (!a.no) {
        return ask("No problem! In your own words, what's the one thing that would make this an easy yes for you?", [], { type: "open" });
      }
    } else if (p && p.type === "unsure" && a.yes) {
      return ask("That's completely okay. Which part feels like the most right now?", [], { type: "open" });
    }

    // 2. Rule 4: a generalization like "every shop has the same sleeves".
    if (a.generalization && chat.generalizationsAsked < 2) {
      chat.generalizationsAsked += 1;
      if (introIsThanks) prefix = [];
      return ask('You said "' + a.quote + '." I totally understand. What would you want instead?', [], { type: "open" });
    }

    // 3. Rule 4: an unsure answer.
    if (a.unsure && !a.yes && !a.no && !a.matched.length && chat.unsureAsked < 2) {
      chat.unsureAsked += 1;
      if (introIsThanks) prefix = [];
      return ask("You sound a little unsure. Is any part of this feeling like a lot?", YES_NO, { type: "unsure" });
    }

    // 4. Rule 4: a new worry. Ask if it's part of what's holding them back.
    const fresh = chat.mentioned.find((id) => !chat.probed.includes(id) && !chat.confirmed.includes(id) && !chat.ruledOut.includes(id));
    if (fresh) {
      chat.probed.push(fresh);
      const reason = reasonById(chat, fresh);
      const question = chat.probed.length === 1
        ? "You mentioned " + reason.mention + ". Is that part of what's been holding you back?"
        : "And " + reason.mention + ", is that part of it too?";
      return ask(question, YES_NO, { type: "probe", reason: fresh });
    }

    // 5. Rule 6: a worry is confirmed, so dig one more time.
    skipAnswered(chat);
    const discoveryLeft = chat.discoveryIndex < chat.business.discovery.length;
    if (chat.confirmed.length && (chat.questions >= MIN_QUESTIONS || !discoveryLeft)) {
      chat.stage = "anythingElse";
      return ask("So is there anything else?", ["No, that's it", "Yes, one more thing"], { type: "anythingElse" });
    }

    // 6. Get to know them: the next discovery question (open-ended first, Rule 3).
    if (discoveryLeft && chat.questions < MAX_QUESTIONS) {
      const q = chat.business.discovery[chat.discoveryIndex];
      chat.discoveryIndex += 1;
      chat.lastTopic = q.topic;
      return ask(q.text, [], { type: "discovery", topic: q.topic });
    }

    // 7. Rule 5: they mentioned something but never said yes. Check the top one.
    const top = chat.mentioned
      .filter((id) => !chat.ruledOut.includes(id))
      .sort((x, y) => (chat.scores[y] || 0) - (chat.scores[x] || 0))[0];
    if (top && !chat.probed.includes("top:" + top)) {
      chat.probed.push("top:" + top);
      return ask("Correct me if I'm wrong, but it sounds like " + reasonById(chat, top).mention + " might be the main thing. Is that right?", YES_NO, { type: "checkTop", reason: top });
    }

    // 8. Rule 5: they can't explain it. Step back and offer choices.
    if (chat.stepBacks < 2 && chat.questions < MAX_QUESTIONS) {
      chat.stepBacks += 1;
      const options = chat.business.reasons.filter((r) => !chat.ruledOut.includes(r.id)).slice(0, 4);
      return ask("Let's take it one step at a time. Is it mostly " + options.map((r) => r.mention).join(", ") + ", or something else?",
        options.map((r) => r.label).concat(["Something else"]), { type: "stepBack" });
    }

    // 9. Out of questions. Wrap up with what we know (Rule 23: a summary is fine even if nothing was holding them back).
    return wrapUp(chat, prefix);
  }

  // Rule 21: name every concern, ask which matters most. Then Rule 6 one last time.
  function wrapUp(chat, prefix) {
    const list = concerns(chat);
    prefix = prefix || [];
    if (list.length > 1) {
      chat.stage = "priority";
      const names = list.map((id) => reasonById(chat, id).mention);
      chat.pending = { type: "priority" };
      return say(chat, prefix.concat(["So far you've mentioned " + listWords(names) + ". Which one matters most to you?"]),
        { chips: list.map((id) => reasonById(chat, id).label) });
    }
    chat.mainReason = list[0] || null;
    chat.stage = "final";
    chat.pending = { type: "final" };
    return say(chat, prefix.concat(["Anything else at all? I want this to be perfect for you."]), { chips: ["No, that's everything", "Yes, one more thing"] });
  }

  function finish(chat, prefix) {
    chat.stage = "done";
    chat.pending = null;
    if (!chat.mainReason) chat.mainReason = concerns(chat)[0] || null;
    const thanks = chat.name ? "Thank you, " + chat.name + "!" : "Thank you!";
    return say(chat, (prefix || []).concat([thanks + " I think I have the full picture now. Your summary is ready, so take a look whenever you like."]), { done: true });
  }

  // The client pressed "I'm done".
  function finishRequest(chat) {
    if (chat.stage === "done" || chat.stage === "ended") return say(chat, []);
    if (concerns(chat).length === 0) {
      // Rule 23: only give the summary when confidence is high.
      chat.stepBacks = 0;
      const options = chat.business.reasons.slice(0, 4);
      chat.pending = { type: "stepBack" };
      chat.stage = "chat";
      return say(chat, ["I'd love to make your summary, I just need a little more info first. Is it mostly " +
        options.map((r) => r.mention).join(", ") + ", or something else?"], { chips: options.map((r) => r.label).concat(["Something else"]) });
    }
    if (!chat.confirmed.length) confirm(chat, concerns(chat)[0]);
    return wrapUp(chat);
  }

  // ───────────────────────── One turn ─────────────────────────

  function reply(chat, rawText) {
    const text = String(rawText || "").trim();
    if (!text || chat.stage === "done" || chat.stage === "ended") return say(chat, []);
    const lower = normalize(text);

    // Rule 17: abusive → end the chat. Rude → apologize and offer a choice.
    if (ABUSIVE.test(lower)) {
      chat.stage = "ended";
      return say(chat, ["I'm going to end our chat here. Take care."], { ended: true });
    }
    if (RUDE.test(lower)) {
      chat.pending = { type: "style" };
      return say(chat, ["I'm sorry, I don't think I understood, and I'll try to do a better job. Would yes-or-no questions be easier?"], { chips: ["Yes", "No"] });
    }

    // Rules 15–16: private info. Be kind, don't keep it, and get back on track.
    if (PRIVATE.some((re) => re.test(text))) {
      const back = chat.lastQuestion ? " Back to my question: " + chat.lastQuestion : "";
      return say(chat, ["Thanks for trusting me with that! You don't need to share personal details here, and I won't keep them. I only need your first name." + back]);
    }

    // Rule 10: honest about being a virtual assistant.
    if (ASKS_IF_AI.test(lower)) {
      const back = chat.lastQuestion ? " " + chat.lastQuestion : "";
      return say(chat, ["Good question! I'm Scout, a virtual assistant, not a person. This website version follows a script, so I might miss things, but I'll do my best." + back]);
    }

    if (WHAT_DO_YOU_MEAN.test(lower) && chat.lastQuestion) {
      return say(chat, ["Sorry, that wasn't very clear! Let me try again. " + chat.lastQuestion], { chips: chat.pending && chat.pending.type === "probe" ? YES_NO : [] });
    }

    const a = analyze(chat, text);
    a.quote = quoteGeneralization(text);

    // Remember the budget and timeline for the summary.
    const budget = parseBudget(text, chat.lastTopic === "budget");
    if (budget !== null) chat.budget = budget;
    if (chat.lastTopic === "timeline" && !chat.timeline) chat.timeline = text.slice(0, 60);
    const when = text.match(TIMELINE);
    if (when && !chat.timeline) chat.timeline = when[0];
    chat.lastTopic = null;

    // Count each worry they hinted at, and note the ones they said aren't a problem.
    a.matched.forEach((id) => addMention(chat, id));
    a.negated.forEach((id) => { if (!a.matched.includes(id)) ruleOut(chat, id); });

    // The client asked Scout a question (Rule 13).
    const answer = a.question ? answerQuestion(chat, a, text) : null;

    switch (chat.stage) {
      case "start": {
        chat.name = extractName(text);
        chat.stage = "chat";
        const hello = chat.name ? "Nice to meet you, " + chat.name + "!" : "Thanks for stopping by!";
        return nextMove(chat, a, answer ? hello + " " + answer : hello);
      }

      case "chat":
        if (a.thatsAll && !a.matched.length) return finishRequest(chat);
        if (answer) return nextMove(chat, a, answer);
        if (chat.pending && chat.pending.type === "discovery") return nextMove(chat, a, ACKNOWLEDGE[chat.questions % ACKNOWLEDGE.length], true);
        return nextMove(chat, a);

      case "anythingElse":
      case "final": {
        const isFinal = chat.stage === "final";
        chat.pending = null;
        const newWorry = a.matched.find((id) => !chat.probed.includes(id) && !chat.confirmed.includes(id));
        if (newWorry || (a.matched.length && !a.no)) {
          chat.stage = "chat";
          return nextMove(chat, a, answer);
        }
        if ((a.yes || /one more thing/.test(a.text)) && !a.thatsAll) {
          chat.stage = "chat";
          chat.pending = { type: "open" };
          return say(chat, (answer ? [answer] : []).concat(["Of course! What else is on your mind?"]));
        }
        // "No", "that's it", or anything else (like "ok") moves the chat forward, so it can't loop.
        return isFinal ? finish(chat, answer ? [answer] : []) : wrapUp(chat, answer ? [answer] : []);
      }

      case "priority": {
        const list = concerns(chat);
        const pick = list.find((id) => a.matched.includes(id)) || list[0];
        chat.mainReason = pick;
        confirm(chat, pick);
        chat.stage = "final";
        chat.pending = { type: "final" };
        return say(chat, ["That makes sense. Anything else at all? I want this to be perfect for you."], { chips: ["No, that's everything", "Yes, one more thing"] });
      }

      default:
        return say(chat, []);
    }
  }

  // ───────────────────────── The summary (Rule 23) ─────────────────────────

  function money(n) {
    return "$" + n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  }

  function optionTotal(business, option) {
    const taxed = option.taxable === false ? option.price : option.price * (1 + business.taxRate);
    return Math.round((taxed + (business.fee || 0)) * 100) / 100;
  }

  function buildSummary(chat) {
    const b = chat.business;
    const main = chat.mainReason ? reasonById(chat, chat.mainReason) : null;
    const others = concerns(chat).filter((id) => id !== chat.mainReason).map((id) => reasonById(chat, id));
    const sections = [];

    sections.push({
      title: "What's been holding you back",
      text: main ? main.holdingBack : "It sounds like nothing big is holding you back, and that's great! You may just need the next step.",
    });

    sections.push({
      title: "How " + b.name + " can help",
      items: main ? main.help : [b.blurb],
    });

    if (others.length) {
      sections.push({
        title: "Also on your mind",
        items: others.map((r) => capitalize(r.mention) + ": " + r.help[0]),
      });
    }

    // Options in your budget: totals with tax (and the car document fee).
    const taxNote = b.taxRate ? " Totals include " + Math.round(b.taxRate * 100) + "% tax" + (b.fee ? " and the " + money(b.fee) + " document fee" : "") + "." : " Prices include tax.";
    const priced = b.options.map((o) => ({ option: o, total: optionTotal(b, o) }));
    let optionItems;
    let optionText;
    if (chat.budget) {
      const fits = priced.filter((p) => p.total <= chat.budget).sort((x, y) => y.total - x.total).slice(0, 3);
      if (fits.length) {
        optionItems = fits;
        optionText = "Here's what fits your budget of " + money(chat.budget) + "." + taxNote;
      } else {
        optionItems = priced.slice().sort((x, y) => x.total - y.total).slice(0, 1);
        optionText = "Nothing on our list fits under " + money(chat.budget) + ", but here's the closest option." + taxNote;
      }
    } else {
      optionItems = priced.slice(0, 3);
      optionText = "You didn't share a budget, so here are some places to start." + taxNote;
    }
    sections.push({
      title: "Options in your budget",
      text: optionText,
      items: optionItems.map((p) => p.option.name + ": " + money(p.total) + " (" + p.option.note + ")"),
    });

    if (chat.ruledOut.length) {
      sections.push({ title: "What you ruled out", items: chat.ruledOut.map((id) => reasonById(chat, id).ruledOut) });
    }

    const details = [];
    if (chat.name) details.push("Name: " + chat.name);
    if (chat.budget) details.push("Budget: " + money(chat.budget));
    if (chat.timeline) details.push("Timeline: " + chat.timeline);
    const worries = concerns(chat).map((id) => reasonById(chat, id).mention);
    if (worries.length) details.push("What matters to you: " + listWords(worries));
    if (details.length) sections.push({ title: "Your details", items: details });

    sections.push({ title: "Your next step", text: main ? main.nextStep : b.defaultNextStep });

    const questions = (main ? main.askShop : []).concat(chat.unanswered);
    if (questions.length) sections.push({ title: "Questions to ask the shop", items: questions });

    sections.push({ title: "Talk to a person", text: b.contact });

    return {
      business: b.name,
      greeting: chat.name ? "Your summary, " + chat.name : "Your summary",
      sections: sections,
    };
  }

  global.Scout = {
    newChat: newChat,
    opening: opening,
    reply: reply,
    finishRequest: finishRequest,
    buildSummary: buildSummary,
    // exposed so the tests can check them
    _test: { extractName: extractName, parseBudget: parseBudget, analyze: analyze, normalize: normalize, optionTotal: optionTotal },
  };
})(typeof window !== "undefined" ? window : globalThis);
