# Project artwork

The GitHub artwork follows the Build My Sandbox website. The logo is copied from [`public/favicon.svg`](../../public/favicon.svg), while the illustration style follows [`public/hero-sandbox.webp`](../../public/hero-sandbox.webp). The wordmark, typography and gradients are typeset in the SVG compositions.

| Asset | Purpose |
| --- | --- |
| `build-my-sandbox-header.svg` | Compact 1280 × 320 README header |
| `build-my-sandbox-social.jpg` | Upload-ready 1280 × 640 GitHub social preview, below 1 MB |
| `build-my-sandbox-social.svg` | Editable social-preview composition |
| `sandbox-illustration.png` | Transparent illustration embedded in both SVGs |

The identical social JPEG is published at [`public/build-my-sandbox-social.jpg`](../../public/build-my-sandbox-social.jpg) for the website's Open Graph and Twitter metadata. Keep that copy in sync when replacing the social preview.

Brand colours: cream `#fffaf2`, navy `#26334b`, purple `#8b7cf6`, blue `#5ea8ff`, mint `#45cda3` and golden sand `#ffd45f`.

## Toolbox icon

[`src/assets/toolbox.ico`](../../src/assets/toolbox.ico) is a 64 × 64 version of the existing [`public/favicon.ico`](../../public/favicon.ico), using a standard 32-bit DIB frame with alpha and an AND mask. Its pixels use a compact 128-colour palette while the ICO retains the bitmap format accepted by Windows PowerShell 5.1 and WPF. It preserves the existing logo and is embedded in the generated runner, which writes it before creating the shortcuts or opening the Toolbox. No icon download is needed.

Run `npm test` when updating this asset to check the complete Sandbox command length, and keep the Windows icon decoder checks green. The icon is written before the repeated UI and installation scripts so its base64 data does not disrupt their compression. The website favicon is retained separately.

## Illustration brief

The illustration was generated with the built-in image generation tool. The original website hero and a screenshot of the website header were supplied as references. The logo and text were composed separately from the existing SVG source so the original brand mark remains exact.

Generation prompt:

```text
Use case: style-transfer. Asset type: a reusable transparent illustration for the Build My Sandbox GitHub social card and compact README header. Input image 1 is the visual style and subject reference: the website's actual hero illustration. Input image 2 is ONLY the website brand color reference, not a requested UI screenshot. Create a refined illustration that closely matches reference image 1: a warm golden WOODEN sandbox filled with soft sand, a small bright BLUE bucket with a white handle on its left, a PURPLE shovel on the right, and three small floating rounded-square tool tiles above it: purple terminal prompt symbol, coral orange simple white parcel/cube symbol, mint-green white code brackets symbol. Keep the warm, softly shaded, slightly textured 2D digital illustration style from the existing hero, with hand-painted-looking edges and understated soft shadows. Include a few small green beach plants beside the base, and very minimal detached pale-blue cloud shapes and one small yellow sun above to echo the original, but leave genuine transparent space around everything. No full sky rectangle, no white background, no platform UI. Arrange the sandbox horizontally across the lower half and the three tool tiles above, balanced and compact so the entire composition scales down well for a shallow website banner. Palette must harmonize with cream #fffaf2, navy #26334b, purple #8b7cf6, blue #5ea8ff, mint #45cda3 and golden sand #ffd45f. Preserve the reference's wooden sandbox identity, blue bucket, purple shovel and playful but calm look. Not glossy 3D, not plastic blue sandbox, not photorealism. Do not create a logo or brand name: original logo and all typeset branding will be placed separately from the actual SVG source. No words, no lettering on the sandbox, no watermark. Output a single high quality isolated illustration with real transparent background, all objects fully in frame and at least 4% breathing space around the composition.
```
