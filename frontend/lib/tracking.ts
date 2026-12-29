import { FaceLandmarker, FilesetResolver, HandLandmarker, ImageSegmenter } from "@mediapipe/tasks-vision";

let loading: Promise<{ face: FaceLandmarker; hair: ImageSegmenter; hand: HandLandmarker }> | null = null;

export function trackers() {
  return (loading ??= (async () => {
    const fs = await FilesetResolver.forVisionTasks("/wasm");
    const base = (f: string) => ({ modelAssetPath: `/models/${f}`, delegate: "GPU" as const });
    const [face, hair, hand] = await Promise.all([
      FaceLandmarker.createFromOptions(fs, { baseOptions: base("face_landmarker.task"), runningMode: "VIDEO", numFaces: 1, outputFacialTransformationMatrixes: true }),
      ImageSegmenter.createFromOptions(fs, { baseOptions: base("hair_segmenter.tflite"), runningMode: "VIDEO", outputConfidenceMasks: true, outputCategoryMask: false }),
      HandLandmarker.createFromOptions(fs, { baseOptions: base("hand_landmarker.task"), runningMode: "VIDEO", numHands: 1 }),
    ]);
    return { face, hair, hand };
  })().catch((e) => { loading = null; throw e; }));
}

const STABLE = [33, 133, 362, 263, 168, 6, 197, 4, 2, 98, 327, 234, 454];

/** Similarity transform (a, b, tx, ty) taking live pixel coords to photo pixel coords. */
export function similarity(from: number[][], to: number[][]) {
  let fx = 0, fy = 0, tx = 0, ty = 0;
  for (const i of STABLE) { fx += from[i][0]; fy += from[i][1]; tx += to[i][0]; ty += to[i][1]; }
  const n = STABLE.length; fx /= n; fy /= n; tx /= n; ty /= n;
  let sa = 0, sb = 0, d = 0;
  for (const i of STABLE) {
    const x = from[i][0] - fx, y = from[i][1] - fy, u = to[i][0] - tx, v = to[i][1] - ty;
    sa += x * u + y * v; sb += x * v - y * u; d += x * x + y * y;
  }
  const a = sa / d, b = sb / d;
  return { a, b, tx: tx - (a * fx - b * fy), ty: ty - (b * fx + a * fy) };
}

export function yawDegrees(m?: { data: number[] | Float32Array }) {
  return m ? (Math.asin(Math.max(-1, Math.min(1, -m.data[2]))) * 180) / Math.PI : 0;
}
