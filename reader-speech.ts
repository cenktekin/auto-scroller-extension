import type { ArticleBlock } from './types';
import { SpeechPlayer } from './speech-player';
import { buildSentences, rangeFor, textPieces, type Sentence, type TextPiece } from './speech-text';
import { handleChromeError } from './errors';

const WORD_HIGHLIGHT = 'autoscroll-tts-word';

interface RenderedSentence extends Sentence {
  pieces: TextPiece[];
}

export interface ReaderSpeechOptions {
  rate: number;
  volume: number;
  /** Called with the 0..1 progress of the sentence being spoken, to keep the guide in sync. */
  onSentence?: (element: HTMLElement, text: string) => void;
}

/** Read-aloud for the Reader View: sentence queue, highlight and controls in one place. */
export class ReaderSpeech {
  private readonly entries: RenderedSentence[] = [];
  private player: SpeechPlayer | null = null;
  private activeElement: HTMLElement | null = null;
  private wordRange: Range | null = null;
  private speaking = false;
  private options: ReaderSpeechOptions;
  private voiceName?: string;
  private generation = 0;

  constructor(
    private readonly blockElements: Array<HTMLElement | null>,
    blocks: ArticleBlock[],
    options: ReaderSpeechOptions,
  ) {
    this.options = { ...options };
    const sentences = buildSentences(blocks);
    for (const sentence of sentences) {
      const element = this.blockElements[sentence.blockIndex];
      if (!element) continue;
      this.entries.push({ ...sentence, pieces: textPieces(element) });
    }
  }

  get sentenceCount(): number {
    return this.entries.length;
  }

  /**
   * First sentence whose block starts below `viewportY`: pressing Oku then reads
   * from the line the reader is looking at, not from the first word of the page.
   */
  sentenceIndexAtLine(viewportY: number): number {
    let best = 0;
    for (let index = 0; index < this.entries.length; index++) {
      const element = this.blockElements[this.entries[index].blockIndex];
      if (!element) continue;
      // Sentence order follows document order, so the first block still crossing
      // or below the guide is the one to start from.
      if (element.getBoundingClientRect().bottom > viewportY) return index;
      best = index;
    }
    return best;
  }

  get isSpeaking(): boolean {
    return this.speaking;
  }

  get isPaused(): boolean {
    return this.player?.isPaused ?? false;
  }

  /** Turkish voice first; populates the picker from the real catalogue. */
  async availableVoices(): Promise<SpeechSynthesisVoice[]> {
    await SpeechPlayer.waitForVoices();
    return (window.speechSynthesis?.getVoices() ?? []).filter((v) => v.lang?.toLowerCase().startsWith('tr'));
  }

  start(voiceName?: string, fromIndex = 0): void {
    if (!this.entries.length) return;
    this.voiceName = voiceName;
    // Generation guard: a cancelled utterance can still fire onEnd/onError after
    // we moved on, and it must not reset the player we just created.
    const generation = ++this.generation;
    const stale = (): boolean => generation !== this.generation;
    this.player = new SpeechPlayer(this.entries.map((e) => e.text), {
      rate: this.options.rate,
      pitch: 1,
      volume: this.options.volume,
      voiceName,
    }, {
      onSentenceStart: (index) => { if (!stale()) this.highlightSentence(index); },
      onWord: (index, charIndex, charLength) => { if (!stale()) this.highlightWord(index, charIndex, charLength); },
      onEnd: () => { if (!stale()) this.reset(); },
      onError: (message) => {
        if (stale()) return;
        handleChromeError('read aloud', message);
        this.reset();
      },
    });
    this.player.seek(fromIndex);
    this.speaking = true;
    this.player.start();
  }

  togglePause(): boolean {
    if (!this.player) return false;
    if (this.player.isPaused) this.player.resume();
    else this.player.pause();
    return this.player.isPaused;
  }

  /**
   * Applies a new pace. A speaking utterance's `rate` cannot be changed, so the
   * sentence is restarted at the new pace — from the sentence being read, never
   * from the beginning.
   */
  setRate(rate: number): void {
    this.switchTo({ rate });
  }

  stop(): void {
    // Invalidate the current generation so late onEnd/onError callbacks are ignored.
    this.generation += 1;
    this.player?.stop();
    // Drop the player: a later start() must begin from the first sentence, and a
    // stale player could still fire onEnd and reset state behind our back.
    this.player = null;
    this.reset();
  }

  /** Index of the sentence currently being read (`index` already points at the next one). */
  private currentIndex(): number {
    return Math.max(0, (this.player?.index ?? 1) - 1);
  }

  /**
   * Restarts playback in place. Called when the pace or voice changes: the new
   * value can only be applied to a fresh utterance, but playback must continue
   * from the sentence being read instead of jumping to the beginning.
   *
   * `speechSynthesis.cancel()` is asynchronous: calling speak() in the same tick
   * lets the cancel kill the fresh utterance, so the restart waits one tick.
   */
  switchTo(options: { rate?: number; voiceName?: string }): void {
    if (options.rate !== undefined) this.options.rate = options.rate;
    const speaking = this.speaking && this.player !== null;
    const index = this.currentIndex();
    const voice = options.voiceName ?? this.voiceName;
    this.stop();
    if (!speaking) return;
    setTimeout(() => this.start(voice, index), 0);
  }

  private reset(): void {
    this.speaking = false;
    this.clearHighlight();
  }

  private clearHighlight(): void {
    this.wordRange?.detach?.();
    this.wordRange = null;
    this.activeElement?.classList.remove('tts-sentence', 'tts-active');
    this.activeElement = null;
  }

  private highlightSentence(index: number): void {
    const entry = this.entries[index];
    if (!entry) return;
    this.wordRange?.detach?.();
    this.wordRange = null;

    if (this.activeElement !== this.blockElements[entry.blockIndex]) {
      this.activeElement?.classList.remove('tts-sentence', 'tts-active');
      this.activeElement = this.blockElements[entry.blockIndex] ?? null;
      this.activeElement?.classList.add('tts-sentence');
    }
    this.activeElement?.classList.add('tts-active');
    if (this.activeElement) this.options.onSentence?.(this.activeElement, entry.text);
  }

  /** Wraps the spoken word via the CSS Custom Highlight API: no DOM mutation. */
  private highlightWord(index: number, charIndex: number, charLength: number): void {
    const entry = this.entries[index];
    if (!entry) return;
    const from = entry.startInBlock + charIndex;
    const to = from + (charLength || entry.text.length);
    const range = rangeFor(entry.pieces, from, to);
    if (!range) return;

    this.wordRange?.detach?.();
    this.wordRange = range;

    const highlights = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights as
      Map<string, { add?: (r: Range) => void; clear?: () => void }> | undefined;
    if (!highlights || typeof Highlight === 'undefined') return;

    const registry = highlights.get(WORD_HIGHLIGHT);
    if (registry) {
      registry.clear?.();
      registry.add?.(range);
    } else {
      highlights.set(WORD_HIGHLIGHT, new Highlight(range));
    }
  }
}
