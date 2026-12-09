# Hidden Tail: Scout website

**Live site:** https://chahatj7510.github.io/hidden-tail/

A website where anyone can chat with **Scout**, a virtual sales assistant that figures out *why* a
customer is hesitating before it suggests anything ("diagnose before you pitch").

This web version follows Scout's rules (`RULES.md` in the project) with a **script**, so it needs
no AI, no API, and no account. It runs entirely in the visitor's browser. Nothing typed is saved or
sent anywhere. The full AI version of Scout is the Hidden Tail Mac app, which is what the research
experiment uses.

## A single-page app

The whole site is **one page**, `index.html`, with two views: **Home** and **Chat**. Clicking a
link never loads a new page. `js/app.js` reads the part of the link after the `#` and shows the
right view:

| Link | Shows |
|---|---|
| `…/hidden-tail/` | Home |
| `…/hidden-tail/#about` | Home, scrolled to the About section |
| `…/hidden-tail/#/chat` | Chat, pick a business |
| `…/hidden-tail/#/chat/autos` | Chat with Brightway Pre-Owned Autos (ids are in `js/businesses.js`) |

Because the page never reloads, a chat in progress is kept if you look at Home and come back, and
the browser's Back button still works.

## Files

| File | What it does |
|---|---|
| `index.html` | The single page: the Home view and the Chat view |
| `js/app.js` | Switches between the two views based on the link (the "router") |
| `js/businesses.js` | The 5 made-up businesses. Facts are copied from `data/businesses/` info sheets |
| `js/scout.js` | Scout's brain: which question to ask next, and the summary (each step names its rule) |
| `js/chat.js` | Runs the Chat view: messages, buttons, typing dots, and the summary card |
| `chat.html` | Only sends old `chat.html` links to the new Chat view |
| `css/style.css` | Colors, fonts, and layout (from `docs/ui-design.md`), including phone sizes |
| `img/scout-fox.svg` | Scout the fox |
| `tests/` | Practice chats that check Scout follows the rules |

## How Scout decides what to say (js/scout.js)

After every customer message, Scout goes down this list and does the **first** thing that fits:

1. If the customer answered a yes/no check, mark that worry **confirmed** or **ruled out**.
2. If they generalized ("every shop has the same…"), quote their words and ask about it (Rule 4).
3. If they sound unsure ("I think?"), gently ask about it (Rule 4).
4. If they hinted at a new worry, ask: "Is that part of what's been holding you back?" (Rule 4).
5. If a worry is confirmed, dig once more: "So is there anything else?" (Rule 6).
6. Otherwise, ask the next get-to-know-you question (open-ended first, Rule 3).
7. Still nothing? Step back and offer choices (Rule 5).

At the end it names every worry, asks which matters most (Rule 21), and writes the summary (Rule 23).

Scout spots worries with **keywords** from each business. For example, "afford", "expensive", and
"too much" point to the price, and "bell" or "sleeves" point to the dress style. "Money isn't a
problem" counts as **ruling out** the price.

## Run the tests

```
website/tests/run-tests.sh          # results only
website/tests/run-tests.sh --show   # also prints every practice chat
```

It uses the JavaScript engine built into macOS, so there's nothing to install.

## Update the live site

After changing any file in `website/`:

```
website/publish.sh "What I changed"
```

It runs the tests first, then uploads the website to the public `hidden-tail` repo on GitHub.
The live site updates about a minute later.

## Add another business

Copy one business block in `js/businesses.js`, then fill it in from that business's info sheet:
name, colors, discovery questions, reasons (with keywords), options, and FAQs.
No other code changes are needed.
