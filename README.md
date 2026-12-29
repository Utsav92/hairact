# HairAct

Try a haircut or hair color on your own photo before you cut it. Runs locally on Apple Silicon.

[![Watch the launch video](demo/poster.jpg)](demo/HairAct_launch.mp4)

**[Watch the launch video](demo/HairAct_launch.mp4)** (58 s). The model is AI-generated, not a real person. Generation time is shortened and the motion is a simulated camera move.

Vertical cut for Reels: **[demo/HairAct_reel.mp4](demo/HairAct_reel.mp4)**

## Run

Needs an Apple Silicon Mac, [uv](https://docs.astral.sh/uv/), Node.js and ffmpeg. Model downloads take several GB.

```sh
cd backend && uv run python ../scripts/install_models.py && cd ..
./start.sh   # http://localhost:8765
```

## Mac app

After installing the models, `mac/build.sh` builds `HairAct.app` into `/Applications`. It starts and stops the local server itself and runs from the cloned folder, so keep the folder where it is. Needs the Xcode command line tools.

## Features

- Hairstyle, color and beard edits from a photo (FLUX.2 klein 4B, 4-bit, MLX), with 167 style presets
- Reference-photo hairstyle transfer and typed instructions
- Virtual barber: clippers, scissors and fades over generated keyframes
- Video edits by keyframe generation and optical-flow propagation (audio is dropped)

About 10 s per edit on an M5 Mac with 24 GB, measured on the development machine.

## Status

Generation is tested end to end on AI-generated portraits. The live webcam and finger-as-clipper modes are not tested yet. Video is not tested with real head turns.

## Tests

```sh
cd backend && uv run pytest
```

## Model licenses

Model weights are downloaded, not included. Check each license before any commercial use; the face-parsing model is trained on CelebAMask-HQ, which is restricted to non-commercial research.

## License

The code is [MIT licensed](LICENSE). Downloaded model weights and third-party packages keep their own licenses.
