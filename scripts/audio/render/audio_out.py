"""From a raw take to the clip the app plays: trim, one loudness for all clips, a soft limiter, MP3."""
import subprocess, numpy as np, pyloudnorm, imageio_ffmpeg
from scipy.ndimage import maximum_filter1d, uniform_filter1d
from scipy.signal import butter, sosfiltfilt

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
LUFS, PEAK_DB, KBPS = -17.0, -1.5, 48
LEAD, TAIL = .06, .13            # seconds of quiet kept around the speech (the MP3 encoder adds about 45 ms in front)


def levels(y, sr, frame=.02, hop=.005):
    n, h = int(sr * frame), int(sr * hop)
    if len(y) < n: y = np.pad(y, (0, n - len(y)))
    f = np.lib.stride_tricks.sliding_window_view(y, n)[::h]
    return 10 * np.log10((f ** 2).mean(1) + 1e-12)


def speech_span(y, sr, floor=42):
    """seconds where the speech starts and ends (frames within `floor` dB of the loudest)"""
    db = levels(y, sr); on = np.where(db > db.max() - floor)[0]
    return on[0] * .005, min(len(y) / sr, on[-1] * .005 + .02)


def loudness(y, sr):
    """BS.1770 loudness; short words are repeated first, since the meter needs 0.4 s blocks"""
    s, e = speech_span(y, sr); z = y[int(s * sr):int(e * sr)]
    if len(z) < 3 * sr: z = np.tile(z, int(np.ceil(3 * sr / max(1, len(z)))))
    return pyloudnorm.Meter(sr).integrated_loudness(z.astype(np.float64))


def limit(y, sr, peak):
    need = np.minimum(1, peak / np.maximum(np.abs(y), 1e-9)); w = int(sr * .006) | 1
    g = -maximum_filter1d(-need, w); g = uniform_filter1d(g, w)
    return np.clip(y * g, -peak, peak)


def finish(y, sr):
    y = np.asarray(y, dtype=np.float64); y = y - y.mean()
    if len(y) > sr * .1: y = sosfiltfilt(butter(2, 55, 'highpass', fs=sr, output='sos'), y)
    s, e = speech_span(y, sr); a, b = max(0, int((s - .03) * sr)), min(len(y), int((e + .06) * sr)); y = y[a:b].copy()
    n, m = min(len(y), int(.006 * sr)), min(len(y), int(.035 * sr)); y[:n] *= np.linspace(0, 1, n); y[-m:] *= np.linspace(1, 0, m) ** 1.5
    y = limit(y * 10 ** ((LUFS - loudness(y, sr)) / 20), sr, 10 ** (PEAK_DB / 20))
    return np.concatenate([np.zeros(int((LEAD - .03) * sr)), y, np.zeros(int((TAIL - .06) * sr))]).astype(np.float32)


def mp3(y, sr, path, kbps=KBPS):
    p = subprocess.run([FFMPEG, '-v', 'error', '-y', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', '-map_metadata', '-1', '-id3v2_version', '0', '-write_xing', '1', path],
                       input=np.asarray(y, dtype='<f4').tobytes(), capture_output=True)
    if p.returncode: raise RuntimeError(p.stderr.decode()[:300])
