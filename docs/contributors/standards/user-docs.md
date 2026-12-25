> **ABOUTME:** How a page written for the people who run or use Orpheum is shaped, so that it can
> be read without effort: the answer first, two depths, headings that carry the page, and no fact
> lost on the way. Read it before writing or rewriting anything under `docs/users/`.

# User Documentation Standard

[markdown.md](markdown.md) governs every document; this standard adds what a page for users needs
on top of it. A contributor's document is read by someone who arrived by search and wants every
detail. A user's page is read by someone deciding something, or trying to do something, who stops
reading the moment they have their answer. Most will scan it: eye-tracking finds that readers who
scan well fix on the headings and dip into the text between them (NN/g's "layer-cake" pattern), and
that readers who scan badly miss whole blocks of the page.

Scope: every page under `docs/users/`. Where this standard and markdown.md disagree, this one wins
under `docs/users/`, and says so.

## 1. Say who it is for and give the answer first

- **The page opens with who it is for and what they will get from it**, in one or two sentences.
- **Next comes the short answer**: the few things a reader who stops there should know or do. On a
  page about a protection, the reader's question is "is this safe enough, and what must I do?", so
  the short answer is what is protected, what is not, and what is theirs to choose.
- **Limits come early.** What the software cannot do, and what the reader must do themselves, stand
  near the top of the page, never only at its end.

## 2. Two depths: what it means for you, then how it works

A page holds two kinds of writing, and keeps them apart:

- **The plain layer** says what a protection or a feature means for the reader, in everyday words.
  It names a technical term only where the reader must act on it, and explains the term there.
- **The detail layer** says how it works: the standards, the protocols, the numbers, the names of
  the mechanisms. It is for the reader who wants to check a claim.

Mixing them on one level is what makes a page tiring: every reader pays for the detail only some
want. The Diátaxis framework separates these two kinds as explanation, read to understand, and
reference, consulted to check, and names mixing them as a common failure.

Where the detail is short, it follows the plain text in the same section. Where it is long, it
goes in a companion page, `<page>-in-detail.md`, whose sections have the same headings in the same
order, and each plain section ends with a link to its detail.

## 3. Headings carry the page

- **A heading says what the reader gets**, as a statement or a question: "Guests see one film, not
  your library", not "Guests"; "What leaves your home", not "Network".
- **Read alone and in order, the headings tell the page's story.** A reader who scans only them
  should know what the page promises.
- **More than about eight peer sections are grouped** under headings of their own, by what the
  reader is deciding.
- **A pseudo-heading is a heading.** A bold line standing alone above a list ("**Passwords:**")
  becomes a `###` heading.

## 4. Bold marks only what must not be missed

Bold is for at most one phrase in a section: the thing a reader who skims must still see. A page
where most bullets open in bold has no emphasis left, and screen readers barely voice it. This
replaces markdown.md §7's "Bold states the rule" under `docs/users/`: a list item states its point
in its first words, unbolded.

## 5. Short sentences, short paragraphs, plain words

- **One idea to a paragraph**, of at most four sentences.
- **Most sentences under 25 words.** The number is this standard's, not a cited one; a sentence
  that needs more is usually two.
- **Plain words** ([principles §38](../principles/38-plain-specific-words.md)): "a trick that makes a
  website seem to be on your home network", then its name, "DNS rebinding", in the detail.
- **Address the reader as "you"**, and say what they do in the active voice.

## 6. The status of each protection is stated, the same way each time

Every protection or option says which of these it is, in these words:

- **always on**;
- **on unless you turn it off**, and where;
- **off unless you turn it on**, and where;
- **not built yet**.

A page with more than a few that are not "always on" gathers them in one section or table, so the
reader sees in one place what is theirs to choose.

## 7. Lists, tables and diagrams

- **A table where the same attributes repeat** (markdown.md §7): what goes where, when.
- **A list for parallel items of a line or two each.** A list of more than about seven is grouped.
  Reasoning is prose, not a list.
- **A diagram comes before the text that walks through it**, shows one idea, and says nothing the
  text does not also say: a renderer that draws no Mermaid leaves the text to stand alone.
- **No collapsed blocks** (`<details>`). Hidden content is noticed less (NN/g), it is missed by
  search and print and by renderers without the element, and a collapsed limit is a softened one.
  The detail page is where depth goes.

## 8. A rewrite loses nothing

- **No fact, limit, caveat, number or name is dropped.** A fact may move to the detail layer; a
  limit or an action the reader must take stays in the plain layer.
- **Nothing is softened or strengthened.** The plain layer says no more than the detail does, and
  the detail no more than the code does (markdown.md §6).
- **The commit says what moved**: each section moved, merged or split, and where each limit now
  stands.

## The checklist

Before a page under `docs/users/` is committed, its author answers each:

1. Does the first screen say who the page is for, what is protected or what to do, and the limits?
2. Do the headings, read alone, tell the page's story?
3. Is the plain layer free of names the reader need not act on?
4. Does any section bold more than one phrase?
5. Does each protection or option state its status in §6's words?
6. Is any paragraph longer than four sentences, or any list longer than about seven items?
7. For a rewrite: is every fact of the old page somewhere in the new one, and every limit in the
   plain layer?

**Enforced by:** **review-only.** What makes a page readable is meaning, which no gate can check
(agent-failures A8). A mechanical check is added only where a rewrite shows one would have caught
something, and then it fails the build; a warning nobody must act on is not added.

## Sources

Searched 2026-12-25.

- Nielsen Norman Group, [Layer-cake pattern of scanning](https://www.nngroup.com/articles/layer-cake-pattern-scanning/):
  "the layer-cake pattern is by far the most effective way to scan pages", and
  [Text scanning patterns](https://nngroup.com/articles/text-scanning-patterns-eyetracking/) and
  [the F-shaped pattern](https://www.nngroup.com/articles/F-shaped-pattern-reading-web-content/),
  in which readers "miss big chunks of content".
- Nielsen Norman Group, [Accordions on desktop](https://www.nngroup.com/articles/accordions-on-desktop/):
  "Hiding content behind navigation diminishes people's awareness of it."
- Diátaxis, [The difference between reference and explanation](https://diataxis.fr/reference-explanation/).
- GOV.UK, [Clear language](https://guidance.publishing.service.gov.uk/writing-to-gov-uk-standards/writing-guidelines/clear-language/):
  "Plain English is mandatory for all of GOV.UK"; GDS,
  [Create a better user experience by changing the way you write](https://gds.blog.gov.uk/2014/11/14/create-a-better-user-experience-by-changing-the-way-you-write/)
  (2014), on short sentences. No GOV.UK page found sets a number for a sentence's length.
- On bold: University of Edinburgh,
  [Bold, italic and underlined text](https://information-services.ed.ac.uk/editorial-style-guide/formatting/bold-italic-and-underlined-text);
  Stanford, [Italics and bold](https://uit.stanford.edu/accessibility/learn-about/typography/italics-bold);
  Martin Fowler, [Excessive Bold](https://martinfowler.com/bliki/ExcessiveBold.html). These are
  expert guidance; no study found measures heavy inline bold for general readers.
