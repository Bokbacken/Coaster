import { assertValidParams, meshFromRaster } from "../utils/geometry";
import { validateParams } from "../utils/validators";
import type { CoasterParams } from "../utils/types";
import type { SoundTrackPlacement } from "../utils/soundTrack";

// Load the ESM runtime as an asset: its Node-only imports must not be bundled
// into the browser worker. The runtime itself only executes those imports in Node.
const manifoldUrl = new URL("manifold-3d/manifold.js", import.meta.url);

globalThis.onmessage = async (event: MessageEvent<{
  pixels: Uint8ClampedArray; width: number; height: number; colors: string[]; params: CoasterParams;
  throughColor?: { pixels: Uint8ClampedArray; colors: string[] };
  back?: { pixels: Uint8ClampedArray; colors: string[]; throughColor?: { pixels: Uint8ClampedArray; colors: string[] } };
  soundTracks?: SoundTrackPlacement[];
}>) => {
  try {
    assertValidParams(event.data.params, validateParams);
    const { default: ManifoldModule } = await import(
      /* webpackIgnore: true */ /* turbopackIgnore: true */ manifoldUrl.href
    ) as typeof import("manifold-3d");
    const manifold = await ManifoldModule({ locateFile: () => "/manifold.wasm" });
    manifold.setup();
    const meshes = await meshFromRaster(event.data.pixels, event.data.width, event.data.height, event.data.colors, event.data.params, manifold, event.data.throughColor, event.data.back, event.data.soundTracks);
    globalThis.postMessage({ meshes });
  } catch (error) {
    globalThis.postMessage({ error: error instanceof Error ? error.message : "Geometry generation failed." });
  }
};
