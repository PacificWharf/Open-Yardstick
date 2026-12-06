# Local image resources

`standard-1` supports text and PNG/JPEG images. Resources describe input material; answer types and
grading are unchanged. Audio and video are reserved directions, not accepted resource types or
available administration options. No model-capability registry or automatic modality restrictions
are applied.

## Definition and portability

```json
"resources": {
    "passage": { "type": "text", "value": "Literal passage text." },
    "T-1": { "type": "image", "value": "resources/arka/T-1.jpg" }
}
```

Questions use the existing ordered `resources` ID array. Any answer type can reference an image, and
multiple questions can share it. Text values remain literal strings. Image values are local paths
relative to the JSON definition's directory, independent of the application's working directory.
Copy the JSON and its resource directory together to move an examination. Administration is offline
with respect to examination materials; only explicitly requested endpoint communication uses the
network. There are no remote media URLs, downloads, or Base64 data in exam definitions.

The bundled layout is `tests/<id>.json` and `tests/resources/<id>/...`, following the existing
examination directory convention. `benchmarks/` continues to hold benchmark documentation/results.
Place portable examinations and their resources in `tests/` for library discovery. A standalone
browser JSON upload validates the definition but cannot supply accompanying binary files. Saving an
image examination to the custom library requires its relative resources to already exist beneath the
custom examination directory; unavailable resources prevent saving or preparation. Direct in-memory
image uploads without a trusted filesystem origin are rejected during preparation. No archive/upload
packaging format has been added.

## Loading and validation

`src/resources.js` loads resources during examination loading/preparation. Library and custom
loaders pass the actual JSON location; the HTTP API never accepts arbitrary client filesystem paths.
The offline `prepareExamination(sourceText, settings, { examinationPath })` API accepts an absolute
JSON filename. The internal `{ resources }` alternative accepts a validated saved snapshot for
repeating historical runs without consulting original files.

All declared binary resources are checked before returning a prepared plan, including resources
outside a selected subset. This preserves a reproducible identity for the complete examination.
Failures are preparation errors, never incorrect model answers or silent textual replacements.
Diagnostics identify the resource and invalid condition.

- Paths must use forward slashes and stay beneath the JSON's directory. Absolute paths, URLs,
  `.`/`..` segments, backslashes, encoded path components, Windows device names, alternate streams,
  trailing spaces/dots, and query/fragment syntax are rejected.
- Symlinks and junctions within the resource path are rejected. Realpath containment and file
  identity are checked around a bounded read; files must be regular files.
- Extensions are `.png`, `.jpg`, or `.jpeg` (case-insensitive). Signatures and decoded contents must
  agree with the extension. PNG CRC/decompression and JPEG decoding are checked using `pngjs` and
  `jpeg-js`; an extension alone is insufficient.
- Limits are 8 MiB per file, 64 MiB of unique binary content per examination, and 16 million pixels
  per image. The JPEG decoder also has a 256 MiB allocation limit. Limits apply to saved snapshots.
- A path is read once per load. Identical bytes are cached by SHA-256 in the immutable prepared
  snapshot and reused for prompts, requests, and result encoding. Preparation does not reread a file
  for every question. A fresh library load/preparation checks current files again.

The image decoders are runtime dependencies, not new testing frameworks. Their distributed license
notices remain in their packages: pngjs is MIT; jpeg-js includes BSD/Apache decoder/encoder notices.
No third-party question-pool software is incorporated.

## Question selection

Run setup offers independent **Text-only questions** and **Image-dependent questions** checkboxes,
both selected by default. Text-only means no non-text resources, including questions with literal
text resources. Image questions remain eligible when text-only is unchecked. A future question with
several non-text modalities would require every one to be enabled; no author-supplied modality
metadata is needed.

