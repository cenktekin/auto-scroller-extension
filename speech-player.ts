import { SpeechQueue } from './speech-queue';

export interface SpeakOptions {
  rate: number;
  pitch: number;
  volume: number;
  voiceName?: string;
}

export interface SpeechCallbacks {
  onSentenceStart?: (index: number) => void;
  onWord?: (sentenceIndex: number, charIndex: number, charLength: number) => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
}

/**
 * Wraps `speechSynthesis`. Voices arrive asynchronously (0 on the first read), so
 * nothing is spoken before the catalogue is ready, and long texts are fed one
 * sentence at a time instead of one huge utterance.
 */
export class SpeechPlayer {
  private queue: SpeechQueue;
  private current: SpeechSynthesisUtterance | null = null;
  private paused = false;
  private readonly available: boolean;

  constructor(
    sentences: string[],
    private readonly options: SpeakOptions,
    private readonly callbacks: SpeechCallbacks = {},
  ) {
    this.queue = new SpeechQueue(sentences);
    this.available = typeof window.speechSynthesis !== 'undefined';
  }

  get isSupported(): boolean {
    return this.available;
  }

  get isSpeaking(): boolean {
    return this.current !== null;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  /** Turkish first: the article language is Turkish in practice. */
  static pickVoice(): SpeechSynthesisVoice | undefined {
    const voices = window.speechSynthesis?.getVoices() ?? [];
    if (!voices.length) return undefined;
    const byLang = (prefix: string) => voices.find((v) => v.lang?.toLowerCase().startsWith(prefix));
    return byLang('tr') ?? voices.find((v) => v.default) ?? voices[0];
  }

  /** Resolves once the voice catalogue is populated, or after a short timeout. */
  static async waitForVoices(timeoutMs = 3000): Promise<number> {
    const synth = window.speechSynthesis;
    if (!synth) return 0;
    if (synth.getVoices().length) return synth.getVoices().length;
    return new Promise((resolve) => {
      const done = () => {
        synth.removeEventListener?.('voiceschanged', done);
        resolve(synth.getVoices().length);
      };
      synth.addEventListener?.('voiceschanged', done);
      setTimeout(done, timeoutMs);
    });
  }

  start(): void {
    if (!this.available) {
      this.callbacks.onError?.('Bu tarayıcıda konuşma sentezi yok');
      return;
    }
    this.speakNext();
  }

  private speakNext(): void {
    const next = this.queue.next();
    if (!next) {
      this.current = null;
      this.callbacks.onEnd?.();
      return;
    }

    const utterance = new SpeechSynthesisUtterance(next.text);
    const voice = this.options.voiceName
      ? window.speechSynthesis.getVoices().find((v) => v.name === this.options.voiceName) ?? SpeechPlayer.pickVoice()
      : SpeechPlayer.pickVoice();
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    }
    utterance.rate = this.options.rate;
    utterance.pitch = this.options.pitch;
    utterance.volume = this.options.volume;

    utterance.onstart = () => { this.callbacks.onSentenceStart?.(next.index); };
    utterance.onboundary = (event) => {
      if (event.name === 'word') this.callbacks.onWord?.(next.index, event.charIndex, event.charLength ?? 0);
    };
    utterance.onend = () => {
      this.current = null;
      if (this.paused) return;
      this.speakNext();
    };
    utterance.onerror = (event) => {
      // `interrupted`/`canceled` are our own cancel() calls, not failures.
      if (event.error === 'interrupted' || event.error === 'canceled') return;
      this.current = null;
      this.callbacks.onError?.(`Konuşma hatası: ${event.error}`);
    };

    this.current = utterance;
    window.speechSynthesis.speak(utterance);
  }

  pause(): void {
    this.paused = true;
    window.speechSynthesis.pause();
  }

  resume(): void {
    this.paused = false;
    window.speechSynthesis.resume();
  }

  stop(): void {
    this.paused = false;
    this.current = null;
    this.queue.reset();
    window.speechSynthesis.cancel();
  }

  /** Jumps to a sentence; the caller restarts playback afterwards. */
  seek(index: number): void {
    window.speechSynthesis.cancel();
    this.current = null;
    this.paused = false;
    this.queue.seek(index);
  }

  /** 0-based index of the sentence currently being spoken. */
  get index(): number {
    return this.queue.current;
  }
}
