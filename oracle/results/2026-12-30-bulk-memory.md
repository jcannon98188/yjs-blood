# Memory and load time for bulk inserts, before and after (yjs-port/57)

- Before: commit e2edc15. After: commit 8a233b8.
- Machine: Intel(R) Core(TM) i9-9900KF CPU @ 3.60GHz, 16 threads, 32056 MiB, Linux 6.18.33.2-microsoft-standard-WSL2
- Versions: blood 0.0.26 (#9278c48e, store vintage #33f2e756); Node 26.15.1; yjs 13.6.33; lib0 0.2.121
- Each figure is the median of 5 runs, Yjs and the port in turn. Made with `node src/bench.ts` in `oracle/`.
- Growth check: passes before and after.

What the two measures mean, and what each workload does, are as in `2026-12-30-milestone-7.md`. The Yjs column is from the after run.

## What changed

- An object value holds nothing until its first key is set, and is no longer part of the size of every value: a value went from 384 bytes to about 32. This is most of the gain for arrays.
- A bulk insert of plain values moves the whole list into its struct instead of copying each value.
- Loading moves the decoded structs into the store instead of copying them, reserves lists and the store at their final size, and reads version 1 text straight into UTF-16 units.
- The version 1 update of a transaction is encoded only when something asks for it, as version 2 already was.

Nothing written to an update changed.

## What is left, and why

- **Bulk text memory** (B1.2) is still many times Yjs, on a small base: 1.00 MiB native and 4.25 MiB wasm for 400,000 characters. The port holds text as UTF-16 units, 2 bytes a character, where V8 can hold this text at 1; while loading it also holds the update it was read from, and the measure includes the copies the benchmark program makes.
- **wasm memory** is the whole of linear memory, which grows in pages and never shrinks, so it counts the peak and everything the allocator has not handed back.
- **Arrays of numbers** (B1.9, B2.1) are now near Yjs natively (1.0× to 1.5×) and 2.2× to 3.4× in wasm. A value takes about 32 bytes where V8 takes about 8 for a number.
- **Many small structs** (smallest structs, object with many keys) use 1.2× to 4.4× the memory: an item in the store is 256 bytes and the decoded struct it is made from 208, and both exist during a load. Shrinking them is a change to the store's layout, not to bulk inserting.
- **Load time** of bulk text is about 4× Yjs native and 6× wasm at 400,000 characters, at about 2 ms, spent validating and converting UTF-8 to UTF-16 and copying. Random-insert documents (B1.4) load at 1.7× to 2.5×. Bulk array inserts load at 0.7× to 1.6×, and arrays of separate items (array prepend) at 1.6× to 2.7×.
- **Encoding** bulk text is about 7× Yjs. It is outside this ticket and was not changed.

## Load time (ms)

| Workload | N | Yjs | native before | native after | wasm before | wasm after |
|---|---|---|---|---|---|---|
| B1.1 text append | 10000 | 0.0312 | 0.0472 | 0.0524 | 0.167 | 0.168 |
| B1.1 text append | 40000 | 0.0525 | 0.204 | 0.166 | 0.323 | 0.319 |
| B1.2 text insert string | 100000 | 0.0836 | 0.508 | 0.422 | 0.700 | 0.681 |
| B1.2 text insert string | 400000 | 0.363 | 1.89 | 1.54 | 2.36 | 2.28 |
| B1.3 text prepend | 10000 | 4.02 | 8.95 | 7.60 | 13.9 | 11.0 |
| B1.3 text prepend | 40000 | 23.2 | 42.1 | 35.2 | 59.2 | 50.6 |
| B1.4 text random insert | 10000 | 6.58 | 13.1 | 11.1 | 18.1 | 15.9 |
| B1.4 text random insert | 40000 | 34.0 | 69.6 | 62.7 | 98.4 | 85.6 |
| B1.5 text random words | 10000 | 18.6 | 22.5 | 19.1 | 33.8 | 28.5 |
| B1.5 text random words | 40000 | 115 | 127 | 110 | 185 | 160 |
| B1.6 text insert then delete | 100000 | 0.0257 | -0.0171 | 0.0381 | 0.0966 | 0.103 |
| B1.6 text insert then delete | 400000 | 0.0272 | 0.0171 | 0.00667 | 0.100 | 0.103 |
| B1.7 text random insert and delete | 10000 | 7.69 | 10.9 | 9.72 | 15.9 | 14.1 |
| B1.7 text random insert and delete | 40000 | 47.7 | 54.2 | 51.4 | 78.6 | 70.7 |
| B4 editing trace | 65000 | 2.63 | 3.68 | 3.23 | 5.59 | 4.73 |
| B4 editing trace | 260000 | 9.71 | 12.9 | 11.3 | 18.8 | 16.7 |
| B1.8 array append | 10000 | 0.518 | 2.74 | 0.315 | 3.24 | 0.533 |
| B1.8 array append | 40000 | 1.90 | 13.7 | 1.54 | 16.3 | 1.76 |
| B1.9 array insert many | 100000 | 4.90 | 55.2 | 3.55 | 37.9 | 4.61 |
| B1.9 array insert many | 400000 | 19.5 | 224 | 14.7 | 177 | 17.9 |
| B1.10 array prepend | 10000 | 4.36 | 14.0 | 7.67 | 18.5 | 10.4 |
| B1.10 array prepend | 40000 | 22.0 | 67.9 | 35.7 | 82.8 | 48.4 |
| B1.11 array random insert | 10000 | 5.49 | 18.5 | 11.5 | 23.9 | 15.4 |
| B1.11 array random insert | 40000 | 44.9 | 99.7 | 63.7 | 125 | 83.8 |
| array random delete | 5000 | 0.0270 | -0.00823 | 0.0102 | 0.0959 | 0.106 |
| array random delete | 20000 | 0.0246 | 0.00793 | 0.0247 | 0.0967 | 0.104 |
| array merge run | 4000 | 0.161 | 1.11 | 0.140 | 1.29 | 0.292 |
| array merge run | 16000 | 0.670 | 5.53 | 0.507 | 5.47 | 0.820 |
| map set distinct | 20000 | 31.1 | 37.2 | 19.3 | 55.8 | 33.7 |
| map set distinct | 80000 | 131 | 177 | 85.2 | 235 | 143 |
| map set one key | 10000 | 0.0285 | -0.0107 | 0.0110 | 0.124 | 0.122 |
| map set one key | 40000 | 0.0289 | 0.0121 | 0.0251 | 0.113 | 0.122 |
| B1.8 array append, received | 10000 | 0.393 | 2.75 | 0.339 | 3.42 | 0.532 |
| B1.8 array append, received | 40000 | 1.83 | 13.3 | 1.53 | 15.7 | 1.81 |
| B1.10 array prepend, received | 10000 | 4.12 | 14.3 | 7.93 | 19.1 | 11.2 |
| B1.10 array prepend, received | 40000 | 22.2 | 68.0 | 35.7 | 81.6 | 49.1 |
| B1.11 array random insert, received | 10000 | 6.94 | 18.6 | 11.5 | 24.2 | 15.5 |
| B1.11 array random insert, received | 40000 | 36.5 | 99.7 | 62.9 | 126 | 84.1 |
| array random delete, received | 5000 | 0.0384 | 0.00570 | 0.00432 | 0.0979 | 0.106 |
| array random delete, received | 20000 | 0.0327 | 0.0140 | -0.00724 | 0.0958 | 0.103 |
| map set one key, received | 10000 | 0.0259 | 0.000614 | 0.0129 | 0.116 | 0.127 |
| map set one key, received | 40000 | 0.0269 | 0.00199 | -0.00708 | 0.115 | 0.120 |
| B2.1 concurrent insert many | 50000 | 2.69 | 32.6 | 3.14 | 35.9 | 4.23 |
| B2.1 concurrent insert many | 200000 | 11.5 | 211 | 13.1 | 163 | 16.4 |
| B2.2 concurrent random insert | 5000 | 7.86 | 19.7 | 12.3 | 24.6 | 16.5 |
| B2.2 concurrent random insert | 20000 | 40.8 | 101 | 63.9 | 124 | 84.9 |
| B2.3 concurrent random words | 5000 | 18.0 | 20.9 | 18.3 | 31.3 | 27.3 |
| B2.3 concurrent random words | 20000 | 94.0 | 108 | 91.0 | 151 | 132 |
| B2.4 concurrent insert and delete | 5000 | 2.97 | 4.78 | 4.43 | 6.60 | 6.25 |
| B2.4 concurrent insert and delete | 20000 | 15.2 | 22.9 | 21.0 | 33.9 | 31.0 |
| B3.1 many clients set a number | 500 | 1.82 | 0.772 | 0.707 | 1.71 | 1.62 |
| B3.1 many clients set a number | 2000 | 41.8 | 2.76 | 2.71 | 10.1 | 9.60 |
| B3.2 many clients set an object | 500 | 1.89 | 0.757 | 0.712 | 1.74 | 1.66 |
| B3.2 many clients set an object | 2000 | 43.3 | 3.01 | 2.87 | 10.4 | 9.47 |
| B3.3 many clients set a string | 500 | 1.90 | 0.776 | 0.713 | 1.71 | 1.59 |
| B3.3 many clients set a string | 2000 | 40.5 | 3.16 | 2.81 | 10.0 | 9.39 |
| B3.4 many clients insert in an array | 500 | 0.713 | 0.849 | 0.622 | 1.86 | 1.30 |
| B3.4 many clients insert in an array | 2000 | 3.08 | 3.81 | 2.55 | 7.13 | 4.57 |
| undo and redo | 2000 | 6.48 | 8.14 | 7.23 | 12.4 | 11.2 |
| undo and redo | 8000 | 37.7 | 42.4 | 37.9 | 64.2 | 57.6 |
| sync | 5000 | 30.2 | 33.5 | 29.0 | 50.3 | 43.1 |
| sync | 20000 | 160 | 184 | 161 | 265 | 226 |
| awareness of many clients | 10000 | 0.0181 | 0.0154 | 0.0113 | 0.0429 | 0.0425 |
| awareness of many clients | 40000 | 0.0219 | 0.0238 | 0.00632 | 0.0437 | 0.0430 |
| deletes in formatted text | 4000 | 5.79 | 8.25 | 6.06 | 11.6 | 9.19 |
| deletes in formatted text | 16000 | 26.1 | 38.2 | 27.8 | 54.4 | 41.7 |
| smallest structs | 100000 | 0.0222 | 0.00356 | 0.0165 | 0.0748 | 0.0815 |
| smallest structs | 400000 | 0.0193 | -0.00789 | 0.00641 | 0.0746 | 0.0813 |
| concurrent inserts at one position | 2000 | 2.77 | 2.87 | 2.59 | 5.22 | 4.67 |
| concurrent inserts at one position | 8000 | 16.1 | 13.6 | 10.8 | 24.2 | 21.5 |
| pending updates | 1000 | 0.267 | 0.320 | 0.424 | 0.696 | 0.833 |
| pending updates | 4000 | 1.14 | 1.26 | 1.67 | 2.25 | 2.73 |
| transactions after many clients | 2000 | 1.15 | 2.03 | 1.85 | 3.05 | 2.80 |
| transactions after many clients | 8000 | 5.34 | 9.99 | 7.84 | 14.6 | 11.7 |
| object with many keys | 40000 | 19.3 | 32.5 | 13.5 | 44.6 | 22.7 |
| object with many keys | 160000 | 88.4 | 166 | 61.1 | 205 | 98.5 |
| text merge run | 16000 | 0.0491 | 0.0863 | 0.0578 | 0.202 | 0.193 |
| text merge run | 64000 | 0.0589 | 0.273 | 0.250 | 0.462 | 0.446 |
| overlapping delete ranges | 1000 | 0.0247 | 0.0135 | -0.00644 | 0.0976 | 0.106 |
| overlapping delete ranges | 4000 | 0.0257 | -0.0108 | -0.00512 | 0.0990 | 0.104 |
| map sets with no origin | 4000 | 120 | 2.72 | 1.15 | 15.4 | 15.1 |
| map sets with no origin | 16000 | 2019 | 11.4 | 8.51 | 35.9 | 33.0 |
| many blocks of one client | 10000 | 0.0310 | 0.0543 | 0.0565 | 0.157 | 0.159 |
| many blocks of one client | 40000 | 0.0561 | 0.205 | 0.165 | 0.340 | 0.327 |
| string split from the left | 40000 | 7.07 | 10.1 | 8.97 | 14.8 | 13.0 |
| string split from the left | 160000 | 36.0 | 48.4 | 42.5 | 71.5 | 63.4 |
| array split from the left | 16000 | 10.5 | 12.3 | 4.66 | 15.2 | 6.65 |
| array split from the left | 64000 | 47.6 | 51.6 | 21.2 | 64.7 | 29.8 |

## Peak memory (MiB)

| Workload | N | Yjs | native before | native after | wasm before | wasm after |
|---|---|---|---|---|---|---|
| B1.1 text append | 10000 | 9.05 | 1.23 | 1.25 | 3.25 | 3.38 |
| B1.1 text append | 40000 | 28.4 | 5.00 | 5.00 | 10.3 | 8.94 |
| B1.2 text insert string | 100000 | 0.0820 | 0.375 | 0.250 | 2.00 | 1.88 |
| B1.2 text insert string | 400000 | 0.0742 | 1.38 | 1.00 | 4.75 | 4.25 |
| B1.3 text prepend | 10000 | 10.8 | 4.75 | 4.75 | 9.50 | 8.38 |
| B1.3 text prepend | 40000 | 35.2 | 19.8 | 19.6 | 34.6 | 30.1 |
| B1.4 text random insert | 10000 | 9.09 | 4.88 | 4.63 | 10.4 | 10.4 |
| B1.4 text random insert | 40000 | 32.7 | 20.0 | 20.5 | 33.7 | 33.8 |
| B1.5 text random words | 10000 | 11.5 | 11.0 | 10.9 | 17.6 | 17.6 |
| B1.5 text random words | 40000 | 41.1 | 44.5 | 44.4 | 66.6 | 66.6 |
| B1.6 text insert then delete | 100000 | 0.0898 | 0.375 | 0.375 | 2.06 | 2.06 |
| B1.6 text insert then delete | 400000 | 0.0859 | 1.75 | 1.75 | 5.00 | 5.00 |
| B1.7 text random insert and delete | 10000 | 10.6 | 5.00 | 4.88 | 10.1 | 10.1 |
| B1.7 text random insert and delete | 40000 | 35.0 | 18.5 | 19.5 | 35.9 | 35.9 |
| B4 editing trace | 65000 | 39.5 | 9.63 | 9.63 | 13.5 | 13.5 |
| B4 editing trace | 260000 | 160 | 38.9 | 38.8 | 50.3 | 50.3 |
| B1.8 array append | 10000 | 9.02 | 7.75 | 1.75 | 11.9 | 3.81 |
| B1.8 array append | 40000 | 213 | 21.3 | 8.25 | 44.1 | 13.8 |
| B1.9 array insert many | 100000 | 2.82 | 73.3 | 3.50 | 171 | 9.50 |
| B1.9 array insert many | 400000 | 13.5 | 293 | 13.8 | 682 | 34.8 |
| B1.10 array prepend | 10000 | 12.8 | 18.8 | 5.13 | 22.6 | 8.44 |
| B1.10 array prepend | 40000 | 43.1 | 75.3 | 21.0 | 87.9 | 36.4 |
| B1.11 array random insert | 10000 | 10.9 | 18.6 | 7.13 | 22.8 | 10.5 |
| B1.11 array random insert | 40000 | 41.5 | 75.6 | 26.9 | 87.6 | 37.9 |
| array random delete | 5000 | 6.00 | 6.75 | 1.75 | 11.0 | 3.63 |
| array random delete | 20000 | 17.6 | 26.1 | 7.50 | 40.7 | 11.4 |
| array merge run | 4000 | 64.3 | 8.25 | 1.50 | 19.0 | 3.88 |
| array merge run | 16000 | 996 | 32.9 | 6.00 | 72.6 | 12.3 |
| map set distinct | 20000 | 22.5 | 42.1 | 17.6 | 49.1 | 24.3 |
| map set distinct | 80000 | 82.1 | 168 | 69.5 | 193 | 92.9 |
| map set one key | 10000 | 9.00 | 1.63 | 1.63 | 3.75 | 3.75 |
| map set one key | 40000 | 32.3 | 5.38 | 5.38 | 9.88 | 11.4 |
| B1.8 array append, received | 10000 | 8.70 | 7.06 | 0.934 | 8.19 | 2.25 |
| B1.8 array append, received | 40000 | 167 | 16.7 | 2.56 | 39.9 | 7.50 |
| B1.10 array prepend, received | 10000 | 12.3 | 8.06 | 4.18 | 11.4 | 7.56 |
| B1.10 array prepend, received | 40000 | 39.1 | 31.7 | 17.6 | 42.6 | 27.1 |
| B1.11 array random insert, received | 10000 | 12.4 | 8.06 | 4.18 | 11.5 | 7.63 |
| B1.11 array random insert, received | 40000 | 40.1 | 31.3 | 17.4 | 42.7 | 27.2 |
| array random delete, received | 5000 | 5.87 | 6.68 | 1.56 | 7.88 | 3.19 |
| array random delete, received | 20000 | 16.9 | 26.2 | 5.93 | 28.3 | 9.56 |
| map set one key, received | 10000 | 8.79 | 0.434 | 0.434 | 1.88 | 1.88 |
| map set one key, received | 40000 | 28.8 | 0.684 | 0.684 | 4.25 | 4.25 |
| B2.1 concurrent insert many | 50000 | 3.77 | 91.5 | 5.63 | 159 | 9.50 |
| B2.1 concurrent insert many | 200000 | 15.8 | 370 | 22.6 | 633 | 34.6 |
| B2.2 concurrent random insert | 5000 | 21.2 | 26.5 | 12.8 | 32.9 | 18.0 |
| B2.2 concurrent random insert | 20000 | 78.3 | 106 | 49.1 | 128 | 69.6 |
| B2.3 concurrent random words | 5000 | 23.6 | 21.5 | 21.5 | 31.0 | 31.0 |
| B2.3 concurrent random words | 20000 | 81.3 | 85.9 | 85.6 | 121 | 121 |
| B2.4 concurrent insert and delete | 5000 | 16.4 | 6.38 | 6.50 | 10.8 | 10.4 |
| B2.4 concurrent insert and delete | 20000 | 191 | 26.5 | 25.3 | 39.9 | 39.9 |
| B3.1 many clients set a number | 500 | 2.49 | 0.250 | 0.250 | 1.38 | 1.38 |
| B3.1 many clients set a number | 2000 | 3.93 | 1.13 | 1.13 | 2.31 | 2.25 |
| B3.2 many clients set an object | 500 | 2.46 | 0.250 | 0.254 | 1.38 | 1.38 |
| B3.2 many clients set an object | 2000 | 3.91 | 1.00 | 0.875 | 2.31 | 2.31 |
| B3.3 many clients set a string | 500 | 2.49 | 0.250 | 0.250 | 1.38 | 1.38 |
| B3.3 many clients set a string | 2000 | 3.93 | 1.00 | 0.875 | 2.31 | 2.31 |
| B3.4 many clients insert in an array | 500 | 2.55 | 0.500 | 0.250 | 1.56 | 1.38 |
| B3.4 many clients insert in an array | 2000 | 4.23 | 1.75 | 1.00 | 3.00 | 2.31 |
| undo and redo | 2000 | 11.7 | 5.50 | 5.25 | 16.0 | 12.5 |
| undo and redo | 8000 | 48.5 | 21.9 | 20.9 | 60.8 | 46.8 |
| sync | 5000 | 27.7 | 26.5 | 23.6 | 37.1 | 33.2 |
| sync | 20000 | 100 | 105 | 94.3 | 148 | 130 |
| awareness of many clients | 10000 | 6.48 | 0.250 | 0.250 | 1.50 | 1.50 |
| awareness of many clients | 40000 | 13.0 | 1.13 | 1.13 | 2.75 | 2.75 |
| deletes in formatted text | 4000 | 4.69 | 9.06 | 4.43 | 9.00 | 5.13 |
| deletes in formatted text | 16000 | 12.3 | 31.8 | 17.2 | 32.1 | 17.3 |
| smallest structs | 100000 | 14.0 | 68.8 | 46.4 | 88.6 | 57.0 |
| smallest structs | 400000 | 51.6 | 294 | 185 | 371 | 225 |
| concurrent inserts at one position | 2000 | 3.32 | 3.81 | 1.68 | 4.69 | 2.56 |
| concurrent inserts at one position | 8000 | 8.00 | 14.7 | 6.18 | 15.3 | 7.06 |
| pending updates | 1000 | 2.58 | 0.684 | 0.809 | 1.81 | 1.81 |
| pending updates | 4000 | 12.7 | 1.93 | 1.93 | 4.38 | 4.38 |
| transactions after many clients | 2000 | 3.20 | 3.68 | 2.18 | 4.19 | 2.88 |
| transactions after many clients | 8000 | 45.4 | 14.2 | 7.81 | 14.3 | 8.13 |
| object with many keys | 40000 | 5.62 | 56.1 | 6.93 | 67.9 | 10.7 |
| object with many keys | 160000 | 12.6 | 223 | 27.1 | 269 | 39.6 |
| text merge run | 16000 | 5.84 | 11.8 | 7.93 | 14.3 | 9.75 |
| text merge run | 64000 | 19.5 | 49.3 | 31.2 | 56.6 | 35.7 |
| overlapping delete ranges | 1000 | 0.820 | 0.934 | 0.684 | 2.00 | 1.69 |
| overlapping delete ranges | 4000 | 2.86 | 3.68 | 2.31 | 5.00 | 3.38 |
| map sets with no origin | 4000 | 5.78 | 20.8 | 4.56 | 22.2 | 5.81 |
| map sets with no origin | 16000 | 18.2 | 82.4 | 16.9 | 86.8 | 19.9 |
| many blocks of one client | 10000 | 4.30 | 7.56 | 5.06 | 12.5 | 6.81 |
| many blocks of one client | 40000 | 12.7 | 29.3 | 19.8 | 46.8 | 23.9 |
| string split from the left | 40000 | 4.70 | 5.68 | 5.81 | 8.63 | 8.63 |
| string split from the left | 160000 | 13.9 | 22.3 | 14.7 | 31.3 | 31.2 |
| array split from the left | 16000 | 5.00 | 19.6 | 3.43 | 24.3 | 8.38 |
| array split from the left | 64000 | 115 | 77.8 | 13.2 | 93.8 | 30.3 |
