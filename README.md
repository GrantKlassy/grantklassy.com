# [grantklassy.com](https://www.grantklassy.com)

At rest, **grantklassy** looks like a blue, underlined link on white. The first click or tap anywhere removes the underline and switches the letters to their metallic finish. The camera moves in as the letters scatter against a dark background. As the word reassembles, the letters flatten and fade to blue. The underline fades in during the final 0.2 seconds.

The word is a single 3D scene from the first frame. A front-facing perspective camera frames eleven letter meshes at a default width of 160 CSS pixels. The model renders while the physics engine loads. Letter depth starts at 0.001, jumps to 1 on the first blast and eases back to 0.001 as the word reassembles.

## Controls

| Action                   | Pointer or touch                            | Keyboard                                |
| ------------------------ | ------------------------------------------- | --------------------------------------- |
| Trigger the first burst  | Click or tap anywhere                       | Enter or Space                          |
| Orbit                    | Drag the background                         | Arrow keys                              |
| Pan                      | Right-drag, Shift-drag or move two fingers  |                                         |
| Zoom                     | Scroll or pinch                             | + or −                                  |
| Throw                    | Drag a letter and release                   |                                         |
| Scatter                  | Click or tap the scene                      | Space                                   |
| Charge                   | Hold still to pull letters in, then release |                                         |
| Recenter the camera      | Debug settings → Camera → Reset view        | 0 or R                                  |
| Change simulation speed  | Debug settings → Timing → Simulation speed  | Focus the slider and use the arrow keys |
| Toggle scene settings    | Sliders button at the bottom                | D                                       |
| Return to the front view | Debug settings → Front                      | Escape                                  |

Letters bounce off all four edges of the window. Zoom out to give them more room. The walls follow the camera as you orbit, pan or resize the window. If an edge moves past a letter, the letter moves back into view and keeps its velocity.

Click or hold anywhere in the scene to create an explosion. Letters close to the tap on screen get a stronger outward push, even when they’re at different depths. Each blast adds to the letters’ current velocity and spin. Repeated taps from the same side build speed, while taps from the opposite side can slow or reverse a letter. Only explosions produce sparks and flashes.

The letters stay in zero gravity from the opening click through every blast, grab and throw. Three seconds after the last click or tap, a single one-second transition pulls the camera back, turns it front-on, reassembles the letters and fades the lighting. Moving the pointer, scrolling and keyboard shortcuts don't extend the deadline. A held gesture pauses the countdown until release.

The speed slider ranges from 0.05× to 1× and affects the simulation, sparks and flashes. The camera and return timing use real time. Once the camera moves in, explosions leave its position and zoom untouched. Tapping during the return fires another burst from the visible camera and letter poses.

Reduced motion skips the entrance animation, disables the gravity well, and softens every burst.

## Tuning

Press **D** at any time, use the sliders icon after a burst or open `/?debug`.

- **Front** returns to the original word. **Burst** fires one explosion. **Hold open** pauses the click timeout while the panel is visible.
- **Live camera** tracks the actual angle, distance, effective zoom, position and target. Its sliders work even at rest, and **Reset view** restores the current framing without firing a burst. Dragging, panning and zooming update the same values.
- **Camera settings** include the front width, initial burst framing, orbit, pan and wheel speeds. **Key orbit scale** adjusts arrow key movement. **Key zoom factor** sets the multiplier for each + or − press. Saving or copying includes these settings and omits the current camera pose.
- **Timing** sets the idle timeout, move-in, reset and return durations. Set **Reset view (s)** to zero for an instant camera reset. Live camera controls pause during reassembly.
- **Physics → Letter depth** adjusts the current mode. Use **Front** and **Burst** to edit the two depths separately. Saving or copying settings includes both.
- **Physics → Drag threshold (px)** sets how far a pointer must move to turn a tap into a drag. **Max throw speed** and **Max throw spin** cap the motion after applying throw power.
- **Physics → Show bounding box** marks the four screen edges in cyan. The outline stays visible when you close the panel or the camera returns to the front. Uncheck it or reload to hide it.
- **Explosions** controls how blast strength falls off with distance and how visible the charge rings are.
- **Particles** launch evenly in all directions from the blast point. Spark hue and spread both default to 360°, so each spark gets a random color from the whole rainbow. **Trail rate (Hz)** controls the spacing between successive trail dots. Higher rates place them closer together.
- Click a highlighted label to reset that value. **Defaults** restores the built-in settings for the current session.
- **Save locally** writes the current values to this browser. To clear custom values, choose **Defaults** and then **Save locally**.
- **Copy settings** copies all parameter values as JSON for sharing. If clipboard access is unavailable, copy the text from the field that appears.

Edit `src/constants/tuning.ts` to change a saved control’s default, range or step. The debug panel and storage validation use the same definitions. Fixed camera, input, rendering and physics settings live alongside them in `src/constants/`. Mesh generation uses `scripts/constants.ts`.

## Development

Use the Node version in `.nvmrc` and its bundled npm.

```sh
nvm install
npm ci --strict-peer-deps
npm run dev
```

Run `nvm use` in subsequent shells. Use localhost or HTTPS for WebGPU. Add `?backend=webgl2` to exercise the graphics fallback.

```sh
npm run format:check
npm test
npm run build
npx playwright install chromium webkit
npm run test:e2e
```

Run `npm run format` to apply Prettier. CI checks formatting before testing. The build includes strict type checking. Playwright serves the built site on port 4192. It checks the front view and the timed return on the same canvas, exercises both graphics backends and checks controls, debug settings, touch gestures and recovery from a failed model request.

## Implementation

- Vite builds the static site. React manages the controls and Zustand carries discrete commands. React Three Fiber coordinates the canvas, Drei handles orbit controls and `src/scene/framing.ts` eases the camera moves. `src/scene/stage.ts` owns the meshes, lighting and visual effects.
- Three.js renders the bevels, metallic reflections and moving light with TSL on WebGPU or WebGL2. Fireworks use a single instanced mesh with pixelated sprites and stepped trails. The last idle frame uses a higher resolution where the pixel budget permits.
- Rapier WASM runs at 60 fixed steps per second with interpolation between poses. Each letter has its own convex hull. The visible holes and concave edges are exact for pointer picking but simplified for collisions.
- `npm run assets` regenerates `public/letters.glb` from the packaged Manrope font. Fontkit reads the outlines, Clipper joins overlapping strokes, Three.js creates bevels and glTF Transform writes the Meshopt-compressed asset.

GitHub Actions checks pull requests and publishes the verified `dist/` directory from `main` to GitHub Pages. The build copies the root `CNAME` into the artifact. The Pages source must be set to GitHub Actions for that workflow. Production requires only static hosting at the domain root.
