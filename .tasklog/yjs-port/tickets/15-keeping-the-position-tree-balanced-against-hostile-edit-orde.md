---
kind: ticket
title: Keeping the position tree balanced against hostile edit orders
status: resolved
type: grilling
blocked_by: [6]
created: 2026-12-29
updated: 2026-12-29T02:07:52Z
---

## Question

"Representing the struct store in Blood" replaces Yjs's search markers with a treap using hashed priorities. Its balance is only expected, and someone who controls the order of edits could in principle unbalance it. Seeded priorities, or a deterministically balanced tree?

## Answer

**A deterministically balanced tree: AVL.** It replaces the prototype's treap. Its links stay in the items, it is weighted by visible length with tombstones at weight zero, and each node stores a height in place of a priority.

**Why.** The prototype's priorities are a hash of the slot key. A peer can predict those keys, at least for a fresh document, and order one update so that the tree becomes a chain, making it quadratic to apply. This follows from the code; no attack was run. An AVL tree's height is logarithmic whatever peers send. It is local structure, so it changes no update bytes.

**Rejected: a seeded treap.** It protects only if the seed is secret and unpredictable. The seed from `y.Doc.new` may be reused between peers ("Subdocuments under Blood ownership") and produces subdocument GUIDs that peers see.

**For the spec.**

- Rebalancing stays iterative.
- The whole-store check also verifies each node's height and balance, along with tree order and sums.
- The AVL tree's speed has not been measured against the treap.

Other costs a peer can drive are in "Which hostile-input costs the port defends against".
