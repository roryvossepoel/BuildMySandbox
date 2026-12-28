# Project artwork

The README banner and social card use the same sandbox illustration, product name and short description. The social card includes the website's [original logo](../../public/favicon.svg). Both SVGs embed the illustration so they work as standalone images.

| Asset | Purpose |
| --- | --- |
| [README header](build-my-sandbox-header.svg) | 1280 × 320 banner |
| [Builder screenshot](builder.png) | The three-tool setup in the [quick start](../../README.md#quick-start) |
| [Toolbox preview](../../public/toolbox-preview.svg) | The same in-Sandbox example shown in the FAQ |
| [Social preview](build-my-sandbox-social.jpg) | Upload-ready 1280 × 640 JPEG under 1 MB |
| [Social card source](build-my-sandbox-social.svg) | Editable text and gradients |
| [Sandbox illustration](sandbox-illustration.png) | Transparent artwork embedded in both SVGs |

## Refresh the previews

For the Builder screenshot, run `npm run build` and `npm run preview`. Open the local site in Chromium at 1536 × 841 pixels with 100% zoom. Add CMTrace Open, PowerShell 7 and 7-Zip in that order. Scroll to the three builder columns and check that the summary shows three tools and one dependency. Capture the viewport without the browser controls.

Render the social SVG at 1280 × 640 and export a JPEG at 94% quality. Keep the [website copy](../../public/build-my-sandbox-social.jpg) identical for Open Graph and Twitter cards. GitHub stores its own preview separately under **Settings → General → Social preview**.

## Toolbox icon

The Toolbox embeds the original [`public/favicon.ico`](../../public/favicon.ico) byte for byte. This is the existing 200 × 200 icon with its original colours, smooth gradient and rounded transparent corners. The runner writes it before creating shortcuts or opening the Toolbox, so the desktop shortcut, window, taskbar and Toolbox header use the same original brand asset.

Run `npm test` when updating the brand assets to check both the exact embedded bytes and the complete Sandbox command length. Windows validation checks native shell icon extraction and WPF decoding. Preserve the website's existing artwork when changing its packaging.

## Illustration brief

The illustration was generated with the built-in image generation tool. The original website hero and a screenshot of the website header were supplied as references. The logo and text were composed separately from the existing SVG source so the original brand mark remains exact.

Generation prompt:

```text
Use case: style-transfer. Asset type: a reusable transparent illustration for the Build My Sandbox GitHub social card and compact README header. Input image 1 is the visual style and subject reference: the website's actual hero illustration. Input image 2 is ONLY the website brand color reference, not a requested UI screenshot. Create a refined illustration that closely matches reference image 1: a warm golden WOODEN sandbox filled with soft sand, a small bright BLUE bucket with a white handle on its left, a PURPLE shovel on the right, and three small floating rounded-square tool tiles above it: purple terminal prompt symbol, coral orange simple white parcel/cube symbol, mint-green white code brackets symbol. Keep the warm, softly shaded, slightly textured 2D digital illustration style from the existing hero, with hand-painted-looking edges and understated soft shadows. Include a few small green beach plants beside the base, and very minimal detached pale-blue cloud shapes and one small yellow sun above to echo the original, but leave genuine transparent space around everything. No full sky rectangle, no white background, no platform UI. Arrange the sandbox horizontally across the lower half and the three tool tiles above, balanced and compact so the entire composition scales down well for a shallow website banner. Palette must harmonize with cream #fffaf2, navy #26334b, purple #8b7cf6, blue #5ea8ff, mint #45cda3 and golden sand #ffd45f. Preserve the reference's wooden sandbox identity, blue bucket, purple shovel and playful but calm look. Not glossy 3D, not plastic blue sandbox, not photorealism. Do not create a logo or brand name: original logo and all typeset branding will be placed separately from the actual SVG source. No words, no lettering on the sandbox, no watermark. Output a single high quality isolated illustration with real transparent background, all objects fully in frame and at least 4% breathing space around the composition.
```
