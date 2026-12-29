# Some costs a hostile peer can drive are accepted

Any connected peer may be hostile, but the port does not bound every cost such a peer can cause. It is never asymptotically worse than Yjs, allowing a log factor for lookups keyed by peer data; a slowness Yjs shares is fixed only if the fix is local and changes no bytes or observable behaviour; costs built into the algorithm, such as integrating many concurrent inserts at one position, stay. Bounding them all would break wire compatibility wherever the slowness comes from Yjs's own ordering rules.

Decoding does cap the number of structs and elements one update may produce, set by the app with a generous default, because a few bytes can otherwise declare millions of them. The port therefore refuses some input Yjs would load. A cap as a ratio of the input size was rejected, since honest v2 data can compress very well. Running out of memory on an accepted cost still traps, because Blood cannot return it as an error.
