# 0001. Browser speech APIs instead of cloud STT and TTS

Status: Accepted (reasoning to be confirmed by the author)

## Context
The app must take voice in and speak answers back, and a reviewer should be able to run it in minutes without extra keys.

## Decision
Use the Web Speech API for recognition and speech synthesis in the browser. Keep it isolated in `useSpeechRecognition` and `useSpeechSynthesis`.

## Consequences
- No keys, no cost, low latency.
- Works best on Chrome and Edge. Firefox has no recognition, so typing is a fallback.
- Voice quality is whatever the browser offers.
- Swapping in Whisper or a neural TTS means replacing the two hooks and adding one upload endpoint.
