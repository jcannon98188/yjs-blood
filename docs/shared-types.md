# Shared types

`y.Map`, `y.Array`, `y.Text`, `y.XmlFragment`, `y.XmlElement`, `y.XmlText` and `y.XmlHook`. Root
ones are fetched from the document (`doc.map(name)`) or inside a transaction (`tx.map(name)`).
Reads take the document, writes take the transaction, and `tx.doc()` reads inside one.

## Map and array

<!-- example: examples/shared_types_tests.blood#map-array -->
```blood
let doc = y.Doc.new(1, 1)
let meta = doc.map("meta")?
let items = doc.array("items")?

doc.transact(.{}, { mut tx =>
    meta.set(mut tx, "title", .Str("Plan"))?
    meta.set(mut tx, "draft", .Bool(true))?
    items.push(mut tx, [.Str("a"), .Str("c")])?
    items.insert(mut tx, 1, [.Str("b")])?
}, { _, _ => {} })?

assert meta.get(doc, "title") == Option.Some(y.Value.Str("Plan"))
assert meta.size(doc) == 2 && meta.has(doc, "draft")
assert items.len(doc) == 3
assert items.to_vec(doc) == [.Str("a"), .Str("b"), .Str("c")]
assert items.slice(doc, -2, 3) == [.Str("b"), .Str("c")]

doc.transact(.{}, { mut tx =>
    meta.delete(mut tx, "draft")
    items.delete(mut tx, 0, 1)?
}, { _, _ => {} })?
assert meta.keys(doc) == ["title"] && items.len(doc) == 2
```

## Values

What a map entry or array place holds, besides shared types and subdocuments, is a `y.Value`:
`Undefined`, `Null`, `Bool`, `Number` (an `f64`), `Bigint` (an `i64`), `Str`, `Binary`, `Array` or
`Object`. It is copied in as it is at that moment. Arrays do not take `Undefined` or `Bigint`.

<!-- example: examples/shared_types_tests.blood#values -->
```blood
let point = y.Object.new()
point.set("x", y.Value.from_i64(3)?)
point.set("y", y.Value.number(4.5))
let value = y.Value.Object(move point)

assert value.to_json()? == Option.Some("{\"x\":3,\"y\":4.5}")
assert y.Value.from_json("[1,\"two\",null]")? == y.Value.Array([.Number(1.0), .Str("two"), .Null])
```

`y.Value.from_i64` and `from_u64` fail for integers that a number cannot hold exactly.

## Nesting shared types

There are no preliminary types. You insert an empty shared type and fill the handle you get back:
`set_map`, `set_array`, `set_text`, `set_xml_*` on a map, and `push_*` or `insert_*` on an array.
`get_shared` answers a `y.Shared`, which you match on. `to_value` turns a type and everything in it
into one value.

<!-- example: examples/shared_types_tests.blood#nested -->
```blood
let doc = y.Doc.new(1, 1)
let todos = doc.array("todos")?

doc.transact(.{}, { mut tx =>
    // There are no preliminary types: insert an empty one, then fill the handle it answers.
    let todo = todos.push_map(mut tx)
    todo.set(mut tx, "done", .Bool(false))?
    let title = todo.set_text(mut tx, "title")
    title.insert(mut tx, 0, "Write docs")?
}, { _, _ => {} })?

let .Some(first) = todos.get_shared(doc, 0) else { assert false }
let .Map(todo) = first else { assert false }
let .Some(found) = todo.get_shared(doc, "title") else { assert false }
let .Text(title) = found else { assert false }
assert title.to_str(doc) == "Write docs"
assert todos.to_value(doc)?.to_json()? == Option.Some("[{\"done\":false,\"title\":\"Write docs\"}]")

// Nothing can be moved. Insert a copy instead (Yjs `clone` then insert).
doc.transact(.{}, { mut tx => let _copy = todos.push_copy(mut tx, first)? }, { _, _ => {} })?
assert todos.len(doc) == 2
```

## Text

A text holds characters, embeds (single values or shared types) and formats on runs of characters. A
delta describes its content: `to_delta` reads one and `apply_delta` writes one.

<!-- example: examples/shared_types_tests.blood#text -->
```blood
let doc = y.Doc.new(1, 1)
let body = doc.text("body")?
let bold = y.Object.new()
bold.set("bold", .Bool(true))

doc.transact(.{}, { mut tx =>
    body.insert(mut tx, 0, "Hello world")?
    body.format(mut tx, 0, 5, bold.clone())?
}, { _, _ => {} })?

let delta = body.to_delta(doc)
assert delta.len() == 2
assert delta[0] == y.Delta.Insert(.Str("Hello"), bold.clone())
assert delta[1] == y.Delta.Insert(.Str(" world"), y.Object.new())

let fresh = y.Doc.new(2, 2)
let other = fresh.text("body")?
fresh.transact(.{}, { mut tx => other.apply_delta(mut tx, body.to_delta(doc))? }, { _, _ => {} })?
assert other.to_str(fresh) == "Hello world"
```

- `insert` takes the formats in force at that place. `insert_with` sets exactly the ones you give.
- `format` with a `.Null` value removes a format.
- `insert_embed`, `insert_map`, `insert_array` and `insert_text` put a single item in the text.
- `set_attribute` puts an attribute on the text itself, not on its characters.
- Writing past the end fails (`y.LengthExceeded`), where Yjs appends or ignores.

### Positions

Positions and lengths count UTF-16 units, as in JavaScript, so they mean the same on every peer.

<!-- example: examples/shared_types_tests.blood#positions -->
```blood
let doc = y.Doc.new(1, 1)
let t = doc.text("t")?
doc.transact(.{}, { mut tx => t.insert(mut tx, 0, "a😀b")? }, { _, _ => {} })?

// Positions count UTF-16 units, as in JavaScript: the emoji is two.
assert t.len(doc) == 4
// `to_str` is UTF-8, so convert between the two when you slice it.
assert t.byte_offset(doc, 3) == Option.Some(5)
assert t.utf16_index(doc, 5) == Option.Some(3)
```

## XML

A fragment holds XML nodes. An element has a node name, attributes (a `y.Map`, through
`attributes()`) and children. An XML text is a text (`as_text()`) with attributes of its own. An XML
hook is a map (`as_map()`) with a hook name.

<!-- example: examples/shared_types_tests.blood#xml -->
```blood
let doc = y.Doc.new(1, 1)
let page = doc.xml_fragment("page")?

doc.transact(.{}, { mut tx =>
    let p = page.push_element(mut tx, "p")
    p.attributes().set(mut tx, "class", .Str("intro"))?
    let words = p.push_text(mut tx)
    words.as_text().insert(mut tx, 0, "Hi")?
}, { _, _ => {} })?

// Like Yjs's `toString`, this does no escaping: it is not safe XML.
assert page.to_string(doc) == "<p class=\"intro\">Hi</p>"
let .Some(found) = page.query_selector(doc, "P") else { assert false }
assert found.node_name(doc) == "p" && found.len(doc) == 1
```

Also: `first_child`, `next_sibling`, `prev_sibling`, `walk`, `query_selector_all`.

## Copies

Nothing can be moved or inserted twice. `push_copy`, `insert_copy` and `set_copy` write a copy of a
type of the same document; the `_from` forms copy from another document.
