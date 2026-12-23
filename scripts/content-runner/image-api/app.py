# -*- coding: utf-8 -*-
"""RestNest local image API — OpenAI-compatible images endpoint on loopback.

Serves POST /v1/images/generations in the shape the content runner expects:
request {model?, prompt, n?, size?} -> response {"created": .., "data": [{"b64_json": ".."}]}.
Runs SDXL-Lightning 8-step (Apache 2.0) on CPU. Binds 127.0.0.1 only; the unit
sandbox is the real security, so any/absent bearer is accepted (the runner may
send one if IMAGE_API_KEY is set — it is ignored here by design).

Size handling: SDXL has fixed aspect-ratio buckets. Any requested WxH is mapped
to the bucket with the closest aspect ratio, and the actual generated size is
reported in the log. guidance_scale is pinned to 0.0 as SDXL-Lightning requires.
"""
import asyncio
import base64
import io
import logging
import math
import os
import threading
import time

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("restnest-image-api")

BASE_DIR = os.environ.get("SDXL_BASE_DIR", "/opt/restnest-image-api/models/sdxl-base")
LIGHT_DIR = os.environ.get("SDXL_LIGHT_DIR", "/opt/restnest-image-api/models/sdxl-lightning")
LIGHT_CKPT = "sdxl_lightning_8step_unet.safetensors"
STEPS = 8

# SDXL native buckets (width, height). Kept in ascending ratio order.
BUCKETS = [
    (640, 1536), (768, 1344), (832, 1216), (896, 1152), (1024, 1024),
    (1152, 896), (1216, 832), (1344, 768), (1536, 640),
]

MAX_PROMPT_CHARS = 2000

app = FastAPI(title="restnest-image-api")

_pipe = None
_pipe_lock = threading.Lock()
_pipe_ready = threading.Event()
_gen_lock = threading.Lock()  # one generation at a time: the box has 8 cores


def _load_pipeline():
    global _pipe
    import torch
    torch.set_num_threads(int(os.environ.get("OMP_NUM_THREADS", "8")))
    from diffusers import StableDiffusionXLPipeline, UNet2DConditionModel, EulerDiscreteScheduler
    from safetensors.torch import load_file

    t0 = time.monotonic()
    log.info("loading SDXL-Lightning %s-step unet from %s", STEPS, LIGHT_DIR)
    unet = UNet2DConditionModel.from_config(BASE_DIR, subfolder="unet")
    state = load_file(os.path.join(LIGHT_DIR, LIGHT_CKPT), device="cpu")
    unet.load_state_dict(state, strict=False)
    del state
    pipe = StableDiffusionXLPipeline.from_pretrained(
        BASE_DIR, unet=unet, torch_dtype=torch.float32, safety_checker=None,
    )
    pipe.scheduler = EulerDiscreteScheduler.from_config(pipe.scheduler.config, timestep_spacing="trailing")
    _pipe = pipe
    log.info("pipeline ready in %.1fs", time.monotonic() - t0)


def _ensure_pipeline():
    with _pipe_lock:
        if _pipe is None:
            _load_pipeline()
        return _pipe


def _warmup():
    """Load the pipeline off the request path; the first runner request then
    only pays generation time, not the ~1 min weight load."""
    try:
        _ensure_pipeline()
    except Exception as error:  # noqa: BLE001 - logged, service still answers /health
        log.error("warmup load failed: %s", error)
    finally:
        _pipe_ready.set()


def _nearest_bucket(width, height):
    target = width / height
    best = None
    best_delta = None
    for w, h in BUCKETS:
        delta = abs(math.log(w / h) - math.log(target))
        if best_delta is None or delta < best_delta:
            best, best_delta = (w, h), delta
    return best


def _parse_size(size):
    if isinstance(size, str) and "x" in size:
        left, _, right = size.partition("x")
        try:
            w, h = int(left.strip()), int(right.strip())
            if w >= 256 and h >= 256 and w * h <= 1024 * 1536 * 4:
                return _nearest_bucket(w, h)
        except ValueError:
            pass
    return (1024, 1024)


class ImageRequest(BaseModel):
    model: str | None = None
    prompt: str
    n: int | None = 1
    size: str | None = None


@app.get("/health")
async def health():
    return {"ok": True, "model": "sdxl-lightning-8step", "ready": _pipe_ready.is_set()}


@app.post("/v1/images/generations")
async def generate(req: ImageRequest, request: Request):
    prompt = (req.prompt or "").strip()
    if not prompt:
        return JSONResponse(status_code=400, content={"error": "prompt is required"})
    if len(prompt) > MAX_PROMPT_CHARS:
        return JSONResponse(status_code=400, content={"error": "prompt too long"})
    width, height = _parse_size(req.size)

    def work():
        import torch
        pipe = _ensure_pipeline()
        with _gen_lock:
            with torch.inference_mode():
                image = pipe(
                    prompt=prompt,
                    num_inference_steps=STEPS,
                    guidance_scale=0.0,
                    width=width,
                    height=height,
                ).images[0]
        buf = io.BytesIO()
        image.save(buf, format="PNG")
        return buf.getvalue()

    t0 = time.monotonic()
    bytes_out = await asyncio.to_thread(work)
    elapsed = time.monotonic() - t0
    log.info(
        "generated %dx%d in %.1fs prompt=%r",
        width, height, elapsed, prompt[:80],
    )
    return {
        "created": int(time.time()),
        "data": [{"b64_json": base64.b64encode(bytes_out).decode("ascii")}],
    }


threading.Thread(target=_warmup, daemon=True).start()
