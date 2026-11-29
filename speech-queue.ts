/** Tiny cursor over a sentence list: next/reset/seek, no speaking involved. */
export class SpeechQueue {
  private readonly items: string[];
  private cursor = 0;

  constructor(items: string[]) {
    this.items = items;
  }

  get length(): number {
    return this.items.length;
  }

  get current(): number {
    return this.cursor;
  }

  get(index: number): string | undefined {
    return this.items[index];
  }

  next(): { text: string; index: number } | undefined {
    if (this.cursor >= this.items.length) return undefined;
    const index = this.cursor;
    this.cursor += 1;
    return { text: this.items[index], index };
  }

  seek(index: number): void {
    this.cursor = Math.min(Math.max(0, index), this.items.length);
  }

  reset(): void {
    this.cursor = 0;
  }
}
