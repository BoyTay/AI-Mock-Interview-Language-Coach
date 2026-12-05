# How the fixtures were made

Both are made up for the tests. They contain no real person's data.

## cv.pdf

A one-page CV for "Alex Nguyen, Java Backend Developer", written with PyMuPDF inside the backend container:

```bash
docker compose exec -T backend python - > e2e/fixtures/cv.pdf <<'PY'
import sys, pymupdf
text = "Alex Nguyen - Java Backend Developer (made-up CV for automated tests) ..."  # see git history for the full text
doc = pymupdf.open(); page = doc.new_page()
page.insert_textbox(pymupdf.Rect(50, 50, 545, 800), text, fontsize=11)
sys.stdout.buffer.write(doc.tobytes())
PY
```

## answer.wav

6 s of synthetic English speech, 16 kHz, 16-bit, mono. Chromium plays it as the fake microphone. Made with Windows'
built-in speech synthesizer:

```powershell
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.Rate = -1
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$s.SetOutputToWaveFile("e2e\fixtures\answer.wav", $fmt)
$s.Speak("An index lets the database find rows quickly, without scanning the whole table.")
$s.Dispose()
```
