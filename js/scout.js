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
  // ("the same breed my grandma had" or "I want everyone to love it" are NOT complaints.)
  const GENERALIZATION = /\b(every (shop|store|site|website|place|bakery|dealer|dealership|dealer|dress|car|cake|teacher|studio|shelter|one i|time i)|everywhere i|they all|all the same|(all|always) (have|has|look|looks|seem|seems|feel|feels|are|is) (the same|so|too)|same (old|boring)|nobody (has|have|sells|carries|makes|offers|does|gets|listens|cares)|no one (has|have|sells|carries|makes|offers|does|gets|listens|cares)|none of them|everyone (says|tells|keeps|is so|has been))\b/;
  const NOT_A_GENERALIZATION = /\b(always wanted|always loved|always dreamed|the same day|same time)\b/;

  // Rule 4: unsure answers ("I think?", "I don't know", "maybe").
  // ("maybe 25 kids" is an answer, so "maybe" only counts on its own.)
  const UNSURE = /(\bi think\?|\bi dont know\b|\bidk\b|^maybe[.?!]*$|\bmaybe\?|\bnot sure\b|\bunsure\b|\bno idea\b|\bhard to say\b|\bi guess\?|\bkind of\?|\bprobably\?)/;

  const YES = /^(yes|yeah|yea|yep|yup|ya|sure|definitely|exactly|absolutely|correct|right|true|kind of|kinda|sort of|i guess|i think so|probably|a little|a bit|totally|for sure|thats it|thats right|that too|both|mostly)\b/;
  const NO = /^(no|nope|nah|not really|not at all|i dont think so|none|nothing)\b/;
  const THATS_ALL = /\b(thats it|thats all|nothing else|no thats it|thats everything|im done|i think thats it|all good)\b/;

  // Rule 17: rude or abusive messages.
  // Rule 17 is about the client being abusive TO Scout, so "this shit is expensive" doesn't count.
  const ABUSIVE = /\b(f+u+c+k+ (you|u|off|this)|f+u+c+k+ing (bot|idiot|loser|stupid|useless)|screw you|kill yourself|kys|stfu|(you|u|ur|youre|you are|scout is) (a |an |such a |so )?(bitch|asshole|bastard|cunt|dick|piece of shit|f+u+c+k+ing \w+))\b/;
  const RUDE = /\b((you|u|ur|youre|you are|this bot is|scout is|this is|this chat is|thats) (so |really |such a |a |an |being )?(stupid|dumb|useless|annoying|an idiot|idiot|the worst|terrible|pointless)|stupid bot|dumb bot|useless bot|shut up|you suck|hate you|worst bot)\b/;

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

  const QUESTION_START = /^(how|what|whats|when|where|which|why|who|do|does|did|can|could|is|are|will|would|should|any|have|hows)\b/;
  // Clearly a question even without a "?" ("how much is the hybrid", "i was wondering if you have...").
  const CLEAR_QUESTION = /(^(how (much|many|long|soon|far|do|does|can|often)|(do|does|did|can|could|will|would|should|is|are|have) (you|i|it|they|there|we|this|that|the|your|yall)|whats (the|your)|what (is|are|kind|time|days|does|do) |when (is|are|do|does|can|will)|where (is|are|do|can)|which (one|ones|is|are))\b)|\b(i was wondering|im wondering|i am wondering|just wondering|wondering if|wondering whether|do you (have|sell|carry|make|offer|take|deliver|ship|accept|allow|do)|is it possible)\b/;
  const HELP_REQUEST = /\b((can|could|will|would) you help|help me( out)?\b|i need (some )?help)\b/;
  const PRICE_QUESTION = /\b(how much|price|prices|pricing|cost|costs|cheapest|least expensive|lowest)\b/;
  const HAVE_QUESTION = /\b(do you (have|sell|carry|make|offer)|is there|are there|have any|got any|wondering if you have)\b/;
  const WHAT_DO_YOU_MEAN = /\b(what do you mean|i dont understand|confused|huh\b|what\?$)/;

  function capitalize(s) {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function wordCount(s) {
    return s.split(/\s+/).filter(Boolean).length;
  }

  // Finds the client's first name (Rule 15: first name only).
  // "I'm Maya" is a name, but "I'm curious", "I'm worried", and "I'm browsing" are not.
  const NOT_NAMES = new Set(("just looking here there not so a an the interested trying getting planning thinking buying shopping hoping " +
    "wondering good fine okay ok new in on at for with about from to into very really still having going ready sure kind kinda sorta " +
    "pretty engaged married hi hello hey yo need want would like and my me is it its im i this that also hmm hm um uh yes no yeah nope " +
    "thanks thank idk lol nothing well help curious worried nervous excited anxious scared afraid stressed overwhelmed frustrated " +
    "confused lost tired busy broke back done happy sad glad sorry unsure undecided torn hesitant struggling considering browsing " +
    "searching after only always never actually honestly basically literally probably maybe totally definitely currently finally " +
    "almost quite too gonna wanna gotta open flexible expensive cheap hard easy great bad tough tricky weird fun first second last " +
    "both all one two older younger big small local nearby far home allergic vegan vegetarian pregnant retired single student " +
    "teacher mom dad mother father parent bride groom senior beginner adult kid shopper buyer customer moving starting graduating " +
    "hesitating struggling desperate stuck late early ok alright cool nice so").split(" "));
  // Words that often come right after a name: "I'm Maya and...", "I'm Maya, looking for..."
  const AFTER_NAME = new Set(("and here from btw looking shopping hoping trying im i need want my so nice hi").split(" "));

  function okName(word) {
    const w = word.toLowerCase().replace(/'/g, "");
    return w.length >= 2 && !NOT_NAMES.has(w) && !/ing$/.test(w);
  }

  // onlyClear: later in the chat, a one-word answer like "Chocolate" is not a name.
  function extractName(rawText, onlyClear) {
    const text = String(rawText).replace(/[’‘`]/g, "'");
    // 1. "My name is ___" or "call me ___" always means a name.
    const strong = /\b(?:my name is|my name's|name's|call me|i go by)\s+([a-z][a-z'-]{1,20})/gi;
    let m;
    while ((m = strong.exec(text)) !== null) {
      if (okName(m[1])) return capitalize(m[1].toLowerCase());
    }
    // 2. "I'm ___" or "it's ___" is a name only if it looks like one: written with a capital letter,
    //    or followed by the end of a sentence or a word like "and" ("hi im maya and...").
    const weak = /\b(i'?m|i am|it'?s|this is)\s+([a-z][a-z'-]{1,20})(?=([^a-z'-]*)([a-z]*))/gi; // (peeks at the next word without using it up)
    while ((m = weak.exec(text)) !== null) {
      const word = m[2];
      const next = m[4];
      const capital = /^[A-Z]/.test(word);
      const endsThere = next === "" || /[.,!?;]/.test(m[3]);
      const nameLike = capital || endsThere || AFTER_NAME.has(next.toLowerCase());
      const needsCapital = /^(it|this)/i.test(m[1]);
      if (okName(word) && nameLike && (!needsCapital || capital)) return capitalize(word.toLowerCase());
    }
    // 3. A short reply like "Maya" or "Hi, Maya here"
    if (onlyClear) return null;
    const words = text.replace(/[^a-z' ]/gi, " ").split(/\s+/).filter(Boolean);
    const rest = words.filter((w) => !["hi", "hello", "hey", "yo", "here"].includes(w.toLowerCase()));
    if (rest.length === 1 && words.length <= 3 && okName(rest[0]) && /^[a-z][a-z-]{1,20}$/i.test(rest[0])) {
      return capitalize(rest[0].toLowerCase());
    }
    return null;
  }

  // Finds a budget like "$1,500", "2k", "1500 dollars". Inside an answer to the
  // budget question, a plain number like "1500" counts too.
  function parseBudget(rawText, expectingBudget) {
    const text = String(rawText).toLowerCase();
    expectingBudget = expectingBudget || /\b(budget|spend|afford|price range|max|maximum|tops|at most|up to|no more than|under)\b/.test(text);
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
      // Skip numbers that count something else: "25 kids", "8 years", "2 weeks".
      const counted = /^\s*(people|guests|kids|children|adults|years?|yrs?|yo|lessons?|weeks?|days?|months?|dogs?|cats?|pets?|miles?|dozen|minutes?|hours?|pm|am|th|st|nd|rd)\b/;
      const plain = [];
      const re = /\b\d[\d,]{1,}\b/g;
      let n;
      while ((n = re.exec(text)) !== null) {
        if (!counted.test(text.slice(n.index + n[0].length))) plain.push(n[0]);
      }
      plain.forEach((p) => {
        const value = parseFloat(p.replace(/,/g, ""));
        if (value >= 10 && (best === null || value > best)) best = value;
      });
    }
    return best;
  }

  // A month only counts with a hint like "in May" or "May 3", so "I may want cupcakes" isn't a date.
  const MONTHS = "(january|february|march|april|may|june|july|august|september|october|november|december)";
  const TIMELINE = new RegExp("\\b(in (a|one|two|three|four|five|six|\\d+) (days?|weeks?|months?)|(next|this) (week|month|year|weekend|spring|summer|fall|winter)|" +
    "(next|this|in|by|on|early|late|mid|around|before|after|until|end of) " + MONTHS + "|" + MONTHS + " \\d{1,2}(st|nd|rd|th)?|" + MONTHS + " \\d{4}|tomorrow)\\b", "i");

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
      askedAnythingElse: false,
      mainHint: null,      // a worry the client singled out after "So is there anything else?"
      toldNeed: false,     // they already said what they're looking for
      toldExperience: false,
      acks: 0,             // how many times Scout has said "Got it." and the like
      toldHousehold: false,
      said: [],            // the client's messages, only used to pick options for the summary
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

    // "probably 1500 max" is a number, not a yes.
    result.yes = YES.test(text) && !(/\d/.test(text) && !/^(yes|yeah|yep|yup|ya)\b/.test(text));
    result.no = !result.yes && NO.test(text);
    result.thatsAll = THATS_ALL.test(text);
    result.unsure = !/\d/.test(text) && (UNSURE.test(text) || (wordCount(text) <= 6 && /\?\s*$/.test(text) && !QUESTION_START.test(text)));
    result.generalization = !NOT_A_GENERALIZATION.test(text) && GENERALIZATION.test(text);
    // A question ends with "?" or clearly asks something ("how much is it", "I was wondering if you have...").
    // "What I want is something fun" is NOT a question.
    result.question = !result.yes && !result.no &&
      ((/\?/.test(text) && (QUESTION_START.test(text) || CLEAR_QUESTION.test(text))) || CLEAR_QUESTION.test(text));
    return result;
  }

  // True if the message hints at any worry (used to keep worries out of the "Timeline" detail).
  function analyzeWorryless(chat, text) {
    return chat.business.reasons.some((r) => hasKeyword(text, r.keywords));
  }

  // Quotes the client's own words back (Rule 4), cut down to a short phrase.
  function quoteGeneralization(rawText) {
    const sentences = String(rawText).split(/[.!?\n]+/).map((s) => s.trim()).filter(Boolean);
    const hit = sentences.find((s) => GENERALIZATION.test(normalize(s))) || sentences[0] || "";
    return hit.length > 70 ? hit.slice(0, 67).trim() + "…" : hit;
  }

  // Rule 13: answer from the info sheet, or say so honestly and give the question to ask.
  const SMALL_WORDS = new Set(("have that this with your youre they them there what when where which does about some any anything something " +
    "really just also like want need looking would could should will shop store place here today dont know think the and for you are " +
    "but not can was his her she him had has get got all one two our out who how why yes now too way day use new old see own say may " +
    "big lot bit son mom dad its lol hey ill ive im").split(" "));

  // The client's longer words, without a plural "s": "dresses with sleeves" → ["dresse", "sleeve"]
  function bigWords(text) {
    return normalize(text).replace(/[^a-z ]/g, " ").split(/\s+/)
      .filter((w) => w.length >= 3 && !SMALL_WORDS.has(w)).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));
  }

  // Options whose name or note uses one of the client's words.
  function matchingOptions(chat, text) {
    const words = bigWords(text);
    return chat.business.options.filter((o) => {
      const optionText = normalize(o.name + " " + o.note);
      return words.some((w) => optionText.includes(w));
    });
  }

  function answerQuestion(chat, a, rawText) {
    const faq = chat.business.faqs.find((f) => hasKeyword(a.text, f.keywords));
    if (faq) return faq.answer;
    if (HELP_REQUEST.test(a.text)) return "Of course, that's exactly what I'm here for!";
    const named = matchingOptions(chat, rawText);
    const b = chat.business;
    const beforeTax = b.taxRate ? " before tax" : "";
    // Price questions: answer from the business's own price list.
    if (PRICE_QUESTION.test(a.text)) {
      const priceOf = (o) => o.name + ": " + money(o.price) + beforeTax + " (" + o.note + ")";
      const byPrice = (list) => list.slice().sort((x, y) => x.price - y.price);
      if (/\b(cheapest|least expensive|lowest)\b/.test(a.text)) {
        return "Our lowest-priced option is " + priceOf(byPrice(named.length ? named : b.options)[0]) + ".";
      }
      if (named.length) return "Here's what that costs. " + byPrice(named).slice(0, 2).map(priceOf).join(". ") + ".";
      return "Our lowest-priced option is " + priceOf(byPrice(b.options)[0]) + ".";
    }
    // "Do you have ___?" Answer from the list of options.
    if (HAVE_QUESTION.test(a.text) && named.length) {
      return "Good question! Take a look at " + listWords(named.slice(0, 3).map((o) => o.name + " (" + money(o.price) + ")")) + ".";
    }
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
  // ("I need a car for my commute" already answers "What will you mostly use the car for?")
  const DESCRIBES_NEED = /\b(i need|i want|wants|would like|im looking for|looking for|interested in|hoping to|shopping for|in the market for|for my|need something|want something)\b/;
  // Notes what a message already answers, so Scout doesn't ask it again later.
  function noteAnswers(chat, a) {
    if (DESCRIBES_NEED.test(a.text) && wordCount(a.text) >= 4) chat.toldNeed = true;
    // "first time" or "never played" already answers "Have you had a pet before?"
    if (/\b(first time|first pet|never had|never owned|never played|played before|had (a|an|two|\d) |grew up with|used to have|used to play)\b/.test(a.text)) chat.toldExperience = true;
    // "I live alone" already answers "Who else lives with you?"
    if (/\b(i live alone|live by myself|live with|my roommate|my roommates)\b/.test(a.text)) chat.toldHousehold = true;
  }

  function skipAnswered(chat) {
    const list = chat.business.discovery;
    while (chat.discoveryIndex < list.length) {
      const topic = list[chat.discoveryIndex].topic;
      const known = (topic === "timeline" && chat.timeline) || (topic === "budget" && chat.budget !== null) ||
        ((topic === "need" || topic === "looking") && chat.toldNeed && chat.discoveryIndex === 0) ||
        (topic === "experience" && chat.toldExperience) ||
        (topic === "others" && chat.toldHousehold && chat.business.id === "rescue");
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
      if (!prefix.length && wordCount(a.text) > 3) prefix = ["Got it."]; // they said more than yes or no
    } else if (p && p.type === "open") {
      // They were asked what's on their mind, so whatever worry they name counts.
      if (a.matched.length) confirm(chat, a.matched[0]);
      if (!prefix.length && a.matched.length) prefix = ["Thank you for telling me."];
      else if (!prefix.length && wordCount(a.text) > 2) prefix = ["Thanks for explaining."];
    } else if (p && p.type === "stepBack") {
      if (a.matched.length) a.matched.forEach((id) => confirm(chat, id));
      else if (!a.no) {
        return ask("No problem! In your own words, what's the one thing that would make this an easy yes for you?", [], { type: "open" });
      }
    } else if (p && p.type === "unsure" && a.yes) {
      return ask("That's completely okay. Which part feels like the biggest deal right now?", [], { type: "open" });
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
      chat.askedAnythingElse = true;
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
    if (list.length > 1 && chat.mainHint && list.includes(chat.mainHint) && chat.askedAnythingElse) {
      chat.mainReason = chat.mainHint;
      return finish(chat, prefix);
    }
    if (list.length > 1) {
      chat.stage = "priority";
      const names = list.map((id) => reasonById(chat, id).mention);
      chat.pending = { type: "priority" };
      return say(chat, prefix.concat(["So far you've mentioned " + listWords(names) + ". Which one matters most to you?"]),
        { chips: list.map((id) => reasonById(chat, id).label) });
    }
    chat.mainReason = list[0] || null;
    // Rule 6 is done if they already answered "So is there anything else?", so don't ask it twice in a row.
    if (chat.askedAnythingElse && list.length) return finish(chat, prefix);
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
      return say(chat, ["Good question! I'm Scout, a virtual assistant, not a person." + back]);
    }

    if (WHAT_DO_YOU_MEAN.test(lower) && chat.lastQuestion) {
      return say(chat, ["Sorry, that wasn't very clear! Let me try again. " + chat.lastQuestion], { chips: chat.pending && chat.pending.type === "probe" ? YES_NO : [] });
    }

    const a = analyze(chat, text);
    a.quote = quoteGeneralization(text);
    chat.said.push(text);
    noteAnswers(chat, a);
    // A name given later ("im Maya btw") still counts, and Scout says hi.
    let lateName = null;
    if (chat.stage !== "start" && !chat.name) lateName = chat.name = extractName(text, true);

    // Remember the budget and timeline for the summary.
    const budget = parseBudget(text, chat.lastTopic === "budget");
    if (budget !== null) chat.budget = budget;
    const when = text.match(TIMELINE);
    if (when && !chat.timeline) chat.timeline = when[0];
    a.sharedDetail = budget !== null || Boolean(when);
    // An answer to "When is the big day?" counts as the date only if it's short and not a worry or a "no".
    const soundsLikeDate = /\d|\b(day|days|week|weeks|month|months|year|weekend|spring|summer|fall|autumn|winter|tomorrow|tonight|today|soon|asap|holiday|christmas|easter|thanksgiving|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|june|july|august|september|october|november|december)\b/.test(lower);
    const shortAnswer = wordCount(lower) <= 6 && soundsLikeDate && !analyzeWorryless(chat, lower);
    if (chat.lastTopic === "timeline" && !chat.timeline && shortAnswer && !NO.test(lower) && !UNSURE.test(lower)) chat.timeline = text.slice(0, 60);
    chat.lastTopic = null;

    // Count each worry they hinted at, and note the ones they said aren't a problem.
    a.matched.forEach((id) => addMention(chat, id));
    a.negated.forEach((id) => { if (!a.matched.includes(id)) ruleOut(chat, id); });

    // The client asked Scout a question (Rule 13).
    const answer = a.question ? answerQuestion(chat, a, text) : null;

    const result = replyForStage(chat, a, text, lower, answer);
    if (lateName && result.messages.length) result.messages.unshift("Nice to meet you, " + lateName + "!");
    return result;
  }

  // The reply for each stage of the chat (start → chat → anythingElse → priority → final → done).
  function replyForStage(chat, a, text, lower, answer) {
    switch (chat.stage) {
      case "start": {
        chat.name = extractName(text);
        chat.stage = "chat";
        const hello = chat.name ? "Nice to meet you, " + chat.name + "!" : "Thanks for stopping by!";
        return nextMove(chat, a, answer ? hello + " " + answer : hello);
      }

      case "chat":
        if (a.thatsAll && !a.matched.length) return finishRequest(chat);
        if (chat.pending && chat.pending.afterAnythingElse && (a.no || a.thatsAll) && !a.matched.length) return finishRequest(chat);
        if (answer) return nextMove(chat, a, answer);
        if (chat.pending && chat.pending.type === "discovery") {
          // A bare "yes" to "Is there anything about your guests I should keep in mind?" needs a follow-up.
          if (a.yes && wordCount(a.text) <= 3 && !a.matched.length) {
            const budgetQ = chat.pending.topic === "budget";
            chat.pending = { type: "open" };
            if (budgetQ) chat.lastTopic = "budget";
            return say(chat, [budgetQ ? "Great! Roughly how much would you like to spend?" : "Could you tell me a little more about that?"]);
          }
          // Take turns through the list so Scout never says the same thing twice in a row.
          chat.acks += 1;
          return nextMove(chat, a, ACKNOWLEDGE[chat.acks % ACKNOWLEDGE.length], true);
        }
        return nextMove(chat, a);

      case "anythingElse":
      case "final": {
        const isFinal = chat.stage === "final";
        chat.pending = null;
        // Rule 4: a complaint like "every shop has the same sleeves" is worth one more question.
        if (a.generalization && chat.generalizationsAsked < 2) {
          chat.stage = "chat";
          return nextMove(chat, a, answer);
        }
        const newWorry = a.matched.find((id) => !chat.confirmed.includes(id) && !chat.ruledOut.includes(id));
        if (newWorry) {
          chat.stage = "chat";
          return nextMove(chat, a, answer);
        }
        // They named a worry they already told us about ("Trusting the dealer"): that's the main one.
        const known = a.matched.find((id) => chat.confirmed.includes(id));
        if (known) chat.mainHint = known;
        if ((a.yes || /one more thing/.test(a.text)) && !a.thatsAll && !known) {
          chat.stage = "chat";
          chat.pending = { type: "open", afterAnythingElse: true };
          return say(chat, (answer ? [answer] : []).concat(["Of course! What else is on your mind?"]));
        }
        const thanks = answer || (a.sharedDetail ? "Good to know." : null);
        // "No", "that's it", or anything else (like "ok") moves the chat forward, so it can't loop.
        return isFinal ? finish(chat, thanks ? [thanks] : []) : wrapUp(chat, thanks ? [thanks] : []);
      }

      case "priority": {
        const list = concerns(chat);
        const pick = list.find((id) => a.matched.includes(id)) || list[0];
        chat.mainReason = pick;
        confirm(chat, pick);
        if (chat.askedAnythingElse) return finish(chat, ["That makes sense."]);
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
    // Options that match the client's own words come first ("a dog" → dog adoptions before kittens).
    const said = chat.said.join(" ");
    const relevant = new Set(matchingOptions(chat, said));
    const priced = b.options.map((o) => ({ option: o, total: optionTotal(b, o), match: relevant.has(o) ? 1 : 0 }))
      .sort((x, y) => y.match - x.match);
    let optionItems;
    let optionText;
    if (chat.budget) {
      const fits = priced.filter((p) => p.total <= chat.budget).sort((x, y) => (y.match - x.match) || (y.total - x.total)).slice(0, 3);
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
