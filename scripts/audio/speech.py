import json
import os
import sys
import wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

HEARING_RATE = 16_000
SILENCE_PEAK = 0.01
SPEAKING_SEED = 11


def samples_of(path: str) -> np.ndarray:
    with wave.open(path, "rb") as clip:
        if clip.getsampwidth() != 2:
            raise SystemExit(f"{path}: expected 16-bit PCM")
        rate, channels = clip.getframerate(), clip.getnchannels()
        pcm = np.frombuffer(clip.readframes(clip.getnframes()), dtype=np.int16)
    mono = pcm.reshape(-1, channels).mean(axis=1) / 32768
    if rate == HEARING_RATE or len(mono) == 0:
        return mono.astype(np.float32)
    if rate > HEARING_RATE:
        width = 101
        taps = np.arange(width) - width // 2
        lowpass = np.sinc(taps * HEARING_RATE * 0.9 / rate) * np.hamming(width)
        mono = np.convolve(mono, lowpass / lowpass.sum(), mode="same")
    wanted = np.arange(int(len(mono) * HEARING_RATE / rate)) * rate / HEARING_RATE
    return np.interp(wanted, np.arange(len(mono)), mono).astype(np.float32)


def speak(jobs: list[dict]) -> None:
    import onnxruntime
    from piper_tts import PiperVoice

    onnxruntime.set_seed(SPEAKING_SEED)
    voices: dict[str, PiperVoice] = {}
    for job in jobs:
        voice = voices.setdefault(job["model"], None) or PiperVoice.load(job["model"])
        voices[job["model"]] = voice
        Path(job["wav"]).parent.mkdir(parents=True, exist_ok=True)
        with wave.open(job["wav"], "wb") as clip:
            voice.synthesize_wav(job["text"], clip)


def hear(model_path: str, jobs: list[dict]) -> list[str]:
    from faster_whisper import WhisperModel

    workers = min(len(jobs), os.cpu_count() or 1)
    model = WhisperModel(
        model_path,
        device="cpu",
        compute_type="int8",
        cpu_threads=1 if workers > 1 else 0,
        num_workers=workers,
        local_files_only=True,
    )

    def words_in(job: dict) -> str:
        samples = samples_of(job["wav"])
        if len(samples) == 0 or np.abs(samples).max() < SILENCE_PEAK:
            return ""
        segments, _ = model.transcribe(
            samples,
            language=job["language"],
            beam_size=5,
            temperature=0.0,
            condition_on_previous_text=False,
        )
        return " ".join(segment.text.strip() for segment in segments)

    with ThreadPoolExecutor(workers) as pool:
        return list(pool.map(words_in, jobs))


def mute_half(jobs: list[dict]) -> None:
    for job in jobs:
        with wave.open(job["from"], "rb") as clip:
            shape = clip.getparams()
            pcm = np.frombuffer(clip.readframes(clip.getnframes()), dtype=np.int16).copy()
        gap = shape.framerate // 4
        for start in range(gap, len(pcm), gap * 2):
            pcm[start : start + gap] = 0
        with wave.open(job["wav"], "wb") as clip:
            clip.setparams(shape)
            clip.writeframes(pcm.tobytes())


def write_silence(jobs: list[dict]) -> None:
    for job in jobs:
        with wave.open(job["wav"], "wb") as clip:
            clip.setnchannels(1)
            clip.setsampwidth(2)
            clip.setframerate(HEARING_RATE)
            clip.writeframes(bytes(2 * HEARING_RATE * job["seconds"]))


request = json.load(sys.stdin)
if request["speak"]:
    speak(request["speak"])
mute_half(request["damage"])
write_silence(request["silence"])
answer = hear(request["hearingModel"], request["hear"]) if request["hear"] else []
json.dump({"heard": answer}, sys.stdout, ensure_ascii=False)
