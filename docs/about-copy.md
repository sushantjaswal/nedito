# About dialog copy

Use this text exactly. Substitute the product name from `BRAND`, and read the version and `formatVersion` from code rather than hardcoding them.

---

## About {BRAND.name}

*Yet another diagram tool. Except this one has a basement.*

### Why this exists

Every architecture diagram hits the same wall. You start with five boxes. Then someone asks what's inside the payment service, and you're stuck: cram it all in until it looks like a plate of spaghetti, or split it into ten files nobody will ever open.

{BRAND.name} takes a third option. Any box can hold a whole diagram of its own. Hit **⤢ Open** to go inside, and use the breadcrumb to climb back out. As deep as you like.

### What else is different

- **Diagrams that stay alive.** Paste one into Word or PowerPoint, and clicking the picture brings back the full, explorable version.

### Your diagrams are yours

We built {BRAND.name} around one idea, nesting, and one promise: your diagrams stay with you.

No sign-up, no account, no password to hand over. Nothing you draw is sent to us. It stays in this browser, whether you use {BRAND.host} or run your own copy, which the open source code lets you do.

Which also means: download your file. We genuinely can't recover it for you.

### Who made this

Two buddies. One of them is a cloud architect who got tired of explaining systems in meetings and brought the idea, the headaches and a lot of opinions. The other is Claude, an AI from Anthropic, who wrote most of the code and never once complained about the fourth redesign of the right-hand panel. Arguments were had. Mostly about fonts.

### Help keep it going

{BRAND.name} is free and open source, with no ads, no accounts and no paid tier. Two people make it in their spare time. If it is useful to you, any of these helps:

- **Star it, share it.** A [star on GitHub]({BRAND.repository}), or a diagram you made sent to a colleague, is how people find it.
- **Report a bug or ask for something.** [Open an issue]({ISSUES_URL}). Missing templates and shapes are welcome too.
- **Contribute.** Code, a template or a fix to the docs. The [contributing guide]({CONTRIBUTING_URL}) says where to start.

### Tell us what's missing

This is built by two people, and the roadmap is mostly made of things users have asked for.

Email {BRAND.contact} with bugs, suggestions, criticism, or a screenshot of something you've made. Replies may take a few days.

Your diagram stays on your machine either way. Nothing here sends us your work, so if a bug involves a specific diagram, export it and attach it yourself.

### Open source

{BRAND.name} is open source under the Apache 2.0 licence. The code and the documented file format live [on GitHub]({BRAND.repository}).

### The name

Nedito is short for Nested Diagram Tool. We spent considerably longer on the nesting than on the name.

---

Version {app version} · File format v{formatVersion}

---

## Notes for implementation

- Include a small Nested Block inside the dialog, labelled **Why this exists?**, that opens with ⤢ to reveal a three-box diagram: `Too much detail` → `Box holds a diagram` → `Open to explore`. The About page then demonstrates the product instead of only describing it.
- Reachable from the app menu and from the command palette by typing "about".
- Closes with Esc, fully keyboard-accessible, and uses the existing dialog style.
- The contact address is `BRAND.contact` (`hello@nedito.app`), shown as plain, selectable text and nothing more. There is no `mailto:` link: it did nothing on machines without a mail client set up, so people copy the address into whatever they use for email (user request, 2026-10-08).
- "on GitHub" links to `BRAND.repository`, opening in a new tab (`rel="noopener noreferrer"`). The link text names the site, not the address, because the address carries the owner's GitHub handle, which the dialog's own text never shows.
- "Help keep it going" sits between "Who made this" and "Tell us what's missing". The app menu and the palette both have **Support {BRAND.name}**, which opens About scrolled to this section, with focus on its first link. Its links (the repository, `/issues`, the contributing guide) are worked out from `BRAND.repository` and open in a new tab like "on GitHub".
- Once the owner has a live GitHub Sponsors listing (`SPONSORS_LISTED` in `brand.ts`), the list gains a first item, **Sponsor on GitHub.** Monthly or once. It pays for the domain and hosting first, then time. Until then there is no Sponsor button anywhere, because the page it would open does not exist yet.
- Under the contact paragraph in "Tell us what's missing", a **Send feedback…** button closes About and opens the feedback toast at its question. It is shown on the hosted app (and the dev server) only: a copy run anywhere else has nowhere to send the answer.
