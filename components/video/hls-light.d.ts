// The smaller build of hls.js (no subtitles or DRM) has the same types as the full one, but doesn't say so.
declare module "hls.js/light" {
  export { default } from "hls.js";
}
