# Concepts

## Build pipeline

```mermaid
flowchart LR
    A["Markdown files"] --> B["Scan"]
    B --> C["Render"]
    C --> D["Static site"]
    B --> E["Search index"]
    E --> D
```

## Anchors

Every heading gets a stable, diacritic-folded id, so this section is linkable as
`#anchors`. Non-ASCII headings work too — see [Quyết định](../decisions/adr-001.md#bối-cảnh).