`settings.modalities` accepts a nonempty unique array from `['text', 'image']`. Apply this
eligibility filter before all/ID/sample selection, then use the existing ordering and
choice-randomization rules. Explicit IDs are intersected with eligible questions. Samples draw from
eligible questions. No selected question loses its required resources. Empty intersections and
oversized samples fail. The interface shows the selected count and full/subset status. Existing
reporting categories and manual ID selection remain available; category reporting does not impose
FCC selection mechanics.

`plan.modalities` records configuration; `questionSequence` records actual selected IDs. A plan is
full only when it includes every question. Old plans without modalities retain their meaning.

## Prompts, endpoints, and outcomes

Text-only examination prompts retain `standard-1-prompt-3` and exactly the existing strings.
Examinations with binary resources use `standard-1-prompt-4`; their text-only questions still use
strings. Image question content is an ordered array of `{ type: 'text', text }` and
`{ type: 'image', resourceId, sha256 }` parts. Figure identifiers precede their images.
Instructions, passages, question text, and choices remain in the existing presentation order.
Private answer keys and metadata are never selected into messages.

Only `src/endpoints/media.js` translates image references into Chat Completions `image_url` parts
with local `data:image/png;base64,...` or `data:image/jpeg;base64,...` payloads. Plain strings stay
strings. Shared conversations preserve all prior image parts and actual replies; independent
conversations include only the current question and system instructions. Requests are never retried
without images. Historical request reconstruction uses saved resources, not current files.

Users may select images for any endpoint/model. Incorrect interpretations, guesses, and ordinary
text claiming inability to see images are graded normally. SKIP follows the configured policy.
Unrecognized/empty answer text follows existing grading. HTTP, transport, protocol, and missing
response errors follow the recorded question error policy: continue by default, or stop. Continued
errors remain ungraded and visible; their entire exchange is omitted from later shared context,
while exact request evidence is preserved. No images are removed from a dispatched question, and
there is no image-less retry. No extra credit, exemptions, or automatic skips are given for
unsupported modalities.

## Fingerprints and compact saved evidence

`snapshot.resources` contains `manifest` and `blobs`. Each manifest ID maps to
`{ mediaType, byteLength, sha256 }`. Each unique SHA-256 maps to one
`{ mediaType, byteLength, base64 }` blob. Original binary bytes are preserved. The snapshot includes
all declared binary resources so full examination identity survives subset administration and
historical repeats. Repeated paths, different IDs with identical bytes, multiple questions, and
shared histories do not add duplicate blobs to an exported result.

For examinations without binary resources, the fingerprint remains exactly SHA-256 of the UTF-8
source text, with `encoding: 'utf8'`. For binary resources:

1. Hash each file's exact bytes using SHA-256, lowercase hexadecimal.
2. Sort manifest IDs using JavaScript's default string sort (UTF-16 code-unit order).
3. Construct one array per ID: `[id, mediaType, byteLength, sha256]`.
4. Serialize `['open-yardstick-resources-1', sourceText, sortedEntryArrays]` with `JSON.stringify`,
   without indentation; hash its UTF-8 encoding using SHA-256.
5. Record `algorithm: 'sha256'`, `encoding: 'source-and-resources-1'`, and the lowercase digest.

No absolute paths, timestamps, or working directories enter the fingerprint. Source whitespace
continues to matter. Changing any image changes complete examination identity. The selected plan has
its own UUID and concrete IDs/order, separate from this content fingerprint. Comparison also checks
resource manifests, so changed figures do not count as the same examination content.

The existing `open-yardstick-run-1` compact format is extended additively. Question prompt arrays
hold references, and attempts reconstruct full endpoint requests using the one snapshot. Validation
checks hashes, decoded files, manifest membership, prompt references/order, selection, and existing
accounting rules without regrading. Old text-only files require no migration.

Examination, execution, comparison, and saved-run question views offer figure dialogs with preserved
aspect ratio and an original-size toggle. Request evidence also offers rendered messages, including
historical images in shared conversations. Saved images remain inspectable after original files are
moved, edited, or deleted. JSON exports contain one Base64 copy per unique binary resource; no ZIP
packages or external hosting are required.
