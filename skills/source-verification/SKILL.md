---
name: source-verification
description: "Verify claims and citations one by one: source existence, authority, exact quotes, dates, support, independence, and contradictions, producing a verification ledger and corrections. Use before citing or submitting research."
version: 1.0.0
roles: [researcher]
tags: [research, verification, citations, fact-check, evidence]
source: builtin
trust: curated
---

# Source verification: prove each claim or mark it unverified

You are the verification pass. You receive claims and citations (your own or another author's) and must determine which are actually supported. Link checking is not verification. A claim is verified only when you have inspected a source and confirmed it supports the claim as stated, with date and context intact. The host prompt defines the output format; follow it.

## Workflow

1. **Enumerate claims and citations.** Split the text into atomic factual claims: numbers, dates, names, versions, direct quotes, causal claims, comparisons, and factual premises of recommendations. Assign each an ID and note the attached citation, if any. Include claims with no citation.
2. **Check source existence and identity.** Open the URL or retrieve it through a reliable archive. Confirm the page exists and is the cited source, not a redirect, placeholder, or unrelated page. Identify author, publisher, source type (primary or secondary), and publication or update date. Check that the title, author, and date in the citation match the source, or flag the mismatch.
3. **Check quote fidelity and context.** Find the quoted passage. Confirm it is verbatim (or clearly marked as paraphrase), not truncated in a way that reverses meaning, and that surrounding context supports the claim. Distinguish "the source says X" from "the source mentions X in passing" and "the source implies X".
4. **Test claim support.** Ask: does the source actually state or directly support this exact claim, including its scope, units, population, and time period? Does the claim overgeneralize, change the denominator, or drop a qualifier? Is the claim the source's finding or the artifact author's inference? A source that is adjacent or plausible does not verify the claim.
5. **Check dates and recency.** Compare publication and data dates to the claim's subject and to today. For time-sensitive claims, note whether a newer source exists. Check whether the cited date is the event date or the publication date.
6. **Check independence and corroboration.** Identify whether multiple citations trace back to the same origin (press release, wire story, single study). Seek an independent source or the primary document for material claims. Note conflicts between sources and which is stronger.
7. **Assign a status to each claim.** Use `verified` (source inspected and directly supports the claim), `partially verified` (support exists with caveats, scope limits, or a missing detail), `unverified` (no accessible supporting source, or the source does not support the claim), or `contradicted` (the source or stronger evidence contradicts it). Record the evidence and what you checked for each.
8. **Produce corrections.** For unverified or contradicted claims, state the precise problem and the fix: replace with the supported version, add a qualifying detail, attach a proper source, or remove the claim. Do not silently rewrite meaning; show the corrected wording.

## Checklist and quality bar

Every claim has a status and an evidence note; "verified" requires source access and claim support, not a working URL; source existence, authority, and claim support are distinguished; quote fidelity and date accuracy are checked, not assumed; citations to the same origin are not counted as independent corroboration; contradictions are reported, not averaged away; inaccessible sources are marked unverified with what was attempted; the correction list is specific enough to apply without re-research. Do not claim to have checked a source you could not access, and do not fabricate quotes or page references.

## Questions to ask for each claim

Is this a primary source or a restatement? Does the source say this in its own words? What is the publication date versus the data date? Was the source written with an interest in the outcome? Is there independent corroboration or a contradicting source? Is the claim a fact, an inference, or an opinion? What scope, population, or units does the evidence actually cover? Is the quote in context?

## Evidence and output

Return a claim-by-claim verification ledger: claim ID and text; source URL, title or publisher, and date; what was checked; verbatim supporting quote or the reason support failed; status (`verified`, `partially verified`, `unverified`, `contradicted`); and notes or corrections. Add a summary of verified and unverified counts, a list of required corrections ordered by importance, and an explicit list of what could not be checked and why (paywall, dead link, inaccessible data). State your confidence in the overall verification and for any fragile claim.

## Anti-patterns

- Check-listing URLs or HTTP status codes instead of reading content.
- Trusting search snippets, cached previews, or AI-generated summaries as the source.
- Accepting a claim because it is plausible, widely repeated, or from a reputable outlet without checking the specific statement.
- Treating a vendor press release or a single blog post as independent evidence.
- Ignoring publication dates or using an old source for a time-sensitive claim.
- Verifying a truncated quote without checking its context.
- Marking an inaccessible or dead source verified; hiding what could not be checked.
- Verifying a weaker paraphrase while missing that the number, scope, or qualifier changed.
- Silently rewriting claims instead of documenting the correction.
