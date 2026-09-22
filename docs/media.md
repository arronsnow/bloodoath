# Media

## Video quality

The clips are H.264, native ~1900px wide, CRF 17, 30fps, no audio,
`+faststart`. **Do not re-encode them smaller** — a heavily compressed version
was rejected. New clips get the same treatment.

### Seamless loop with a 1s crossfade

Example: Orgrimmar, cropping a nameplate off the bottom.

```bash
ffmpeg -i in.mp4 -i in.mp4 -filter_complex "[0:v]trim=1:16.4,setpts=PTS-STARTPTS,crop=1918:770:0:0,fps=30,format=yuv420p[a];[1:v]trim=0:1,setpts=PTS-STARTPTS,crop=1918:770:0:0,fps=30,format=yuv420p[b];[a][b]xfade=transition=fade:duration=1:offset=14.4,format=yuv420p[v]" -map "[v]" -an -c:v libx264 -preset slower -crf 17 -profile:v high -pix_fmt yuv420p -movflags +faststart out.mp4
```

### Simple trim

The rotation clips don't need to loop seamlessly.

```bash
ffmpeg -ss <start> -t 11 -i in.mp4 -vf "fps=30,format=yuv420p" -an -c:v libx264 -preset slower -crf 17 -movflags +faststart out.mp4
```

## Source recordings

- **Orgrimmar gates** — used 1–16.4s, cropped to 770px tall to remove a nameplate
- **Mulgore sunrise** — starts at **3s or later**; the cursor is visible before that
- **Red cliffs** — 3–14s
- **Tower by the lake** — 4–15s
- A **Thunder Bluff mesa** clip exists but is **not** in the current rotation

## Licensing

- The footer carries a fan-site notice: "World of Warcraft is a trademark of
  Blizzard Entertainment."
- The Horde symbol and the gameplay footage are Blizzard IP used on a fan site.
- The class icons come from a purchased Etsy listing. **Confirm its license
  allows public website use before launch.**
